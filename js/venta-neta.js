// Venta sin IVA. Si el corte ya trae venta_neta (Parrot), esa manda.
// Si no está guardada, se estima como venta con IVA ÷ 1.16. Un 0 guardado
// sí cuenta: no se vuelve a dividir.
export const TASA_IVA = 0.16;

function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (v == null || v === "") return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return isFinite(n) ? n : 0;
}

export function ventaNetaDe(corte) {
  if (!corte) return 0;
  if (corte.venta_neta != null && corte.venta_neta !== "") return num(corte.venta_neta);
  return num(corte.ventas_total) / (1 + TASA_IVA);
}

export function tieneVentaNetaGuardada(corte) {
  return !!(corte && corte.venta_neta != null && corte.venta_neta !== "");
}
