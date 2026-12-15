import test from "node:test";
import assert from "node:assert/strict";
import { alzasProveedor, buscarDuplicado, claveNombre, sugerenciasDeCompras } from "../js/captura-ayuda.js";
import * as plan from "../js/plan.js";

const tickets = [
  { id: "a", fecha: "2026-08-01", proveedor: "El Florido", lineas: [
    { descripcion: "Hielo King Ice", unidad: "pz", precio_unitario: 20, monto: 20, cantidad: 1, area: "barra", tipo: "costo de venta" },
  ]},
  { id: "b", fecha: "2026-09-01", proveedor: "El Florido", lineas: [
    { descripcion: "hielo king ice", unidad: "Pz", precio_unitario: 28.9, monto: 28.9, cantidad: 1, area: "barra", tipo: "costo de venta" },
    { descripcion: "IVA 16%", unidad: "", precio_unitario: 4, monto: 4 },
  ]},
  { id: "c", fecha: "2026-09-02", proveedor: "La Sinaloa", lineas: [
    { descripcion: "Tortilla maíz", unidad: "pz", precio_unitario: 30, monto: 60, cantidad: 2 },
  ]},
];

test("las sugerencias juntan el mismo nombre sin importar mayúsculas", () => {
  const s = sugerenciasDeCompras(tickets, (t) => t.proveedor === "El Florido");
  assert.equal(s.length, 1);
  assert.equal(s[0].nombre, "hielo king ice");
  assert.equal(s[0].unidad, "Pz");
  assert.equal(s[0].precio, 28.9);
  assert.equal(s[0].area, "barra");
  assert.equal(claveNombre("Hielo  King"), claveNombre("hielo king"));
});

test("avisa desde 8% contra la compra anterior del mismo proveedor", () => {
  const previos = tickets.filter((t) => t.proveedor === "El Florido");
  const sube = alzasProveedor(
    [{ descripcion: "HIELO KING ICE", unidad: "pz", precio_unitario: 31.3 }],
    previos,
  );
  assert.equal(sube.length, 1);
  assert.equal(sube[0].antes, 28.9);
  assert.ok(sube[0].pct >= 0.08);

  const justo = alzasProveedor(
    [{ descripcion: "hielo king ice", unidad: "pz", precio_unitario: 28.9 * 1.08 }],
    previos,
  );
  assert.equal(justo.length, 1);

  const poco = alzasProveedor(
    [{ descripcion: "hielo king ice", unidad: "pz", precio_unitario: 30 }],
    previos,
  );
  assert.equal(poco.length, 0);

  const otraUnidad = alzasProveedor(
    [{ descripcion: "hielo king ice", unidad: "kg", precio_unitario: 80 }],
    previos,
  );
  assert.equal(otraUnidad.length, 0);

  const soloMonto = alzasProveedor(
    [{ descripcion: "hielo king ice", monto: 90 }],
    previos,
  );
  assert.equal(soloMonto.length, 0);
});

test("el mismo proveedor, fecha y total ya existe; otro total no", () => {
  const candidatos = [
    { id: "1", claveProv: "florido", fecha: "2026-12-06", total: 46.9 },
    { id: "2", claveProv: "sinaloa", fecha: "2026-12-06", total: 46.9 },
  ];
  const dup = buscarDuplicado(candidatos, { claveProv: "florido", fecha: "2026-12-06", total: 46.9 });
  assert.equal(dup.id, "1");
  assert.equal(buscarDuplicado(candidatos, { claveProv: "florido", fecha: "2026-12-06", total: 46.9, excluirIds: ["1"] }), null);
  assert.equal(buscarDuplicado(candidatos, { claveProv: "florido", fecha: "2026-12-06", total: 10 }), null);
  assert.equal(buscarDuplicado(candidatos, { claveProv: "florido", fecha: "2026-12-06", total: 0 }), null);
});

test("Para actuar se prende con extras y no para todo Pro", () => {
  plan.definir("pro", ["inventario", "n.conteo", "c.actuar"], []);
  assert.equal(plan.ve("c.actuar"), true);
  assert.equal(plan.ve("c.vistazo"), false);
  assert.equal(plan.ve("c.utilidad"), true);
  plan.definir("pro", ["inventario"], []);
  assert.equal(plan.ve("c.actuar"), false);
  plan.definir("pro", ["c.actuar"], ["c.actuar"]);
  assert.equal(plan.ve("c.actuar"), false);
  // Lo que no es para decidir se apaga por restaurante y se vuelve a prender
  // con extras. v.semana no viene en Pro: solo el restaurante que lo pida.
  plan.definir("pro", ["v.semana"], ["v.meseros", "c.comensales", "c.rentabilidad", "inventario"]);
  assert.equal(plan.ve("v.semana"), true);
  assert.equal(plan.ve("v.meseros"), false);
  assert.equal(plan.ve("c.comensales"), false);
  assert.equal(plan.ve("c.rentabilidad"), false);
  assert.equal(plan.ve("inventario"), false);
  plan.definir("pro", [], []);
  assert.equal(plan.ve("v.semana"), false);
  assert.equal(plan.ve("v.meseros"), false);
  plan.definir("pro", ["v.meseros", "c.comensales"], []);
  assert.equal(plan.ve("v.meseros"), true);
  assert.equal(plan.ve("c.comensales"), true);
  plan.definir(null, [], []);
});
