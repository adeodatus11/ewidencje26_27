import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from import_plan import parse_plan


EMPTY = '<td colspan="3"></td>'


def lesson(subject, teacher, room, rowspan=1):
    return ''.join(f'<td rowspan="{rowspan}">{value}</td>' for value in (subject, teacher, room))


def table(rows, caption=""):
    return ('<html><meta charset="utf-8"><table class="plan" id="1A">'
            + caption + '<tbody>' + rows + '</tbody></table></html>').encode()


class ImportPlanTests(unittest.TestCase):
    def test_rowspans_groups_and_text_identifiers(self):
        # Dwie grupy jednego przedmiotu w dwóch podwierszach; pozostałe dni scalone.
        row1 = ('<tr><td rowspan="2">1</td><td rowspan="2">8:00</td>'
                + lesson('Angielski<div class="g">gr1</div>', 'So', '05')
                + lesson('Matematyka', 'SE', '09', 2)
                + '<td rowspan="2" colspan="3"></td>' * 3 + '</tr>')
        row2 = '<tr>' + lesson('Angielski<div class="g">gr2</div>', 'Sp', '5') + '</tr>'
        result = parse_plan(table(row1 + row2))
        self.assertEqual({t['code'] for t in result['teachers']}, {'So', 'Sp', 'SE'})
        self.assertEqual({r['code'] for r in result['rooms']}, {'05', '09', '5'})
        self.assertEqual(next(t for t in result['teachers'] if t['code'] == 'Sp')['subjects'], ['Angielski'])
        # Scalenie komórki przez dwa podwiersze nie oznacza dwóch lekcji.
        self.assertEqual(next(t for t in result['teachers'] if t['code'] == 'SE')['room_usage'], {'09': 1})

    def test_combined_classes_do_not_inflate_weekly_room_usage(self):
        row = '<tr><td>1</td><td>8:00</td>' + lesson('Angielski', 'AN', '05') + EMPTY * 4 + '</tr>'
        first = table(row).decode()
        second = first.replace('id="1A"', 'id="1B"')
        result = parse_plan((first + second).encode())
        self.assertEqual(result['classes_count'], 2)
        self.assertEqual(result['teachers'][0]['room_usage'], {'05': 1})
        self.assertEqual(result['teachers'][0]['classes'], ['1A', '1B'])

    def test_pe_rooms_excluded_teachers_retained_and_homeroom_mapped(self):
        caption = '<caption><span class="homeroom">Wychowawca: Jan Kowalski</span></caption>'
        row = ('<tr><td>1</td><td>8:00</td>'
               + lesson('Wychowanie fizyczne<div class="g">gr1</div>', 'JK', '8/39/siłownia')
               + lesson('Zajęcia z wychowawcą', 'JK', '17')
               + lesson('Matematyka', '<span title="Anna Nowak">AN</span>', '05')
               + lesson('Historia', 'XY', '17') + EMPTY + '</tr>')
        result = parse_plan(table(row, caption))
        self.assertEqual(result['excluded_pe_rooms'], ['8/39/siłownia'])
        self.assertEqual({r['code'] for r in result['rooms']}, {'17', '05'})
        teachers = {t['code']: t for t in result['teachers']}
        self.assertEqual(teachers['JK']['full_name'], 'Jan Kowalski')
        self.assertEqual(teachers['JK']['homeroom_classes'], ['1A'])
        self.assertEqual(teachers['AN']['full_name'], 'Anna Nowak')
        self.assertIsNone(teachers['XY']['full_name'])

    def test_conflicting_names_fail(self):
        row = ('<tr><td>1</td><td>8:00</td>'
               + lesson('Historia', '<span title="Jan Kowalski">JK</span>', '17')
               + lesson('Polski', '<span title="Jan Nowak">JK</span>', '17')
               + EMPTY * 3 + '</tr>')
        with self.assertRaisesRegex(ValueError, 'Sprzeczne nazwiska'):
            parse_plan(table(row))

    def test_source_layout_change_fails(self):
        with self.assertRaisesRegex(ValueError, 'Nieprawidłowy układ'):
            parse_plan(table('<tr><td>Inny format</td></tr>'))
        with self.assertRaisesRegex(ValueError, 'Nie znaleziono tabel'):
            parse_plan(b'<html>Brak planu</html>')


if __name__ == '__main__':
    unittest.main()
