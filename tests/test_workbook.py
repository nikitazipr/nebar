import io
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from server import menu
from server.workbook import workbook, photo_url, picture, REL


class WorkbookTests(unittest.TestCase):
    def test_links(self):
        for value in ('file:///test', 'http://example.org/image', 'javascript:alert(0)',
                      'https://u:p@example.org/test', 'https://[invalid', ''):
            self.assertFalse(photo_url(value))
        self.assertEqual(photo_url('=IMAGE("https://example.org/one.jpg", 1)'), "https://example.org/one.jpg")
        self.assertEqual(photo_url('HYPERLINK("https://example.org/two.jpg","two")'), "https://example.org/two.jpg")
        self.assertEqual(photo_url('https://drive.google.com/file/d/examplefile123/view'),
                         'https://drive.google.com/thumbnail?sz=w1200&id=examplefile123')
        self.assertIsNone(picture(b'<svg/>'))

    def test_anchor(self):
        raw = Path('public/drinks/cup-red.webp').read_bytes()
        fp = io.BytesIO()
        namespace = REL[1:-1]
        def rel(target):
            return f'<Relationships><Relationship Id="rId1" Target="{target}"/></Relationships>'
        with zipfile.ZipFile(fp, 'w') as z:
            z.writestr("xl/workbook.xml", f'<workbook xmlns:r="{namespace}"><sheets><sheet name="ТТК" r:id="rId1"/></sheets></workbook>')
            z.writestr("xl/_rels/workbook.xml.rels", rel("worksheets/sheet1.xml"))
            z.writestr("xl/worksheets/sheet1.xml", f'''<worksheet xmlns:r="{namespace}"><sheetData>
              <row r="1"><c r="G1" t="inlineStr"><is><t>Фото (ссылка)</t></is></c></row>
              <row r="2"><c r="G2"><f>IMAGE("https://example.org/test.png")</f></c><c r="I2"><v>1</v></c></row>
              <row r="4"><c r="B4"><v>404.0</v></c><c r="I4"><v>1</v></c></row>
              <row r="5"><c r="I5"><v>0</v></c></row>
            </sheetData><drawing r:id="rId1"/></worksheet>''')
            z.writestr("xl/worksheets/_rels/sheet1.xml.rels", rel("../drawings/drawing1.xml"))
            anchors = "".join(f'<oneCellAnchor><from><col>{c}</col><row>{r}</row></from>'
                              '<pic><blipFill><blip r:embed="rId1"/></blipFill></pic></oneCellAnchor>'
                              for c,r in [(5,1), (6,3), (6,4)])
            z.writestr("xl/drawings/drawing1.xml", f'<wsDr xmlns:r="{namespace}">{anchors}</wsDr>')
            z.writestr("xl/drawings/_rels/drawing1.xml.rels", rel("../media/image1.webp"))
            z.writestr("xl/media/image1.webp", raw)
        rows, photos = workbook(fp.getvalue())
        self.assertEqual(rows[1][6], 'https://example.org/test.png')
        self.assertEqual(rows[2][1], "404")
        key = rows[2][6]
        self.assertEqual(photos, {key:picture(raw)})
        self.assertEqual(rows[3][6], "")
        with patch.object(menu, "snapshot", return_value=(0,[dict(id="a",photo=key)],photos,"v")):
            self.assertIsNone(menu.embedded_photo("b", key))
            self.assertEqual(menu.embedded_photo("a", key),picture(raw))
