#!/usr/bin/env bash
# Genera docs/informe.docx y docs/desarrollo.docx desde Markdown con pandoc.
# Uso: bash docs/word/generar_word.sh
# Requiere pandoc y python-docx. Si LibreOffice está disponible, los índices se precargan
# con los números de página; en cualquier caso Word los actualiza al abrir el archivo.
set -euo pipefail
cd "$(dirname "$0")/.."
python3 word/crear_plantilla.py word/plantilla.docx
TMP=$(mktemp -d)
export INDICE_ENTRADAS="$TMP/entradas.json"
for nombre in informe desarrollo; do
  [ -f "$nombre.md" ] || continue
  titulo=$(grep -m1 '^\*\*[A-ZÁÉÍÓÚÑ ]\+\*\*$' "$nombre.md" | tr -d '*' || true)
  rm -f "$TMP/paginas.json"
  for pasada in 1 2 3; do
    INDICE_PAGINAS="$TMP/paginas.json" pandoc "$nombre.md" -f markdown-implicit_figures -t docx \
      --reference-doc=word/plantilla.docx --lua-filter=word/formato.lua \
      --resource-path=.:.. -o "$nombre.docx"
    python3 word/postproceso.py "$nombre.docx" "${titulo:-$nombre}"
    command -v soffice >/dev/null || break
    [ "$pasada" = 3 ] && break
    soffice --headless --convert-to pdf "$nombre.docx" --outdir "$TMP" >/dev/null 2>&1
    python3 word/paginas.py "$INDICE_ENTRADAS" "$TMP/$nombre.pdf" "$TMP/paginas.json"
  done
done
rm -rf "$TMP"
