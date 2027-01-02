// Nómina semanal. Solo owner y admin: la pestaña ni se dibuja para otro rol,
// y la base tampoco entrega las filas.
import * as store from "../store.js";
import { money } from "../store.js";
import {
  ajusteParaBruto, AREAS_NOMINA, areaNomina, avisoBorrarEmpleado, bolsaAlAbrir, bolsaDeDias, desgloseArea, DIAS_TIP, esFiniquito, nombreArea,
  etiquetaSemana, horasExtra, isoLocal, laborPct, lunesDeSemana, netoAPagar, num, pagoHorasExtra,
  puntosTotales, repartirPropinas, resumenPuntos, semanaISO, semaforoLabor, sueldoPorDias,
  totalEmpleado, totalesSemana,
} from "../nomina-calculo.js";
import { borrarEmpleado, borrarSemana, cargarNomina, guardarEmpleado, guardarSemana } from "../nomina-datos.js";
import { cargarJsPdf, exportarNominaPdf, nombreRestaurante } from "../nomina-pdf.js";

const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const DIA_LBL = { lun: "L", mar: "M", mie: "X", jue: "J", vie: "V", sab: "S", dom: "D" };
const PUNTOS_REF = "Mesero 1.2 / 0.9 · Barista 1.0 / 0.5 · Cocinero 0.8 / 0.5 · Cajera 0.7 · Aux. cocina y loza 0.5 / 0.3 · Chef y gerente 0";

export function render(el) {
  if (!store.esDuenoOAdmin()) {
    el.innerHTML = `<div class="card"><h2>Nómina</h2><p class="sub" style="margin:0">Esta pantalla es solo para owner y admin.</p></div>`;
    return null;
  }
  let sub = "nomina";
  let datos = null;
  let semana = null; // { anio, semana }
  let borrador = null;
  let abierto = null; // empleado expandido
  let verCarga = false;
  let avisoEmp = "";
  let vivo = true;

  el.innerHTML = `<div class="vacio">Cargando nómina…</div>`;
  cargarNomina().then((d) => { if (!vivo) return; datos = d; pintar(); });

  function pintar() {
    if (!datos) return;
    el.innerHTML = `
      <div class="nom-top">
        <div>
          <h2 style="margin:0">Nómina</h2>
          <p class="sub" style="margin:2px 0 0">Sueldos de la semana. Las propinas se reparten y no entran al costo laboral.</p>
        </div>
      </div>
      <div class="segmented" id="nom-sub">
        <button type="button" data-s="nomina">Nómina</button>
        <button type="button" data-s="propinas">Propinas</button>
        <button type="button" data-s="empleados">Empleados</button>
      </div>
      <div id="nom-cuerpo"></div>`;
    el.querySelectorAll("#nom-sub button").forEach((b) => {
      b.classList.toggle("act", b.dataset.s === sub);
      b.addEventListener("click", () => { sub = b.dataset.s; pintar(); });
    });
    const cuerpo = el.querySelector("#nom-cuerpo");
    if (datos.error) {
      cuerpo.innerHTML = `<div class="aviso-box" role="status">${esc(datos.error)}</div>`;
      return;
    }
    cargarJsPdf().catch(() => {});
    if (sub === "empleados") return pintarEmpleados(cuerpo);
    if (sub === "propinas") return pintarPropinas(cuerpo);
    pintarNomina(cuerpo);
  }

  function periodosOrden() {
    return (datos.periodos || []).slice().sort((a, b) => String(b.periodo_inicio).localeCompare(String(a.periodo_inicio)));
  }

  function asegurarSemana() {
    if (semana) return;
    const hoy = semanaISO(new Date());
    const guardada = periodosOrden()[0];
    semana = guardada && guardada.semana_numero
      ? { anio: guardada.anio, semana: guardada.semana_numero }
      : hoy;
    borrador = null;
  }

  function periodoDe(anio, sem) {
    return (datos.periodos || []).find((p) => Number(p.anio) === anio && Number(p.semana_numero) === sem) || null;
  }

  function lineasDe(periodo) {
    if (!periodo) return [];
    return (datos.lineas || []).filter((l) => l.periodo_id === periodo.id).map((l) => ({ ...l }));
  }

  function abrirBorrador() {
    asegurarSemana();
    if (borrador && borrador.anio === semana.anio && borrador.semana_numero === semana.semana) return borrador;
    const p = periodoDe(semana.anio, semana.semana);
    const lun = lunesDeSemana(semana.anio, semana.semana);
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6);
    const bolsa = bolsaAlAbrir(p);
    borrador = {
      id: p ? p.id : null,
      anio: semana.anio,
      semana_numero: semana.semana,
      periodo_inicio: p ? p.periodo_inicio : isoLocal(lun),
      periodo_fin: p ? p.periodo_fin : isoLocal(dom),
      fecha_pago: p ? p.fecha_pago : isoLocal(dom),
      estado: p ? p.estado : "abierto",
      propinas_diarias: { lun: 0, mar: 0, mie: 0, jue: 0, vie: 0, sab: 0, dom: 0, ...(p && p.propinas_diarias) },
      propinas_bolsa_mxn: bolsa.propinas_bolsa_mxn,
      propinas_bolsa_usd: bolsa.propinas_bolsa_usd,
      propinas_efectivo_mxn: p ? num(p.propinas_efectivo_mxn) : 0,
      propinas_tarjeta_mxn: p ? num(p.propinas_tarjeta_mxn) : 0,
      tipo_cambio_usd: p && p.tipo_cambio_usd != null ? num(p.tipo_cambio_usd) : "",
      comision_propina: p ? num(p.comision_propina) : 0,
      bolsaManual: bolsa.bolsaManual,
      lineas: p ? lineasDe(p) : [],
    };
    if (!p) prefijarActivos();
    recalcular();
    return borrador;
  }

  function prefijarActivos() {
    const ya = new Set(borrador.lineas.map((l) => l.empleado));
    for (const e of datos.empleados || []) {
      if (e.activo === false || ya.has(e.nombre)) continue;
      borrador.lineas.push(lineaDeEmpleado(e));
    }
  }

  function lineaDeEmpleado(e) {
    const dias = 7;
    const base = num(e.sueldo_semanal_base);
    return {
      empleado: e.nombre, empleado_id: e.id, puesto: e.puesto || "", area: e.area || "",
      sueldo_base: base, dias_trabajados: dias, ajuste: 0,
      sueldo_bruto: sueldoPorDias(base, dias, 0),
      horas_extra: 0, pago_horas_extra: 0,
      bonos: 0, descuentos_adelantos: 0, tipo: "normal",
      puntos_propina: num(e.puntos_propina), horas_turno: num(e.horas_turno) || 8,
      propinas_pagadas: 0, propina_usd: 0, propina_manual: false, propina_nota: "",
      metodo_pago: "efectivo", monto_efectivo: 0, monto_transferencia: 0,
      imss_patronal: 0, isn_estatal: 0, notas: "",
    };
  }

  function recalcular() {
    if (!borrador.bolsaManual) borrador.propinas_bolsa_mxn = bolsaDeDias(borrador.propinas_diarias);
    borrador.lineas = repartirPropinas(borrador.lineas, borrador.propinas_bolsa_mxn);
  }

  function ventaNetaSemana(p) {
    const cortes = store.cortesEnRango(p.periodo_inicio, p.periodo_fin);
    return cortes.reduce((a, c) => a + store.ventaNetaCorte(c), 0);
  }

  function propinaTarjetaCortes(p) {
    const cortes = store.cortesEnRango(p.periodo_inicio, p.periodo_fin);
    if (!cortes.length || cortes.every((c) => c.propinas == null && c.propina_tarjeta == null)) return null;
    return cortes.reduce((a, c) => a + num(c.propinas != null ? c.propinas : c.propina_tarjeta), 0);
  }

  function barraSemana(b) {
    return `<div class="card nom-barra">
        <label class="campo nom-semana" style="margin:0">
          <span>Semana</span>
          <select id="nom-semana">${opcionesSemana()}</select>
        </label>
        <button type="button" class="btn sec chico" id="nom-nueva">+ Nueva semana</button>
        <button type="button" class="pill nom-estado ${b.estado === "pagado" ? "pagado" : ""}" id="nom-estado">${b.estado === "pagado" ? "Pagado" : "Abierto"}</button>
        <button type="button" class="btn chico" id="nom-guardar">Guardar semana</button>
        <button type="button" class="btn" id="nom-pdf" aria-label="Exportar nómina en PDF">Exportar PDF</button>
        ${b.id ? `<button type="button" class="btn peligro chico" id="nom-borrar">Borrar semana</button>` : ""}
      </div>
      <div id="nom-msg"></div>`;
  }

  function engancharSemana(cuerpo, b) {
    cuerpo.querySelector("#nom-semana").addEventListener("change", (e) => {
      const [anio, sem] = e.target.value.split("-").map(Number);
      semana = { anio, semana: sem };
      borrador = null;
      abierto = null;
      pintar();
    });
    cuerpo.querySelector("#nom-nueva").addEventListener("click", nuevaSemana);
    cuerpo.querySelector("#nom-estado").addEventListener("click", () => {
      b.estado = b.estado === "pagado" ? "abierto" : "pagado";
      pintar();
    });
    cuerpo.querySelector("#nom-guardar").addEventListener("click", () => guardar(cuerpo));
    const pdf = cuerpo.querySelector("#nom-pdf");
    if (pdf) pdf.addEventListener("click", () => exportarPdf(cuerpo));
    const borrar = cuerpo.querySelector("#nom-borrar");
    if (borrar) borrar.addEventListener("click", () => eliminarSemana(cuerpo));
  }

  function pintarNomina(cuerpo) {
    const b = abrirBorrador();
    const tot = totalesSemana(b.lineas);
    const pts = resumenPuntos(b.lineas, b.propinas_bolsa_mxn);
    const venta = ventaNetaSemana(b);
    const pct = laborPct(tot.sueldos + tot.pagoHorasExtra + tot.carga, venta);
    const sem = semaforoLabor(pct);
    const prev = semanaAnterior(b);
    const prevTot = prev ? totalesSemana(lineasDe(prev)) : null;
    const delta = prevTot && prevTot.sueldos > 0 ? (tot.sueldos - prevTot.sueldos) / prevTot.sueldos : null;
    const areas = desgloseArea(b.lineas, venta);

    cuerpo.innerHTML = `
      ${barraSemana(b)}
      <div class="nom-kpis">
        ${kpi("Nómina base", money(tot.sueldos), delta == null ? "Sin semana anterior" : `${delta >= 0 ? "▲" : "▼"} ${Math.abs(Math.round(delta * 100))}% vs semana pasada`)}
        ${kpi("Horas extras", money(tot.pagoHorasExtra), tot.horasExtra ? `${tot.horasExtra} h esta semana` : "Sin horas extras capturadas")}
        ${kpi("Bolsa de propinas", money(b.propinas_bolsa_mxn), `Valor por punto ${money(pts.valorPorPunto)} · ${pts.totalPuntos.toFixed(1)} pts`)}
        ${kpi("Gran total semana", money(tot.pagar), "Neto a pagar + propinas. La propina no es gasto.")}
        ${kpi("Costo laboral", pct == null ? "—" : Math.round(pct) + "%", sem.texto, sem.clase)}
      </div>
      <p class="sub nom-nota">Costo laboral = nómina ordinaria + horas extras + carga patronal, entre la venta sin IVA. Horas extras ${money(tot.pagoHorasExtra)} · ${tot.horasExtra} h. Finiquitos ${money(tot.finiquitos)} van aparte. ${tot.empleados} empleados.</p>
      <div class="card">
        <div class="nom-areas">${areas.map((a) => `
          <div class="nom-area"><span>${esc(a.area)}</span><b>${money(a.monto)}</b><span class="sub">${a.pct == null ? "—" : a.pct.toFixed(1) + "%"}</span></div>`).join("")}</div>
      </div>
      <div class="card nom-tabla-caja">
        <div class="nom-tabla">${b.lineas.map((l, i) => filaNomina(l, i)).join("")}</div>
        <div class="nom-cards">${b.lineas.map((l, i) => tarjetaNomina(l, i)).join("")}</div>
        <div class="nom-pie">
          <b>Total</b>
          <span>${money(tot.sueldos)} nómina</span>
          <span>${money(tot.pagoHorasExtra)} extras</span>
          <span>${money(tot.neto)} neto</span>
          <span>${money(tot.propinasMxn)} propinas</span>
          <span>${money(tot.pagar)}</span>
        </div>
        <div class="fila" style="gap:8px;margin-top:12px;flex-wrap:wrap">
          <button type="button" class="btn sec" id="nom-add" style="flex:1">Agregar empleado</button>
          <button type="button" class="btn sec" id="nom-copiar" style="flex:1">Copiar resumen</button>
        </div>
        <label class="nom-toggle"><input type="checkbox" id="nom-carga" ${verCarga ? "checked" : ""} /> Mostrar carga patronal / IMSS</label>
      </div>`;

    engancharSemana(cuerpo, b);
    cuerpo.querySelector("#nom-carga").addEventListener("change", (e) => { verCarga = e.target.checked; pintar(); });
    cuerpo.querySelector("#nom-add").addEventListener("click", agregarFila);
    cuerpo.querySelector("#nom-copiar").addEventListener("click", copiarResumen);
    engancharFilas(cuerpo);
  }

  function pintarPropinas(cuerpo) {
    const b = abrirBorrador();
    const pts = resumenPuntos(b.lineas, b.propinas_bolsa_mxn);
    const repartido = b.lineas.reduce((a, l) => a + num(l.propinas_pagadas), 0);
    const cuadra = Math.abs(repartido - num(b.propinas_bolsa_mxn)) <= 1;
    const parrot = propinaTarjetaCortes(b);
    const tarjeta = num(b.propinas_tarjeta_mxn);

    cuerpo.innerHTML = `
      ${barraSemana(b)}
      <div class="nom-kpis">
        ${kpi("Bolsa MXN", money(b.propinas_bolsa_mxn), "Se reparte por puntos")}
        ${kpi("Bolsa USD", money(b.propinas_bolsa_usd), "Si no hay tipo de cambio, se reparte en dólares")}
        ${kpi("Total puntos", pts.totalPuntos.toFixed(1), "Días × horas × puntos")}
        ${kpi("Valor por punto", money(pts.valorPorPunto), "$ / pt")}
      </div>
      <div class="card">
        <div class="nom-bolsas">
          <label class="campo"><span>Bolsa MXN</span><input id="nom-bolsa" type="number" inputmode="decimal" step="any" value="${num(b.propinas_bolsa_mxn)}" /></label>
          <label class="campo"><span>Bolsa USD</span><input id="nom-usd" type="number" inputmode="decimal" step="any" value="${num(b.propinas_bolsa_usd) || ""}" /></label>
        </div>
        <p class="sub" style="margin:0 0 6px">Desglose diario (Lun–Dom)</p>
        <div class="nom-dias">${DIAS_TIP.map((k) => `
          <label><span>${DIA_LBL[k]}</span><input data-dia="${k}" type="number" inputmode="decimal" min="0" step="any" value="${num(b.propinas_diarias[k]) || ""}" /></label>`).join("")}</div>
        <div class="nom-bolsas" style="margin-top:8px">
          <label class="campo"><span>Efectivo</span><input id="nom-ef" type="number" step="any" value="${num(b.propinas_efectivo_mxn) || ""}" /></label>
          <label class="campo"><span>Tarjeta</span><input id="nom-tj" type="number" step="any" value="${num(b.propinas_tarjeta_mxn) || ""}" /></label>
          <label class="campo"><span>Comisión</span><input id="nom-com" type="number" step="any" value="${num(b.comision_propina) || ""}" /></label>
          <label class="campo"><span>Tipo de cambio</span><input id="nom-tc" type="number" step="any" placeholder="Vacío: el dólar se reparte en dólares" value="${b.tipo_cambio_usd === "" ? "" : b.tipo_cambio_usd}" /></label>
        </div>
        <div class="nom-badges">
          <span class="pill ${cuadra ? "ok" : "mal"}">${cuadra ? "Lo repartido cuadra con la bolsa" : "Lo repartido no cuadra con la bolsa"}</span>
          ${parrot == null
            ? `<span class="pill">Sin propina de tarjeta en los cortes de esta semana</span>`
            : Math.abs(parrot - tarjeta) <= 1
              ? `<span class="pill ok">La tarjeta cuadra con los cortes</span>`
              : `<span class="pill ojo">Tarjeta ${money(tarjeta)} · cortes ${money(parrot)}</span>`}
        </div>
        <p class="sub" style="margin:8px 0 0">${esc(PUNTOS_REF)}.</p>
      </div>
      <div class="card">
        <div class="nom-tabla">${b.lineas.map((l, i) => filaPropina(l, i)).join("")}</div>
        <div class="nom-cards">${b.lineas.map((l, i) => tarjetaPropina(l, i)).join("")}</div>
      </div>`;

    engancharSemana(cuerpo, b);
    engancharDias(cuerpo);
    engancharFilas(cuerpo);
  }

  function kpi(tit, cifra, sub, tono) {
    return `<div class="nom-kpi ${tono || ""}"><span>${tit}</span><b>${cifra}</b><small>${esc(sub)}</small></div>`;
  }

  function opcionesSemana() {
    const hoy = semanaISO(new Date());
    const set = new Map();
    for (let i = 0; i < 12; i++) {
      let sem = hoy.semana - i;
      let anio = hoy.anio;
      if (sem < 1) { anio -= 1; sem += 52; }
      set.set(anio + "-" + sem, { anio, semana: sem });
    }
    for (const p of datos.periodos || []) {
      if (p.semana_numero) set.set(p.anio + "-" + p.semana_numero, { anio: p.anio, semana: p.semana_numero });
    }
    return [...set.values()]
      .sort((a, b) => b.anio - a.anio || b.semana - a.semana)
      .map((s) => `<option value="${s.anio}-${s.semana}" ${s.anio === semana.anio && s.semana === semana.semana ? "selected" : ""}>${esc(etiquetaSemana(s.anio, s.semana))}</option>`)
      .join("");
  }

  function semanaAnterior(b) {
    let sem = b.semana_numero - 1;
    let anio = b.anio;
    if (sem < 1) { anio -= 1; sem = 52; }
    return periodoDe(anio, sem);
  }

  function filaNomina(l, i) {
    const fin = esFiniquito(l);
    return `<div class="nom-bloque">
      <div class="nom-fila-cab">
        <span><b>${esc(l.empleado)}</b> <i class="nom-puesto">${esc(l.puesto || "—")}</i>${fin ? ` <i class="nom-fin">FINIQUITO</i>` : ""}</span>
        <b>${money(totalEmpleado(l))}</b>
      </div>
      <div class="nom-card-grid nom-nomina-campos">
        <label>Días<input data-i="${i}" data-c="dias_trabajados" type="number" min="0" max="10" step="0.5" value="${num(l.dias_trabajados)}" /></label>
        <label>Sueldo<input data-i="${i}" data-c="sueldo_bruto" type="number" step="any" value="${num(l.sueldo_bruto)}" /></label>
        <div class="nom-badge"><span>Propina</span><b>${money(l.propinas_pagadas)}</b></div>
      </div>
      <button type="button" class="linkbtn" data-abrir="${i}">${abierto === i ? "Cerrar" : "Ajuste, pago y notas"}</button>
      ${abierto === i ? detalleHtml(l, i) : ""}
    </div>`;
  }

  function tarjetaNomina(l, i) {
    return `<article class="nom-card">
      <header><b>${esc(l.empleado)}</b><i class="nom-puesto">${esc(l.puesto || "—")}</i>${esFiniquito(l) ? `<i class="nom-fin">FINIQUITO</i>` : ""}</header>
      <div class="nom-card-grid nom-nomina-campos">
        <label>Días<input data-i="${i}" data-c="dias_trabajados" type="number" inputmode="decimal" min="0" max="10" step="0.5" value="${num(l.dias_trabajados)}" /></label>
        <label>Sueldo<input data-i="${i}" data-c="sueldo_bruto" type="number" inputmode="decimal" step="any" value="${num(l.sueldo_bruto)}" /></label>
        <div class="nom-badge"><span>Propina</span><b>${money(l.propinas_pagadas)}</b></div>
        <div class="nom-total"><span>Total</span><b>${money(totalEmpleado(l))}</b></div>
      </div>
      <button type="button" class="linkbtn" data-abrir="${i}">${abierto === i ? "Cerrar detalle" : "Ajuste, pago y notas"}</button>
      ${abierto === i ? detalleHtml(l, i) : ""}
    </article>`;
  }

  function filaPropina(l, i) {
    return `<div class="nom-bloque">
      <div class="nom-fila-cab">
        <span><b>${esc(l.empleado)}</b> <i class="nom-puesto">${esc(l.puesto || "—")}</i>${l.propina_manual ? ` <i class="nom-puesto">a mano</i>` : ""}</span>
        <span class="sub">${puntosTotales(l).toFixed(1)} pts emp</span>
      </div>
      <div class="nom-card-grid nom-propina-campos">
        <label>Días<input data-i="${i}" data-c="dias_trabajados" type="number" min="0" max="10" step="0.5" value="${num(l.dias_trabajados)}" /></label>
        <label>Horas<input data-i="${i}" data-c="horas_turno" type="number" step="any" value="${num(l.horas_turno) || 8}" /></label>
        <label>Puntos<input data-i="${i}" data-c="puntos_propina" type="number" step="any" value="${num(l.puntos_propina)}" /></label>
        <label>Propina<input data-i="${i}" data-c="propinas_pagadas" type="number" step="any" value="${num(l.propinas_pagadas)}" /></label>
      </div>
      ${l.propina_manual ? `<button type="button" class="btn sec chico" data-auto="${i}">Auto</button>` : ""}
    </div>`;
  }

  function tarjetaPropina(l, i) {
    return `<article class="nom-card">
      <header><b>${esc(l.empleado)}</b><i class="nom-puesto">${esc(l.puesto || "—")}</i>${l.propina_manual ? `<i class="nom-puesto">a mano</i>` : ""}</header>
      <div class="nom-card-grid">
        <label>Días<input data-i="${i}" data-c="dias_trabajados" type="number" inputmode="decimal" min="0" max="10" step="0.5" value="${num(l.dias_trabajados)}" /></label>
        <label>Horas<input data-i="${i}" data-c="horas_turno" type="number" inputmode="decimal" step="any" value="${num(l.horas_turno) || 8}" /></label>
        <label>Puntos<input data-i="${i}" data-c="puntos_propina" type="number" inputmode="decimal" step="any" value="${num(l.puntos_propina)}" /></label>
        <div class="nom-badge"><span>Pts emp</span><b>${puntosTotales(l).toFixed(1)}</b></div>
        <label>Propina<input data-i="${i}" data-c="propinas_pagadas" type="number" inputmode="decimal" step="any" value="${num(l.propinas_pagadas)}" /></label>
      </div>
      ${l.propina_manual ? `<button type="button" class="btn sec chico" data-auto="${i}">Auto</button>` : ""}
    </article>`;
  }

  function detalleHtml(l, i) {
    return `<div class="nom-detalle">
      <label>Sueldo base<input data-i="${i}" data-c="sueldo_base" type="number" step="any" value="${num(l.sueldo_base)}" /></label>
      <label>Ajuste / bono<input data-i="${i}" data-c="ajuste" type="number" step="any" value="${num(l.ajuste)}" /></label>
      <label>Bono extra<input data-i="${i}" data-c="bonos" type="number" step="any" value="${num(l.bonos)}" /></label>
      <label>Horas extras<input data-i="${i}" data-c="horas_extra" type="number" min="0" step="any" value="${horasExtra(l)}" /></label>
      <label>Pago horas extras<input data-i="${i}" data-c="pago_horas_extra" type="number" min="0" step="any" value="${pagoHorasExtra(l)}" /></label>
      <label>Adelanto<input data-i="${i}" data-c="descuentos_adelantos" type="number" step="any" value="${num(l.descuentos_adelantos)}" /></label>
      <label>Propina USD<input data-i="${i}" data-c="propina_usd" type="number" step="any" value="${num(l.propina_usd)}" /></label>
      <label>Pago<select data-i="${i}" data-c="metodo_pago">
        ${["efectivo", "transferencia", "mixto"].map((m) => `<option ${l.metodo_pago === m ? "selected" : ""}>${m}</option>`).join("")}
      </select></label>
      ${l.metodo_pago === "mixto" ? `<label>Efectivo<input data-i="${i}" data-c="monto_efectivo" type="number" step="any" value="${num(l.monto_efectivo)}" /></label>
        <label>Transferencia<input data-i="${i}" data-c="monto_transferencia" type="number" step="any" value="${num(l.monto_transferencia)}" /></label>` : ""}
      ${verCarga ? `<label>IMSS patronal<input data-i="${i}" data-c="imss_patronal" type="number" step="any" value="${num(l.imss_patronal)}" /></label>
        <label>ISN<input data-i="${i}" data-c="isn_estatal" type="number" step="any" value="${num(l.isn_estatal)}" /></label>` : ""}
      <label class="nom-ancho">Nota<input data-i="${i}" data-c="notas" value="${esc(l.notas || "")}" /></label>
      <div class="nom-ancho fila" style="gap:8px;flex-wrap:wrap">
        <button type="button" class="btn sec chico" data-fin="${i}">${esFiniquito(l) ? "Quitar finiquito" : "Marcar finiquito"}</button>
        <button type="button" class="btn sec chico" data-quitar="${i}">Quitar de esta semana</button>
      </div>
      <p class="sub nom-ancho" style="margin:0">Neto ${money(netoAPagar(l))} · nómina ${money(num(l.sueldo_bruto) + num(l.bonos))} · horas extras ${money(pagoHorasExtra(l))}. El adelanto baja lo que se entrega, no el gasto.</p>
    </div>`;
  }

  function engancharDias(cuerpo) {
    cuerpo.querySelectorAll("[data-dia]").forEach((inp) => inp.addEventListener("change", () => {
      borrador.propinas_diarias[inp.dataset.dia] = num(inp.value);
      borrador.bolsaManual = false;
      recalcular();
      pintar();
    }));
    const bolsa = cuerpo.querySelector("#nom-bolsa");
    if (bolsa) bolsa.addEventListener("change", () => {
      borrador.propinas_bolsa_mxn = num(bolsa.value);
      borrador.bolsaManual = true;
      recalcular();
      pintar();
    });
    [["#nom-ef", "propinas_efectivo_mxn"], ["#nom-tj", "propinas_tarjeta_mxn"], ["#nom-usd", "propinas_bolsa_usd"], ["#nom-com", "comision_propina"]].forEach(([sel, campo]) => {
      const n = cuerpo.querySelector(sel);
      if (n) n.addEventListener("change", () => { borrador[campo] = num(n.value); });
    });
    const tc = cuerpo.querySelector("#nom-tc");
    if (tc) tc.addEventListener("change", () => { borrador.tipo_cambio_usd = tc.value === "" ? "" : num(tc.value); });
  }

  function engancharFilas(cuerpo) {
    cuerpo.querySelectorAll("[data-abrir]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.abrir);
      abierto = abierto === i ? null : i;
      pintar();
    }));
    cuerpo.querySelectorAll("[data-c]").forEach((inp) => inp.addEventListener("change", () => cambiar(Number(inp.dataset.i), inp.dataset.c, inp.value)));
    cuerpo.querySelectorAll("[data-fin]").forEach((b) => b.addEventListener("click", () => {
      const l = borrador.lineas[Number(b.dataset.fin)];
      l.tipo = esFiniquito(l) ? "normal" : "finiquito";
      pintar();
    }));
    cuerpo.querySelectorAll("[data-auto]").forEach((b) => b.addEventListener("click", () => {
      borrador.lineas[Number(b.dataset.auto)].propina_manual = false;
      recalcular();
      pintar();
    }));
    cuerpo.querySelectorAll("[data-quitar]").forEach((b) => b.addEventListener("click", () => {
      borrador.lineas.splice(Number(b.dataset.quitar), 1);
      abierto = null;
      recalcular();
      pintar();
    }));
  }

  function cambiar(i, campo, valor) {
    const l = borrador.lineas[i];
    if (!l) return;
    if (campo === "notas" || campo === "metodo_pago") l[campo] = valor;
    else l[campo] = num(valor);
    if (campo === "sueldo_base" || campo === "dias_trabajados" || campo === "ajuste") {
      l.dias_trabajados = Math.max(0, Math.min(10, num(l.dias_trabajados)));
      l.sueldo_bruto = sueldoPorDias(l.sueldo_base, l.dias_trabajados, l.ajuste);
    }
    if (campo === "sueldo_bruto") l.ajuste = ajusteParaBruto(l.sueldo_base, l.dias_trabajados, l.sueldo_bruto);
    if (campo === "propinas_pagadas") l.propina_manual = true;
    if (campo !== "propinas_pagadas") recalcular();
    pintar();
  }

  function nuevaSemana() {
    const hoy = semanaISO(new Date());
    semana = hoy;
    borrador = null;
    const b = abrirBorrador();
    if (!b.lineas.length) prefijarActivos();
    recalcular();
    pintar();
  }

  function agregarFila() {
    const nombre = prompt("Nombre del empleado");
    if (!nombre) return;
    const e = (datos.empleados || []).find((x) => x.nombre === nombre.trim());
    borrador.lineas.push(e ? lineaDeEmpleado(e) : lineaDeEmpleado({ nombre: nombre.trim(), sueldo_semanal_base: 0, puntos_propina: 0, horas_turno: 8 }));
    recalcular();
    pintar();
  }

  async function guardar(cuerpo) {
    const msg = cuerpo.querySelector("#nom-msg");
    try {
      const id = await guardarSemana(borrador, borrador.lineas);
      borrador.id = id;
      datos = await cargarNomina();
      await store.refrescarNominaResumen();
      borrador = null;
      pintar();
      const m = el.querySelector("#nom-msg");
      if (m) m.innerHTML = `<div class="ok-box">Semana guardada.</div>`;
    } catch (e) {
      if (msg) msg.innerHTML = `<div class="error-box">No pude guardar: ${esc(e.message || e)}</div>`;
    }
  }

  async function exportarPdf(cuerpo) {
    const btn = cuerpo.querySelector("#nom-pdf");
    const msg = cuerpo.querySelector("#nom-msg");
    const txt = btn ? btn.textContent : "";
    if (btn) { btn.disabled = true; btn.textContent = "Generando…"; }
    try {
      const b = abrirBorrador();
      const { modo } = await exportarNominaPdf({
        restaurante: nombreRestaurante(store.state.config, store.state.orgNombre),
        periodo: b,
        lineas: b.lineas,
      });
      if (msg && modo === "descargado") msg.innerHTML = `<div class="ok-box">PDF listo para descargar o compartir.</div>`;
      if (msg && modo === "compartido") msg.innerHTML = `<div class="ok-box">PDF listo para enviar.</div>`;
    } catch (e) {
      if (msg) msg.innerHTML = `<div class="error-box">No pude generar el PDF: ${esc(e.message || e)}</div>`;
    } finally {
      if (btn) { btn.disabled = false; btn.textContent = txt || "Exportar PDF"; }
    }
  }

  async function eliminarSemana(cuerpo) {
    if (!borrador || !borrador.id) return;
    if (!confirm("¿Borrar esta semana de nómina? Las líneas de esa semana también se quitan.")) return;
    const msg = cuerpo.querySelector("#nom-msg");
    try {
      await borrarSemana(borrador.id);
      datos = await cargarNomina();
      await store.refrescarNominaResumen();
      borrador = null;
      semana = null;
      pintar();
    } catch (e) {
      if (msg) msg.innerHTML = `<div class="error-box">No pude borrar: ${esc(e.message || e)}</div>`;
    }
  }

  async function copiarResumen() {
    const b = borrador;
    const tot = totalesSemana(b.lineas);
    const lineas = b.lineas.map((l) => `${l.empleado}: ${money(totalEmpleado(l))}${pagoHorasExtra(l) ? ` (extras ${money(pagoHorasExtra(l))})` : ""}${esFiniquito(l) ? " (finiquito)" : ""}`).join("\n");
    const txt = `${etiquetaSemana(b.anio, b.semana_numero)}\nNómina base ${money(tot.sueldos)}\nHoras extras ${money(tot.pagoHorasExtra)}\nPropinas ${money(tot.propinasMxn)}\nTotal ${money(tot.pagar)}\n\n${lineas}`;
    try { await navigator.clipboard.writeText(txt); } catch (_) { prompt("Copia el resumen", txt); }
  }

  function opcionesArea(actual) {
    const id = actual || "";
    return `<option value="">Elegir área</option>` + AREAS_NOMINA.map((a) =>
      `<option value="${a.id}" ${id === a.id ? "selected" : ""}>${a.nombre}</option>`).join("");
  }

  function pintarEmpleados(cuerpo) {
    const xs = datos.empleados || [];
    cuerpo.innerHTML = `
      ${avisoEmp ? `<div class="ok-box" role="status" style="margin-bottom:12px">${esc(avisoEmp)}</div>` : ""}
      <div class="card">
        <h2>Empleados</h2>
        <p class="sub" style="margin-top:-6px">${esc(PUNTOS_REF)}.</p>
        <div class="nom-emp-form">
          <label class="campo"><span>Nombre</span><input id="e-nom" /></label>
          <label class="campo"><span>Puesto</span><input id="e-pto" /></label>
          <label class="campo"><span>Área</span><select id="e-area">${opcionesArea("")}</select></label>
          <label class="campo"><span>Sueldo semanal</span><input id="e-sue" type="number" step="any" /></label>
          <label class="campo"><span>Puntos</span><input id="e-pts" type="number" step="any" value="0" /></label>
          <label class="campo"><span>Horas</span><input id="e-hrs" type="number" step="any" value="8" /></label>
        </div>
        <button type="button" class="btn" id="e-add">Agregar empleado</button>
        <div id="e-msg"></div>
      </div>
      <div class="card">
        ${xs.length ? xs.map((e) => `<div class="nom-emp">
          <div class="nom-emp-quien"><b>${esc(e.nombre)}</b><span class="sub">${esc(e.puesto || "Sin puesto")} · ${esc(nombreArea(e.area))}</span></div>
          <div class="nom-emp-n"><b>${money(e.sueldo_semanal_base)}</b><span class="sub">${num(e.puntos_propina)} pts · ${e.activo === false ? "Inactivo" : "Activo"}</span></div>
          <div class="nom-emp-acc">
            <button type="button" class="btn sec chico" data-edit="${esc(e.id)}">Editar</button>
            <button type="button" class="btn peligro chico" data-del="${esc(e.id)}">Borrar</button>
          </div>
        </div>`).join("") : `<p class="sub" style="margin:0">Todavía no hay empleados en el catálogo.</p>`}
      </div>`;
    cuerpo.querySelector("#e-add").addEventListener("click", async () => {
      try {
        await guardarEmpleado({
          nombre: cuerpo.querySelector("#e-nom").value,
          puesto: cuerpo.querySelector("#e-pto").value,
          area: cuerpo.querySelector("#e-area").value,
          sueldo_semanal_base: cuerpo.querySelector("#e-sue").value,
          puntos_propina: cuerpo.querySelector("#e-pts").value,
          horas_turno: cuerpo.querySelector("#e-hrs").value,
          activo: true,
        });
        avisoEmp = "Empleado agregado.";
        datos = await cargarNomina();
        await store.refrescarNominaResumen();
        pintar();
      } catch (e) {
        cuerpo.querySelector("#e-msg").innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
      }
    });
    cuerpo.querySelectorAll("[data-edit]").forEach((b) => b.addEventListener("click", () => {
      const e = xs.find((x) => x.id === b.dataset.edit);
      if (e) abrirEdicion(e);
    }));
    cuerpo.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      const e = xs.find((x) => x.id === b.dataset.del);
      if (e) confirmarBorrado(e);
    }));
  }

  function abrirEdicion(emp) {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `
      <div class="modal" role="dialog" aria-labelledby="nom-edit-tit">
        <h2 id="nom-edit-tit">Editar empleado</h2>
        <label class="campo"><span>Nombre</span><input id="ed-nom" value="${esc(emp.nombre)}" /></label>
        <label class="campo"><span>Puesto</span><input id="ed-pto" value="${esc(emp.puesto || "")}" /></label>
        <label class="campo"><span>Área</span><select id="ed-area">${opcionesArea(areaNomina(emp.area))}</select></label>
        <label class="campo"><span>Sueldo semanal base</span><input id="ed-sue" type="number" step="any" value="${num(emp.sueldo_semanal_base)}" /></label>
        <label class="campo"><span>Puntos de propina</span><input id="ed-pts" type="number" step="any" value="${num(emp.puntos_propina)}" /></label>
        <label class="campo"><span>Horas por turno</span><input id="ed-hrs" type="number" step="any" value="${num(emp.horas_turno) || 8}" /></label>
        <label class="campo"><span>Estado</span><select id="ed-act">
          <option value="1" ${emp.activo === false ? "" : "selected"}>Activo</option>
          <option value="0" ${emp.activo === false ? "selected" : ""}>Inactivo</option>
        </select></label>
        <label class="campo"><span>Notas</span><input id="ed-not" value="${esc(emp.notas || "")}" /></label>
        <div id="ed-msg"></div>
        <button type="button" class="btn" id="ed-guardar">Guardar cambios</button>
        <button type="button" class="btn sec" id="ed-cerrar" style="margin-top:8px">Cancelar</button>
      </div>`;
    document.body.appendChild(bg);
    const cerrar = () => bg.remove();
    bg.addEventListener("click", (ev) => { if (ev.target === bg) cerrar(); });
    bg.querySelector("#ed-cerrar").addEventListener("click", cerrar);
    bg.querySelector("#ed-nom").focus();
    bg.querySelector("#ed-guardar").addEventListener("click", async () => {
      const btn = bg.querySelector("#ed-guardar");
      btn.disabled = true;
      btn.textContent = "Guardando…";
      try {
        await guardarEmpleado({
          id: emp.id,
          nombre: bg.querySelector("#ed-nom").value,
          puesto: bg.querySelector("#ed-pto").value,
          area: bg.querySelector("#ed-area").value,
          sueldo_semanal_base: bg.querySelector("#ed-sue").value,
          puntos_propina: bg.querySelector("#ed-pts").value,
          horas_turno: bg.querySelector("#ed-hrs").value,
          activo: bg.querySelector("#ed-act").value === "1",
          notas: bg.querySelector("#ed-not").value,
        });
        cerrar();
        avisoEmp = `Se guardaron los cambios de ${bg.querySelector("#ed-nom").value.trim() || emp.nombre}. Las semanas ya guardadas no se modifican.`;
        datos = await cargarNomina();
        await store.refrescarNominaResumen();
        pintar();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = "Guardar cambios";
        bg.querySelector("#ed-msg").innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
      }
    });
  }

  function confirmarBorrado(emp) {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `
      <div class="modal" role="dialog" aria-labelledby="nom-del-tit">
        <h2 id="nom-del-tit">Borrar empleado</h2>
        <p>${esc(avisoBorrarEmpleado(emp.nombre))}</p>
        <div id="del-msg"></div>
        <button type="button" class="btn peligro" id="del-si">Sí, borrar a ${esc(emp.nombre)}</button>
        <button type="button" class="btn sec" id="del-no" style="margin-top:8px">Cancelar</button>
      </div>`;
    document.body.appendChild(bg);
    const cerrar = () => bg.remove();
    bg.addEventListener("click", (ev) => { if (ev.target === bg) cerrar(); });
    bg.querySelector("#del-no").addEventListener("click", cerrar);
    bg.querySelector("#del-si").addEventListener("click", async () => {
      const btn = bg.querySelector("#del-si");
      btn.disabled = true;
      btn.textContent = "Borrando…";
      try {
        await borrarEmpleado(emp.id);
        cerrar();
        avisoEmp = `${emp.nombre} ya no está en el catálogo. Las semanas guardadas siguen igual.`;
        datos = await cargarNomina();
        await store.refrescarNominaResumen();
        pintar();
      } catch (e) {
        btn.disabled = false;
        btn.textContent = `Sí, borrar a ${emp.nombre}`;
        bg.querySelector("#del-msg").innerHTML = `<div class="error-box">${esc(e.message || e)}</div>`;
      }
    });
  }

  return () => { vivo = false; };
}
