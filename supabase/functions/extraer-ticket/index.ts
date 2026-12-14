// Edge Function: extraer-ticket
// Recibe la foto (o el texto) de un ticket, se lo manda a Claude y
// devuelve el JSON. La llave de Claude vive aquí, nunca en el celular.
//
// Solo entra una sesión de alguien del restaurante, y cada llamada
// descuenta del tope diario (consumir_uso_ia). Desplegar con la CLI
// para que entre también ../_shared/exigir_uso.ts, y con Verify JWT
// encendido. Orden: ver el cuerpo del pull request.
import { cors, exigirUso, HttpError, responder } from "../_shared/exigir_uso.ts";

const MODEL = "claude-sonnet-5"; // para abaratar: "claude-haiku-4-5-20251001"

function promptExtraccion(intro: string): string {
  return "Eres un asistente de contabilidad de un restaurante. " + intro + " " +
    "Puede haber UNO O VARIOS tickets. Extrae los datos y responde SOLO con un JSON válido, " +
    "sin texto extra, con esta forma:\n" +
    "{\n" +
    '  "tickets": [\n' +
    "    {\n" +
    '      "proveedor": "nombre del comercio (o \\"\\" si no se menciona)",\n' +
    '      "fecha": "AAAA-MM-DD (la FECHA DE COMPRA del ticket, NO la fecha de hoy)",\n' +
    '      "lineas": [\n' +
    '        {"area":"...", "descripcion":"...", "cantidad":0, "unidad":"kg|pz|L|caja|...", ' +
    '"precio_unitario":0, "monto":0, "tipo":"...", "notas":""}\n' +
    "      ],\n" +
    '      "total": 0,\n' +
    '      "aviso": "vacío, o una nota si algún dato es dudoso o falta"\n' +
    "    }\n" +
    "  ]\n" +
    "}\n\n" +
    "Reglas:\n" +
    "- Si hay VARIOS tickets (p. ej. dos recibos de proveedores o fechas distintas en la misma foto), " +
    'incluye UNO por cada ticket dentro de "tickets". Si solo hay uno, "tickets" tendrá un solo elemento.\n' +
    '- "fecha": usa SIEMPRE la fecha de compra de ESE ticket. Si no aparece, deja "fecha":"" y avísalo en "aviso".\n' +
    '- Una fila por artículo. "descripcion" = el artículo; "monto" = importe total de esa línea.\n' +
    '- "cantidad" = unidades o peso comprado; "unidad" = kg, pz, L, caja, etc.; ' +
    '"precio_unitario" = precio por unidad. Debe cumplirse cantidad × precio_unitario ≈ monto.\n' +
    '- Si el ticket no muestra cantidad o precio unitario, usa "cantidad":1 y "precio_unitario" igual al "monto".\n' +
    '- "area" debe ser UNA de: cocina, barra, piso, limpieza, otro.\n' +
    "  · cocina = alimentos/ingredientes · barra = bebidas · piso = servicio de sala (servilletas, desechables de mesa)\n" +
    "  · limpieza = productos de limpieza · otro = IVA, descuentos, donativos, gastos generales.\n" +
    '- "tipo" debe ser UNA de: "costo de venta" (lo que entra al platillo o bebida que se vende) ' +
    'u "operativo" (limpieza, sala, impuestos, gastos generales).\n' +
    '- Si hay IVA aparte, añade una línea: area "otro", descripcion "IVA 16%" (o 8%), tipo "operativo".\n' +
    "- Números con punto decimal, sin símbolo de moneda ni separador de miles.\n" +
    '- Si un monto no está claro, pon tu mejor estimación y explícalo en "aviso".\n' +
    '- Si el mensaje NO describe ninguna compra o gasto, devuelve "tickets": [].';
}

async function llamarClaude(content: unknown[], apiKey: string) {
  const payload = { model: MODEL, max_tokens: 6000, messages: [{ role: "user", content }] };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify(payload),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error("Claude respondió " + res.status + ": " + raw.slice(0, 300));

  const data = JSON.parse(raw);
  let texto = "";
  for (const b of data.content || []) {
    if (b.type === "text" && b.text) { texto = b.text; break; }
  }
  if (!texto) throw new Error("Claude no devolvió texto (stop_reason=" + data.stop_reason + ").");
  texto = texto.replace(/```json/gi, "").replace(/```/g, "").trim();
  return JSON.parse(texto);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });

  try {
    const body = await req.json().catch(() => null);
    const imagenBase64 = body && body.imagenBase64;
    const mediaType = body && body.mediaType;
    const texto = body && body.texto;
    if (!imagenBase64 && !(texto && String(texto).trim())) {
      throw new Error("Manda una foto o un texto del ticket.");
    }

    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) throw new Error("Falta el secreto ANTHROPIC_API_KEY.");

    // Sesión inválida o cupo agotado: no se llama a Claude.
    // Un cuerpo vacío sale antes, así que tampoco descuenta el día.
    await exigirUso(req);

    let content: unknown[];
    if (imagenBase64) {
      content = [
        { type: "image", source: { type: "base64", media_type: mediaType || "image/jpeg", data: imagenBase64 } },
        { type: "text", text: promptExtraccion("Te doy la FOTO de uno o varios tickets de compra (mexicanos, en pesos MXN).") },
      ];
    } else if (texto && String(texto).trim()) {
      const intro = "Te doy el TEXTO de un gasto que el empleado escribió a mano (mexicano, en pesos MXN). " +
        "El mensaje del empleado es:\n\"\"\"\n" + texto + "\n\"\"\"";
      content = [{ type: "text", text: promptExtraccion(intro) }];
    } else {
      throw new Error("Manda una foto o un texto del ticket.");
    }

    const resultado = await llamarClaude(content, apiKey);
    return responder(resultado);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    const message = e instanceof Error ? e.message : String(e);
    return responder({ error: message }, status);
  }
});
