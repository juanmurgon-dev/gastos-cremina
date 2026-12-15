// Ayudas de la captura, sin pantalla y sin red: sugerencias, alzas y
// tickets repetidos. No reescribe el historial; solo decide qué mostrar.

const ES_IVA = /\biva\b/i;

// Misma clave que store.normIns: mayúsculas y acentos no son otro insumo.
export function claveNombre(s) {
  return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
}

// Precio de una línea NUEVA: solo si trajeron precio unitario, o cantidad y monto.
// Un monto solo (sin cantidad) no se compara: podría ser el total de varias piezas.
function precioExplicito(l) {
  const pu = Number(l && l.precio_unitario);
  if (Number.isFinite(pu) && pu > 0) return pu;
  const cant = Number(l && l.cantidad);
  const monto = Number(l && l.monto);
  if (Number.isFinite(cant) && cant > 0 && Number.isFinite(monto) && monto > 0) return monto / cant;
  return 0;
}

export function precioUnitario(l) {
  const pu = Number(l && l.precio_unitario);
  if (Number.isFinite(pu) && pu > 0) return pu;
  const cant = Number(l && l.cantidad);
  const monto = Number(l && l.monto);
  if (Number.isFinite(cant) && cant > 0 && Number.isFinite(monto) && monto > 0) return monto / cant;
  if (Number.isFinite(monto) && monto > 0) return monto;
  return 0;
}

function unidadClave(u) {
  return String(u || "").trim().toLowerCase();
}

// Sin unidad de un lado, se comparan los números. Si las dos traen unidad
// y no coinciden (kg contra pieza), no se avisa: no es el mismo precio.
function unidadesComparables(a, b) {
  const x = unidadClave(a), y = unidadClave(b);
  if (!x || !y) return true;
  return x === y;
}

// Lo que este proveedor ya vendió, un renglón por insumo. "Hielo" y
// "hielo" salen una sola vez, con la unidad y el precio de la compra
// más reciente. El nombre que se ofrece es el de esa compra.
export function sugerenciasDeCompras(tickets, esProveedor, tope = 6) {
  const grupos = new Map();
  (tickets || []).forEach((t, ti) => {
    if (!esProveedor(t)) return;
    (t.lineas || []).forEach((l) => {
      const nombre = String((l && l.descripcion) || "").trim();
      const key = claveNombre(nombre);
      if (!key || ES_IVA.test(nombre)) return;
      const ord = `${t.fecha || ""}:${String(ti).padStart(6, "0")}`;
      const prev = grupos.get(key);
      if (prev && ord <= prev.ord) return;
      grupos.set(key, {
        ord,
        nombre,
        unidad: String((l && l.unidad) || "").trim(),
        precio: precioUnitario(l),
        area: (l && l.area) || "",
        tipo: (l && l.tipo) || "",
      });
    });
  });
  return [...grupos.values()]
    .sort((a, b) => (a.ord < b.ord ? 1 : -1))
    .slice(0, tope)
    .map(({ ord, ...r }) => r);
}

// Subidas de precio unitario contra la compra anterior del MISMO
// proveedor. umbral 0.08 = 8%. No bloquea: quien llama solo avisa.
export function alzasProveedor(lineas, ticketsPrevios, umbral = 0.08) {
  const ultimo = new Map();
  const ordenados = (ticketsPrevios || []).slice().sort((a, b) => {
    if ((a.fecha || "") !== (b.fecha || "")) return (a.fecha || "") < (b.fecha || "") ? 1 : -1;
    return 0;
  });
  for (const t of ordenados) {
    for (const l of t.lineas || []) {
      const nombre = String(l.descripcion || "").trim();
      const key = claveNombre(nombre);
      if (!key || ES_IVA.test(nombre) || ultimo.has(key)) continue;
      const precio = precioUnitario(l);
      if (!(precio > 0)) continue;
      ultimo.set(key, { precio, unidad: String(l.unidad || "").trim() });
    }
  }
  const vistos = new Set();
  const out = [];
  for (const l of lineas || []) {
    const nombre = String(l.descripcion || "").trim();
    const key = claveNombre(nombre);
    if (!key || vistos.has(key) || ES_IVA.test(nombre)) continue;
    const ahora = precioExplicito(l);
    const ant = ultimo.get(key);
    if (!(ahora > 0) || !ant || !unidadesComparables(l.unidad, ant.unidad)) continue;
    const pct = (ahora - ant.precio) / ant.precio;
    if (pct + 1e-9 < umbral) continue;
    vistos.add(key);
    out.push({ nombre, antes: ant.precio, ahora, pct, unidad: String(l.unidad || ant.unidad || "").trim() });
  }
  return out;
}

function centavos(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return 0;
  return Math.round(x * 100);
}

// Mismo proveedor (ya normalizado), misma fecha y mismo total en centavos.
// Total 0 no cuenta: hay muchos tickets vacíos y no son "el mismo".
export function buscarDuplicado(candidatos, { claveProv, fecha, total, excluirIds = [] } = {}) {
  const clave = String(claveProv || "");
  const tot = centavos(total);
  if (!clave || !fecha || !tot) return null;
  const saltar = new Set(excluirIds || []);
  return (candidatos || []).find((t) =>
    !saltar.has(t.id) && t.claveProv === clave && t.fecha === fecha && centavos(t.total) === tot
  ) || null;
}
