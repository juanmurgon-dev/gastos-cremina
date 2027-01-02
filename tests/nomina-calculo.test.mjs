import test from "node:test";
import assert from "node:assert/strict";
import { sueldoPorDias, ajusteParaBruto, etiquetaSemana, semanaISO, totalesSemana, repartirPropinas, bolsaDeDias, bolsaAlAbrir, payloadEmpleado, avisoBorrarEmpleado, resumenPuntos } from "../js/nomina-calculo.js";

test("siete días pagan el sueldo base", () => {
  assert.equal(sueldoPorDias(7000, 7, 0), 7000);
  assert.equal(sueldoPorDias(3500, 6, 0), 3000);
});

test("el ajuste cuadra un sueldo escrito a mano", () => {
  const ajuste = ajusteParaBruto(4000, 7.9, 4517);
  assert.equal(sueldoPorDias(4000, 7.9, ajuste), 4517);
});

test("la semana 52 de 2026 es del 21 al 27 de diciembre", () => {
  assert.equal(etiquetaSemana(2026, 52), "Semana 52 · 21–27 dic 2026");
  const s = semanaISO(new Date(2026, 11, 26));
  assert.equal(s.anio, 2026);
  assert.equal(s.semana, 52);
});

test("el total de la semana suma sueldos y propinas en pesos", () => {
  const t = totalesSemana([
    { sueldo_bruto: 7000, propinas_pagadas: 100, propina_usd: 5 },
    { sueldo_bruto: 3000, propinas_pagadas: 50, propina_usd: 0 },
  ]);
  assert.equal(t.sueldos, 10000);
  assert.equal(t.propinasMxn, 150);
  assert.equal(t.propinasUsd, 5);
  assert.equal(t.pagar, 10150);
  assert.equal(t.empleados, 2);
});

test("la bolsa del día se reparte por puntos y horas, y la suma cuadra", () => {
  const bolsa = bolsaDeDias({ lun: 1800, mar: 1600, mie: 1700, jue: 1900, vie: 2400, sab: 2800, dom: 1900 });
  assert.equal(bolsa, 14100);
  const filas = repartirPropinas([
    { dias_trabajados: 7, horas_turno: 8, puntos_propina: 0, propina_manual: false },
    { dias_trabajados: 7, horas_turno: 8, puntos_propina: 1.2, propina_manual: false },
    { dias_trabajados: 5.5, horas_turno: 8, puntos_propina: 0.9, propina_manual: false },
  ], bolsa);
  assert.equal(filas[0].propinas_pagadas, 0);
  const suma = filas.reduce((a, f) => a + f.propinas_pagadas, 0);
  assert.equal(Math.round(suma * 100) / 100, 14100);
  const r = resumenPuntos(filas, bolsa);
  assert.ok(r.valorPorPunto > 0);
  assert.ok(r.totalPuntos > 0);
});

test("el adelanto baja el neto y la propina no entra al costo laboral", async () => {
  const { netoAPagar, gastoOrdinario, totalesSemana } = await import("../js/nomina-calculo.js");
  const fila = { sueldo_bruto: 3000, bonos: 200, descuentos_adelantos: 500, propinas_pagadas: 800, imss_patronal: 0, isn_estatal: 0, tipo: "normal" };
  assert.equal(netoAPagar(fila), 2700);
  assert.equal(gastoOrdinario(fila), 3200);
  const t = totalesSemana([fila, { ...fila, tipo: "finiquito", sueldo_bruto: 1000, bonos: 0, propinas_pagadas: 0, descuentos_adelantos: 0 }]);
  assert.equal(t.sueldos, 3200);
  assert.equal(t.finiquitos, 1000);
  assert.equal(t.pagoHorasExtra, 0);
});

test("las horas extras se pagan aparte de la nómina ordinaria", async () => {
  const { netoAPagar, gastoOrdinario, totalesSemana, horasExtra, pagoHorasExtra } = await import("../js/nomina-calculo.js");
  const fila = { sueldo_bruto: 3000, bonos: 200, descuentos_adelantos: 500, propinas_pagadas: 800, horas_extra: 4, pago_horas_extra: 600, tipo: "normal" };
  assert.equal(horasExtra(fila), 4);
  assert.equal(pagoHorasExtra(fila), 600);
  assert.equal(netoAPagar(fila), 3300);
  assert.equal(gastoOrdinario(fila), 3800);
  const t = totalesSemana([fila]);
  assert.equal(t.nominaOrdinaria, 3200);
  assert.equal(t.pagoHorasExtra, 600);
  assert.equal(t.horasExtra, 4);
  assert.equal(t.neto, 3300);
});

test("una semana guardada sin desglose diario conserva la bolsa", () => {
  const periodo = {
    propinas_bolsa_mxn: 14100,
    propinas_bolsa_usd: 6,
    propinas_diarias: { lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0 },
  };
  const abierta = bolsaAlAbrir(periodo);
  assert.equal(abierta.bolsaManual, true);
  assert.equal(abierta.propinas_bolsa_mxn, 14100);
  assert.equal(abierta.propinas_bolsa_usd, 6);
  const bolsa = abierta.bolsaManual ? abierta.propinas_bolsa_mxn : bolsaDeDias(periodo.propinas_diarias);
  assert.equal(bolsa, 14100);
});

test("editar un empleado arma el catálogo y no inventa un nombre vacío", () => {
  const fila = payloadEmpleado({
    nombre: "  Leo  ", puesto: "Mesero", area: "Piso",
    sueldo_semanal_base: "3500", puntos_propina: "1.2", horas_turno: "",
    activo: false, notas: "  turno noche ",
  });
  assert.equal(fila.nombre, "Leo");
  assert.equal(fila.area, "piso");
  assert.equal(fila.sueldo_semanal_base, 3500);
  assert.equal(fila.horas_turno, 8);
  assert.equal(fila.activo, false);
  assert.equal(fila.notas, "turno noche");
  assert.throws(() => payloadEmpleado({ nombre: "   " }), /nombre/);
});

test("borrar un empleado avisa que las semanas guardadas se quedan", () => {
  const aviso = avisoBorrarEmpleado("Giselle");
  assert.match(aviso, /Giselle/);
  assert.match(aviso, /semanas de nómina ya guardadas/);
});

test("una propina escrita a mano no se pisa al recalcular", () => {
  const filas = repartirPropinas([
    { dias_trabajados: 7, horas_turno: 8, puntos_propina: 1, propinas_pagadas: 500, propina_manual: true },
    { dias_trabajados: 7, horas_turno: 8, puntos_propina: 1, propina_manual: false },
  ], 1000);
  assert.equal(filas[0].propinas_pagadas, 500);
  assert.equal(filas[1].propinas_pagadas, 500);
});
