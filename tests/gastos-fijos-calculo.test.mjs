import test from "node:test";
import assert from "node:assert/strict";
import { gastosFijosEfectivos, totalGastosFijosMes } from "../js/gastos-fijos-calculo.js";
import {
  esConceptoHorasExtras,
  esConceptoNomina,
  gastoHorasExtras,
  gastoNominaBase,
  nominaDesgloseEnMes,
  totalesSemana,
} from "../js/nomina-calculo.js";

const fijos = [
  { id: "renta", concepto: "Renta", monto_mensual: 20000, activo: true },
  { id: "luz", concepto: "Luz", monto_mensual: 3500, activo: true },
  { id: "viejo", concepto: "Internet", monto_mensual: 800, activo: false },
  { id: "nom", concepto: "Nómina", monto_mensual: 99999, activo: true },
  { id: "gloria", concepto: "Lic. Gloria", monto_mensual: 4000, activo: true },
];

function semana(id, inicio, fin, base, extras) {
  return {
    periodo: { id, periodo_inicio: inicio, periodo_fin: fin, estado: "pagado" },
    linea: {
      periodo_id: id,
      tipo: "normal",
      sueldo_bruto: base,
      bonos: 0,
      imss_patronal: 0,
      isn_estatal: 0,
      prestaciones: extras,
      horas: extras ? 4 : 0,
    },
  };
}

function pack(semanas) {
  return {
    periodos: semanas.map((s) => s.periodo),
    lineas: semanas.map((s) => s.linea),
  };
}

test("Lic. Gloria no cuenta como nómina; horas extras sí se reconocen aparte", () => {
  assert.equal(esConceptoNomina("Lic. Gloria"), false);
  assert.equal(esConceptoNomina("Nómina"), true);
  assert.equal(esConceptoNomina("Horas extras"), false);
  assert.equal(esConceptoHorasExtras("Horas extras"), true);
});

test("la nómina base y las horas extras no se mezclan ni duplican el total", () => {
  const linea = { tipo: "normal", sueldo_bruto: 7000, bonos: 0, imss_patronal: 200, isn_estatal: 50, horas: 4, prestaciones: 800, propinas_pagadas: 300 };
  assert.equal(gastoNominaBase(linea), 7250);
  assert.equal(gastoHorasExtras(linea), 800);
  const tot = totalesSemana([linea]);
  assert.equal(tot.sueldos, 7000);
  assert.equal(tot.pagoHorasExtra, 800);
  assert.equal(tot.horasExtra, 4);
  assert.equal(tot.labor, 8050);
  assert.equal(tot.propinasMxn, 300);
});

test("Gastos Fijos lee las mismas columnas de horas extras que el PDF", () => {
  const capturada = { tipo: "normal", sueldo_bruto: 3000, bonos: 0, horas_extra: 3, pago_horas_extra: 450 };
  const guardada = { tipo: "normal", sueldo_bruto: 3000, bonos: 0, horas: 3, prestaciones: 450 };
  assert.equal(gastoHorasExtras(capturada), 450);
  assert.equal(gastoHorasExtras(guardada), 450);
  assert.equal(gastoNominaBase(guardada), 3000);
});

test("un mes completo usa lo capturado y no el respaldo de gastos fijos", () => {
  const semanas = [
    semana("a", "2026-03-01", "2026-03-07", 7000, 700),
    semana("b", "2026-03-08", "2026-03-14", 7000, 700),
    semana("c", "2026-03-15", "2026-03-21", 7000, 0),
    semana("d", "2026-03-22", "2026-03-28", 7000, 0),
    semana("e", "2026-03-29", "2026-04-04", 7000, 0),
  ];
  const { periodos, lineas } = pack(semanas);
  const opts = { gastosFijos: fijos, periodos, lineas, empleados: [], fecha: new Date(2026, 2, 15), puedeVerNomina: true };
  const lista = gastosFijosEfectivos(opts);
  const nom = lista.find((g) => g.tipo === "nomina");
  const ext = lista.find((g) => g.tipo === "horas_extras");
  const esperadoNom = 7000 * 4 + 7000 * (3 / 7);
  const esperadoExt = 700 + 700;
  assert.equal(nom.origen, "capturado");
  assert.equal(Math.round(nom.monto_mensual), Math.round(esperadoNom));
  assert.equal(Math.round(ext.monto_mensual), esperadoExt);
  assert.equal(lista.some((g) => g.concepto === "Internet"), false);
  assert.equal(lista.some((g) => g.concepto === "Lic. Gloria"), true);
  assert.notEqual(nom.monto_mensual, 99999);
  const total = totalGastosFijosMes(opts);
  assert.equal(Math.round(total), Math.round(20000 + 3500 + 4000 + esperadoNom + esperadoExt));
});

test("una semana que cruza dos meses se parte por días", () => {
  const { periodos, lineas } = pack([semana("x", "2026-12-28", "2027-01-03", 7000, 1400)]);
  const dic = nominaDesgloseEnMes(periodos, lineas, 2026, 11);
  const ene = nominaDesgloseEnMes(periodos, lineas, 2027, 0);
  assert.equal(dic.hubo, true);
  assert.equal(ene.hubo, true);
  assert.equal(Math.round(dic.base), Math.round(7000 * 4 / 7));
  assert.equal(Math.round(ene.base), Math.round(7000 * 3 / 7));
  assert.equal(Math.round(dic.extras), Math.round(1400 * 4 / 7));
  assert.equal(Math.round(ene.extras), Math.round(1400 * 3 / 7));
  assert.equal(Math.round(dic.total + ene.total), 8400);
});

test("un mes nuevo sin semanas proyecta con la última nómina, no con el respaldo", () => {
  const { periodos, lineas } = pack([semana("dic", "2026-12-21", "2026-12-27", 8400, 350)]);
  const opts = {
    gastosFijos: fijos,
    periodos,
    lineas,
    empleados: [{ nombre: "Ana", sueldo_semanal_base: 1000, activo: true }],
    fecha: new Date(2027, 0, 2),
    puedeVerNomina: true,
  };
  const lista = gastosFijosEfectivos(opts);
  const nom = lista.find((g) => g.tipo === "nomina");
  const ext = lista.find((g) => g.tipo === "horas_extras");
  assert.equal(nom.origen, "proyectado");
  assert.equal(Math.round(nom.monto_mensual), Math.round(8400 * 31 / 7));
  assert.equal(Math.round(ext.monto_mensual), Math.round(350 * 31 / 7));
  assert.notEqual(Math.round(nom.monto_mensual), 99999);
});

test("si nunca hubo semanas, proyecta con sueldos base activos", () => {
  const opts = {
    gastosFijos: fijos,
    periodos: [],
    lineas: [],
    empleados: [
      { nombre: "Ana", sueldo_semanal_base: 3500, activo: true },
      { nombre: "Luis", sueldo_semanal_base: 3500, activo: true },
      { nombre: "Baja", sueldo_semanal_base: 9000, activo: false },
    ],
    fecha: new Date(2027, 0, 2),
    puedeVerNomina: true,
  };
  const nom = gastosFijosEfectivos(opts).find((g) => g.tipo === "nomina");
  const ext = gastosFijosEfectivos(opts).find((g) => g.tipo === "horas_extras");
  assert.equal(nom.origen, "proyectado");
  assert.equal(Math.round(nom.monto_mensual), Math.round(7000 * 31 / 7));
  assert.equal(ext.monto_mensual, 0);
});

test("el respaldo solo entra si nunca hubo nómina ni empleados activos", () => {
  const opts = { gastosFijos: fijos, periodos: [], lineas: [], empleados: [], fecha: new Date(2027, 0, 2), puedeVerNomina: true };
  const nom = gastosFijosEfectivos(opts).find((g) => g.tipo === "nomina");
  assert.equal(nom.origen, "respaldo");
  assert.equal(nom.monto_mensual, 99999);
  assert.equal(nom.dinamico, false);
});

test("guardar otra semana recalcula el mes", () => {
  const primera = pack([semana("a", "2026-03-01", "2026-03-07", 7000, 0)]);
  const antes = gastosFijosEfectivos({
    gastosFijos: fijos, ...primera, empleados: [], fecha: new Date(2026, 2, 10), puedeVerNomina: true,
  }).find((g) => g.tipo === "nomina");
  const despuesPack = pack([
    semana("a", "2026-03-01", "2026-03-07", 7000, 0),
    semana("b", "2026-03-08", "2026-03-14", 7700, 500),
  ]);
  const despues = gastosFijosEfectivos({
    gastosFijos: fijos, ...despuesPack, empleados: [], fecha: new Date(2026, 2, 10), puedeVerNomina: true,
  });
  const nom = despues.find((g) => g.tipo === "nomina");
  const ext = despues.find((g) => g.tipo === "horas_extras");
  assert.ok(nom.monto_mensual !== antes.monto_mensual);
  assert.ok(nom.acumulado > antes.acumulado);
  assert.equal(Math.round(ext.acumulado), 500);
});

test("gerente y chef no ven nómina ni horas extras", () => {
  const { periodos, lineas } = pack([semana("a", "2026-03-01", "2026-03-07", 7000, 700)]);
  const lista = gastosFijosEfectivos({
    gastosFijos: fijos.filter((g) => g.concepto !== "Nómina"),
    periodos, lineas, empleados: [], fecha: new Date(2026, 2, 10), puedeVerNomina: false,
  });
  assert.equal(lista.some((g) => g.tipo === "nomina" || g.tipo === "horas_extras"), false);
  assert.equal(lista.some((g) => g.concepto === "Lic. Gloria"), true);
  assert.equal(lista.some((g) => g.concepto === "Renta"), true);
});
