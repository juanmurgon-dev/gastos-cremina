// Edge Function: extraer-reporte
// Lee un PDF de Parrot con Claude. Misma puerta que extraer-ticket:
// sesión de un miembro del restaurante y tope diario. Desplegar con
// la CLI (entra ../_shared) y con Verify JWT encendido.
import { cors, exigirUso, HttpError, responder } from "../_shared/exigir_uso.ts";

const MODEL = "claude-haiku-4-5-20251001";

const PROMPT = `Eres un asistente que lee reportes del POS "Parrot" de un restaurante mexicano (en pesos MXN).
Te doy un PDF. Identifica qué tipo de reporte es y responde SOLO con un JSON válido, sin texto extra.

Formas posibles:

1) CORTE DE CAJA (dice "Corte de caja #N", con efectivo, tarjetas, diferencia):
{"tipo":"corte","corte":N,"fecha":"AAAA-MM-DD","ventas_total":0,"efectivo":0,"tarjeta":0,"transferencia":0,"diferencia":0,"persona":"nombre del cierre"}

2) VENTA POR PRODUCTO / REPORTE DE ARTÍCULOS (tabla de artículos con cantidad y venta):
{"tipo":"productos","periodo":"etiqueta corta ej. 6-12 jul","desde":"AAAA-MM-DD","hasta":"AAAA-MM-DD","comensales":0,"mesas":0,"venta_total":0,"items":[{"producto":"","categoria":"","cantidad":0,"venta":0}]}

3) VENTA POR PRODUCTO Y VARIANTE (reporte con secciones por producto, cada uno con su tabla Variante/Unid/Venta, tablas "Sin variante", y tablas "<producto> — sabores vendidos"):
{"tipo":"variantes","periodo":"","desde":"AAAA-MM-DD","hasta":"AAAA-MM-DD","comensales":0,"mesas":0,"venta_total":0,"items":[{"producto":"","grupo":"","opcion":"","unidades":0,"venta":0}]}

Cómo leer el reporte de variantes (MUY IMPORTANTE, sigue exactamente estas reglas):
- Tablas de variante por producto: cada sección tiene un TÍTULO (el producto, ej. "Chilaquiles", "Sandwich", "Chai") y un subtítulo con el grupo (ej. "Tipo de Chilaquiles", "Tipo de Chai"), y una tabla con columnas Variante/Unid/Venta. Devuelve UNA fila por variante: "producto"=el título de la sección, "grupo"=el subtítulo del grupo, "opcion"=el valor de la columna Variante, con sus "unidades" y "venta".
- Tablas tituladas "Sin variante": cada RENGLÓN es un producto DISTINTO sin modificador (ej. Latte, Americano, Agua, Alfredo Cordon Blue). Devuelve cada renglón como: "producto"=nombre del renglón, "grupo"="Sin variante", "opcion"=el MISMO nombre del renglón, con sus "unidades" y "venta".
- Tablas "<producto> — sabores vendidos" (ej. "Latte — sabores vendidos"): desglosan un producto por SABOR y traen columnas Sabor/Unidades (SIN venta). Devuelve UNA fila por sabor: "producto"=el producto (ej. "Latte"), "grupo"="Sabor", "opcion"=el sabor (Vainilla, Natural, Mazapán, Tiramisú, Moka, Cremina, Caramelo, etc.), "unidades"=las unidades del sabor, "venta"=0. (La app reparte la venta después.) IGUAL emite también el renglón "Sin variante" de ese producto — NO lo borres.
- IGNORA por completo las secciones "Extras y modificadores con cargo" y "Preferencias sin cargo" (Leche, Temperatura, Término del huevo, Shot, Proteína, etc.): son modificadores globales, NO variantes de un platillo. No las incluyas.
- IGNORA la tabla "Cobertura por categoría" del inicio (es solo un resumen).

4) Si no reconoces el reporte: {"tipo":"desconocido"}

ENCABEZADO — MUY IMPORTANTE (para tipo "productos" y "variantes"):
En la parte de ARRIBA del reporte casi siempre hay números grandes con etiquetas: "Venta bruta", "Descuentos", "Venta total", "Comensales", "Mesas atendidas" (ejemplo: "$21,339 Venta total   80 Comensales   23 Mesas atendidas").
SIEMPRE extrae esos tres y ponlos en el JSON de nivel superior:
- "venta_total" = el número de "Venta total".
- "comensales" = el ENTERO junto a "Comensales" (en el ejemplo, 80).
- "mesas" = el ENTERO junto a "Mesas atendidas" (en el ejemplo, 23).
Si esas etiquetas aparecen en el reporte, NUNCA las dejes en 0. Solo pon 0 si de verdad no vienen en el reporte.

Reglas:
- Fechas SIEMPRE en formato AAAA-MM-DD. Usa la fecha/rango que aparece en el reporte ("Corte diario 26 jul 2026" → desde=hasta=2026-07-26).
- "tarjeta" = suma de Visa + Mastercard + American Express.
- Números con punto decimal, sin símbolo de moneda ni separador de miles.
- Extrae TODAS las filas de TODAS las tablas de producto, no solo las primeras.`;

async function llamarClaude(pdfBase64: string, apiKey: string) {
  const payload = {
    model: MODEL,
    max_tokens: 8000,
    messages: [{
      role: "user",
      content: [
        { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdfBase64 } },
        { type: "text", text: PROMPT },
      ],
    }],
  };
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(payload),
  });
  const raw = await res.text();
  if (!res.ok) throw new Error("Claude respondió " + res.status + ": " + raw.slice(0, 300));
  const data = JSON.parse(raw);
  let texto = "";
  for (const b of data.content || []) if (b.type === "text" && b.text) { texto = b.text; break; }
  if (!texto) throw new Error("Claude no devolvió texto (stop_reason=" + data.stop_reason + ").");
  texto = texto.replace(/```json/gi, "").replace(/```/g, "").trim();
  return JSON.parse(texto);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const body = await req.json().catch(() => null);
    const pdfBase64 = body && body.pdfBase64;
    if (!pdfBase64) throw new Error("Manda el PDF (pdfBase64).");
    const apiKey = Deno.env.get("ANTHROPIC_API_KEY");
    if (!apiKey) throw new Error("Falta el secreto ANTHROPIC_API_KEY.");
    await exigirUso(req);
    const resultado = await llamarClaude(pdfBase64, apiKey);
    return responder(resultado);
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 400;
    const message = e instanceof Error ? e.message : String(e);
    return responder({ error: message }, status);
  }
});
