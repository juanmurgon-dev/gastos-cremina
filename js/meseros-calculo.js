// Cálculo del ranking semanal de meseros.
// Una fila de entrada es UN DÍA de un usuario de Parrot (Reporte de usuarios):
//   mesero = Nombre, ordenes = Órdenes cerradas, venta = Venta total.
// El ticket promedio de la semana es venta ÷ órdenes, no el "Orden promedio"
// de un solo día (ese no se puede sumar).
//
// Quien esté en `excluidos` no entra al ranking ni a la alerta. La comparación
// es sin acentos y sin importar mayúsculas, para que "Alicia Giselle" y
// "alicia  giselle" sean la misma persona.

export const UMBRAL_TICKET = 0.8;
export const MIN_ORDENES_ALERTA = 15;

export function normNombre(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export function estaExcluido(nombre, excluidos) {
  const k = normNombre(nombre);
  if (!k) return true;
  return (excluidos || []).some((x) => normNombre(x) === k);
}

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

// Suma los días de la semana por persona. Conserva el nombre tal como vino
// la primera vez (Parrot), no la clave normalizada.
export function agregarPorMesero(filas) {
  const map = new Map();
  for (const f of filas || []) {
    const nombre = String(f.mesero || "").trim().replace(/\s+/g, " ");
    const k = normNombre(nombre);
    if (!k) continue;
    let a = map.get(k);
    if (!a) {
      a = { nombre, ordenes: 0, venta: 0 };
      map.set(k, a);
    }
    a.ordenes += num(f.ordenes);
    a.venta += num(f.venta);
  }
  for (const a of map.values()) a.ticket = a.ordenes > 0 ? a.venta / a.ordenes : 0;
  return [...map.values()];
}

// Ranking de la semana, ya sin quienes no compiten, con la tendencia contra
// la semana anterior DE ESA persona (no contra el equipo).
export function ranking({ actual, previo, excluidos }) {
  const prevMap = new Map(
    agregarPorMesero(previo)
      .filter((p) => !estaExcluido(p.nombre, excluidos))
      .map((p) => [normNombre(p.nombre), p]),
  );
  return agregarPorMesero(actual)
    .filter((p) => !estaExcluido(p.nombre, excluidos))
    .filter((p) => p.ordenes > 0 || p.venta > 0)
    .map((p) => {
      const ant = prevMap.get(normNombre(p.nombre));
      const tienePrev = !!(ant && ant.venta > 0);
      return {
        ...p,
        prevVenta: ant ? ant.venta : null,
        prevOrdenes: ant ? ant.ordenes : null,
        prevTicket: ant ? ant.ticket : null,
        tendencia: tienePrev ? (p.venta - ant.venta) / ant.venta : null,
      };
    })
    .sort((a, b) => b.venta - a.venta || b.ticket - a.ticket || a.nombre.localeCompare(b.nombre, "es"));
}

// Ticket del equipo muy por debajo: solo si hay con quién comparar y la
// muestra de la persona alcanza (un turno flojo no es una alerta).
export function alertasTicket(filas) {
  const con = (filas || []).filter((r) => r.ordenes > 0);
  if (con.length < 2) return [];
  const venta = con.reduce((a, r) => a + r.venta, 0);
  const ordenes = con.reduce((a, r) => a + r.ordenes, 0);
  const equipo = ordenes > 0 ? venta / ordenes : 0;
  if (!(equipo > 0)) return [];
  return con
    .filter((r) => r.ordenes >= MIN_ORDENES_ALERTA && r.ticket < equipo * UMBRAL_TICKET)
    .map((r) => ({ ...r, equipo, brecha: (equipo - r.ticket) / equipo }))
    .sort((a, b) => b.brecha - a.brecha);
}

// Por qué el ranking salió vacío, para decir la frase correcta.
// "sin-datos" = no llegó el reporte. "solo-excluidos" = solo cobró gerencia.
// "sin-ordenes" = hay nombres pero cero órdenes cerradas.
export function motivoVacio({ filas, excluidos }) {
  const conNombre = (filas || []).filter((f) => normNombre(f.mesero));
  if (!conNombre.length) return "sin-datos";
  const quedan = conNombre.filter((f) => !estaExcluido(f.mesero, excluidos));
  if (!quedan.length) return "solo-excluidos";
  const ordenes = quedan.reduce((a, f) => a + num(f.ordenes), 0);
  const venta = quedan.reduce((a, f) => a + num(f.venta), 0);
  if (ordenes <= 0 && venta <= 0) return "sin-ordenes";
  return null;
}
