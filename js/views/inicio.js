// Pantalla de Inicio: resumen de la semana (venta, gasto, costo %), comparación
// con semanas pasadas, proyección de cierre de semana y avance de la meta.
import * as store from "../store.js";
import { money, num } from "../store.js";
import * as dashCompras from "./dash-compras.js";
import * as info from "../info.js";
import * as plan from "../plan.js";
import { ic } from "../iconos.js";

// Inicio se adapta al ROL: compras ve su tablero; los demás (owner/gerente/
// staff/single-tenant) ven el resumen financiero de siempre.
export function render(el) {
  let sub = null, rolActual = "__none__";
  const unsub = store.subscribe(evaluar);
  evaluar();
  function evaluar() {
    const rol = store.state.miRol;
    if (rol === rolActual) return;         // el rol no cambió → no re-montar
    rolActual = rol;
    if (typeof sub === "function") { try { sub(); } catch (e) {} }
    el.innerHTML = "";
    sub = (rol === "compras") ? dashCompras.render(el) : renderOwner(el);
  }
  return () => { if (typeof sub === "function") { try { sub(); } catch (e) {} } unsub(); };
}

function kmoney(n) {
  const a = Math.abs(n);
  if (a >= 1e6) return "$" + (Math.trunc(n / 1000) / 1000).toFixed(3).replace(/\.?0+$/, "") + "M";
  if (a >= 1000) return "$" + (n / 1000).toFixed(1) + "k";
  return "$" + Math.round(n);
}

const DIAS_S = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const MES_S = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
function fechaCorta(iso) {
  const d = new Date(iso + "T00:00");
  return `${DIAS_S[d.getDay()]} ${store.fechaDMA(d)}`;
}
function esAyer(iso) {
  const h = new Date(); h.setHours(0, 0, 0, 0); h.setDate(h.getDate() - 1);
  return iso === `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}
function opac(v, max) { return (0.4 + 0.6 * (v / (max || 1))).toFixed(2); }
function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }

const ES_CORTESIA = /pan de cortes[íi]a|propina/i;   // cortesía y propina no cuentan como venta
const CAT_BEBIDA = new Set(["Barra de Café", "Bebidas"]);
// Nombres que son CATEGORÍAS del reporte, no productos. Si aparecen como "producto"
// es basura de una importación vieja (la tabla de categorías se coló) → se ignoran.
const CATEGORIAS_NOMBRE = new Set(["desayunos", "comida", "comidas", "entradas", "postres",
  "barra de café", "barra de cafe", "bebidas", "bebida", "refrescos", "mimosas", "extras", "otros",
  "total productos", "sin variante"]);
const esCategoriaNombre = (n) => CATEGORIAS_NOMBRE.has(String(n || "").trim().toLowerCase());
// "Cayendo" se enfoca solo en cocina (comida y desayuno) y nunca cuenta el consumo de colaboradores.
const ES_COMIDA_CAT = new Set(["desayunos", "desayuno", "comida", "comidas"]);
const esComidaCat = (c) => ES_COMIDA_CAT.has(String(c || "").trim().toLowerCase());
const ES_COLABORADOR = /colaborador/i;

// Grupo modificador "principal" de un platillo/bebida (Tipo → Sabor; evita leche/temperatura).
const ES_SECUNDARIO = /leche|fr[íi]o|caliente|shot|cold foam|temperatura/i;
function elegirGrupo(grupos) {
  const unidades = (g) => grupos[g].reduce((a, r) => a + store.num(r.unidades), 0);
  // Quita leche/temperatura PRIMERO (para no confundir "Tipo de leche" con el tipo de bebida).
  const pool = Object.keys(grupos).filter((n) => !ES_SECUNDARIO.test(n));
  const base = pool.length ? pool : Object.keys(grupos);
  let cand = base.filter((n) => n.toLowerCase().startsWith("tipo"));
  if (!cand.length) cand = base.filter((n) => n.toLowerCase().startsWith("sabor"));
  if (!cand.length) cand = base;
  return cand.sort((a, b) => unidades(b) - unidades(a))[0];
}
// El tipo/variante más vendido de un producto en un periodo ("qué tipo de chilaquiles/bebida").
function topVariante(producto, periodo) {
  if (!store.usaVariantes()) return null;   // en modo "solo artículo" no hay variantes que mostrar
  const key = (producto || "").trim().toLowerCase();
  const vars = (store.state.variantes || []).filter((v) =>
    (v.producto || "").trim().toLowerCase() === key && v.periodo === periodo && !ES_CORTESIA.test(v.opcion || ""));
  if (!vars.length) return null;
  const grupos = {};
  for (const v of vars) (grupos[v.grupo] = grupos[v.grupo] || []).push(v);
  const gname = elegirGrupo(grupos);
  const top = (grupos[gname] || []).slice().sort((a, b) => store.num(b.unidades) - store.num(a.unidades))[0];
  return top ? { grupo: gname, opcion: top.opcion, u: store.num(top.unidades) } : null;
}

// Más vendidos (platillo y bebida) del periodo más reciente con datos.
function topProductos() {
  const prod = (store.state.productos || []).filter((p) =>
    !ES_CORTESIA.test(p.producto || "") && !ES_CORTESIA.test(p.categoria || "") && !esCategoriaNombre(p.producto));
  if (!prod.length) return null;
  const pmap = new Map();
  for (const p of prod) if (!pmap.has(p.periodo)) pmap.set(p.periodo, p.desde);
  const periodos = [...pmap.entries()].sort((a, b) => (a[1] < b[1] ? 1 : -1));
  const periodo = periodos.length ? periodos[0][0] : null;
  const agg = new Map();
  for (const p of prod) {
    if (p.periodo !== periodo) continue;
    const k = p.producto || "—";
    const a = agg.get(k) || { producto: k, cat: p.categoria || "Otros", u: 0, venta: 0 };
    a.u += store.num(p.cantidad); a.venta += store.num(p.venta);
    agg.set(k, a);
  }
  const arr = [...agg.values()];
  if (!arr.length) return null;
  const top = arr.slice().sort((a, b) => b.u - a.u);
  const topPlatillos = arr.filter((x) => !CAT_BEBIDA.has(x.cat)).sort((a, b) => b.u - a.u).slice(0, 3);
  const topBebidas = arr.filter((x) => CAT_BEBIDA.has(x.cat)).sort((a, b) => b.u - a.u).slice(0, 3);
  for (const x of [...topPlatillos, ...topBebidas]) x.tipo = topVariante(x.producto, periodo); // su tipo/sabor
  return { periodo, top, topPlatillos, topBebidas, topFood: topPlatillos[0] || null, topBebida: topBebidas[0] || null };
}

// Movimientos de venta entre el periodo reciente y el anterior:
//  · Caídas: productos de buena venta (>15/sem) que bajaron ≥15%.
//  · Subidas ("ojo del bueno"): productos que subieron ≥15%.
const MIN_VENTA = 15;   // arriba de 15 vendidos por semana = producto que sí importa
function movimientosProductos() {
  const prod = (store.state.productos || []).filter((p) =>
    !ES_CORTESIA.test(p.producto || "") && !ES_CORTESIA.test(p.categoria || "") && !esCategoriaNombre(p.producto));
  if (!prod.length) return null;
  const pmap = new Map();
  for (const p of prod) if (!pmap.has(p.periodo)) pmap.set(p.periodo, p.desde);
  const periodos = [...pmap.entries()].sort((a, b) => (a[1] < b[1] ? 1 : -1)).map((e) => e[0]);
  if (periodos.length < 2) return null;             // se necesitan 2 periodos para comparar
  const cur = periodos[0], prev = periodos[1];
  // Solo comparamos SEMANAS CONSECUTIVAS. Si la semana anterior no tiene datos de producto
  // cargados, NO comparamos contra una semana lejana (daría caídas/subidas falsas).
  const diasGap = Math.round((new Date(pmap.get(cur) + "T00:00") - new Date(pmap.get(prev) + "T00:00")) / 86400000);
  if (diasGap > 10) return null;
  const agg = (per) => {
    const m = new Map();
    for (const p of prod) if (p.periodo === per) {
      const k = p.producto || "—";
      const a = m.get(k) || { u: 0, cat: p.categoria || "Otros" };
      a.u += store.num(p.cantidad); m.set(k, a);
    }
    return m;
  };
  const A = agg(prev), B = agg(cur);
  const caidas = [], subidas = [];
  for (const nombre of new Set([...A.keys(), ...B.keys()])) {
    const av = A.get(nombre) ? A.get(nombre).u : 0;
    const bv = B.get(nombre) ? B.get(nombre).u : 0;
    const cat = (B.get(nombre) || A.get(nombre)).cat;
    if (av <= 0) continue;                           // sin base previa no hay %
    if (Math.max(av, bv) < MIN_VENTA) continue;      // debe ser de buena venta
    const chg = (bv - av) / av;
    if (chg <= -0.15) caidas.push({ nombre, cat, prev: av, cur: bv, drop: chg });
    else if (chg >= 0.15) subidas.push({ nombre, cat, prev: av, cur: bv, rise: chg });
  }
  // "Cayendo" se enfoca solo en cocina (comida y desayuno) y excluye el consumo de colaboradores.
  const caidasCocina = caidas.filter((x) => esComidaCat(x.cat) && !ES_COLABORADOR.test(x.nombre));
  caidasCocina.sort((a, b) => a.drop - b.drop);      // mayor caída primero
  subidas.sort((a, b) => b.rise - a.rise);           // mayor subida primero
  return { cur, prev, caidas: caidasCocina, subidas };
}

// Insumo en el que más gastas y el que más subió de precio.
function insumosDestacados() {
  // Solo insumos de COSTO DE VENTA (comida/barra); no gastos operativos/fijos como gas, luz o renta.
  const ins = store.preciosPorInsumo().filter((i) => i.tipo === "costo de venta");
  if (!ins.length) return null;
  const conGasto = ins.map((i) => ({ ...i, gasto: (i.registros || []).reduce((a, r) => a + store.num(r.monto), 0) }));
  const masGasto = conGasto.slice().sort((a, b) => b.gasto - a.gasto)[0] || null;
  // El que más subió, pero solo si el alza es de al menos $1 (no centavos).
  const masSubio = ins.filter((i) => i.veces >= 2 && i.cambio >= 1)
    .sort((a, b) => b.cambio - a.cambio)[0] || null;
  return { masGasto, masSubio };
}

// Marcas de línea. Sustituyen a los emoji: un emoji lo dibuja el sistema
// operativo — se ve distinto en iOS y en Android y mete color fuera de la
// paleta. Estas heredan el color que les pasemos y siempre pesan igual.
const marca = (n, col, px = 15) => `<span class="i-ic" style="color:${col};margin-right:7px">${ic(n, px)}</span>`;
const M = {
  alerta: marca("alerta", "var(--rojo)"),
  baja:   marca("baja",   "var(--rojo)"),
  sube:   marca("sube",   "var(--verde)"),
  precio: marca("sube",   "var(--ambar)"),
  compra: marca("ticket", "var(--gris)"),
  meta:   marca("idea",   "var(--ambar)"),
  bien:   marca("ok",     "var(--verde)")
};

// Mini-tarjeta para los vistazos operativos.
function tile(icon, label, big, sub, color, tip) {
  return `<div style="background:var(--superficie-2);border:1px solid var(--linea);border-radius:8px;padding:13px 14px;min-width:0">
    <div class="sub" style="font-size:10.5px;font-weight:600;text-transform:uppercase;letter-spacing:.08em">${icon}${label}${tip ? info.iconoTip(tip) : ""}</div>
    <div style="font-size:16px;font-weight:700;letter-spacing:-.01em;margin-top:3px;line-height:1.2;color:${color || "var(--tinta)"};overflow-wrap:anywhere">${big}</div>
    <div class="sub" style="font-size:12px;margin-top:3px">${sub}</div>
  </div>`;
}
function grid2(tiles) {
  const cols = tiles.length > 1 ? "minmax(0,1fr) minmax(0,1fr)" : "minmax(0,1fr)";
  return `<div style="display:grid;grid-template-columns:${cols};gap:10px">${tiles.join("")}</div>`;
}

// "De un vistazo": pulso DIARIO (venta de ayer) + lo que sube/baja de venta en
// la semana y tu insumo clave.
function cardVistazo(tp, ins, cd, pulso) {
  const tiles = [];
  // ── Pulso diario: venta del último día con corte (lo único que sí es diario) ──
  if (pulso) {
    const lbl = esAyer(pulso.fecha) ? "Venta de ayer" : `Venta · ${fechaCorta(pulso.fecha)}`;
    const diaSem = DIAS_S[new Date(pulso.fecha + "T00:00").getDay()];
    let sub2, col2;
    if (pulso.tienePrev && pulso.prevVenta > 0) {
      const chg = (pulso.venta - pulso.prevVenta) / pulso.prevVenta;
      col2 = chg >= 0 ? "var(--verde)" : "var(--rojo)";
      sub2 = `${chg >= 0 ? "▲" : "▼"} ${Math.round(Math.abs(chg) * 100)}% vs ${diaSem} pasado (${kmoney(pulso.prevVenta)})`;
    } else {
      sub2 = `${fechaCorta(pulso.fecha)} · sin comparación`;
      col2 = "var(--tinta)";
    }
    tiles.push(tile(marca("reloj", "var(--gris)", 13), lbl, money(pulso.venta), sub2, col2,
      { t: "Venta del día", q: "La venta del último día que ya tiene corte de caja cargado.",
        d: `Día tomado: ${fechaCorta(pulso.fecha)}. Se compara contra el mismo día (${diaSem}) de la semana pasada. Sale de tus cortes de caja.` }));
  }
  if (cd && cd.subidas.length) {
    const s = cd.subidas[0];
    tiles.push(tile(marca("sube", "var(--verde)", 13), "Subiendo · semana", esc(s.nombre),
      `▲ ${Math.round(s.rise * 100)}% · ${Math.round(s.prev)}→${Math.round(s.cur)} vendidos`, "var(--verde)",
      { t: "Subiendo · semana", q: "El producto que más creció en unidades vendidas.",
        c: "Compara las unidades de la semana reciente contra la anterior (subió ≥15%).",
        d: `Semanas comparadas: ${cd.cur} (reciente) vs ${cd.prev} (anterior). Sale de tus reportes de venta por producto.` }));
  }
  if (cd && cd.caidas.length) {
    const c = cd.caidas[0];
    tiles.push(tile(marca("baja", "var(--rojo)", 13), "Cayendo · semana", esc(c.nombre),
      `▼ ${Math.round(Math.abs(c.drop) * 100)}% · ${Math.round(c.prev)}→${Math.round(c.cur)} vendidos`, "var(--rojo)",
      { t: "Cayendo · semana", q: "El platillo de cocina que más bajó en unidades.",
        c: "Solo Comida y Desayunos; excluye bebidas, postres y consumo de colaboradores (cayó ≥15%).",
        d: `Semanas comparadas: ${cd.cur} (reciente) vs ${cd.prev} (anterior). Sale de tus reportes de venta por producto.` }));
  }
  if (ins && ins.masSubio) tiles.push(tile(marca("sube", "var(--ambar)", 13), "Insumo que más subió", esc(ins.masSubio.nombre),
    `▲ ${money(ins.masSubio.cambio)} · ${money(ins.masSubio.precioActual)}${ins.masSubio.unidad ? "/" + esc(ins.masSubio.unidad) : ""}`, "var(--rojo)",
    { t: "Insumo que más subió", q: "El insumo de costo de venta cuyo precio más aumentó.",
      c: "Compara el precio de su compra más reciente contra la anterior.",
      d: "Sale de TODOS tus tickets (histórico, no una sola semana). Solo insumos de costo de venta, no gas/luz/renta." }));
  if (ins && ins.masGasto) tiles.push(tile(marca("ventas", "var(--gris)", 13), "En lo que más gastas", esc(ins.masGasto.nombre),
    `${kmoney(ins.masGasto.gasto)} · ${ins.masGasto.veces} compra(s)`, "var(--naranja)",
    { t: "En lo que más gastas", q: "El insumo de costo de venta en el que llevas más dinero.",
      c: "Suma el monto de todas tus compras de ese insumo.",
      d: "Sale de TODOS tus tickets cargados (histórico, no una sola semana). Solo insumos de costo de venta." }));
  if (!tiles.length) return "";   // sin movimientos ni insumos → no muestres tarjeta vacía
  return `<div class="card"><h2 style="margin-bottom:11px">De un vistazo</h2>${grid2(tiles)}</div>`;
}

// Δ % entre actual y anterior; bueno=verde según el tipo de dato.
function delta(actual, previo, subeEsBueno, etiqueta) {
  if (!previo) return "";
  const p = (actual - previo) / previo * 100;
  if (Math.abs(p) < 0.5) return `<span class="sub">= igual</span>`;
  const sube = p > 0;
  const bueno = sube === subeEsBueno;
  const col = bueno ? "var(--verde)" : "var(--rojo)";
  return `<span style="color:${col};font-size:12px">${sube ? "▲" : "▼"} ${Math.abs(Math.round(p))}% ${etiqueta || "vs. sem. pasada"}</span>`;
}

// ─────────── Tablero por periodo (Semana / Mes / Año) ───────────
const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
// Categorías de venta → área del negocio (para el ingreso por área).
const CAT_A_AREA = (() => {
  const m = {};
  ["desayunos", "comida", "comidas", "postres", "entradas"].forEach((c) => (m[c] = "cocina"));
  ["café", "cafe", "barra de café", "barra de cafe", "bebidas", "bebida", "mimosas", "refrescos", "refresco"].forEach((c) => (m[c] = "barra"));
  return m;
})();
const areaDeCategoria = (cat) => CAT_A_AREA[String(cat || "").trim().toLowerCase()] || null;
// Clasifica un producto a área por su NOMBRE (cuando la venta viene de variantes_venta,
// que no trae categoría). Barra = café/bebidas; todo lo demás, cocina.
const BARRA_KW = /latte|caf[eé]|americano|capuc|cappu|espresso|expresso|mocha|moka|\bchai\b|matcha|cortado|flat white|frapp|cold brew|\bt[eé]\b|tonic|spritz|limonada|jugo|\bagua\b|refresco|coca|fanta|sprite|mimosa|michelada|cerveza|\bvino\b|smoothie|malteada|soda|jamaica|horchata|kombucha|bebida/i;
const areaDeProductoNombre = (nombre) => (BARRA_KW.test(String(nombre || "")) ? "barra" : "cocina");

// ¿Esta fila de venta cae en el rango? Si trae 'fecha' es de un día concreto.
// Si no la trae es el CONSOLIDADO de su semana, y solo cuenta cuando el rango
// abarca la semana entera — si no, al ver un solo día le colgaríamos la venta
// de toda la semana. Antes se filtraba por 'desde' (el lunes), así que al ver
// el martes no entraba nada y el área salía "sin ingreso".
function ventaEnRango(row, desde, hasta) {
  if (row.fecha) return row.fecha >= desde && row.fecha <= hasta;
  if (!row.desde) return false;
  return row.desde >= desde && (row.hasta || row.desde) <= hasta;
}

const isoDe = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseFecha = (s) => new Date(s + "T00:00");
function lunesDeInicio(d) { const x = new Date(d); const g = (x.getDay() + 6) % 7; x.setDate(x.getDate() - g); x.setHours(0, 0, 0, 0); return x; }

// Rango [desde,hasta] + etiquetas para un modo y offset (0 = periodo actual).
function rangoPeriodo(modo, off) {
  const hoy = new Date();
  if (modo === "dia") {
    const d = new Date(hoy); d.setDate(hoy.getDate() - off);
    const iso = isoDe(d);
    return { desde: iso, hasta: iso, etiqueta: store.fechaDMA(d), corta: store.fechaDMA(d), esActual: off === 0 };
  }
  if (modo === "mes") {
    const m = new Date(hoy.getFullYear(), hoy.getMonth() - off, 1);
    const fin = new Date(m.getFullYear(), m.getMonth() + 1, 0);
    return { desde: isoDe(m), hasta: isoDe(fin), etiqueta: `${MES_LARGO[m.getMonth()]} ${m.getFullYear()}`, corta: `${MES_S[m.getMonth()]} ${String(m.getFullYear()).slice(2)}`, esActual: off === 0 };
  }
  if (modo === "año") {
    const y = hoy.getFullYear() - off;
    return { desde: `${y}-01-01`, hasta: `${y}-12-31`, etiqueta: String(y), corta: String(y), esActual: off === 0 };
  }
  const lun = lunesDeInicio(hoy); lun.setDate(lun.getDate() - off * 7);
  const dom = new Date(lun); dom.setDate(lun.getDate() + 6);
  return { desde: isoDe(lun), hasta: isoDe(dom), lunes: lun, etiqueta: `${store.fechaDMA(lun)} – ${store.fechaDMA(dom)}`, corta: store.fechaDMA(lun), esActual: off === 0 };
}

// Ingreso (cortes) + gasto (tickets) de un rango de fechas.
function agregarRango(desde, hasta) {
  const cortes = store.cortesEnRango(desde, hasta);
  // ingreso = venta sin IVA (la base de la utilidad y de los %).
  // ingresoConIva = la venta del corte, para que cuadre con caja.
  const ingresoConIva = cortes.reduce((a, c) => a + num(c.ventas_total), 0);
  const ingreso = cortes.reduce((a, c) => a + store.ventaNetaCorte(c), 0);
  const ts = store.ticketsEnRango(desde, hasta);
  const gasto = ts.reduce((a, t) => a + store.gastoTicket(t), 0);
  const gastoVar = ts.reduce((a, t) => a + store.gastoVariable(t), 0);
  // Un ticket guardado sin desglose de líneas no se puede repartir entre
  // insumo y operativo, así que cuenta completo como variable. Es la única
  // forma de no esconder gasto, pero infla el food cost — y hay que decirlo
  // en vez de dejar que el número mienta en silencio.
  const sinDesglose = ts.filter((t) => !(t.lineas || []).length);
  const montoSinDesglose = sinDesglose.reduce((a, t) => a + num(t.total), 0);
  return { ingreso, ingresoConIva, gasto, gastoVar, sinDesglose: sinDesglose.length, montoSinDesglose };
}

// Comensales + ticket promedio de un rango. La venta sale del reporte (encabezado);
// si no la trae, cae a la venta de los cortes de caja del rango.
// soloUnDia = para la columna "Día" (cuenta solo registros de un día, no semanales).
function metricasKpi(desde, hasta, soloUnDia = false) {
  const k = store.kpisEnRango(desde, hasta, soloUnDia);
  const venta = k.venta > 0 ? k.venta : agregarRango(desde, hasta).ingreso;
  return {
    comensales: k.comensales, cuentas: k.cuentas, venta,
    tPersona: k.comensales > 0 ? venta / k.comensales : 0,
    tCuenta: k.cuentas > 0 ? venta / k.cuentas : 0,
  };
}
// Flecha de tendencia vs el periodo anterior (arriba = verde, abajo = rojo).
function trendKpi(cur, prev) {
  if (!prev || prev <= 0 || !cur) return "";
  const chg = (cur - prev) / prev * 100;
  if (Math.abs(chg) < 1) return ` <span style="color:var(--gris);font-size:10px">→</span>`;
  const up = chg > 0;
  return ` <span style="color:${up ? "var(--verde)" : "var(--rojo)"};font-size:10px;font-weight:700">${up ? "▲" : "▼"}${Math.abs(Math.round(chg))}%</span>`;
}

// Orden de las tarjetas del Inicio (lo acomoda el usuario con ▲▼; se guarda por dispositivo).
const ORDEN_DEFAULT = ["utilidad", "comensales", "rentabilidad", "tendencia", "actuar", "vistazo", "meta"];
function cargarOrden() {
  let ord = [];
  try { const s = JSON.parse(localStorage.getItem("platify.inicio.orden")); if (Array.isArray(s)) ord = s.filter((k) => ORDEN_DEFAULT.includes(k)); } catch (_) { /* sin storage */ }
  for (const k of ORDEN_DEFAULT) if (!ord.includes(k)) ord.push(k);   // agrega tarjetas nuevas al final
  // El plan manda al final: una tarjeta que este restaurante no tiene se cae
  // aunque su orden guardado la traiga de antes. Así, apagar un destino se
  // nota de inmediato y no depende de limpiar el localStorage de cada quien.
  return ord.filter((k) => plan.ve("c." + k));
}
function guardarOrden(ord) { try { localStorage.setItem("platify.inicio.orden", JSON.stringify(ord)); } catch (_) { /* sin storage */ } }

// ── Comensales por canal (comedor vs para-llevar) ───────────────
// Sale del reporte de órdenes, que es la única fuente que distingue el canal.
// Se pide aparte y en diferido: son cuatro números y no vale la pena cargar
// miles de órdenes al abrir la app. La clave evita pedirlo dos veces.
let canalClave = null, canalDatos = null;
function pedirCanal(desde, hasta, repintar) {
  const clave = desde + "|" + hasta;
  if (canalClave === clave) return;
  canalClave = clave;                     // se marca ANTES de pedir: si no, cada
  canalDatos = null;                      // repintado dispararía otra consulta
  store.comensalesPorCanal(desde, hasta)
    .then((d) => { if (canalClave === clave) { canalDatos = d; repintar(); } })
    .catch(() => {});
}

function bloqueCanal(c, modoLbl) {
  if (!c) return "";
  const tot = c.comedor + c.llevar;
  if (!tot) return "";
  const pct = (v) => Math.round(v / tot * 100);
  const tp = (venta, gente) => gente > 0 ? money(venta / gente) : "—";
  const st = (etq, n, p, sub) => `<div class="stat" style="min-width:0">
    <div class="n" style="font-size:clamp(15px,5vw,21px)">${n.toLocaleString("es-MX")}</div>
    <div class="l">${etq} · ${p}%</div>
    <div class="sub" style="font-size:10.5px;margin-top:2px">${sub}</div></div>`;
  return `<div style="border-top:1px solid var(--linea);margin-top:14px;padding-top:12px">
    <div class="sub" style="margin:0 0 8px">Dónde estuvo la gente${info.iconoTip({
      t: "Comensales por canal",
      q: "Cuántas personas comieron en la casa y cuántas se lo llevaron.",
      c: "Personas de órdenes cerradas con venta, partidas por el tipo de orden de Parrot: Comedor o Para llevar.",
      d: "Sale del reporte de órdenes (el Excel de 2 hojas), no del reporte de productos — es el único que distingue el canal. Si el número no cuadra con los comensales de arriba, es porque ese sale del encabezado del otro reporte.",
    })}</div>
    <div class="row-stats">
      ${st("En mesa", c.comedor, pct(c.comedor), `${c.ctasComedor} mesas · ${tp(c.ventaComedor, c.comedor)} p/persona`)}
      ${st("Para llevar", c.llevar, pct(c.llevar), `${c.ctasLlevar} órdenes · ${tp(c.ventaLlevar, c.llevar)} p/persona`)}
    </div>
  </div>`;
}


function metaCostoPct() {
  const c = num(store.state.config && store.state.config.costoVarPct);
  return c > 0 ? c : 35;
}

function estadoCosto(pct, meta, hayVenta, esActual = true) {
  if (!hayVenta) return {
    clase: "estado-vacio", titulo: "Falta la venta", pct: "—",
    detalle: esActual
      ? "Sin cortes de esta semana no se puede decir si el gasto va bien."
      : "Esa semana no tiene cortes de caja.",
    hacer: esActual
      ? "Carga el corte del día. El gasto en insumos ya está, la venta no."
      : "No hay venta cargada para decidir sobre esa semana.",
  };
  const redondo = Math.round(pct);
  const metaR = Math.round(meta);
  if (pct <= meta) return {
    clase: "estado-bien", titulo: "Dentro de la meta", pct: redondo + "%",
    detalle: `Va en ${redondo}%. La meta es ${metaR}%. El % usa venta sin IVA.`,
    hacer: esActual
      ? "Sigue capturando los tickets de hoy para que este número no se atrase."
      : "Esa semana cerró dentro de la meta.",
  };
  return {
    clase: "estado-mal", titulo: "Arriba de la meta", pct: redondo + "%",
    detalle: `Va en ${redondo}%. La meta es ${metaR}%. El % usa venta sin IVA.`,
    hacer: esActual
      ? "El gasto se está comiendo la venta. Revisa lo que subió de precio y frena lo que no sea urgente."
      : "El gasto se comió la venta. Conviene no repetir ese patrón.",
  };
}

function flecha(delta, { puntos = false, invertida = false } = {}) {
  if (delta == null || !isFinite(delta)) return `<span class="sub">sin comparación</span>`;
  const n = puntos ? Math.round(delta) : Math.round(delta * 100);
  if (Math.abs(n) < 1) return `<span class="sub">igual</span>`;
  const sube = n > 0;
  const mal = invertida ? sube : !sube;
  const verbo = sube ? "subió" : "bajó";
  const unidad = puntos ? (Math.abs(n) === 1 ? "punto" : "puntos") : "por ciento";
  return `<span class="${mal ? "tend-baja" : "tend-sube"}" aria-label="${verbo} ${Math.abs(n)} ${unidad}">${sube ? "▲" : "▼"} ${Math.abs(n)}${puntos ? " pts" : "%"}</span>`;
}

function diasDeSemana(lun) {
  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const d = Math.floor((hoy - lun) / 86400000) + 1;
  return Math.max(1, Math.min(7, d));
}

// Últimas 8 semanas, de la más vieja a la de hoy. La semana en curso compara
// contra los MISMOS días de la anterior; una semana cerrada, contra la cerrada.
function serieOcho() {
  const lun0 = lunesDeInicio(new Date());
  const dias = diasDeSemana(lun0);
  const out = [];
  for (let i = 7; i >= 0; i--) {
    const lun = new Date(lun0); lun.setDate(lun0.getDate() - i * 7);
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6);
    const desde = isoDe(lun), hasta = isoDe(dom);
    const full = agregarRango(desde, hasta);
    const parcial = store.semanaParcial(lun, i === 0 ? dias : 7);
    out.push({
      desde, hasta, lun, esActual: i === 0, dias: i === 0 ? dias : 7,
      ingreso: full.ingreso, gastoVar: full.gastoVar,
      pct: full.ingreso > 0 ? full.gastoVar / full.ingreso * 100 : null,
      pIngreso: parcial.venta, pGasto: parcial.gastoVar,
      pPct: parcial.venta > 0 ? parcial.gastoVar / parcial.venta * 100 : null,
    });
  }
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    const prev = out[i - 1];
    if (s.esActual) {
      const ant = store.semanaParcial(new Date(s.lun.getTime() - 7 * 86400000), s.dias);
      s.dVenta = ant.venta > 0 ? (s.pIngreso - ant.venta) / ant.venta : null;
      s.dPct = ant.venta > 0 && s.pPct != null ? s.pPct - (ant.gastoVar / ant.venta * 100) : null;
    } else if (prev && prev.ingreso > 0) {
      s.dVenta = (s.ingreso - prev.ingreso) / prev.ingreso;
      s.dPct = s.pct != null && prev.pct != null ? s.pct - prev.pct : null;
    } else {
      s.dVenta = null; s.dPct = null;
    }
  }
  return out;
}

function alzasRecientes() {
  const limite = isoDe(new Date(Date.now() - 60 * 86400000));
  return store.preciosPorInsumo()
    .filter((i) => i.tipo === "costo de venta" && i.veces >= 2 && i.variacion >= 0.08)
    .filter((i) => {
      const f = i.registros && i.registros[0] && i.registros[0].fecha;
      return f && f >= limite;
    })
    .sort((a, b) => b.variacion - a.variacion)
    .slice(0, 5);
}

function filasProducto(rows) {
  const base = rows.filter((p) =>
    !ES_CORTESIA.test(p.producto || "") && !ES_CORTESIA.test(p.categoria || "") && !esCategoriaNombre(p.producto));
  const diarios = base.filter((p) => p.fecha);
  const fuente = diarios.length ? diarios : base.filter((p) => !p.fecha);
  const agg = new Map();
  for (const p of fuente) {
    if (CAT_BEBIDA.has(p.categoria)) continue;
    const k = p.producto || "—";
    const a = agg.get(k) || { producto: k, u: 0, venta: 0 };
    a.u += num(p.cantidad); a.venta += num(p.venta);
    agg.set(k, a);
  }
  return [...agg.values()].filter((x) => x.u > 0).sort((a, b) => b.u - a.u).slice(0, 5);
}

function productosDeSemana(desde, hasta) {
  return (store.state.productos || []).filter((p) => {
    if (p.fecha) return p.fecha >= desde && p.fecha <= hasta;
    return false;
  });
}
function agregadoSemanal(desde, hasta) {
  return (store.state.productos || []).filter((p) =>
    !p.fecha && p.desde && p.desde >= desde && (p.hasta || p.desde) <= hasta);
}

// La semana en curso usa filas diarias (fecha puesta). Si todavía no hay,
// el agregado viejo de esa semana (fecha vacía). Si tampoco, la última
// semana que sí tenga, marcada como atrasada para no decidir con datos viejos
// creyendo que son de hoy.
function platillosDeLaSemana(desde, hasta) {
  const diarios = productosDeSemana(desde, hasta);
  const propios = diarios.length ? filasProducto(diarios) : filasProducto(agregadoSemanal(desde, hasta));
  if (propios.length) return { filas: propios, desde, hasta, viejo: false };
  const lun0 = lunesDeInicio(parseFecha(desde));
  for (let i = 1; i <= 8; i++) {
    const lun = new Date(lun0); lun.setDate(lun0.getDate() - i * 7);
    const dom = new Date(lun); dom.setDate(lun.getDate() + 6);
    const d = isoDe(lun), h = isoDe(dom);
    const dias = productosDeSemana(d, h);
    const filas = dias.length ? filasProducto(dias) : filasProducto(agregadoSemanal(d, h));
    if (filas.length) return { filas, desde: d, hasta: h, viejo: true };
  }
  return { filas: [], desde, hasta, viejo: false };
}

function avisosParaActuar() {
  const semanas = store.ventasSemanas(14);
  const wk = semanas[0], prevWk = semanas[1] || null;
  const baseNeta = wk.ventaNeta || 0;
  const cWk = baseNeta > 0 ? (wk.gastoVar ?? wk.gasto) / baseNeta * 100 : 0;
  const metaWk = store.metaDeSemana(wk.desde);
  const gfSem = store.gastoFijoMensual(wk.lunes) / 30 * 7;
  const contrib = 1 - (num(store.state.config.costoVarPct) || 26) / 100;
  const beDia = contrib > 0.02 ? (gfSem / contrib) / 7 : 0;
  const diasWk = Math.min(7, Math.max(1, Math.floor((new Date() - wk.lunes) / 86400000) + 1));
  const ventaDiaAct = wk.venta > 0 ? wk.venta / diasWk : 0;
  const tp = topProductos(), ins = insumosDestacados(), cd = movimientosProductos();
  const acc = [];
  if (metaWk > 0 && wk.gastoVar > metaWk) acc.push(`${M.alerta}Te pasaste de tu meta de compras por <b>${money(wk.gastoVar - metaWk)}</b>. Frena pedidos que no sean urgentes.`);
  const pred = store.prediccionCompras();
  if (pred.pendientes.length) {
    const nombres = pred.pendientes.slice(0, 3).map((x) => esc(x.nombre)).join(", ");
    acc.push(pred.seValePasar
      ? `${M.compra}Vas en <b>${money(pred.gastoSemana)}</b> de tu meta <b>${money(pred.meta)}</b>, pero según tu ritmo aún te falta pedir <b>${nombres}</b> (~${money(pred.costoPendiente)}). Ojo, te pasarías del presupuesto.`
      : `${M.compra}Según tu ritmo de compras, aún te falta pedir <b>${nombres}</b> (~${money(pred.costoPendiente)}).`);
  }
  if (baseNeta > 0 && cWk > 45) acc.push(`${M.alerta}Tus compras de costo de venta van en <b>${Math.round(cWk)}%</b> de la venta sin IVA (sano ≤35%). Sube precio, ajusta porciones o baja mermas.`);
  const antLun = new Date(wk.lunes); antLun.setDate(antLun.getDate() - 7);
  const antPar = store.semanaParcial(antLun, diasWk);
  const estePar = store.semanaParcial(wk.lunes, diasWk);
  if (antPar.venta > 0 && (estePar.venta - antPar.venta) / antPar.venta <= -0.12)
    acc.push(`${M.baja}La venta bajó <b>${Math.round(Math.abs((estePar.venta - antPar.venta) / antPar.venta * 100))}%</b> contra los mismos ${diasWk} días de la semana pasada. Activa una promo o busca a tus clientes frecuentes.`);
  if (cd && cd.caidas.length) { const c = cd.caidas[0]; acc.push(`${M.baja}<b>${esc(c.nombre)}</b> se vendía bien y cayó <b>${Math.round(Math.abs(c.drop) * 100)}%</b> (${Math.round(c.prev)}→${Math.round(c.cur)}). ¿Se agotó, subió de precio o hay que promocionarlo?`); }
  if (cd && cd.subidas.length) { const s = cd.subidas[0]; acc.push(`${M.sube}<b>${esc(s.nombre)}</b> subió <b>${Math.round(s.rise * 100)}%</b> en ventas (${Math.round(s.prev)}→${Math.round(s.cur)}). ¡Ojo del bueno! Dale más salida mientras está caliente.`); }
  if (ins && ins.masSubio) acc.push(`${M.precio}<b>${esc(ins.masSubio.nombre)}</b> subió <b>${money(ins.masSubio.cambio)}</b> por ${esc(ins.masSubio.unidad || "unidad")}. Renegocia con tu proveedor o ajústalo en el menú.`);
  if (tp && (tp.topFood || tp.topBebida)) { const names = [tp.topFood && tp.topFood.producto, tp.topBebida && tp.topBebida.producto].filter(Boolean).map(esc).join(" y "); acc.push(`${M.sube}Empuja <b>${names}</b>: es lo que más vendes. Recomiéndalo u ofrécelo en combo.`); }
  if (wk.venta > 0 && beDia > 0 && ventaDiaAct > 0 && ventaDiaAct < beDia) acc.push(`${M.meta}Necesitas vender <b>${money(beDia)}/día</b> para no perder; vas en <b>${money(ventaDiaAct)}/día</b>. Enfócate en subir el ticket promedio.`);
  if (!acc.length) acc.push(`${M.bien}Vas en rango sano. Mantén el ritmo y registra tus cortes cada día.`);
  return acc.slice(0, 3);
}

function bloqueComensales(desde, hasta) {
  const rPrev = { desde: isoDe(new Date(parseFecha(desde).getTime() - 7 * 86400000)), hasta: isoDe(new Date(parseFecha(hasta).getTime() - 7 * 86400000)) };
  const km = metricasKpi(desde, hasta);
  const kmPrev = metricasKpi(rPrev.desde, rPrev.hasta);
  if (!(km.comensales > 0 || km.cuentas > 0)) return "";
  return `<div class="card">
    <h2 style="margin-bottom:4px">Comensales y ticket promedio</h2>
    <div class="row-stats">
      <div class="stat"><div class="n">${km.comensales || "—"}</div><div class="l">Comensales${trendKpi(km.comensales, kmPrev.comensales)}</div></div>
      <div class="stat"><div class="n">${km.tPersona > 0 ? money(km.tPersona) : "—"}</div><div class="l">Por persona${trendKpi(km.tPersona, kmPrev.tPersona)}</div></div>
      <div class="stat"><div class="n">${km.tCuenta > 0 ? money(km.tCuenta) : "—"}</div><div class="l">Por cuenta${trendKpi(km.tCuenta, kmPrev.tCuenta)}</div></div>
    </div>
    ${bloqueCanal(canalDatos, "de la semana")}
  </div>`;
}

function bloqueRentabilidad(desde, hasta) {
  const spa = store.sumaPor(store.lineasVariablesEnRango(desde, hasta), "area");
  const gastoArea = { cocina: spa.cocina || 0, barra: spa.barra || 0 };
  const ingArea = { cocina: 0, barra: 0 };
  for (const p of store.state.productos || []) {
    if (!ventaEnRango(p, desde, hasta)) continue;
    if (ES_CORTESIA.test(p.producto || "") || ES_CORTESIA.test(p.categoria || "")) continue;
    const a = areaDeCategoria(p.categoria);
    if (a) ingArea[a] += num(p.venta);
  }
  if (!ingArea.cocina && !ingArea.barra) {
    for (const v of store.state.variantes || []) {
      if (!ventaEnRango(v, desde, hasta)) continue;
      if (ES_CORTESIA.test(v.producto || "") || ES_CORTESIA.test(v.opcion || "")) continue;
      ingArea[areaDeProductoNombre(v.producto)] += num(v.venta);
    }
  }
  const fila = (nom, ing, gas) => {
    const margen = ing > 0 ? Math.round((ing - gas) / ing * 100) : null;
    const mcol = margen == null ? "var(--gris)" : margen >= 60 ? "var(--verde)" : margen >= 40 ? "var(--amarillo)" : "var(--rojo)";
    return `<div class="kv"><span class="k">${nom}</span><span class="v" style="color:${mcol}">${margen == null ? "sin ingreso" : "deja " + margen + "%"}</span></div>`;
  };
  return `<div class="card">
    <h2>Rentabilidad por área</h2>
    <p class="sub" style="margin-top:-6px">¿Te deja más la cocina o la barra?</p>
    ${(ingArea.cocina || gastoArea.cocina) ? fila("Cocina", ingArea.cocina, gastoArea.cocina) : ""}
    ${(ingArea.barra || gastoArea.barra) ? fila("Barra", ingArea.barra, gastoArea.barra) : ""}
    ${!(ingArea.cocina || ingArea.barra || gastoArea.cocina || gastoArea.barra) ? `<p class="sub">Sin datos por área esta semana.</p>` : ""}
  </div>`;
}

// "7–13 dic" o "30 nov – 6 dic". El lunes abre la semana.
function etiquetaSemanaHumana(lun) {
  const dom = new Date(lun);
  dom.setDate(lun.getDate() + 6);
  if (lun.getMonth() === dom.getMonth()) {
    return `Semana ${lun.getDate()}–${dom.getDate()} ${MES_S[lun.getMonth()]}`;
  }
  return `Semana ${lun.getDate()} ${MES_S[lun.getMonth()]} – ${dom.getDate()} ${MES_S[dom.getMonth()]}`;
}
function etqBarra(lun) {
  const dom = new Date(lun);
  dom.setDate(lun.getDate() + 6);
  if (lun.getMonth() === dom.getMonth()) return `${lun.getDate()}–${dom.getDate()} ${MES_S[lun.getMonth()]}`;
  return `${lun.getDate()} ${MES_S[lun.getMonth()]}`;
}

// Inicio: el tablero de la semana (las mismas cuentas de antes) al frente,
// con flechas para ver cualquier semana pasada. Las alertas de 3.408
// quedan compactas debajo, y solo hablan de hoy cuando estás en la semana en curso.
function renderOwner(el) {
  let off = 0;
  const unsub = store.subscribe(pintar);
  pintar();

  function pintar() {
    if (!store.state.listo) { el.innerHTML = `<div class="vacio">Cargando…</div>`; return; }
    const r = rangoPeriodo("semana", off);
    const prev = rangoPeriodo("semana", off + 1);
    const hoy = store.hoyISO();
    const esActual = off === 0;
    const finReal = (esActual && r.hasta > hoy) ? hoy : r.hasta;
    if (plan.ve("c.comensales")) pedirCanal(r.desde, finReal, pintar);

    // Mismas cuentas que el tablero de antes de 3.408: la semana completa
    // (de lunes a domingo). En la semana en curso los días que faltan no
    // tienen cortes, así que el número es lo que va de la semana.
    const per = agregarRango(r.desde, r.hasta);
    const ingreso = per.ingreso, gasto = per.gasto, gastoVar = per.gastoVar;
    const foodCost = ingreso > 0 ? gastoVar / ingreso * 100 : 0;
    const dias = Math.max(1, Math.round((parseFecha(finReal) - parseFecha(r.desde)) / 86400000) + 1);
    const veFijos = store.puedeVerGastosFijos();
    const fijos = veFijos ? store.gastoFijoMensual(parseFecha(r.desde)) / 30 * dias : 0;
    const utilidad = ingreso - gasto - fijos;
    const sinDatos = ingreso === 0 && gasto === 0;
    const colU = sinDatos ? "var(--gris)" : utilidad > 0 ? "var(--verde)" : utilidad < 0 ? "var(--rojo)" : "var(--tinta)";
    const verdicto = sinDatos ? "Sin datos en esta semana" : utilidad > 0 ? "Vas ganando" : utilidad < 0 ? "Vas perdiendo" : "Vas a mano";
    const costoCol = foodCost <= 35 ? "var(--verde)" : foodCost <= 45 ? "var(--amarillo)" : "var(--rojo)";
    const gfSem = store.gastoFijoMensual(parseFecha(r.desde)) / 30 * 7;

    // Comparación: la semana en curso contra los mismos días de la anterior
    // (si no, un martes siempre "baja" frente a una semana cerrada). Una
    // semana ya cerrada se compara completa contra la completa.
    let dVenta = null, dPct = null, cmpTxt = "";
    if (esActual) {
      const diasCmp = diasDeSemana(r.lunes);
      const este = store.semanaParcial(r.lunes, diasCmp);
      const antLun = new Date(r.lunes); antLun.setDate(antLun.getDate() - 7);
      const ant = store.semanaParcial(antLun, diasCmp);
      dVenta = ant.venta > 0 ? (este.venta - ant.venta) / ant.venta : null;
      const esteN = agregarRango(isoDe(r.lunes), isoDe(new Date(r.lunes.getFullYear(), r.lunes.getMonth(), r.lunes.getDate() + diasCmp - 1)));
      const antFin = new Date(antLun.getFullYear(), antLun.getMonth(), antLun.getDate() + diasCmp - 1);
      const antN = agregarRango(isoDe(antLun), isoDe(antFin));
      dPct = antN.ingreso > 0 && esteN.ingreso > 0
        ? (esteN.gastoVar / esteN.ingreso * 100) - (antN.gastoVar / antN.ingreso * 100) : null;
      cmpTxt = `Contra los mismos ${diasCmp} día${diasCmp === 1 ? "" : "s"} de la semana pasada`;
    } else {
      const ant = agregarRango(prev.desde, prev.hasta);
      dVenta = ant.ingresoConIva > 0 ? (per.ingresoConIva - ant.ingresoConIva) / ant.ingresoConIva : null;
      const pctAnt = ant.ingreso > 0 ? ant.gastoVar / ant.ingreso * 100 : null;
      dPct = pctAnt != null && ingreso > 0 ? foodCost - pctAnt : null;
      cmpTxt = "Contra la semana anterior, ya cerrada";
    }

    const meta = metaCostoPct();
    const est = estadoCosto(foodCost, meta, ingreso > 0, esActual);

    const N = 8;
    const serie = [];
    for (let i = N - 1; i >= 0; i--) {
      const rr = rangoPeriodo("semana", off + i);
      serie.push({ lun: rr.lunes, etq: etqBarra(rr.lunes), vista: i === 0, ...agregarRango(rr.desde, rr.hasta) });
    }
    const maxSerie = Math.max(1, ...serie.map((s) => s.ingresoConIva || 0));

    const metaWk = store.metaDeSemana(r.desde);
    const pctMeta = metaWk > 0 ? Math.min(100, 100 * gastoVar / metaWk) : 0;
    const cMeta = pctMeta >= 100 ? "var(--rojo)" : pctMeta >= 85 ? "var(--amarillo)" : "var(--verde)";

    const diarios = productosDeSemana(r.desde, r.hasta);
    const propios = diarios.length ? filasProducto(diarios) : filasProducto(agregadoSemanal(r.desde, r.hasta));
    const plat = (propios.length || !esActual) ? { filas: propios, viejo: false, desde: r.desde } : platillosDeLaSemana(r.desde, r.hasta);
    const alzas = esActual ? alzasRecientes().slice(0, 3) : [];

    const preciosHtml = alzas.length ? alzas.map((i) => {
      const f = i.registros && i.registros[0] && i.registros[0].fecha;
      return `<div class="precio-fila">
        <span><b>${esc(i.nombre)}</b><span class="sub" style="display:block">${f ? store.fechaDMA(f) : ""}</span></span>
        <span class="tend-baja" aria-label="subió ${Math.round(i.variacion * 100)} por ciento">▲ ${Math.round(i.variacion * 100)}%</span>
      </div>`;
    }).join("") : "";

    const platillosHtml = plat.filas.length ? `
      ${plat.viejo ? `<p class="sub">Estos platillos son de la semana del ${esc(store.fechaDMA(plat.desde))}, no de la que estás viendo.</p>` : ""}
      ${plat.filas.map((p, i) => `<div class="platillo-fila"><span><b>${i + 1}. ${esc(p.producto)}</b></span><span>${Math.round(p.u)} · ${kmoney(p.venta)}</span></div>`).join("")}
    ` : `<p class="sub" style="margin:0">Esta semana no tiene venta por platillo.</p>`;

    const actuar = (esActual && plan.ve("c.actuar")) ? `<div class="slab">
      <h2 style="margin-bottom:9px">Para actuar</h2>
      ${avisosParaActuar().map((a, i, arr) => `<div style="font-size:13.5px;padding:9px 0;line-height:1.45${i < arr.length - 1 ? ";border-bottom:1px solid rgba(14,58,57,.13)" : ""}">${a}</div>`).join("")}
    </div>` : "";

    el.innerHTML = `
      <div class="card" style="padding:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
          <button type="button" class="btn sec chico" id="sem-ant" aria-label="Semana anterior">${ic("izq", 16)}</button>
          <div style="flex:1;text-align:center" aria-live="polite">
            <div id="sem-tit" style="font-weight:700;font-size:16px">${esc(etiquetaSemanaHumana(r.lunes))}</div>
            <div class="sub" style="font-size:11px">${esActual ? `En curso · llevas ${dias} día${dias === 1 ? "" : "s"}` : "Semana cerrada"}</div>
          </div>
          <button type="button" class="btn sec chico" id="sem-sig" aria-label="Semana siguiente"${esActual ? " disabled" : ""}>${ic("der", 16)}</button>
        </div>
        <label class="campo" style="margin:10px 0 0"><span>Ir a una fecha</span>
          <input id="ir-fecha" type="date" lang="es-MX" value="${r.desde}" max="${hoy}" />
        </label>
      </div>

      <section class="card" style="text-align:center;padding:18px 16px" aria-labelledby="util-tit">
        <div id="util-tit" class="sub" style="text-transform:uppercase;letter-spacing:.09em;font-size:10.5px">Utilidad estimada${info.icono("utilidad")}</div>
        <div class="cifra-semana" style="color:${colU}">${sinDatos ? "—" : money(utilidad)}</div>
        <div style="font-weight:700;color:${colU}">${verdicto}${esActual && !sinDatos ? " (en curso)" : ""}</div>
        <div class="row-stats" style="margin-top:14px;text-align:left">
          <div class="stat" style="min-width:0"><div class="n" style="font-size:clamp(15px,5vw,21px);color:var(--verde-claro)">${kmoney(per.ingresoConIva)}</div><div class="l">Venta con IVA${info.icono("ventaSemana")}</div></div>
          <div class="stat" style="min-width:0"><div class="n" style="font-size:clamp(15px,5vw,21px)">${kmoney(ingreso)}</div><div class="l">Venta sin IVA</div></div>
        </div>
        <div class="row-stats" style="margin-top:10px;text-align:left">
          <div class="stat" style="min-width:0"><div class="n" style="font-size:clamp(14px,4.4vw,19px)">${kmoney(gasto)}</div><div class="l">Gasto</div></div>
          <div class="stat" style="min-width:0"><div class="n" style="font-size:clamp(14px,4.4vw,19px)">${kmoney(gastoVar)}</div><div class="l">Gasto variable</div></div>
          <div class="stat" style="min-width:0"><div class="n" style="font-size:clamp(14px,4.4vw,19px);color:${ingreso > 0 ? costoCol : "var(--gris)"}">${ingreso > 0 ? Math.round(foodCost) + "%" : "—"}</div><div class="l">Compras de costo de venta %${info.icono("costoInsumos")}</div></div>
        </div>
        <p class="sub" style="margin:10px 0 0;text-align:left">${cmpTxt}: venta ${flecha(dVenta)}, compras ${flecha(dPct, { puntos: true, invertida: true })}.</p>
        <div class="decision-estado ${est.clase}" role="status" style="margin-top:12px;text-align:left">
          <div><b>${est.titulo}</b> · ${est.pct}<div class="sub">${est.hacer}</div></div>
        </div>
        <p class="sub" style="margin-top:8px;font-size:11.5px;text-align:left">${veFijos ? "Utilidad estimada = venta sin IVA − gasto de tickets − fijos del periodo." : "Utilidad estimada = venta sin IVA − gasto de tickets."} Venta sin IVA = venta con IVA ÷ ${String(1 + store.tasaIva()).replace(/(\.\d*?)0+$/, "$1")}. Compras de costo de venta % = gasto variable ÷ venta sin IVA. La venta con IVA es la del corte.</p>
        ${per.sinDesglose > 0 ? `<p class="sub" style="margin-top:6px;text-align:left">${per.sinDesglose} ticket(s) por ${money(per.montoSinDesglose)} no tienen líneas, así que cuentan enteros como variable y el % de compras sale más alto de lo real.</p>` : ""}
        ${veFijos && gfSem === 0 ? `<p class="sub" style="margin-top:8px;text-align:left">Registra tus gastos fijos (Más → Gastos → Fijos) para la utilidad real.</p>` : ""}
      </section>

      <section class="card" aria-labelledby="hist-tit">
        <h2 id="hist-tit" style="margin-bottom:8px">Tendencia · ocho semanas${info.icono("tendencia")}</h2>
        ${serie.map((s) => {
          const c = s.ingreso > 0 ? s.gastoVar / s.ingreso * 100 : 0;
          const barra = s.ingresoConIva || 0;
          return `<div class="barra-row"${s.vista ? ' style="font-weight:700" aria-current="true"' : ""}>
            <span class="etq" style="font-size:12px">${esc(s.etq)}</span>
            <span class="barra-track"><span class="barra-fill" style="width:${Math.max(3, 100 * barra / maxSerie)}%;background:var(--verde-claro);opacity:${opac(barra, maxSerie)}"></span></span>
            <span class="val">${kmoney(barra)} · <span style="color:${s.ingreso > 0 ? (c <= 35 ? "var(--verde)" : c <= 45 ? "var(--amarillo)" : "var(--rojo)") : "var(--gris)"}">${s.ingreso > 0 ? Math.round(c) + "%" : "—"}</span></span>
          </div>`;
        }).join("")}
        <div class="leyenda"><span><i style="background:var(--verde-claro)"></i>Venta con IVA</span><span>% = compras de costo de venta sobre venta sin IVA</span></div>
      </section>

      ${actuar}

      ${esActual ? `<section class="card" aria-labelledby="precio-tit">
        <h2 id="precio-tit">Subió de precio</h2>
        <p class="sub" style="margin-top:-6px">Los que más subieron (8% o más) en los últimos 60 días.</p>
        ${preciosHtml || `<p class="sub" style="margin:0">Ningún insumo de costo de venta subió 8% o más.</p>`}
        <button type="button" class="btn sec" id="ir-precios" style="margin-top:12px">Ver precios</button>
      </section>` : ""}

      <section class="card" aria-labelledby="plat-tit">
        <h2 id="plat-tit">Platillos de la semana</h2>
        <p class="sub" style="margin-top:-6px">Los que más se vendieron${esActual ? ". Empuja estos." : " en la semana que estás viendo."}</p>
        ${platillosHtml}
      </section>

      <section class="card" aria-labelledby="meta-tit">
        <h2 id="meta-tit" style="margin-bottom:8px">Meta de compras${info.icono("metaCompras")}</h2>
        <div class="barra-track" style="height:12px"><span class="barra-fill" style="width:${pctMeta}%;background:${cMeta}"></span></div>
        <p class="sub" style="margin-top:6px">${metaWk > 0 ? `Gasto variable ${money(gastoVar)} de ${money(metaWk)} · ${Math.round(pctMeta)}% usado` : "Esta semana no tiene meta de compras."}</p>
        ${esActual ? `<div class="fila" style="margin-top:10px;gap:8px">
          <label class="campo" style="margin:0;flex:1"><span class="sub">Meta de esta semana en adelante (MXN)</span>
            <input id="meta" type="number" step="any" inputmode="decimal" value="${metaWk || ""}" />
          </label>
          <button class="btn sec" id="guardarMeta" style="flex:none;width:auto;align-self:end">Guardar</button>
        </div>
        <div id="okMeta"></div>` : `<p class="sub">La meta se cambia desde la semana en curso.</p>`}
      </section>

      ${plan.ve("c.comensales") ? bloqueComensales(r.desde, r.hasta) : ""}
      ${plan.ve("c.rentabilidad") ? bloqueRentabilidad(r.desde, r.hasta) : ""}`;

    el.querySelector("#sem-ant").addEventListener("click", () => { off++; pintar(); });
    const sig = el.querySelector("#sem-sig");
    if (sig && !esActual) sig.addEventListener("click", () => { off = Math.max(0, off - 1); pintar(); });
    el.querySelector("#ir-fecha").addEventListener("change", (e) => {
      const v = e.target.value;
      if (!v) return;
      const lun = lunesDeInicio(parseFecha(v));
      const lun0 = lunesDeInicio(new Date());
      const diff = Math.round((lun0 - lun) / (7 * 86400000));
      off = Math.max(0, diff);
      pintar();
    });
    const ir = el.querySelector("#ir-precios");
    if (ir) ir.addEventListener("click", () => { location.hash = "#/insumos?s=precios"; });
    const gm = el.querySelector("#guardarMeta");
    if (gm) gm.addEventListener("click", async () => {
      const v = num(el.querySelector("#meta").value);
      try {
        await store.guardarMetaSemana(r.desde, v);
        el.querySelector("#okMeta").innerHTML = `<div class="ok-box" style="margin-top:10px">Meta guardada para esta semana en adelante.</div>`;
      } catch (err) { alert("No pude guardar: " + ((err && err.message) || err)); }
    });
  }

  return unsub;
}
