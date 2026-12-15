import test from "node:test";
import assert from "node:assert/strict";
import { tasaIvaDe, ventaNetaDe } from "../js/venta-neta.js";

test("la venta sin IVA es siempre la venta con IVA entre 1 más la tasa", () => {
  assert.equal(tasaIvaDe({}), 0.08);
  assert.equal(tasaIvaDe({ tasaIva: 8 }), 0.08);
  assert.equal(tasaIvaDe({ tasaIva: 0.08 }), 0.08);
  const n = ventaNetaDe({ ventas_total: 108, venta_neta: 90, impuestos: 16 }, 0.08);
  assert.ok(Math.abs(n - 100) < 0.001);
  assert.equal(ventaNetaDe({ ventas_total: 0 }, 0.08), 0);
});
