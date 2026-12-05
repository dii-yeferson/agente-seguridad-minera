// Única función de servidor: reenvía la conversación al endpoint de NVIDIA (compatible con OpenAI)
// e inyecta la API key, que nunca llega al navegador.
// El modelo razona antes de responder: una llamada puede tardar cerca de un minuto.
export const maxDuration = 300;

const ENDPOINT = "https://integrate.api.nvidia.com/v1/chat/completions";
const MODELO = process.env.NVIDIA_MODEL?.trim() || "mistralai/mistral-large-4-1t-a52b";
const MAX_CUERPO = 400_000;

export async function POST(req: Request) {
  const key = process.env.NVIDIA_API_KEY;
  if (!key) return Response.json({ error: "NVIDIA_API_KEY no está configurada en el servidor." }, { status: 500 });

  const texto = await req.text();
  if (texto.length > MAX_CUERPO) return Response.json({ error: "Conversación demasiado larga." }, { status: 413 });

  let cuerpo: { messages?: unknown; tools?: unknown };
  try {
    cuerpo = JSON.parse(texto);
  } catch {
    return Response.json({ error: "Cuerpo JSON inválido." }, { status: 400 });
  }
  if (!Array.isArray(cuerpo.messages) || cuerpo.messages.length === 0) {
    return Response.json({ error: "Faltan los mensajes." }, { status: 400 });
  }

  try {
    const r = await fetch(ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        model: MODELO,
        messages: cuerpo.messages,
        tools: Array.isArray(cuerpo.tools) ? cuerpo.tools : undefined,
        tool_choice: Array.isArray(cuerpo.tools) ? "auto" : undefined,
        temperature: 0.2,
        max_tokens: 4096,
        stream: false,
      }),
      signal: AbortSignal.timeout(290_000),
    });
    if (!r.ok) {
      const detalle = (await r.text()).slice(0, 300);
      return Response.json({ error: `NVIDIA respondió ${r.status} (modelo ${MODELO}): ${detalle}` }, { status: 502 });
    }
    const datos = await r.json();
    return Response.json({ model: datos.model ?? MODELO, choices: datos.choices, usage: datos.usage });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return Response.json({ error: `No se pudo contactar al LLM: ${msg}` }, { status: 504 });
  }
}
