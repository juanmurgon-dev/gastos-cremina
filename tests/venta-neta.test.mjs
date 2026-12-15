import test from "node:test";
import assert from "node:assert/strict";
import { ventaNetaDe, tieneVentaNetaGuardada } from "../js/venta-neta.js";

test("sin venta neta guardada se usa venta con IVA entre 1.16", () => {
  const n = ventaNetaDe({ ventas_total: 116 });
  assert.ok(Math.abs(n - 100) < 0.001);
  assert.equal(tieneVentaNetaGuardada({ ventas_total: 116 }), false);
});

test("la venta neta guardada manda, aunque sea cero", () => {
  assert.equal(ventaNetaDe({ ventas_total: 116, venta_neta: 90 }), 90);
  assert.equal(ventaNetaDe({ ventas_total: 116, venta_neta: 0 }), 0);
  assert.equal(tieneVentaNetaGuardada({ venta_neta: 0 }), true);
});
