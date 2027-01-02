import test from "node:test";
import assert from "node:assert/strict";
import { puedeVerGastosFijos } from "../js/permisos-gastos.js";
import { gastosFijosEfectivos } from "../js/gastos-fijos-calculo.js";

const sesion = (miRol) => ({ rolCargado: true, multiTenant: true, miRol });

test("owner y admin sí ven Gastos Fijos", () => {
  assert.equal(puedeVerGastosFijos(sesion("owner")), true);
  assert.equal(puedeVerGastosFijos(sesion("admin")), true);
});

test("chef y gerente no ven Gastos Fijos", () => {
  assert.equal(puedeVerGastosFijos(sesion("chef")), false);
  assert.equal(puedeVerGastosFijos(sesion("gerente")), false);
});

test("compras, staff, barista y ayudante tampoco ven Gastos Fijos", () => {
  for (const rol of ["compras", "staff", "barista", "ayudante"]) {
    assert.equal(puedeVerGastosFijos(sesion(rol)), false);
  }
});

test("sin rol cargado no se enseña Gastos Fijos", () => {
  assert.equal(puedeVerGastosFijos({ rolCargado: false, multiTenant: true, miRol: "owner" }), false);
});

test("si el rol no puede ver Gastos Fijos, la lista sale vacía y no filtra conceptos", () => {
  const lista = gastosFijosEfectivos({
    gastosFijos: [
      { id: "renta", concepto: "Renta", monto_mensual: 20000, activo: true },
      { id: "luz", concepto: "Luz", monto_mensual: 3500, activo: true },
      { id: "gloria", concepto: "Lic. Gloria", monto_mensual: 4000, activo: true },
    ],
    periodos: [],
    lineas: [],
    empleados: [],
    fecha: new Date(2027, 0, 2),
    puedeVerNomina: false,
    puedeVerGastosFijos: false,
  });
  assert.deepEqual(lista, []);
});
