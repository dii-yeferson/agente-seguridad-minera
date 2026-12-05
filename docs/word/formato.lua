-- Filtro de pandoc para el informe: espacios de millar no separables, leyendas numeradas
-- con campos SEQ (para los índices de figuras y tablas), notas, portada e índices.
local NBSP = "\u{00A0}"
local UNIDADES = { ["%"] = true, ["s"] = true, ["ms"] = true, ["MB"] = true, ["KB"] = true, ["h"] = true }

local function une(a, c)
  if a.t ~= "Str" or c.t ~= "Str" then return false end
  if a.text:match("%d$") then
    if c.text:match("^%d%d%d[%.,;:%)%]]*$") or c.text:match("^%d%d%d[^%d,]") then return true end
    if c.text:match("^%d%d%d,%d") then return true end
    local u = c.text:gsub("[%.,;:%)]+$", "")
    if UNIDADES[u] or c.text:match("^%%") then return true end
  end
  if a.text:match("S/$") and c.text:match("^%d") then return true end
  return false
end

function Inlines(inl)
  local out = pandoc.List()
  local i = 1
  while i <= #inl do
    local a = inl[i]
    if a.t == "Str" then
      local txt = a.text
      while i + 2 <= #inl and inl[i + 1].t == "Space" and une(pandoc.Str(txt), inl[i + 2]) do
        txt = txt .. NBSP .. inl[i + 2].text
        i = i + 2
      end
      out:insert(pandoc.Str(txt))
    else
      out:insert(a)
    end
    i = i + 1
  end
  return out
end

local function campo(instr, valor, negrita)
  local rpr = negrita and "<w:rPr><w:b/></w:rPr>" or ""
  return pandoc.RawInline("openxml",
    "<w:r>" .. rpr .. '<w:fldChar w:fldCharType="begin"/></w:r>' ..
    "<w:r>" .. rpr .. '<w:instrText xml:space="preserve"> ' .. instr .. " </w:instrText></w:r>" ..
    "<w:r>" .. rpr .. '<w:fldChar w:fldCharType="separate"/></w:r>' ..
    "<w:r>" .. rpr .. "<w:t>" .. valor .. "</w:t></w:r>" ..
    "<w:r>" .. rpr .. '<w:fldChar w:fldCharType="end"/></w:r>')
end

local function div(estilo, bloques)
  return pandoc.Div(bloques, pandoc.Attr("", {}, { ["custom-style"] = estilo }))
end

-- "**Figura 3.** *Título*" -> leyenda con campo SEQ; "*Nota.* ..." -> estilo Nota
local function leyenda(p)
  local c = p.content
  if #c >= 1 and c[1].t == "Strong" then
    local s = c[1].content
    if #s == 3 and s[1].t == "Str" and (s[1].text == "Figura" or s[1].text == "Tabla") and s[3].t == "Str" then
      local tipo, num = s[1].text, s[3].text:match("^(%d+)%.$")
      if num then
        local nuevo = pandoc.List({ pandoc.Strong({ pandoc.Str(tipo .. NBSP) }), campo("SEQ " .. tipo .. " \\* ARABIC", num, true), pandoc.Strong({ pandoc.Str(".") }) })
        for k = 2, #c do nuevo:insert(c[k]) end
        return div(tipo == "Figura" and "Image Caption" or "Table Caption", { pandoc.Para(nuevo) })
      end
    end
  end
  if #c >= 1 and c[1].t == "Emph" and pandoc.utils.stringify(c[1]) == "Nota." then
    return div("Nota", { p })
  end
  if #c == 1 and c[1].t == "Image" then
    local img = c[1]
    local ancho = { ["capturas/traza_prueba5.png"] = "12.5cm", ["capturas/databricks_volumen_zip.png"] = "15cm",
      ["capturas/databricks_salida_artefactos.png"] = "15cm" }
    img.attributes.width = ancho[img.src] or "16cm"
    return div("Centrado", { pandoc.Para({ img }) })
  end
  return nil
end

local INDICES = {
  ["indice-general"] = { "ÍNDICE GENERAL", 'TOC \\o "1-3" \\h \\z \\u', "general" },
  ["indice-figuras"] = { "ÍNDICE DE FIGURAS", 'TOC \\h \\z \\c "Figura"', "figura" },
  ["indice-tablas"] = { "ÍNDICE DE TABLAS", 'TOC \\h \\z \\c "Tabla"', "tabla" },
}

local function esc(t)
  return (t:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;"))
end

-- Páginas calculadas en una pasada previa (generar_word.sh); sin ellas, el índice queda como campo vacío.
local PAGINAS = {}
do
  local ruta = os.getenv("INDICE_PAGINAS")
  local f = ruta and io.open(ruta, "r")
  if f then PAGINAS = pandoc.json.decode(f:read("a")); f:close() end
end
local ENTRADAS = { general = {}, figura = {}, tabla = {} }

local function indice(titulo, instr, clave)
  local campo_ini = '<w:r><w:fldChar w:fldCharType="begin" w:dirty="true"/></w:r>' ..
    '<w:r><w:instrText xml:space="preserve"> ' .. instr .. ' </w:instrText></w:r>' ..
    '<w:r><w:fldChar w:fldCharType="separate"/></w:r>'
  local campo_fin = '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
  local filas = {}
  for _, e in ipairs(ENTRADAS[clave]) do
    local pag = PAGINAS[e.texto]
    if pag then
      local estilo = clave == "general" and ("TOC" .. e.nivel) or "TableofFigures"
      table.insert(filas, { estilo = estilo, texto = e.texto, pag = tostring(math.floor(pag)) })
    end
  end
  local xml
  if #filas == 0 then
    xml = "<w:p>" .. campo_ini .. '<w:r><w:t>Para generar el índice: clic derecho aquí y «Actualizar campos».</w:t></w:r>' .. campo_fin .. "</w:p>"
  else
    local partes = {}
    for k, f in ipairs(filas) do
      partes[#partes + 1] = '<w:p><w:pPr><w:pStyle w:val="' .. f.estilo .. '"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="9060"/></w:tabs></w:pPr>' ..
        (k == 1 and campo_ini or "") ..
        '<w:r><w:t xml:space="preserve">' .. esc(f.texto) .. '</w:t></w:r><w:r><w:tab/></w:r><w:r><w:t>' .. f.pag .. '</w:t></w:r>' ..
        (k == #filas and campo_fin or "") .. "</w:p>"
    end
    xml = table.concat(partes)
  end
  return { div("Titulo indice", { pandoc.Para({ pandoc.Str(titulo) }) }), pandoc.RawBlock("openxml", xml) }
end

local function registrar(doc)
  for _, b in ipairs(doc.blocks) do
    if b.t == "Header" and b.level <= 3 then
      table.insert(ENTRADAS.general, { nivel = b.level, texto = pandoc.utils.stringify(b) })
    elseif b.t == "Para" and #b.content >= 1 and b.content[1].t == "Strong" then
      local t = pandoc.utils.stringify(b)
      if t:match("^Figura %d+%. ") then table.insert(ENTRADAS.figura, { texto = t }) end
      if t:match("^Tabla %d+%. ") then table.insert(ENTRADAS.tabla, { texto = t }) end
    end
  end
  local ruta = os.getenv("INDICE_ENTRADAS")
  if ruta then
    local f = io.open(ruta, "w"); f:write(pandoc.json.encode(ENTRADAS)); f:close()
  end
end

function Pandoc(doc)
  registrar(doc)
  local out = pandoc.List()
  local en_portada, en_refs = false, false
  for _, b in ipairs(doc.blocks) do
    local marca = b.t == "RawBlock" and b.format == "html" and b.text:match("<!%-%-%s*([%w%-]+)%s*%-%->")
    if marca == "portada-inicio" then
      en_portada = true
    elseif marca == "portada-fin" then
      en_portada = false
    elseif marca and INDICES[marca] then
      out:extend(indice(table.unpack(INDICES[marca])))
    elseif en_portada then
      out:insert(div("Portada", { b }))
    else
      if b.t == "Header" and b.level == 1 then
        en_refs = pandoc.utils.stringify(b):match("REFERENCIAS") ~= nil
        out:insert(b)
      elseif b.t == "Para" then
        local l = leyenda(b)
        if l then out:insert(l)
        elseif en_refs then out:insert(div("Referencia", { b }))
        else out:insert(b) end
      else
        out:insert(b)
      end
    end
  end
  doc.blocks = out
  return doc
end
