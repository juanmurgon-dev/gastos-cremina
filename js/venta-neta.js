// Venta sin IVA = venta con IVA ÷ (1 + tasa).
//
// La tasa es del restaurante (config.tasaIva). Si no está, es 0.08:
// en la frontera el IVA es 8% parejo. No se lee el IVA por producto
// ni la venta_neta que guarda Parrot; esas columnas quedan como dato
// crudo. 0.08 y 8 significan lo mismo.

export const TASA_IVA_DEFAULT = 0.08;

function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (v == null || v === "") return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return isFinite(n) ? n : 0;
}

export function tasaIvaDe(config) {
  const raw = config && config.tasaIva;
  if (raw == null || raw === "") return TASA_IVA_DEFAULT;
  const n = num(raw);
  if (!(n > 0) || n >= 100) return TASA_IVA_DEFAULT;
  return n >= 1 ? n / 100 : n;
}

// Solo usa el importe con IVA. venta_neta e impuestos no entran.
export function ventaNetaDe(corte, tasa) {
  if (!corte) return 0;
  const bruta = num(corte.ventas_total != null ? corte.ventas_total : corte.venta);
  const t = tasa == null ? TASA_IVA_DEFAULT : tasa;
  return bruta / (1 + t);
}
