// Cuentas que puede llevar una línea de ticket. Los nombres coinciden con
// el plan que siembra la migración del MVP. "por revisar" es el default
// de una línea nueva leída por OCR: no es costo de venta hasta que alguien
// la clasifique. Las líneas viejas se quedan sin cuenta.
export const CUENTA_POR_REVISAR = "por revisar";

export const CUENTAS_LINEA = [
  CUENTA_POR_REVISAR,
  "Costo de alimentos",
  "Costo de bebidas",
  "Empaques y desechables",
  "Limpieza y artículos de operación",
  "Servicios (luz, agua, gas, internet)",
  "Mantenimiento y reparaciones",
  "Comisiones bancarias y de terminal",
  "Comisiones de apps de delivery",
  "Marketing y publicidad",
  "Renta",
  "Software y suscripciones",
  "Estacionamiento",
  "Varios",
];
