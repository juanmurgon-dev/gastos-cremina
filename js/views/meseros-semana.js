// Meseros de la semana. Una tabla, tres números, una tendencia contra
// la semana anterior de ESA persona, y un solo destacado.
//
// Los datos son el Reporte de usuarios de Parrot, un archivo por día:
// Órdenes cerradas = órdenes atendidas, Venta total = venta,
// ticket = venta ÷ órdenes. Vive en meseros_dia (una fila por día y
// usuario). La pantalla vieja, la de ordenes_mesero, sigue en el código
// y se prende aparte con v.meseros.
//
// Gerencia no compite. La lista de nombres excluidos es de este
// restaurante (config.meseros.excluidos) y la puede editar un jefe.
import * as store from "../store.js";
import { money, num } from "../store.js";
import { ic } from "../iconos.js";
import {
  alertasTicket, motivoVacio, normNombre, ranking,
} from "../meseros-calculo.js";

const esc = (s) => String(s == null ? "" : s)
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function lunesDe(d) {
  const x = new Date(d);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  x.setHours(0, 0, 0, 0);
  return x;
}
function iso(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function rango(off) {
  const lun = lunesDe(new Date());
  lun.setDate(lun.getDate() - off * 7);
  const dom = new Date(lun);
  dom.setDate(lun.getDate() + 6);
  return { desde: iso(lun), hasta: iso(dom), lun };
}

function tendencia(t) {
  if (t == null) return `<span class="sub">sin su semana previa</span>`;
  const pct = Math.round(t * 100);
  if (Math.abs(pct) < 1) return `<span class="sub">igual que su semana pasada</span>`;
  const sube = pct > 0;
  const verbo = sube ? "subió" : "bajó";
  return `<span class="tend ${sube ? "tend-sube" : "tend-baja"}" aria-label="${verbo} ${Math.abs(pct)} por ciento contra su semana pasada">${sube ? "▲" : "▼"} ${Math.abs(pct)}%</span>`;
}

export function render(el) {
  let off = 0;
  let cache = { clave: "", actual: [], previo: [], error: null, cargando: true };
  let vivo = true;
  const unsub = store.subscribe(() => pintar());
  cargar();

  async function cargar() {
    const ahora = rango(off);
    const antes = rango(off + 1);
    const clave = ahora.desde;
    cache = { clave, actual: [], previo: [], error: null, cargando: true };
    pintar();
    const [a, p] = await Promise.all([
      leer(ahora.desde, ahora.hasta),
      leer(antes.desde, antes.hasta),
    ]);
    if (!vivo || cache.clave !== clave) return;
    const error = a.error || p.error;
    cache = {
      clave,
      actual: a.filas,
      previo: p.filas,
      error,
      cargando: false,
    };
    pintar();
  }

  function leer(desde, hasta) {
    if (Array.isArray(store.state.meserosDiaDemo)) {
      const filas = store.state.meserosDiaDemo.filter((r) => r.fecha >= desde && r.fecha <= hasta);
      return Promise.resolve({ filas, error: null });
    }
    return store.cargarMeserosDia(desde, hasta);
  }

  function pintar() {
    const r = rango(off);
    const excluidos = store.meserosExcluidos();
    const filas = ranking({ actual: cache.actual, previo: cache.previo, excluidos });
    const destacado = filas.find((f) => f.ordenes > 0) || null;
    const alertas = store.esJefe() ? alertasTicket(filas) : [];
    const vacio = motivoVacio({ filas: cache.actual, excluidos });
    const faltaTabla = cache.error && /meseros_dia|schema cache|does not exist|relation/i.test(cache.error.message || "");

    el.innerHTML = `
      <div class="card" style="padding:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <button type="button" class="btn sec chico" id="sem-ant" aria-label="Semana anterior">${ic("izq", 16)}</button>
          <div style="flex:1;text-align:center">
            <div style="font-weight:700;font-size:14px">${esc(store.etiquetaSemana(r.lun))}</div>
            <div class="sub" style="font-size:11px">${off === 0 ? "Esta semana" : "Semana cerrada"}</div>
          </div>
          <button type="button" class="btn sec chico" id="sem-sig" aria-label="Semana siguiente"${off === 0 ? " disabled" : ""}>${ic("der", 16)}</button>
        </div>
      </div>
      ${cuerpo()}
      ${store.esJefe() ? editorExcluidos(excluidos) : ""}`;

    el.querySelector("#sem-ant").addEventListener("click", () => { off++; cargar(); });
    const sig = el.querySelector("#sem-sig");
    if (sig && off > 0) sig.addEventListener("click", () => { off = Math.max(0, off - 1); cargar(); });
    const btnEx = el.querySelector("#abrir-excluidos");
    if (btnEx) btnEx.addEventListener("click", () => abrirExcluidos(excluidos));

    function cuerpo() {
      if (cache.cargando) return `<div class="vacio">Cargando la semana…</div>`;
      if (faltaTabla) return vacioCaja(
        "Todavía no llega el reporte de usuarios. Cuando se cargue cada día, aquí ves venta, órdenes y ticket.");
      if (cache.error) return `<div class="error-box" role="alert">No pude leer los meseros. ${esc(cache.error.message || "")}</div>`;
      if (vacio === "solo-excluidos") return vacioCaja(
        "Esta semana las órdenes quedaron en usuarios que no compiten. Cada mesero tiene que cobrar con su propio usuario de Parrot.");
      if (vacio) return vacioCaja(
        "Esta semana no hay meseros en el ranking. Cada mesero tiene que cobrar con su propio usuario de Parrot. Si todo se cobra con una sola cuenta, aquí no hay a quién comparar.");
      return `
        ${destacado ? tarjetaDestacado(destacado) : ""}
        ${alertas.map(alertaHtml).join("")}
        <div class="card" style="padding-bottom:6px">
          <h2 style="margin-bottom:2px">La semana</h2>
          <p class="sub" style="margin:0 0 8px">Venta, órdenes cerradas y ticket. La flecha es contra la semana pasada de esa persona.</p>
          <div class="mesero-tabla" role="table" aria-label="Meseros de la semana">
            <div class="mesero-fila mesero-head" role="row">
              <span role="columnheader">Mesero</span>
              <span role="columnheader">Venta</span>
              <span role="columnheader">Órdenes</span>
              <span role="columnheader">Ticket</span>
            </div>
            ${filas.map((f, i) => filaHtml(f, i === 0 && f === destacado)).join("")}
          </div>
        </div>`;
    }
  }

  function abrirExcluidos(actual) {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    const pintarModal = (nombres, msg) => {
      bg.innerHTML = `
        <div class="modal" role="dialog" aria-labelledby="ex-tit">
          <h2 id="ex-tit">Quién no compite</h2>
          <p class="sub" style="margin-top:0">Estos usuarios de Parrot no entran al ranking ni a la alerta. Sirve para gerencia y para cuentas que no son de un mesero.</p>
          <ul id="ex-lista" style="list-style:none;padding:0;margin:0 0 12px">
            ${nombres.length ? nombres.map((n) => `
              <li style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--divider)">
                <span style="flex:1">${esc(n)}</span>
                <button type="button" class="btn sec chico" data-quitar="${esc(n)}">Quitar</button>
              </li>`).join("") : `<li class="sub">Nadie excluido. Todo el que cobre entra al ranking.</li>`}
          </ul>
          <label class="campo"><span>Nombre tal como sale en Parrot</span>
            <input id="ex-nuevo" autocomplete="off" placeholder="Nombre y apellido" />
          </label>
          <button type="button" class="btn" id="ex-agregar">Agregar</button>
          ${msg ? `<div class="error-box" style="margin-top:10px">${esc(msg)}</div>` : ""}
          <button type="button" class="btn sec" id="ex-cerrar" style="margin-top:8px">Cerrar</button>
        </div>`;
      bg.querySelector("#ex-cerrar").addEventListener("click", () => bg.remove());
      bg.addEventListener("click", (e) => { if (e.target === bg) bg.remove(); });
      bg.querySelector("#ex-agregar").addEventListener("click", () => cambiar([...nombres, bg.querySelector("#ex-nuevo").value]));
      bg.querySelector("#ex-nuevo").addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); cambiar([...nombres, e.target.value]); }
      });
      bg.querySelectorAll("[data-quitar]").forEach((b) => b.addEventListener("click", () => {
        const k = normNombre(b.dataset.quitar);
        cambiar(nombres.filter((n) => normNombre(n) !== k));
      }));
    };
    async function cambiar(nombres) {
      try {
        await store.guardarMeserosExcluidos(nombres);
        pintarModal(store.meserosExcluidos(), "");
        pintar();
      } catch (e) {
        pintarModal(nombres, (e && e.message) || "No pude guardar la lista.");
      }
    }
    document.body.appendChild(bg);
    pintarModal(actual, "");
    const input = bg.querySelector("#ex-nuevo");
    if (input) input.focus();
  }

  return () => { vivo = false; unsub(); };
}

function vacioCaja(texto) {
  return `<div class="card"><h2>Meseros</h2><p class="sub" style="margin:0">${esc(texto)}</p></div>`;
}

function tarjetaDestacado(f) {
  return `<div class="slab" aria-label="Mesero de la semana">
    <div class="sub" style="text-transform:uppercase;letter-spacing:.08em;font-size:10.5px;font-weight:700">Mesero de la semana</div>
    <div style="font-size:22px;font-weight:800;letter-spacing:-.02em;margin-top:2px">${esc(f.nombre)}</div>
    <p style="margin:6px 0 0;font-size:14px">Reconoce a ${esc(f.nombre)} en la junta: es quien más vendió. ${pesos(f.venta)} en ${f.ordenes} órdenes, ticket ${f.ordenes > 0 ? pesos(f.ticket) : "—"}.</p>
    <div style="margin-top:6px">${tendencia(f.tendencia)}</div>
  </div>`;
}

function alertaHtml(a) {
  const pct = Math.round(a.brecha * 100);
  return `<div class="aviso-box" role="status">
    <span>${ic("alerta", 18)}</span>
    <span>Habla con <b>${esc(a.nombre)}</b>: su ticket va en <b>${money(a.ticket)}</b>, ${pct}% debajo del equipo (${money(a.equipo)}). Revisa si está descontando de más o no está ofreciendo lo de siempre.</span>
  </div>`;
}

function pesos(n) {
  return "$" + Math.round(num(n)).toLocaleString("es-MX");
}

function filaHtml(f, esDestacado) {
  const marca = esDestacado
    ? `<span class="sub" style="display:block">de la semana · ${tendencia(f.tendencia)}</span>`
    : `<span class="sub" style="display:block">${tendencia(f.tendencia)}</span>`;
  return `<div class="mesero-fila${esDestacado ? " es-destacado" : ""}" role="row">
    <span role="cell"><b>${esc(f.nombre)}</b>${marca}</span>
    <span role="cell" class="num">${pesos(f.venta)}</span>
    <span role="cell" class="num">${f.ordenes}</span>
    <span role="cell" class="num">${f.ordenes > 0 ? pesos(f.ticket) : "—"}</span>
  </div>`;
}

function editorExcluidos(nombres) {
  const cuantos = nombres.length
    ? `${nombres.length} fuera del ranking`
    : "Nadie fuera del ranking";
  return `<button type="button" class="btn sec" id="abrir-excluidos" style="margin-top:4px">${ic("usuarios", 16)} Quién no compite · ${esc(cuantos)}</button>`;
}
