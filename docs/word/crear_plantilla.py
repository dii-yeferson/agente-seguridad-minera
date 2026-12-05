"""Genera plantilla.docx (documento de referencia de pandoc) con el formato del informe:
Times New Roman 12 pt, justificado, interlineado 1,5, 10 pt después del párrafo."""
import subprocess, sys, io
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_LINE_SPACING
from docx.enum.style import WD_STYLE_TYPE
from docx.oxml.ns import qn
from docx.oxml import OxmlElement

base = subprocess.run(["pandoc", "--print-default-data-file", "reference.docx"], capture_output=True, check=True).stdout
doc = Document(io.BytesIO(base))
FUENTE = "Times New Roman"

def fuente(rpr_padre, nombre=FUENTE):
    rpr = rpr_padre.get_or_add_rPr() if hasattr(rpr_padre, "get_or_add_rPr") else rpr_padre
    rf = rpr.find(qn("w:rFonts"))
    if rf is None:
        rf = OxmlElement("w:rFonts"); rpr.insert(0, rf)
    for a in list(rf.attrib):
        del rf.attrib[a]
    for a in ("w:ascii", "w:hAnsi", "w:eastAsia", "w:cs"):
        rf.set(qn(a), nombre)

# Valores por defecto del documento
st = doc.styles.element
rpr_def = st.find(qn("w:docDefaults")).find(qn("w:rPrDefault")).find(qn("w:rPr"))
fuente(rpr_def)
for tag in ("w:sz", "w:szCs"):
    e = rpr_def.find(qn(tag))
    if e is None:
        e = OxmlElement(tag); rpr_def.append(e)
    e.set(qn("w:val"), "24")
lang = rpr_def.find(qn("w:lang"))
if lang is None:
    lang = OxmlElement("w:lang"); rpr_def.append(lang)
lang.set(qn("w:val"), "es-PE"); lang.set(qn("w:eastAsia"), "es-PE"); lang.set(qn("w:bidi"), "ar-SA")

def estilo(nombre, tipo=WD_STYLE_TYPE.PARAGRAPH, base="Normal"):
    try:
        s = doc.styles[nombre]
    except KeyError:
        s = doc.styles.add_style(nombre, tipo)
        if base:
            s.base_style = doc.styles[base]
    return s

def parrafo(s, tam=12, alin=WD_ALIGN_PARAGRAPH.JUSTIFY, inter=1.5, antes=0, despues=10, negrita=None, cursiva=None, color=True):
    fuente(s.element)
    s.font.name = FUENTE
    s.font.size = Pt(tam)
    if negrita is not None: s.font.bold = negrita
    if cursiva is not None: s.font.italic = cursiva
    if color: s.font.color.rgb = RGBColor(0, 0, 0)
    pf = s.paragraph_format
    pf.alignment = alin
    pf.line_spacing = inter
    pf.space_before = Pt(antes)
    pf.space_after = Pt(despues)
    pf.first_line_indent = None
    return s

J, C, L = WD_ALIGN_PARAGRAPH.JUSTIFY, WD_ALIGN_PARAGRAPH.CENTER, WD_ALIGN_PARAGRAPH.LEFT
for n in ("Normal", "Body Text", "First Paragraph", "Block Text"):
    parrafo(estilo(n))
parrafo(estilo("Compact"), tam=10, alin=L, inter=1.0, despues=0)
for n, tam, cur in (("Heading 1", 12, False), ("Heading 2", 12, False), ("Heading 3", 12, True), ("Heading 4", 12, True)):
    s = parrafo(estilo(n), tam=tam, alin=L, antes=12, despues=10, negrita=True, cursiva=cur)
    s.paragraph_format.keep_with_next = True
doc.styles["Heading 1"].paragraph_format.page_break_before = True
for n in ("Image Caption", "Table Caption"):
    s = parrafo(estilo(n), alin=L, inter=1.0, antes=12, despues=6, negrita=False, cursiva=False)
    s.paragraph_format.keep_with_next = True
parrafo(estilo("Centrado"), alin=C, inter=1.0, despues=4).paragraph_format.keep_with_next = True
parrafo(estilo("Nota"), tam=10, alin=L, inter=1.0, despues=14)
s = parrafo(estilo("Portada"), tam=14, alin=C, inter=1.5, antes=0, despues=30)
s = parrafo(estilo("Titulo indice"), alin=C, despues=12, negrita=True)
s.paragraph_format.page_break_before = True
s = parrafo(estilo("Referencia"), alin=L, inter=1.5, despues=10)
s.paragraph_format.left_indent = Cm(1.27); s.paragraph_format.first_line_indent = Cm(-1.27)
for n in ("Verbatim Char",):
    s = estilo(n, WD_STYLE_TYPE.CHARACTER, None); fuente(s.element, "Courier New"); s.font.size = Pt(10)
s = parrafo(estilo("Source Code"), tam=9, alin=L, inter=1.0, antes=4, despues=12)
fuente(s.element, "Courier New")
for n in ("TOC 1", "TOC 2", "TOC 3", "Table of Figures"):
    s = parrafo(estilo(n), alin=L, inter=1.15, despues=4)
doc.styles["TOC 2"].paragraph_format.left_indent = Cm(0.6)
doc.styles["TOC 3"].paragraph_format.left_indent = Cm(1.2)

# Página A4, márgenes de 2,5 cm y número de página centrado en el pie
sec = doc.sections[0]
sec.page_width, sec.page_height = Cm(21), Cm(29.7)
for m in ("left_margin", "right_margin", "top_margin", "bottom_margin"):
    setattr(sec, m, Cm(2.5))
pie = sec.footer.paragraphs[0] if sec.footer.paragraphs else sec.footer.add_paragraph()
pie.alignment = C
for tipo, texto in (("begin", None), (None, " PAGE "), ("separate", None), (None, "1"), ("end", None)):
    r = pie.add_run(); r.font.size = Pt(10); r.font.name = FUENTE
    if tipo:
        f = OxmlElement("w:fldChar"); f.set(qn("w:fldCharType"), tipo); r._r.append(f)
    elif texto.strip() == "PAGE":
        it = OxmlElement("w:instrText"); it.set(qn("xml:space"), "preserve"); it.text = texto; r._r.append(it)
    else:
        r.text = texto
doc.save(sys.argv[1] if len(sys.argv) > 1 else "plantilla.docx")
print("plantilla lista")
