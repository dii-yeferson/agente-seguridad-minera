"""Calcula en qué página del PDF aparece cada título y cada leyenda, para precargar los índices.
Uso: python3 paginas.py entradas.json documento.pdf paginas.json"""
import json, re, subprocess, sys

entradas, pdf, salida = sys.argv[1:4]
E = json.load(open(entradas))
n = int(re.search(r"Pages:\s+(\d+)", subprocess.run(["pdfinfo", pdf], capture_output=True, text=True).stdout).group(1))
norm = lambda t: re.sub(r"\s+", " ", t.replace(" ", " ")).strip()
paginas = []
for i in range(1, n + 1):
    txt = subprocess.run(["pdftotext", "-f", str(i), "-l", str(i), "-layout", pdf, "-"], capture_output=True, text=True).stdout
    lineas = [norm(l) for l in txt.splitlines() if l.strip()]
    es_indice = sum("...." in l for l in lineas) > 0.3 * max(1, len(lineas)) or any(l.startswith("ÍNDICE ") for l in lineas)
    paginas.append([] if es_indice else lineas)

res = {}
for clave in ("general", "figura", "tabla"):
    desde = 0
    for e in E.get(clave, []):
        objetivo = norm(e["texto"])[:45]
        for k in range(desde, n):
            if any(l.startswith(objetivo) for l in paginas[k]):
                res[e["texto"]] = k + 1
                desde = k
                break
json.dump(res, open(salida, "w"), ensure_ascii=False)
total = sum(len(v) for v in E.values())
print(f"páginas encontradas: {len(res)} de {total}")
