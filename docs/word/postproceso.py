"""Ajustes finales del .docx generado por pandoc: bordes de tabla de estilo APA, encabezado
repetido, actualización de campos al abrir (índices) y propiedades del documento."""
import sys
from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn

ruta, titulo = sys.argv[1], sys.argv[2]
doc = Document(ruta)

def borde(padre, lado, val="single", sz="8"):
    b = OxmlElement(f"w:{lado}")
    b.set(qn("w:val"), val); b.set(qn("w:sz"), sz); b.set(qn("w:space"), "0"); b.set(qn("w:color"), "000000")
    padre.append(b)

for t in doc.tables:
    tblPr = t._tbl.tblPr
    for vieja in tblPr.findall(qn("w:tblBorders")):
        tblPr.remove(vieja)
    bs = OxmlElement("w:tblBorders")
    for lado in ("top", "bottom"):
        borde(bs, lado)
    for lado in ("left", "right", "insideH", "insideV"):
        borde(bs, lado, "nil")
    tblPr.append(bs)
    w = tblPr.find(qn("w:tblW"))
    if w is None:
        w = OxmlElement("w:tblW"); tblPr.append(w)
    w.set(qn("w:type"), "pct"); w.set(qn("w:w"), "5000")
    if t.rows:
        fila = t.rows[0]
        trPr = fila._tr.get_or_add_trPr()
        h = OxmlElement("w:tblHeader"); trPr.append(h)
        for celda in fila.cells:
            tcPr = celda._tc.get_or_add_tcPr()
            tb = OxmlElement("w:tcBorders"); borde(tb, "bottom"); tcPr.append(tb)
            for p in celda.paragraphs:
                for r in p.runs:
                    r.font.bold = True

    # La tabla no se parte entre páginas (son cortas) y su leyenda queda con ella
    for fila in t.rows[:-1]:
        for celda in fila.cells:
            for p in celda.paragraphs:
                p.paragraph_format.keep_with_next = True
    for fila in t.rows:
        trPr = fila._tr.get_or_add_trPr()
        trPr.append(OxmlElement("w:cantSplit"))

ajustes = doc.settings.element
u = OxmlElement("w:updateFields"); u.set(qn("w:val"), "true"); ajustes.append(u)
cp = doc.core_properties
cp.title = titulo
cp.author = "Diego Yeferson Quispe Huamani"
cp.language = "es-PE"
doc.save(ruta)
print("ok:", ruta, len(doc.tables), "tablas")
