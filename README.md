# Konsultacje i zebrania · Szkoła Mistrzów

Aplikacja internetowa do przygotowania pisma z przydziałem sal na konsultacje oraz wykazem zebrań z rodzicami. Ewidencja pochodzi z publicznego [planu Szkoły Mistrzów](https://plan.szkolamistrzow.info/).

## Korzystanie

1. W zakładce **Spotkanie** ustaw tytuł, datę, godziny i limit nauczycieli w sali.
2. W **Nauczycielach** odznacz nieobecnych, uzupełnij brakujące nazwiska i w razie potrzeby wybierz salę ręcznie.
3. W **Salach** wyłącz niedostępne pomieszczenia, potwierdź piętra i dodaj opisy lokalizacji. Możesz dodać gabinet lub bibliotekę.
4. W **Zebraniach** dodaj termin, salę, klasy i prowadzących. Przycisk doboru wychowawców korzysta z aktualnego planu; prowadzących można wybrać ręcznie.
5. Użyj **Drukuj / zapisz PDF** albo **Pobierz pismo** (samodzielny HTML). Przydziały można też pobrać w CSV.

Nieobecni nauczyciele są pomijani zarówno w konsultacjach, jak i w zebraniach. Jeśli po ich wykluczeniu zebranie nie ma prowadzącego, aplikacja wymaga poprawki przed wydrukiem.

Stan jest zapisywany w `localStorage` tej przeglądarki. Nie ma serwera z danymi użytkownika ani synchronizacji między urządzeniami. **Zapisz kopię** pobiera JSON z całym planem, a **Wczytaj kopię** odtwarza go; przed importem pobierana jest kopia dotychczasowego planu. Czyszczenie danych przeglądarki usuwa jej lokalny zapis.

## Automatyczny przydział

Każdy obecny nauczyciel dostaje dokładnie jedną salę na konsultacje. Optymalizacja minimalnego kosztu najpierw równoważy obłożenie: każda dostępna sala dostaje jedną osobę, zanim zacznie się współdzielenie, z uwzględnieniem ręcznych blokad. Następnie maksymalizuje sumę tygodniowych lekcji nauczycieli w przydzielonych salach. Domyślny limit to 2 osoby w sali; można ustawić 1–6. Ręczne przydziały mają pierwszeństwo i mogą spowodować nierówny podział.

Częstotliwość to liczba unikalnych par dzień–numer lekcji nauczyciela w danej sali poza WF. Scalone komórki tabeli i lekcje łączone między oddziałami nie zawyżają jej. Nauczyciele WF pozostają w planie i otrzymują dostępne sale konsultacyjne, nawet gdy nie mają preferencji poza WF.

Zebranie nakładające się choć częściowo na konsultacje rezerwuje salę i prowadzących na **cały czas konsultacji**. Nie dzielimy automatycznie konsultacji na krótsze przedziały. Zebrania w innych godzinach mogą wykorzystywać te same sale. Kolidujące zebrania (wspólna sala, klasa albo nauczyciel) oraz brak miejsc blokują wydruk i pobranie pisma. Brak nazwiska jest ostrzeżeniem; wydruk zawiera jawny kod z informacją o brakującym nazwisku.

Piętra znanych numerów pochodzą z przekazanego wzoru pisma z 2022 r., wymagają potwierdzenia w zakładce Sale. Dla oznaczeń niepotwierdzonych pozostawiono „Pozostałe sale”. Nie przeniesiono dawnych przydziałów ani nazwisk z pisma do aktualnego planu.

## Uruchomienie lokalne i testy

Aplikacja jest statyczna, bez zależności npm i bez kroku budowania:

```sh
python -m http.server 3000 --directory dist
```

Otwórz `http://localhost:3000`. Samo otwarcie `index.html` jako `file://` może blokować pobieranie JSON.

```sh
npm run check
npm test
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
```

Testy sprawdzają optymalizację, obecność, współdzielenie, ręczne przydziały, kolizje, braki sal, walidację kopii i bezpieczny wydruk. Pliki aplikacji: `dist/`. Konfiguracja prywatnej publikacji Sites: `.openai/hosting.json`.

## Dane

- [Czytelne zestawienie](docs/ewidencja.md) — sale i nauczyciele.
- [sale.csv](data/sale.csv) — oznaczenie sali, kody nauczycieli, przedmioty i oddziały.
- [nauczyciele.csv](data/nauczyciele.csv) — kod, nazwisko (jeśli potwierdzone), wychowawstwo, przedmioty, oddziały i sale.
- [ewidencja.json](data/ewidencja.json) — komplet danych, adres i SHA-256 źródła, data pobrania oraz wykluczenia WF.

Stan importu z 2 grudnia 2026: **31 oznaczeń sal, 58 kodów nauczycieli, 39 potwierdzonych pełnych nazwisk, 19 nazwisk do uzupełnienia**. Plan obowiązuje od 7 września do 11 grudnia 2026. Liczby opisują ten import; po aktualizacji sprawdź plik JSON.

CSV ma separator `;` i kodowanie UTF-8 z BOM. W Excelu importuj kolumnę `code` jako **Tekst**, aby zachować zera w `05` i `09`. Pola wielowartościowe rozdzielono ` | `.

## Zasady ewidencji

- Zachowujemy oryginalne kody i wielkość liter, np. `So`, `Sp`, `SE`. Kod identyfikuje wpis w planie, nie zweryfikowaną osobę w rejestrze kadrowym. Nie scalamy podobnych kodów, np. `EK` i `KE`.
- Zachowujemy odrębne oznaczenia `05` i `5`. Bez dodatkowej dokumentacji nie rozstrzygamy, czy wskazują różne pomieszczenia.
- Wykluczamy oznaczenia miejsc występujące wyłącznie przy przedmiocie „Wychowanie fizyczne”. W obecnym planie to wspólne oznaczenie `8/39/siłownia`. Nie rozbijamy go na trzy niezależnie potwierdzone sale.
- Nauczyciele WF pozostają w ewidencji nauczycieli. Zajęcia z wychowawcą prowadzone przez nauczyciela WF w zwykłej sali pozostają podstawą wykazania tej sali.
- Pełne nazwisko pochodzi z etykiety nauczyciela w HTML lub z połączenia nazwiska wychowawcy w nagłówku oddziału z jedynym kodem nauczyciela przy „Zajęciach z wychowawcą” tego oddziału. Sprzeczne nazwiska przerywają import.
- Brak pełnego nazwiska oznacza `null` w JSON, puste pole w CSV i „do uzupełnienia” w tabeli. Nie odgadujemy nazwisk.
- Powiązania sal z nauczycielami opisują użycie w planie, **nie opiekunów sal**. Plan nie pozwala ustalić powierzchni, wyposażenia, pojemności ani lokalizacji na piętrach.
- To wykaz osób i miejsc występujących w planie 40 oddziałów. Może nie obejmować wszystkich pomieszczeń budynku ani pracowników szkoły. Import dotyczy bazowego planu HTML, bez nakładki doraźnych zastępstw i zmian.

## Aktualizacja

Wymagany Python 3.10+:

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -r requirements.txt
python scripts/import_plan.py
cp data/ewidencja.json dist/ewidencja.json
python -m unittest discover -s tests -v
```

Importer odczytuje link kanoniczny ze strony głównej i pobiera aktualny plan. Można wskazać konkretny adres przez `--source-url`. To pomocniczy skrypt utrzymania ewidencji — aplikacja nie uruchamia go przy generowaniu pism. Ponowny import zastępuje wygenerowane pliki w `data/` i `docs/`; ręczne zmiany w tych plikach zostaną nadpisane. Błędne lub puste źródło przerywa import przed zapisem. Po aktualizacji skopiuj JSON do `dist/` i opublikuj nową wersję. Istniejące zapisy przeglądarki pozostają niezależnymi kopiami; nie są automatycznie scalane z nową ewidencją.

Import zapisanego HTML:

```sh
python scripts/import_plan.py --source-file plan.html --source-url https://plan.szkolamistrzow.info/plan-lekcji-2026-09-07.html
```

## Repozytorium GitHub

[adeodatus11/ewidencje26_27](https://github.com/adeodatus11/ewidencje26_27). Stan przeglądarki i kopie użytkownika nie są zapisywane w repozytorium.

Nie dodano otwartej licencji do źródłowych danych szkoły.
