import test from "node:test";
import assert from "node:assert/strict";
import { textoFecha } from "../js/fecha-local.js";

test("la fecha se lee en español: 14 dic 2026", () => {
  assert.equal(textoFecha({ type: "date", value: "2026-12-14" }), "14 dic 2026");
  assert.equal(textoFecha({ type: "date", value: "" }), "Elegir fecha");
  assert.equal(textoFecha({ type: "month", value: "2026-12" }), "dic 2026");
  assert.equal(textoFecha({ type: "time", value: "12:26" }), "12:26");
});
