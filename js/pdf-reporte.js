// Lee los PDF de texto del punto de venta (Parrot): corte de caja,
// venta por producto y venta por variante. El resultado tiene la misma
// forma que antes devolvía la función de IA, para que el importador
// no cambie. Un PDF que es una foto escaneada no trae texto: ahí se
// pide el Excel.

const MES = {
  ene: 1, enero: 1, feb: 2, febrero: 2, mar: 3, marzo: 3, abr: 4, abril: 4,
  may: 5, mayo: 5, jun: 6, junio: 6, jul: 7, julio: 7, ago: 8, agosto: 8,
  sep: 9, sept: 9, septiembre: 9, oct: 10, octubre: 10, nov: 11, noviembre: 11,
  dic: 12, diciembre: 12,
};

function norm(s) {
  return String(s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/\s+/g, " ").trim();
}

function num(v) {
  let s = String(v == null ? "" : v).replace(/[$\s]/g, "");
  if (!s) return 0;
  if (s.includes(",") && s.includes(".")) {
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (s.includes(",")) {
    const after = s.split(",").pop();
    s = after.length === 2 ? s.replace(",", ".") : s.replace(/,/g, "");
  }
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}

function pad(n) { return String(n).padStart(2, "0"); }
function iso(y, m, d) {
  y = +y; m = +m; d = +d;
  if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31) return "";
  return `${y}-${pad(m)}-${pad(d)}`;
}
function mesDe(palabra) {
  const k = norm(palabra);
  return MES[k] || MES[k.slice(0, 3)] || 0;
}

function unaFecha(s) {
  let m = String(s).match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) return iso(m[3], m[2], m[1]);
  m = String(s).match(/(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóúñ]{3,})\.?\s*(?:de\s+)?(\d{4})/);
  if (m) {
    const mo = mesDe(m[2]);
    if (mo) return iso(m[3], mo, m[1]);
  }
  return "";
}

function rangoFechas(texto) {
  const s = String(texto);
  let m = s.match(/(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóúñ]{3,})\.?\s*(?:de\s+)?(\d{4})\s*(?:al|a|–|-)\s*(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóúñ]{3,})\.?\s*(?:de\s+)?(\d{4})/i);
  if (m) {
    const d1 = iso(m[3], mesDe(m[2]), m[1]);
    const d2 = iso(m[6], mesDe(m[5]), m[4]);
    if (d1 && d2) return { desde: d1, hasta: d2 };
  }
  m = s.match(/(\d{1,2})\s*(?:al|a|–|-)\s*(\d{1,2})\s*(?:de\s+)?([A-Za-zÁÉÍÓÚáéíóúñ]{3,})\.?\s*(?:de\s+)?(\d{4})/i);
  if (m) {
    const mo = mesDe(m[3]);
    const d1 = iso(m[4], mo, m[1]);
    const d2 = iso(m[4], mo, m[2]);
    if (d1 && d2) return { desde: d1, hasta: d2 };
  }
  m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\s*(?:al|a|–|-)\s*(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) {
    const d1 = iso(m[3], m[2], m[1]);
    const d2 = iso(m[6], m[5], m[4]);
    if (d1 && d2) return { desde: d1, hasta: d2 };
  }
  const una = unaFecha(s);
  return una ? { desde: una, hasta: una } : { desde: "", hasta: "" };
}

function kpis(lineas) {
  const plano = lineas.slice(0, 40).join(" ");
  const venta = (plano.match(/\$?\s*([\d][\d.,]*)\s*venta total/i) || plano.match(/venta total\s*\$?\s*([\d][\d.,]*)/i) || [])[1];
  const com = (plano.match(/(\d+)\s*comensales/i) || plano.match(/comensales\s*(\d+)/i) || [])[1];
  const mes = (plano.match(/(\d+)\s*mesas atendidas/i) || plano.match(/mesas atendidas\s*(\d+)/i) || [])[1];
  return {
    venta_total: venta ? num(venta) : 0,
    comensales: com ? parseInt(com, 10) : 0,
    mesas: mes ? parseInt(mes, 10) : 0,
  };
}

function esNumero(s) { return /^\$?\s*-?[\d.,]+$/.test(String(s).trim()); }

function tokens(linea) {
  const t = String(linea).trim();
  if (!t) return [];
  if (t.includes("\t")) return t.split("\t").map((s) => s.trim()).filter(Boolean);
  const dobles = t.split(/\s{2,}/).map((s) => s.trim()).filter(Boolean);
  if (dobles.length > 1) return dobles;
  return t.split(/\s+/);
}

function filaDatos(linea) {
  const tok = tokens(linea);
  if (tok.length < 2) return null;
  const nums = [];
  while (tok.length && esNumero(tok[tok.length - 1])) nums.unshift(num(tok.pop()));
  if (!nums.length || !tok.length) return null;
  const nombre = tok.join(" ").trim();
  if (!/[a-záéíóúñ]/i.test(nombre)) return null;
  if (esEncabezado(nombre)) return null;
  return { nombre, textos: tok, nums };
}

const PALABRAS_HDR = /^(variante|unid|unidades|unidad|venta|sabor|sabores|producto|productos|categoria|cantidad|articulo|descripcion|importe|total)$/i;

function esEncabezado(linea) {
  const tok = tokens(linea).map(norm).filter((t) => t && !esNumero(t));
  if (!tok.length) return false;
  return tok.every((t) => PALABRAS_HDR.test(t));
}

function esIgnorar(linea) {
  const n = norm(linea);
  return n.startsWith("extras y modificadores")
    || n.startsWith("preferencias sin cargo")
    || n.startsWith("cobertura por categor");
}

function esTitulo(l) {
  const n = norm(l);
  if (!/[a-z]/.test(n)) return false;
  if (/venta total|comensales|mesas atendidas|corte diario|corte de caja/.test(n)) return false;
  if (unaFecha(l) && n.length < 40) return false;
  return !esEncabezado(l);
}

function tituloDe(pending) {
  return pending.map((l) => l.trim()).filter(esTitulo);
}

function aplicarTitulo(titulos) {
  const t = tituloDe(titulos);
  const junto = t.join(" ");
  if (t.some((l) => /sin variante/i.test(l))) return { modo: "sin", producto: "", grupo: "Sin variante" };
  const sab = t.find((l) => /sabores vendidos/i.test(l));
  if (sab) {
    const producto = sab.split(/\s+[—–-]\s+/)[0].replace(/\s+sabores vendidos.*/i, "").trim();
    return { modo: "sabor", producto, grupo: "Sabor" };
  }
  if (t.length >= 2) return { modo: "var", producto: t[t.length - 2], grupo: t[t.length - 1] };
  if (t.length === 1) return { modo: "var", producto: t[0], grupo: "" };
  return { modo: "var", producto: "", grupo: "" };
}

function esHeaderTabla(linea) {
  const n = norm(linea);
  if (/variante/.test(n) && /unid/.test(n)) return "var";
  if (/sabor/.test(n) && /unidad/.test(n)) return "sabor";
  if ((/producto/.test(n) || /articulo/.test(n)) && /cantidad/.test(n) && /venta|importe|total/.test(n)) return "prod";
  return "";
}

function parseCorte(lineas) {
  const texto = lineas.join("\n");
  const corteM = texto.match(/corte de caja\s*#\s*(\d+)/i);
  let fecha = "", persona = "";
  for (let i = 0; i < lineas.length; i++) {
    if (norm(lineas[i]) !== "cierre") continue;
    for (let j = i + 1; j < Math.min(i + 4, lineas.length); j++) {
      const f = unaFecha(lineas[j]);
      if (f && !fecha) { fecha = f; continue; }
      if (fecha && !persona && /[a-záéíóúñ]/i.test(lineas[j]) && !esEncabezado(lineas[j]) && norm(lineas[j]) !== "cierre") {
        persona = lineas[j].trim();
        break;
      }
    }
    break;
  }
  if (!fecha) fecha = unaFecha(texto);

  let efectivo = 0, tarjeta = 0, transferencia = 0, ventas = 0, diferencia = 0;
  for (let i = 0; i < lineas.length; i++) {
    if (/ventas en efectivo/i.test(lineas[i])) {
      const f = filaDatos(lineas[i]);
      efectivo = f ? f.nums[f.nums.length - 1] : num((lineas[i + 1] || "").match(/-?[\d.,]+/)?.[0]);
    }
  }
  let enTipos = false, cur = "";
  const visto = new Set();
  for (let i = 0; i < lineas.length; i++) {
    const n = norm(lineas[i]);
    if (n === "tipos de pago") { enTipos = true; continue; }
    if (!enTipos) continue;
    if (n.startsWith("resumen")) break;
    const met = ["efectivo", "visa", "mastercard", "american express", "amex", "transferencia"].find((m) => n === m);
    if (met) { cur = met; continue; }
    if (n.startsWith("venta total") && cur && !visto.has(cur)) {
      visto.add(cur);
      const f = filaDatos(lineas[i]);
      const val = f ? f.nums[f.nums.length - 1] : num((lineas[i].match(/-?[\d.,]+/g) || []).pop());
      if (["visa", "mastercard", "american express", "amex"].includes(cur)) tarjeta += val;
      else if (cur === "transferencia") transferencia += val;
      else if (!efectivo && cur === "efectivo") efectivo = val;
    }
  }
  for (let i = 0; i < lineas.length; i++) {
    if (norm(lineas[i]).startsWith("resumen") && /venta total/i.test(lineas[i])) {
      for (let j = i + 1; j < Math.min(i + 5, lineas.length); j++) {
        if (norm(lineas[j]).startsWith("venta total")) {
          const f = filaDatos(lineas[j]);
          ventas = f ? f.nums[f.nums.length - 1] : num((lineas[j].match(/-?[\d.,]+/g) || []).pop());
          break;
        }
      }
    }
    if (/movimientos en efectivo/i.test(lineas[i])) {
      for (let j = i + 1; j < Math.min(i + 12, lineas.length); j++) {
        if (norm(lineas[j]).startsWith("diferencia")) {
          const f = filaDatos(lineas[j]);
          diferencia = f ? f.nums[f.nums.length - 1] : num((lineas[j].match(/-?[\d.,]+/g) || []).pop());
          break;
        }
      }
    }
  }
  return {
    tipo: "corte",
    corte: corteM ? parseInt(corteM[1], 10) : 0,
    fecha, persona,
    ventas_total: ventas, efectivo, tarjeta, transferencia, diferencia,
  };
}

function parseTablas(lineas) {
  const items = [];
  const productos = [];
  let modo = null, producto = "", grupo = "", ignorando = false;
  const pending = [];

  const cerrar = () => { modo = null; producto = ""; grupo = ""; };

  for (const linea of lineas) {
    const l = String(linea || "").trim();
    if (!l) {
      if (modo) cerrar();
      continue;
    }
    if (esIgnorar(l)) { ignorando = true; cerrar(); pending.length = 0; continue; }
    if (ignorando) {
      if (/sin variante/i.test(l) || /sabores vendidos/i.test(l)) ignorando = false;
      else continue;
    }
    const hdr = esHeaderTabla(l);
    if (hdr) {
      if (hdr === "prod") {
        cerrar();
        modo = "prod";
        pending.length = 0;
        continue;
      }
      const t = aplicarTitulo(pending);
      pending.length = 0;
      if (hdr === "sabor" || t.modo === "sabor") {
        modo = "sabor"; producto = t.producto; grupo = "Sabor";
      } else if (t.modo === "sin") {
        modo = "sin"; producto = ""; grupo = "Sin variante";
      } else {
        modo = "var"; producto = t.producto; grupo = t.grupo;
      }
      continue;
    }
    if (modo) {
      const fila = filaDatos(l);
      if (!fila) {
        cerrar();
        pending.push(l);
        continue;
      }
      if (modo === "prod") {
        const venta = fila.nums[fila.nums.length - 1];
        const cantidad = fila.nums.length > 1 ? fila.nums[fila.nums.length - 2] : 0;
        productos.push({
          producto: fila.textos[0],
          categoria: fila.textos.slice(1).join(" "),
          cantidad, venta,
        });
        continue;
      }
      const unidades = fila.nums.length > 1 ? fila.nums[fila.nums.length - 2] : fila.nums[0];
      const venta = fila.nums.length > 1 ? fila.nums[fila.nums.length - 1] : 0;
      if (modo === "sin") {
        items.push({ producto: fila.nombre, grupo: "Sin variante", opcion: fila.nombre, unidades, venta });
      } else if (modo === "sabor") {
        items.push({ producto, grupo: "Sabor", opcion: fila.nombre, unidades, venta: 0 });
      } else if (producto) {
        items.push({ producto, grupo, opcion: fila.nombre, unidades, venta });
      }
      continue;
    }
    pending.push(l);
  }
  return { items, productos };
}

// lineas: arreglo de renglones (o un texto con saltos de línea).
export function parsearReporte(lineas) {
  const rows = Array.isArray(lineas) ? lineas.map((l) => String(l)) : String(lineas || "").split(/\r?\n/);
  const limpias = rows.map((l) => l.trim()).filter((l, i, arr) => l || (arr[i - 1] && arr[i - 1].trim()));
  const texto = limpias.join("\n");
  if (/corte de caja\s*#\s*\d+/i.test(texto)) return parseCorte(limpias);

  const { items, productos } = parseTablas(limpias);
  const fechas = rangoFechas(limpias.slice(0, 30).join(" "));
  const cab = kpis(limpias);
  if (items.length) {
    return { tipo: "variantes", periodo: "", ...fechas, ...cab, items };
  }
  if (productos.length) {
    return { tipo: "productos", periodo: "", ...fechas, ...cab, items: productos };
  }
  return { tipo: "desconocido" };
}

// Agrupa los items de pdf.js (con coordenadas) en renglones de lectura.
export function lineasDeItems(items) {
  const pts = [];
  for (const it of items || []) {
    const str = String(it.str || "").replace(/\s+/g, " ").trim();
    if (!str) continue;
    const tr = it.transform || [1, 0, 0, 1, it.x || 0, it.y || 0];
    pts.push({ str, x: tr[4], y: tr[5], w: it.width || str.length * 5 });
  }
  pts.sort((a, b) => b.y - a.y || a.x - b.x);
  const lineas = [];
  let cur = [], y0 = null;
  const volcar = () => {
    if (!cur.length) return;
    cur.sort((a, b) => a.x - b.x);
    let s = "", fin = null;
    for (const p of cur) {
      if (fin == null) s = p.str;
      else s += (p.x - fin > 8 ? "\t" : " ") + p.str;
      fin = p.x + p.w;
    }
    lineas.push(s.trim());
    cur = [];
  };
  for (const p of pts) {
    if (y0 == null || Math.abs(p.y - y0) > 3) { volcar(); y0 = p.y; }
    cur.push(p);
  }
  volcar();
  return lineas;
}

let _pdfPromise = null;
function cargarPdfJs() {
  if (!_pdfPromise) _pdfPromise = import("https://esm.sh/pdfjs-dist@4.10.38/build/pdf.mjs").then((mod) => {
    const lib = mod && mod.getDocument ? mod : (mod.default || mod);
    if (lib.GlobalWorkerOptions) {
      lib.GlobalWorkerOptions.workerSrc = "https://esm.sh/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs";
    }
    return lib;
  });
  return _pdfPromise;
}

export async function leerReportePdf(file) {
  let lib;
  try { lib = await cargarPdfJs(); }
  catch (e) { throw new Error("No pude abrir el lector de PDF. Si tienes el Excel del mismo reporte, súbelo."); }
  const data = new Uint8Array(await file.arrayBuffer());
  let doc;
  try { doc = await lib.getDocument({ data }).promise; }
  catch (e) { throw new Error("No pude leer ese PDF. Si tienes el Excel del mismo reporte, súbelo."); }
  const items = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const cont = await page.getTextContent();
    items.push(...(cont.items || []));
  }
  const lineas = lineasDeItems(items);
  const texto = lineas.join(" ").trim();
  if (texto.length < 20) {
    throw new Error("Este PDF no trae texto (parece una foto). Exporta el Excel del mismo reporte y súbelo.");
  }
  return parsearReporte(lineas);
}
