// Lista efectiva de gastos fijos de un mes. Nómina y horas extras salen
// del módulo de nómina cuando hay semanas o empleados activos; el monto
// guardado en gastos_fijos solo entra si nunca se ha capturado nómina.
import {
  coberturaNominaMes,
  esConceptoHorasExtras,
  esConceptoNomina,
  nominaDesgloseEnMes,
  nominaSemanalActiva,
  ultimaSemanaNomina,
} from "./nomina-calculo.js";

function num(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (v == null || v === "") return 0;
  const n = parseFloat(String(v).replace(/[^0-9.\-]/g, ""));
  return isFinite(n) ? n : 0;
}

function fechaDe(fecha) {
  if (fecha instanceof Date && !isNaN(fecha)) return fecha;
  if (typeof fecha === "string" && fecha) {
    const [y, m, d] = fecha.slice(0, 10).split("-").map(Number);
    if (y && m) return new Date(y, m - 1, d || 1);
  }
  return new Date();
}

function finDeMesISO(anio, mes) {
  const d = new Date(anio, mes + 1, 0);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function activos(gastosFijos) {
  return (gastosFijos || []).filter((g) => g && g.activo !== false && g.activo !== "false");
}

function respaldo(gastos, pred) {
  return gastos.filter((g) => pred(g.concepto)).reduce((a, g) => a + num(g.monto_mensual), 0);
}

function proyectar(acumulado, semanal, diasFaltan) {
  return acumulado + num(semanal) * (Math.max(0, diasFaltan) / 7);
}

// opts:
//   gastosFijos, periodos, lineas, empleados, fecha, puedeVerNomina, puedeVerGastosFijos
export function gastosFijosEfectivos(opts) {
  const o = opts || {};
  if (o.puedeVerGastosFijos === false) return [];
  const fecha = fechaDe(o.fecha);
  const anio = fecha.getFullYear();
  const mes = fecha.getMonth();
  const puedeVerNomina = o.puedeVerNomina !== false;
  const fijos = activos(o.gastosFijos);
  const periodos = o.periodos || [];
  const lineas = o.lineas || [];
  const empleados = o.empleados || [];

  const otros = fijos
    .filter((g) => !esConceptoNomina(g.concepto) && !esConceptoHorasExtras(g.concepto))
    .map((g) => ({
      ...g,
      monto_mensual: num(g.monto_mensual),
      dinamico: false,
      tipo: "fijo",
      origen: "guardado",
    }));

  if (!puedeVerNomina) return ordenar(otros);

  const desglose = nominaDesgloseEnMes(periodos, lineas, anio, mes);
  const cobertura = coberturaNominaMes(periodos, anio, mes);
  const huboNomina = periodos.length > 0;
  const semanalActiva = nominaSemanalActiva(empleados);
  const hayActivos = semanalActiva > 0;
  const usarDinamico = huboNomina || hayActivos;
  const ultima = ultimaSemanaNomina(periodos, lineas, finDeMesISO(anio, mes));

  let nominaMonto;
  let extrasMonto;
  let origen;
  let notaNomina;
  let notaExtras;
  const acumuladoNomina = desglose.base;
  const acumuladoExtras = desglose.extras;
  const diasFaltan = cobertura.diasMes - cobertura.diasCubiertos;

  if (!usarDinamico) {
    nominaMonto = respaldo(fijos, esConceptoNomina);
    extrasMonto = respaldo(fijos, esConceptoHorasExtras);
    origen = "respaldo";
    notaNomina = "Monto guardado: todavía no hay nómina capturada ni empleados activos.";
    notaExtras = extrasMonto ? "Monto guardado de horas extras." : "";
  } else if (cobertura.completo && desglose.hubo) {
    nominaMonto = acumuladoNomina;
    extrasMonto = acumuladoExtras;
    origen = "capturado";
    notaNomina = "Mes completo, tomado de las semanas de nómina.";
    notaExtras = "Horas extras de las semanas de este mes.";
  } else {
    const semBase = ultima ? ultima.base : semanalActiva;
    const semExtras = ultima ? ultima.extras : 0;
    nominaMonto = proyectar(acumuladoNomina, semBase, desglose.hubo ? diasFaltan : cobertura.diasMes);
    extrasMonto = proyectar(acumuladoExtras, semExtras, desglose.hubo ? diasFaltan : cobertura.diasMes);
    origen = desglose.hubo ? "parcial" : "proyectado";
    const fuente = ultima
      ? "la última semana registrada"
      : "los sueldos base de empleados activos";
    if (desglose.hubo) {
      notaNomina = `Acumulado ${Math.round(acumuladoNomina).toLocaleString("es-MX")} · el resto del mes se proyecta con ${fuente}.`;
      notaExtras = `Acumulado ${Math.round(acumuladoExtras).toLocaleString("es-MX")} · el resto se proyecta con ${fuente}.`;
    } else {
      notaNomina = `Este mes aún no tiene semanas. Se proyecta con ${fuente}.`;
      notaExtras = ultima
        ? `Este mes aún no tiene semanas. Se proyectan las horas extras de ${fuente}.`
        : "Sin semanas todavía: las horas extras se proyectan en $0 hasta capturarlas.";
    }
  }

  const filaNominaGuardada = fijos.find((g) => esConceptoNomina(g.concepto));
  const filaExtrasGuardada = fijos.find((g) => esConceptoHorasExtras(g.concepto));

  const dinamicas = [];
  if (usarDinamico || nominaMonto > 0 || filaNominaGuardada) {
    dinamicas.push({
      id: filaNominaGuardada ? filaNominaGuardada.id : "nomina-dinamica",
      concepto: "Nómina",
      monto_mensual: nominaMonto,
      activo: true,
      dinamico: usarDinamico,
      tipo: "nomina",
      origen,
      acumulado: acumuladoNomina,
      proyectado: nominaMonto,
      nota: notaNomina,
    });
  }
  if (usarDinamico || extrasMonto > 0 || filaExtrasGuardada) {
    dinamicas.push({
      id: filaExtrasGuardada ? filaExtrasGuardada.id : "horas-extras-dinamica",
      concepto: "Horas extras",
      monto_mensual: extrasMonto,
      activo: true,
      dinamico: usarDinamico,
      tipo: "horas_extras",
      origen,
      acumulado: acumuladoExtras,
      proyectado: extrasMonto,
      nota: notaExtras,
    });
  }

  return ordenar([...dinamicas, ...otros]);
}

export function totalGastosFijosMes(opts) {
  return gastosFijosEfectivos(opts).reduce((a, g) => a + num(g.monto_mensual), 0);
}

function ordenar(filas) {
  return filas.slice().sort((a, b) => num(b.monto_mensual) - num(a.monto_mensual));
}
