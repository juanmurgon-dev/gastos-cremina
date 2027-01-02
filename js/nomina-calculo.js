// Cuentas de la nómina semanal. Sin base de datos: la pantalla y las
// pruebas usan las mismas fórmulas.
//
// Sueldo a pagar = redondeo de (sueldo base / 7 × días) + ajuste.
// Si alguien escribe el sueldo a mano, ese número se queda y el ajuste
// se recalcula para que la cuenta siga cuadrando.

export function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (v == null || v === "") return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return isFinite(n) ? n : 0;
}

export function sueldoPorDias(sueldoBase, dias, ajuste) {
  const base = num(sueldoBase);
  const d = Math.max(0, Math.min(10, num(dias)));
  return Math.round((base / 7) * d) + Math.round(num(ajuste));
}

export function ajusteParaBruto(sueldoBase, dias, bruto) {
  const sinAjuste = Math.round((num(sueldoBase) / 7) * Math.max(0, Math.min(10, num(dias))));
  return Math.round(num(bruto)) - sinAjuste;
}

// Horas extras de la línea. El módulo las guarda en columnas que ya
// existen (`horas` y `prestaciones`) para no pedir un cambio de esquema.
// Si la línea trae los campos nuevos, esos mandan.
export function horasExtra(linea) {
  if (!linea) return 0;
  if (linea.horas_extra != null && linea.horas_extra !== "") return Math.max(0, num(linea.horas_extra));
  return Math.max(0, num(linea.horas));
}

export function pagoHorasExtra(linea) {
  if (!linea) return 0;
  if (linea.pago_horas_extra != null && linea.pago_horas_extra !== "") return Math.max(0, num(linea.pago_horas_extra));
  return Math.max(0, num(linea.prestaciones));
}

export function nominaOrdinaria(linea) {
  return num(linea.sueldo_bruto) + num(linea.bonos);
}

// Lo que sale de caja por esta persona. El adelanto baja el efectivo,
// no el gasto de nómina. La propina se paga, pero no es gasto de nómina.
// Las horas extras sí se pagan y sí son gasto.
export function netoAPagar(linea) {
  return nominaOrdinaria(linea) + pagoHorasExtra(linea) - num(linea.descuentos_adelantos);
}

export function totalEmpleado(linea) {
  return netoAPagar(linea) + num(linea.propinas_pagadas);
}

// Nómina base: sueldo, bonos y carga. Sin horas extras, finiquitos ni propinas.
export function gastoNominaBase(linea) {
  if ((linea.tipo || "normal") === "finiquito") return 0;
  return nominaOrdinaria(linea) + num(linea.imss_patronal) + num(linea.isn_estatal);
}

export function gastoHorasExtras(linea) {
  if ((linea.tipo || "normal") === "finiquito") return 0;
  return pagoHorasExtra(linea);
}

export function gastoOrdinario(linea) {
  return gastoNominaBase(linea) + gastoHorasExtras(linea);
}

// Doble del valor hora del sueldo semanal. Quien captura puede cambiar el monto.
export function montoHorasExtrasSugerido(linea) {
  const horas = horasExtra(linea);
  const turno = num(linea && linea.horas_turno) || 8;
  const base = num(linea && linea.sueldo_base);
  if (!(horas > 0) || !(base > 0) || !(turno > 0)) return 0;
  return Math.round(horas * (base / 7 / turno) * 2);
}

export function esFiniquito(linea) {
  return (linea.tipo || "normal") === "finiquito";
}

export const DIAS_TIP = ["lun", "mar", "mie", "jue", "vie", "sab", "dom"];

export function bolsaDeDias(diarias) {
  const d = diarias || {};
  return DIAS_TIP.reduce((a, k) => a + num(d[k]), 0);
}

// Las semanas del Excel traen la bolsa y el desglose diario en ceros.
// Si al abrirlas se sumaran los días, la bolsa guardada se volvería 0.
export const AREAS_NOMINA = [
  { id: "cocina", nombre: "Cocina" },
  { id: "barra", nombre: "Barra" },
  { id: "piso", nombre: "Piso" },
  { id: "gerencia", nombre: "Gerencia/Admin" },
];

export function areaNomina(valor) {
  const v = String(valor || "").trim().toLowerCase();
  if (AREAS_NOMINA.some((a) => a.id === v)) return v;
  if (/gerencia|admin/.test(v)) return "gerencia";
  if (v === "cocina" || v === "barra" || v === "piso") return v;
  return "";
}

export function nombreArea(valor) {
  const id = areaNomina(valor);
  const hit = AREAS_NOMINA.find((a) => a.id === id);
  return hit ? hit.nombre : (valor || "Sin área");
}

// Lo que se guarda en el catálogo. No toca las semanas ya guardadas.
export function payloadEmpleado(fila) {
  const nombre = String((fila && fila.nombre) || "").trim();
  if (!nombre) throw new Error("El empleado necesita nombre.");
  const horas = num(fila.horas_turno);
  return {
    nombre,
    puesto: String(fila.puesto || "").trim(),
    area: areaNomina(fila.area),
    sueldo_semanal_base: Math.max(0, num(fila.sueldo_semanal_base)),
    puntos_propina: Math.max(0, num(fila.puntos_propina)),
    horas_turno: horas > 0 ? horas : 8,
    activo: fila.activo !== false && fila.activo !== "false",
    notas: String(fila.notas || "").trim(),
  };
}

export function avisoBorrarEmpleado(nombre) {
  const quien = String(nombre || "").trim() || "este empleado";
  return `¿Borrar a ${quien} del catálogo? Las semanas de nómina ya guardadas conservan su nombre y sus totales.`;
}

export function bolsaAlAbrir(periodo) {
  const mxn = periodo ? num(periodo.propinas_bolsa_mxn) : 0;
  const usd = periodo ? num(periodo.propinas_bolsa_usd) : 0;
  const sinDias = bolsaDeDias(periodo && periodo.propinas_diarias) === 0;
  const conservar = !!periodo && sinDias && (Number(periodo.propinas_bolsa_mxn) > 0 || Number(periodo.propinas_bolsa_usd) > 0);
  return {
    bolsaManual: conservar,
    propinas_bolsa_mxn: mxn,
    propinas_bolsa_usd: usd,
  };
}

export function horasTotales(linea) {
  return num(linea.dias_trabajados) * (num(linea.horas_turno) || 8);
}

export function puntosTotales(linea) {
  return num(linea.puntos_propina) * horasTotales(linea);
}

// Reparte la bolsa: cada quien se lleva sus puntos × (bolsa / puntos de todos).
// El último con puntos se queda los centavos que sobran, para que la suma
// sea exactamente la bolsa. Quien tiene la propina marcada a mano no se toca.
export function repartirPropinas(lineas, bolsaMxn) {
  const xs = lineas || [];
  const bolsa = Math.round(num(bolsaMxn) * 100) / 100;
  const puntos = xs.map(puntosTotales);
  const totalPuntos = puntos.reduce((a, p) => a + p, 0);
  const valor = totalPuntos > 0 ? bolsa / totalPuntos : 0;
  const hayManual = xs.some((l) => l.propina_manual);
  let asignado = 0;
  const ultimoAuto = xs.reduce((ult, l, i) => (!l.propina_manual && puntos[i] > 0 ? i : ult), -1);
  return xs.map((l, i) => {
    if (l.propina_manual) return { ...l, propinas_pagadas: Math.round(num(l.propinas_pagadas) * 100) / 100 };
    let tip = 0;
    if (puntos[i] > 0 && totalPuntos > 0) {
      // Sin nadie a mano, el último se queda los centavos para que la bolsa cierre.
      if (!hayManual && i === ultimoAuto) tip = Math.round((bolsa - asignado) * 100) / 100;
      else {
        tip = Math.round(puntos[i] * valor * 100) / 100;
        asignado += tip;
      }
    }
    return { ...l, propinas_pagadas: tip };
  });
}

export function resumenPuntos(lineas, bolsaMxn) {
  const totalPuntos = (lineas || []).reduce((a, l) => a + puntosTotales(l), 0);
  const bolsa = num(bolsaMxn);
  return {
    totalPuntos,
    valorPorPunto: totalPuntos > 0 ? bolsa / totalPuntos : 0,
  };
}

export function totalesSemana(lineas) {
  const xs = lineas || [];
  const ordinarias = xs.filter((l) => !esFiniquito(l));
  const sueldos = ordinarias.reduce((a, l) => a + nominaOrdinaria(l), 0);
  const carga = ordinarias.reduce((a, l) => a + num(l.imss_patronal) + num(l.isn_estatal), 0);
  const finiquitos = xs.filter(esFiniquito).reduce((a, l) => a + nominaOrdinaria(l), 0);
  const horasExtraTotal = xs.reduce((a, l) => a + horasExtra(l), 0);
  const pagoHorasExtraTotal = xs.reduce((a, l) => a + pagoHorasExtra(l), 0);
  const propinasMxn = xs.reduce((a, l) => a + num(l.propinas_pagadas), 0);
  const propinasUsd = xs.reduce((a, l) => a + num(l.propina_usd), 0);
  const adelantos = xs.reduce((a, l) => a + num(l.descuentos_adelantos), 0);
  const neto = xs.reduce((a, l) => a + netoAPagar(l), 0);
  return {
    sueldos,
    nominaOrdinaria: sueldos,
    horasExtra: horasExtraTotal,
    pagoHorasExtra: pagoHorasExtraTotal,
    horasExtras: pagoHorasExtraTotal,
    horasExtrasCant: horasExtraTotal,
    carga,
    finiquitos,
    propinasMxn,
    propinasUsd,
    adelantos,
    neto,
    pagar: neto + propinasMxn,
    empleados: xs.length,
    labor: sueldos + pagoHorasExtraTotal + carga,
  };
}

export function laborPct(gasto, ventaNeta) {
  if (!(ventaNeta > 0)) return null;
  return (gasto / ventaNeta) * 100;
}

export function semaforoLabor(pct) {
  if (pct == null) return { clase: "vacio", texto: "Sin venta" };
  if (pct <= 30) return { clase: "bien", texto: pct <= 25 ? "Dentro de 25–30%" : "En la meta" };
  if (pct <= 35) return { clase: "ojo", texto: pct > 32 ? "Arriba de 32%" : "Un poco alto" };
  return { clase: "mal", texto: "Arriba de 35%" };
}

const AREA_GRUPO = { cocina: "Cocina", barra: "Barra", piso: "Piso" };

export function grupoArea(linea) {
  const a = String(linea.area || "").trim().toLowerCase();
  if (AREA_GRUPO[a]) return AREA_GRUPO[a];
  const p = String(linea.puesto || "").toLowerCase();
  if (/gerente|admin|chef/.test(p) && !/sub/.test(p)) return "Gerencia/Admin";
  return "Gerencia/Admin";
}

export function desgloseArea(lineas, ventaNeta) {
  const grupos = ["Cocina", "Barra", "Piso", "Gerencia/Admin"];
  const sum = Object.fromEntries(grupos.map((g) => [g, 0]));
  for (const l of lineas || []) {
    if (esFiniquito(l)) continue;
    sum[grupoArea(l)] += gastoOrdinario(l);
  }
  return grupos.map((g) => ({
    area: g,
    monto: sum[g],
    pct: ventaNeta > 0 ? (sum[g] / ventaNeta) * 100 : null,
  }));
}

// Parte de la nómina que cae en un mes: cada semana se parte
// por los días que sí están dentro del mes, sobre 7.
// Devuelve base y horas extras por separado; total = base + extras.
export function nominaDesgloseEnMes(periodos, lineas, anio, mes) {
  const ini = new Date(anio, mes, 1);
  const fin = new Date(anio, mes + 1, 0);
  let base = 0;
  let extras = 0;
  let hubo = false;
  for (const p of periodos || []) {
    const a = fechaLocal(p.periodo_inicio);
    const b = fechaLocal(p.periodo_fin);
    if (!a || !b) continue;
    const desde = a > ini ? a : ini;
    const hasta = b < fin ? b : fin;
    if (desde > hasta) continue;
    hubo = true;
    const dias = Math.round((hasta - desde) / 86400000) + 1;
    const delPeriodo = (lineas || []).filter((l) => l.periodo_id === p.id);
    const semanaBase = delPeriodo.reduce((s, l) => s + gastoNominaBase(l), 0);
    const semanaExtras = delPeriodo.reduce((s, l) => s + gastoHorasExtras(l), 0);
    base += semanaBase * (dias / 7);
    extras += semanaExtras * (dias / 7);
  }
  return { hubo, base, extras, total: base + extras };
}

export function nominaOrdinariaEnMes(periodos, lineas, anio, mes) {
  const d = nominaDesgloseEnMes(periodos, lineas, anio, mes);
  return { hubo: d.hubo, total: d.total };
}

export function coberturaNominaMes(periodos, anio, mes) {
  const ini = new Date(anio, mes, 1);
  const fin = new Date(anio, mes + 1, 0);
  const cubiertos = new Set();
  for (const p of periodos || []) {
    const a = fechaLocal(p.periodo_inicio);
    const b = fechaLocal(p.periodo_fin);
    if (!a || !b) continue;
    const desde = a > ini ? a : ini;
    const hasta = b < fin ? b : fin;
    if (desde > hasta) continue;
    const d = new Date(desde.getFullYear(), desde.getMonth(), desde.getDate());
    while (d <= hasta) {
      cubiertos.add(isoLocal(d));
      d.setDate(d.getDate() + 1);
    }
  }
  const diasMes = fin.getDate();
  return { diasCubiertos: cubiertos.size, diasMes, completo: cubiertos.size >= diasMes };
}

export function ultimaSemanaNomina(periodos, lineas, hastaISO) {
  const lista = (periodos || []).slice().sort((a, b) => String(b.periodo_fin || "").localeCompare(String(a.periodo_fin || "")));
  const p = (hastaISO ? lista.find((x) => String(x.periodo_fin || "") <= hastaISO) : null) || lista[0] || null;
  if (!p) return null;
  const delPeriodo = (lineas || []).filter((l) => l.periodo_id === p.id);
  return {
    periodo: p,
    base: delPeriodo.reduce((s, l) => s + gastoNominaBase(l), 0),
    extras: delPeriodo.reduce((s, l) => s + gastoHorasExtras(l), 0),
  };
}

export function nominaSemanalActiva(empleados) {
  return (empleados || [])
    .filter((e) => e && e.activo !== false && e.activo !== "false")
    .reduce((a, e) => a + num(e.sueldo_semanal_base), 0);
}

function fechaLocal(iso) {
  if (!iso) return null;
  const [y, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d);
}

export function esConceptoHorasExtras(concepto) {
  return /horas?\s*extras?/i.test(String(concepto || ""));
}

export function esConceptoNomina(concepto) {
  if (esConceptoHorasExtras(concepto)) return false;
  const c = String(concepto || "").toLowerCase();
  return c.includes("nómina") || c.includes("nomina");
}

// Lunes de la semana ISO. La semana 1 es la que contiene el 4 de enero.
export function lunesDeSemana(anio, semana) {
  const cuatro = new Date(anio, 0, 4);
  const dia = (cuatro.getDay() + 6) % 7;
  const lunes1 = new Date(cuatro);
  lunes1.setDate(cuatro.getDate() - dia);
  const lunes = new Date(lunes1);
  lunes.setDate(lunes1.getDate() + (semana - 1) * 7);
  lunes.setHours(0, 0, 0, 0);
  return lunes;
}

export function semanaISO(fecha) {
  const x = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  const dia = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - dia + 3); // jueves de esa semana
  const anio = x.getFullYear();
  const lunes = lunesDeSemana(anio, 1);
  const semana = Math.round((x - lunes) / 86400000 / 7) + 1;
  return { anio, semana };
}

export function isoLocal(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function etiquetaSemana(anio, semana) {
  const lun = lunesDeSemana(anio, semana);
  const dom = new Date(lun);
  dom.setDate(lun.getDate() + 6);
  const rango = lun.getMonth() === dom.getMonth()
    ? `${lun.getDate()}–${dom.getDate()} ${MES[lun.getMonth()]} ${anio}`
    : `${lun.getDate()} ${MES[lun.getMonth()]} – ${dom.getDate()} ${MES[dom.getMonth()]} ${anio}`;
  return `Semana ${semana} · ${rango}`;
}

export function deltaPct(actual, previo) {
  if (!(previo > 0)) return null;
  return (actual - previo) / previo;
}
