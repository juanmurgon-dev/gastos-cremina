import test from "node:test";
import assert from "node:assert/strict";
import { totalesSemana } from "../js/nomina-calculo.js";
import {
  armarReporteNomina, dineroMxn, nombreArchivoNomina, nombreRestaurante,
} from "../js/nomina-pdf.js";

const periodo = {
  anio: 2026,
  semana_numero: 52,
  periodo_inicio: "2026-12-21",
  periodo_fin: "2026-12-27",
  fecha_pago: "2026-12-27",
  estado: "abierto",
  propinas_bolsa_mxn: 1500,
  propinas_bolsa_usd: 40,
  tipo_cambio_usd: 17.2,
};

const lineas = [
  {
    empleado: "Zoe Ejemplo", puesto: "Cocinera", dias_trabajados: 6,
    sueldo_bruto: 3000, bonos: 200, descuentos_adelantos: 100,
    propinas_pagadas: 400, propina_usd: 10, notas: "Turno noche", tipo: "normal",
    horas_extra: 3, pago_horas_extra: 450,
  },
  {
    empleado: "Ana Prueba", puesto: "Mesera", dias_trabajados: 7,
    sueldo_bruto: 3500, bonos: 0, descuentos_adelantos: 0,
    propinas_pagadas: 1100, propina_usd: 30, notas: "", tipo: "normal",
    horas_extra: 0, pago_horas_extra: 0,
  },
  {
    empleado: "Luis Demo", puesto: "Ayudante", dias_trabajados: 3,
    sueldo_bruto: 1200, bonos: 0, descuentos_adelantos: 0,
    propinas_pagadas: 0, propina_usd: 0, notas: "Fin de contrato", tipo: "finiquito",
  },
];

test("el archivo usa la fecha de inicio del periodo", () => {
  assert.equal(nombreArchivoNomina(periodo), "nomina-2026-12-21.pdf");
  assert.equal(nombreArchivoNomina({}), "nomina-semana.pdf");
});

test("el nombre del restaurante sale de la marca, no de un valor fijo", () => {
  assert.equal(nombreRestaurante({ marcaNombre: "La Terraza" }, "Otra"), "La Terraza");
  assert.equal(nombreRestaurante({}, "Casa Norte"), "Casa Norte");
  assert.equal(nombreRestaurante({}, ""), "");
});

test("el reporte ordena empleados y conserva los totales de la semana", () => {
  const r = armarReporteNomina({
    restaurante: "La Terraza",
    periodo,
    lineas,
    generadoEn: new Date(2027, 0, 2),
  });
  const tot = totalesSemana(lineas);
  assert.deepEqual(r.filas.map((f) => f.empleado), ["Ana Prueba", "Luis Demo", "Zoe Ejemplo"]);
  assert.equal(r.restaurante, "La Terraza");
  assert.equal(r.titulo, "Nómina");
  assert.equal(r.semana, "Semana 52 · 21–27 dic 2026");
  assert.equal(r.rango, "21/12/2026 – 27/12/2026");
  assert.equal(r.generado, "02/01/2027");
  assert.equal(r.archivo, "nomina-2026-12-21.pdf");
  assert.equal(r.empleados, 3);
  assert.equal(r.sueldos, tot.sueldos);
  assert.equal(r.nominaOrdinaria, tot.nominaOrdinaria);
  assert.equal(r.horasExtra, 3);
  assert.equal(r.pagoHorasExtra, 450);
  assert.equal(r.neto, tot.neto);
  assert.equal(r.propinasMxn, tot.propinasMxn);
  assert.equal(r.propinasUsd, tot.propinasUsd);
  assert.equal(r.pagar, tot.pagar);
  assert.equal(r.conUsd, true);
  assert.equal(r.filas[1].finiquito, true);
  assert.equal(r.filas[2].nomina, 3200);
  assert.equal(r.filas[2].horasExtra, 3);
  assert.equal(r.filas[2].pagoHorasExtra, 450);
  assert.equal(r.filas[2].neto, 3550);
  assert.equal(r.filas[2].total, 3950);
  assert.ok(r.nominaOrdinaria !== r.pagoHorasExtra);
  assert.ok(!JSON.stringify(r).includes("Cremina"));
});

test("sin dólares el reporte no pide la columna USD", () => {
  const r = armarReporteNomina({
    restaurante: "La Terraza",
    periodo: { ...periodo, propinas_bolsa_usd: 0 },
    lineas: lineas.map((l) => ({ ...l, propina_usd: 0 })),
  });
  assert.equal(r.conUsd, false);
  assert.equal(r.propinasUsd, 0);
});

test("el dinero se formatea en pesos mexicanos", () => {
  assert.match(dineroMxn(1234.5), /1,234\.50|1234\.50/);
});
