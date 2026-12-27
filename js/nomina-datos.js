// Lectura y guardado de la nómina. La RLS de la base es el candado:
// si quien llama no es owner ni admin, estas consultas no devuelven filas.
import { supabase } from "./supabase-init.js";
import { num } from "./nomina-calculo.js";

function faltaTabla(error) {
  const m = (error && error.message) || "";
  return /nomina_|schema cache|does not exist|column/i.test(m);
}

export async function cargarNomina() {
  const [emp, per, lin, agu] = await Promise.all([
    supabase.from("nomina_empleados").select("*").order("nombre"),
    supabase.from("nomina_periodos").select("*").order("periodo_inicio", { ascending: false }),
    supabase.from("nomina_lineas").select("*"),
    supabase.from("nomina_aguinaldos").select("*").order("empleado"),
  ]);
  const err = [emp, per, lin, agu].find((r) => r.error);
  if (err) {
    return {
      error: faltaTabla(err.error)
        ? "Falta correr la migración de nómina. Mientras tanto esta pantalla no puede guardar."
        : (err.error.message || "No pude leer la nómina."),
      empleados: [], periodos: [], lineas: [], aguinaldos: [],
    };
  }
  return {
    error: null,
    empleados: emp.data || [],
    periodos: per.data || [],
    lineas: lin.data || [],
    aguinaldos: agu.data || [],
  };
}

export async function guardarEmpleado(fila) {
  const row = {
    nombre: String(fila.nombre || "").trim(),
    puesto: String(fila.puesto || "").trim(),
    area: String(fila.area || "").trim(),
    sueldo_semanal_base: num(fila.sueldo_semanal_base),
    puntos_propina: num(fila.puntos_propina),
    horas_turno: num(fila.horas_turno) || 8,
    activo: fila.activo !== false,
    notas: String(fila.notas || ""),
    editado_en: new Date().toISOString(),
  };
  if (!row.nombre) throw new Error("El empleado necesita nombre.");
  if (fila.id) {
    const { error } = await supabase.from("nomina_empleados").update(row).eq("id", fila.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from("nomina_empleados").insert(row);
  if (error) throw error;
}

export async function guardarSemana(periodo, lineas) {
  const cab = {
    periodo_inicio: periodo.periodo_inicio,
    periodo_fin: periodo.periodo_fin,
    fecha_pago: periodo.fecha_pago || periodo.periodo_fin,
    estado: periodo.estado === "pagado" ? "pagado" : "abierto",
    anio: periodo.anio,
    semana_numero: periodo.semana_numero,
    propinas_bolsa_mxn: num(periodo.propinas_bolsa_mxn),
    propinas_bolsa_usd: num(periodo.propinas_bolsa_usd),
    propinas_diarias: periodo.propinas_diarias || { lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0 },
    propinas_efectivo_mxn: num(periodo.propinas_efectivo_mxn),
    propinas_tarjeta_mxn: num(periodo.propinas_tarjeta_mxn),
    tipo_cambio_usd: periodo.tipo_cambio_usd === "" || periodo.tipo_cambio_usd == null ? null : num(periodo.tipo_cambio_usd),
    comision_propina: num(periodo.comision_propina),
    notas: String(periodo.notas || ""),
    editado_en: new Date().toISOString(),
  };
  let id = periodo.id;
  if (id) {
    const { error } = await supabase.from("nomina_periodos").update(cab).eq("id", id);
    if (error) throw error;
  } else {
    const { data, error } = await supabase.from("nomina_periodos").insert(cab).select("id").single();
    if (error) throw error;
    id = data.id;
  }
  const { data: previas, error: errPrev } = await supabase.from("nomina_lineas").select("id, empleado").eq("periodo_id", id);
  if (errPrev) throw errPrev;
  const quedan = new Set(lineas.map((l) => l.empleado));
  const sobran = (previas || []).filter((p) => !quedan.has(p.empleado)).map((p) => p.id);
  if (sobran.length) {
    const { error } = await supabase.from("nomina_lineas").delete().in("id", sobran);
    if (error) throw error;
  }
  for (const l of lineas) {
    const row = {
      periodo_id: id,
      empleado: l.empleado,
      empleado_id: l.empleado_id || null,
      puesto: l.puesto || "",
      area: l.area || "",
      sueldo_base: num(l.sueldo_base),
      dias_trabajados: num(l.dias_trabajados),
      ajuste: num(l.ajuste),
      sueldo_bruto: num(l.sueldo_bruto),
      tipo: l.tipo || "normal",
      propinas_pagadas: num(l.propinas_pagadas),
      propina_usd: num(l.propina_usd),
      propina_nota: l.propina_nota || "",
      propina_manual: !!l.propina_manual,
      puntos_propina: num(l.puntos_propina),
      horas_turno: num(l.horas_turno) || 8,
      bonos: num(l.bonos),
      descuentos_adelantos: num(l.descuentos_adelantos),
      metodo_pago: ["efectivo", "transferencia", "mixto"].includes(l.metodo_pago) ? l.metodo_pago : "efectivo",
      monto_efectivo: num(l.monto_efectivo),
      monto_transferencia: num(l.monto_transferencia),
      imss_patronal: num(l.imss_patronal),
      isn_estatal: num(l.isn_estatal),
      notas: l.notas || "",
    };
    const ya = (previas || []).find((p) => p.empleado === l.empleado);
    const { error } = ya
      ? await supabase.from("nomina_lineas").update(row).eq("id", ya.id)
      : await supabase.from("nomina_lineas").insert(row);
    if (error) throw error;
  }
  return id;
}

export async function guardarAguinaldo(fila) {
  const row = {
    anio: Number(fila.anio),
    empleado: String(fila.empleado || "").trim(),
    puesto: String(fila.puesto || ""),
    monto: num(fila.monto),
    pagado: !!fila.pagado,
    fecha_pago: fila.pagado ? (fila.fecha_pago || null) : null,
    notas: String(fila.notas || ""),
  };
  if (!row.empleado || !row.anio) throw new Error("Falta el empleado o el año.");
  if (fila.id) {
    const { error } = await supabase.from("nomina_aguinaldos").update(row).eq("id", fila.id);
    if (error) throw error;
    return;
  }
  const { error } = await supabase.from("nomina_aguinaldos").insert(row);
  if (error) throw error;
}
