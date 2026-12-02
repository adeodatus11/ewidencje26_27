"""Import publicznego planu; identyfikatory sal i nauczycieli pozostają tekstem."""
import argparse
import csv
import hashlib
import json
import re
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urljoin
from urllib.request import urlopen

from lxml import html

BASE_URL = "https://plan.szkolamistrzow.info/"
ROOT = Path(__file__).resolve().parents[1]


def text(node):
    return " ".join(node.text_content().split())


def natural(value):
    return [(0, int(p)) if p.isdigit() else (1, p.casefold())
            for p in re.split(r"(\d+)", value)]


def is_pe(subject):
    return subject.casefold().startswith("wychowanie fizyczne")


def parse_plan(raw):
    document = html.fromstring(raw)
    tables = document.xpath('//table[contains(concat(" ",normalize-space(@class)," ")," plan ")]')
    if not tables:
        raise ValueError("Nie znaleziono tabel planu — nie nadpisano ewidencji.")
    lessons, names, homerooms = [], defaultdict(set), defaultdict(set)
    for table in tables:
        class_code = table.get("id")
        if not class_code:
            raise ValueError("Brak identyfikatora oddziału")
        homeroom = table.xpath('.//span[@class="homeroom"]')
        homeroom_name = text(homeroom[0]).removeprefix("Wychowawca:").strip() if homeroom else None
        # Rozwinięcie rowspan/colspan zachowuje pozycje: 2 kolumny godzin + 5 × 3.
        grid = {}
        class_lessons = []
        for row_index, row in enumerate(table.xpath('./tbody/tr')):
            col = 0
            for cell in row.xpath('./td'):
                while (row_index, col) in grid:
                    col += 1
                rowspan, colspan = int(cell.get("rowspan", 1)), int(cell.get("colspan", 1))
                for dy in range(rowspan):
                    for dx in range(colspan):
                        position = (row_index + dy, col + dx)
                        if position in grid:
                            raise ValueError("Nakładające się komórki tabeli")
                        grid[position] = cell
                col += colspan
            if any((row_index, c) not in grid for c in range(17)) or col > 17:
                raise ValueError(f"Nieprawidłowy układ tabeli {class_code}, wiersz {row_index}")
            for day in range(5):
                offset = 2 + day * 3
                subject_cell, teacher_cell, room_cell = [grid[row_index, offset + i] for i in range(3)]
                # Pusta komórka colspan=3 nie zawiera lekcji.
                if subject_cell is teacher_cell or not text(subject_cell):
                    continue
                group_nodes = subject_cell.xpath('./div[@class="g"]')
                groups = [text(g) for g in group_nodes]
                subject = text(subject_cell)
                for group in reversed(groups):
                    if subject.endswith(group):
                        subject = subject[:-len(group)].strip()
                code, room = text(teacher_cell), text(room_cell)
                if not code:
                    raise ValueError(f"Brak kodu nauczyciela w {class_code}")
                for name in teacher_cell.xpath('.//*[@title]/@title'):
                    names[code].add(" ".join(name.split()))
                lesson = {"class": class_code, "subject": subject, "teacher": code, "room": room,
                          "day": day, "period": text(grid[row_index, 0])}
                class_lessons.append(lesson)
                lessons.append(lesson)
        if homeroom_name:
            codes = {item["teacher"] for item in class_lessons
                     if item["subject"].casefold() == "zajęcia z wychowawcą"}
            if len(codes) != 1:
                raise ValueError(f"Nie można jednoznacznie przypisać wychowawcy {class_code}: {codes}")
            code = codes.pop()
            names[code].add(homeroom_name)
            homerooms[code].add(class_code)

    by_teacher, by_room = defaultdict(list), defaultdict(list)
    pe_rooms = {lesson["room"] for lesson in lessons if is_pe(lesson["subject"])}
    for lesson in lessons:
        by_teacher[lesson["teacher"]].append(lesson)
        if lesson["room"] and not is_pe(lesson["subject"]):
            by_room[lesson["room"]].append(lesson)
    # Obiekt używany również poza WF pozostaje w ewidencji; decyzję ujawnia metadana.
    excluded = sorted(pe_rooms - by_room.keys(), key=natural)
    conflicts = {code: sorted(values) for code, values in names.items() if len(values) > 1}
    if conflicts:
        raise ValueError(f"Sprzeczne nazwiska w źródle: {conflicts}")
    teachers = []
    for code in sorted(by_teacher, key=natural):
        entries = by_teacher[code]
        teachers.append({
            "code": code, "full_name": next(iter(names[code]), None),
            "name_status": "potwierdzone_w_planie" if names[code] else "brak_pełnego_nazwiska_w_planie",
            "homeroom_classes": sorted(homerooms[code], key=natural),
            "subjects": sorted({e["subject"] for e in entries}),
            "classes": sorted({e["class"] for e in entries}, key=natural),
            "rooms": sorted({e["room"] for e in entries if e["room"] in by_room}, key=natural),
            "room_usage": {room: len({(e["day"], e["period"]) for e in entries
                                      if e["room"] == room and not is_pe(e["subject"])})
                           for room in sorted({e["room"] for e in entries
                                               if e["room"] in by_room}, key=natural)},
        })
    rooms = [{"code": code,
              "teachers": sorted({e["teacher"] for e in entries}, key=natural),
              "subjects": sorted({e["subject"] for e in entries}),
              "classes": sorted({e["class"] for e in entries}, key=natural)}
             for code, entries in sorted(by_room.items(), key=lambda item: natural(item[0]))]
    badges = document.xpath('//*[contains(concat(" ",normalize-space(@class)," ")," date-badge ")]')
    return {"teachers": teachers, "rooms": rooms, "excluded_pe_rooms": excluded,
            "mixed_use_pe_rooms": sorted(pe_rooms & by_room.keys(), key=natural),
            "classes_count": len(tables), "validity_text": text(badges[0]) if badges else None}


def write_csv(path, rows):
    with path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]), delimiter=";")
        writer.writeheader()
        writer.writerows({k: " | ".join(v) if isinstance(v, list) else v for k, v in row.items()} for row in rows)


def render_markdown(data):
    out = ["# Ewidencja sal i nauczycieli", "", f"Źródło: {data['source_url']}", "",
           data["validity_text"] or "Brak okresu obowiązywania w źródle.", "",
           f"Pobrano: {data['retrieved_at']}. Oddziały: {data['classes_count']}.", "",
           "## Sale (bez obiektów WF)", "", "| Sala | Nauczyciele (kody) |", "| --- | --- |"]
    out.extend(f"| {r['code']} | {', '.join(r['teachers'])} |" for r in data["rooms"])
    out += ["", "## Nauczyciele (łącznie z WF)", "",
            "Nazwiska potwierdzono z etykiet w planie lub przez powiązanie wychowawcy oddziału z kodem przy zajęciach z wychowawcą. Brak danych nie jest uzupełniany domysłem.", "",
            "| Kod | Imię i nazwisko | Wychowawstwo | Sale bez WF |", "| --- | --- | --- | --- |"]
    out.extend(f"| {t['code']} | {t['full_name'] or 'do uzupełnienia'} | {', '.join(t['homeroom_classes'])} | {', '.join(t['rooms'])} |" for t in data["teachers"])
    out += ["", "Wykluczone oznaczenia obiektów WF: " + ", ".join(data["excluded_pe_rooms"]) + ".", "",
            "Oznaczenia sal zachowano dosłownie (np. 05, 09, prF3). Zestawienie obejmuje miejsca i osoby występujące w tym planie, nie pełny wykaz pomieszczeń budynku ani wszystkich pracowników szkoły.", ""]
    return "\n".join(out)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-file", type=Path, help="Lokalny HTML planu zamiast pobierania")
    parser.add_argument("--source-url", help="Adres źródłowy lokalnego pliku lub planu online")
    args = parser.parse_args()
    if args.source_file:
        if not args.source_url:
            parser.error("--source-file wymaga --source-url dla pochodzenia danych")
        raw, source_url = args.source_file.read_bytes(), args.source_url
    else:
        source_url = args.source_url
        if not source_url:
            with urlopen(BASE_URL, timeout=30) as response:
                landing = html.fromstring(response.read())
            links = landing.xpath('//link[@rel="canonical"]/@href')
            if len(links) != 1:
                raise ValueError("Nie znaleziono jednoznacznego adresu aktualnego planu")
            source_url = urljoin(BASE_URL, links[0])
        with urlopen(source_url, timeout=30) as response:
            raw = response.read()
    data = parse_plan(raw)
    if not data["teachers"] or not data["rooms"]:
        raise ValueError("Pusta ewidencja — nie nadpisano plików")
    data.update({"source_url": source_url, "source_sha256": hashlib.sha256(raw).hexdigest(),
                 "retrieved_at": datetime.now(timezone.utc).isoformat(timespec="seconds")})
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "docs").mkdir(exist_ok=True)
    (ROOT / "data/ewidencja.json").write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    write_csv(ROOT / "data/nauczyciele.csv", data["teachers"])
    write_csv(ROOT / "data/sale.csv", data["rooms"])
    (ROOT / "docs/ewidencja.md").write_text(render_markdown(data), encoding="utf-8")
    print(json.dumps({"rooms": len(data["rooms"]), "teachers": len(data["teachers"]),
                      "names_confirmed": sum(t["full_name"] is not None for t in data["teachers"]),
                      "excluded_pe_rooms": data["excluded_pe_rooms"]}, ensure_ascii=False))


if __name__ == "__main__":
    main()
