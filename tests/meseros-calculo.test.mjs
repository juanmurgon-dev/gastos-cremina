import test from "node:test";
import assert from "node:assert/strict";
import {
  alertasTicket, estaExcluido, motivoVacio, normNombre, ranking,
} from "../js/meseros-calculo.js";

test("el mismo nombre con acento, espacios o mayúsculas es la misma persona", () => {
  assert.equal(normNombre("  Alicia   Giselle "), normNombre("alicia giselle"));
  assert.equal(estaExcluido("ALICIA GISELLE", ["Alicia Giselle"]), true);
  assert.equal(estaExcluido("Ana Ruiz", ["Alicia Giselle"]), false);
  assert.equal(estaExcluido("  ", ["Alicia Giselle"]), true);
});

test("el ranking suma el día, saca el ticket y deja fuera a gerencia", () => {
  const actual = [
    { fecha: "2026-12-14", mesero: "Ana Ruiz", ordenes: 10, venta: 5000 },
    { fecha: "2026-12-15", mesero: "Ana Ruiz", ordenes: 10, venta: 5000 },
    { fecha: "2026-12-14", mesero: "Luis Mora", ordenes: 20, venta: 4000 },
    { fecha: "2026-12-14", mesero: "Alicia Giselle", ordenes: 8, venta: 20000 },
  ];
  const previo = [
    { fecha: "2026-12-07", mesero: "Ana Ruiz", ordenes: 16, venta: 8000 },
    { fecha: "2026-12-07", mesero: "Luis Mora", ordenes: 20, venta: 8000 },
  ];
  const filas = ranking({ actual, previo, excluidos: ["Alicia Giselle"] });
  assert.deepEqual(filas.map((f) => f.nombre), ["Ana Ruiz", "Luis Mora"]);
  assert.equal(filas[0].ordenes, 20);
  assert.equal(filas[0].venta, 10000);
  assert.equal(filas[0].ticket, 500);
  assert.equal(filas[0].tendencia, 0.25);
  assert.ok(filas[1].tendencia < 0);
});

test("alerta solo si el ticket va muy debajo del equipo y hay órdenes de sobra", () => {
  const filas = [
    { nombre: "Ana", ordenes: 40, venta: 20000, ticket: 500 },
    { nombre: "Luis", ordenes: 40, venta: 8000, ticket: 200 },
    { nombre: "Mar", ordenes: 4, venta: 400, ticket: 100 },
  ];
  const alertas = alertasTicket(filas);
  assert.equal(alertas.length, 1);
  assert.equal(alertas[0].nombre, "Luis");
  assert.ok(alertas[0].brecha > 0.2);
});

test("sin meseros después de excluir, el vacío dice que cobró gerencia", () => {
  assert.equal(motivoVacio({ filas: [], excluidos: [] }), "sin-datos");
  assert.equal(motivoVacio({
    filas: [{ mesero: "Alicia Giselle", ordenes: 5, venta: 1000 }],
    excluidos: ["Alicia Giselle"],
  }), "solo-excluidos");
  assert.equal(motivoVacio({
    filas: [{ mesero: "Ana Ruiz", ordenes: 3, venta: 900 }],
    excluidos: ["Alicia Giselle"],
  }), null);
});
