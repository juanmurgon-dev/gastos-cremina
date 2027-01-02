// PDF de la nómina semanal. Las cuentas salen de nomina-calculo.js:
// este archivo solo arma el reporte, lo dibuja y lo entrega.
import {
  esFiniquito, etiquetaSemana, horasExtra, netoAPagar, nominaOrdinaria, num,
  pagoHorasExtra, totalEmpleado, totalesSemana,
} from "./nomina-calculo.js";

const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

export function dineroMxn(n) {
  return num(n).toLocaleString("es-MX", { style: "currency", currency: "MXN" });
}

export function dineroUsd(n) {
  return num(n).toLocaleString("es-MX", { style: "currency", currency: "USD" });
}

export function fechaCorta(iso) {
  const [y, m, d] = String(iso || "").slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  return `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
}

export function fechaGeneracion(fecha) {
  const d = fecha instanceof Date ? fecha : new Date();
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

export function nombreArchivoNomina(periodo) {
  const fecha = String((periodo && periodo.periodo_inicio) || "").slice(0, 10);
  return `nomina-${/^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : "semana"}.pdf`;
}

export function nombreRestaurante(config, orgNombre) {
  return String((config && config.marcaNombre) || orgNombre || "").trim();
}

function ordenEmpleado(a, b) {
  return String(a.empleado || "").localeCompare(String(b.empleado || ""), "es", { sensitivity: "base" });
}

function hayUsd(periodo, lineas) {
  if (num(periodo && periodo.propinas_bolsa_usd) > 0) return true;
  return (lineas || []).some((l) => num(l.propina_usd) > 0);
}

export function armarReporteNomina({ restaurante, periodo, lineas, generadoEn } = {}) {
  const p = periodo || {};
  const xs = (lineas || []).slice().sort(ordenEmpleado);
  const tot = totalesSemana(xs);
  const bonos = xs.reduce((a, l) => a + num(l.bonos), 0);
  const conUsd = hayUsd(p, xs);
  const filas = xs.map((l) => ({
    empleado: String(l.empleado || "").trim() || "Sin nombre",
    puesto: String(l.puesto || "").trim(),
    dias: num(l.dias_trabajados),
    sueldo: num(l.sueldo_bruto),
    nomina: nominaOrdinaria(l),
    horasExtra: horasExtra(l),
    pagoHorasExtra: pagoHorasExtra(l),
    bonos: num(l.bonos),
    adelanto: num(l.descuentos_adelantos),
    neto: netoAPagar(l),
    propinaMxn: num(l.propinas_pagadas),
    propinaUsd: num(l.propina_usd),
    total: totalEmpleado(l),
    notas: String(l.notas || "").trim(),
    finiquito: esFiniquito(l),
  }));
  const inicio = String(p.periodo_inicio || "").slice(0, 10);
  const fin = String(p.periodo_fin || "").slice(0, 10);
  const rango = inicio && fin ? `${fechaCorta(inicio)} – ${fechaCorta(fin)}` : "";
  return {
    restaurante: String(restaurante || "").trim(),
    titulo: "Nómina",
    semana: p.anio && p.semana_numero ? etiquetaSemana(p.anio, p.semana_numero) : "",
    rango,
    fechaPago: fechaCorta(p.fecha_pago || fin),
    estado: p.estado === "pagado" ? "Pagado" : "Abierto",
    generado: fechaGeneracion(generadoEn),
    archivo: nombreArchivoNomina(p),
    conUsd,
    bolsaMxn: num(p.propinas_bolsa_mxn),
    bolsaUsd: num(p.propinas_bolsa_usd),
    tipoCambio: p.tipo_cambio_usd === "" || p.tipo_cambio_usd == null ? null : num(p.tipo_cambio_usd),
    empleados: tot.empleados,
    sueldos: tot.sueldos,
    nominaOrdinaria: tot.nominaOrdinaria,
    horasExtra: tot.horasExtra,
    pagoHorasExtra: tot.pagoHorasExtra,
    bonos,
    adelantos: tot.adelantos,
    neto: tot.neto,
    propinasMxn: tot.propinasMxn,
    propinasUsd: tot.propinasUsd,
    finiquitos: tot.finiquitos,
    pagar: tot.pagar,
    filas,
  };
}

let _jsPdf = null;
export function cargarJsPdf() {
  if (!_jsPdf) {
    _jsPdf = import("https://esm.sh/jspdf@2.5.2").then((mod) => {
      const JsPDF = mod.jsPDF || (mod.default && mod.default.jsPDF) || mod.default;
      if (!JsPDF) throw new Error("No pude cargar el generador de PDF.");
      return JsPDF;
    }).catch((err) => {
      _jsPdf = null;
      throw err;
    });
  }
  return _jsPdf;
}

function pdfTxt(s) {
  return String(s == null ? "" : s).replace(/[–—]/g, "-");
}

function columnas(conUsd) {
  // Landscape A4: 297 mm. Márgenes de 12 mm dejan 273 mm útiles.
  // Nómina ordinaria y horas extras van en columnas distintas.
  const defs = conUsd
    ? [
        { k: "empleado", t: "EMPLEADO", w: 42, align: "left" },
        { k: "dias", t: "DÍAS", w: 12, align: "right" },
        { k: "sueldo", t: "NÓMINA", w: 24, align: "right" },
        { k: "horasExtra", t: "H. EXT", w: 14, align: "right" },
        { k: "pagoHorasExtra", t: "H. EXTRAS", w: 22, align: "right" },
        { k: "bonos", t: "BONOS", w: 18, align: "right" },
        { k: "adelanto", t: "ADEL.", w: 20, align: "right" },
        { k: "neto", t: "NETO", w: 24, align: "right" },
        { k: "propinaMxn", t: "PROPINA", w: 22, align: "right" },
        { k: "propinaUsd", t: "USD", w: 18, align: "right" },
        { k: "total", t: "TOTAL", w: 24, align: "right" },
        { k: "notas", t: "NOTAS", w: 33, align: "left" },
      ]
    : [
        { k: "empleado", t: "EMPLEADO", w: 48, align: "left" },
        { k: "dias", t: "DÍAS", w: 12, align: "right" },
        { k: "sueldo", t: "NÓMINA", w: 26, align: "right" },
        { k: "horasExtra", t: "H. EXT", w: 14, align: "right" },
        { k: "pagoHorasExtra", t: "H. EXTRAS", w: 24, align: "right" },
        { k: "bonos", t: "BONOS", w: 20, align: "right" },
        { k: "adelanto", t: "ADEL.", w: 22, align: "right" },
        { k: "neto", t: "NETO", w: 26, align: "right" },
        { k: "propinaMxn", t: "PROPINA", w: 24, align: "right" },
        { k: "total", t: "TOTAL", w: 26, align: "right" },
        { k: "notas", t: "NOTAS", w: 31, align: "left" },
      ];
  let x = 12;
  return defs.map((col) => {
    const out = { ...col, x };
    x += col.w;
    return out;
  });
}

function textoCol(doc, col, valor, y) {
  const pad = 1.6;
  const max = Math.max(4, col.w - pad * 2);
  const raw = pdfTxt(valor);
  const lineas = doc.splitTextToSize(raw, max);
  const x = col.align === "right" ? col.x + col.w - pad : col.x + pad;
  doc.text(lineas, x, y, { align: col.align === "right" ? "right" : "left" });
  return lineas.length;
}

function valorCelda(fila, k, conUsd) {
  if (k === "empleado") {
    const puesto = fila.puesto ? ` · ${fila.puesto}` : "";
    const fin = fila.finiquito ? " · FINIQUITO" : "";
    return fila.empleado + puesto + fin;
  }
  if (k === "dias") return String(fila.dias);
  if (k === "horasExtra") return String(fila.horasExtra || 0);
  if (k === "notas") return fila.notas || "—";
  if (k === "propinaUsd") return conUsd ? dineroUsd(fila.propinaUsd) : "";
  if (k === "sueldo" || k === "pagoHorasExtra" || k === "bonos" || k === "adelanto" || k === "neto" || k === "propinaMxn" || k === "total") {
    return dineroMxn(fila[k]);
  }
  return "";
}

export function dibujarNominaPdf(JsPDF, reporte) {
  const doc = new JsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const W = 297, H = 210, M = 12, RIGHT = W - M, BOTTOM = H - 14;
  const cols = columnas(reporte.conUsd);
  let y = 12;

  const pie = (pagina, total) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(168, 162, 150);
    doc.text("Generado con Platify", M, H - 7);
    doc.text(`Página ${pagina} de ${total}`, RIGHT, H - 7, { align: "right" });
  };

  const encabezadoDoc = () => {
    doc.setFillColor(14, 58, 57);
    doc.rect(0, 0, W, 3.2, "F");
    y = 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(14, 58, 57);
    const marca = reporte.restaurante || "Restaurante";
    doc.text(pdfTxt(marca), M, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(110, 106, 92);
    doc.text(`Generado ${reporte.generado}`, RIGHT, y, { align: "right" });
    y += 7;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(18);
    doc.setTextColor(14, 58, 57);
    doc.text(reporte.titulo, M, y);
    y += 6;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.setTextColor(60, 60, 60);
    const meta = [reporte.semana, reporte.rango, reporte.fechaPago ? `Pago ${reporte.fechaPago}` : "", reporte.estado]
      .filter(Boolean).join("   ·   ");
    doc.text(pdfTxt(meta), M, y);
    y += 6;
  };

  const caja = (x, w, titulo, cifra, sub) => {
    doc.setFillColor(244, 239, 226);
    doc.roundedRect(x, y, w, 16, 1.6, 1.6, "F");
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(110, 106, 92);
    doc.text(titulo, x + 2.4, y + 4.4);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(14, 58, 57);
    doc.text(cifra, x + 2.4, y + 9.6);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    doc.setTextColor(110, 106, 92);
    doc.text(sub, x + 2.4, y + 13.6);
  };

  const resumen = () => {
    const gap = 3;
    const n = reporte.conUsd ? 6 : 5;
    const w = (RIGHT - M - gap * (n - 1)) / n;
    caja(M, w, "GRAN TOTAL", dineroMxn(reporte.pagar), "Neto + propinas");
    caja(M + (w + gap), w, "NÓMINA ORDINARIA", dineroMxn(reporte.nominaOrdinaria), "Sueldo base y bonos");
    caja(M + (w + gap) * 2, w, "HORAS EXTRAS", dineroMxn(reporte.pagoHorasExtra), `${reporte.horasExtra} h`);
    caja(M + (w + gap) * 3, w, "NETO A PAGAR", dineroMxn(reporte.neto), "Ordinaria + extras - adelantos");
    if (reporte.conUsd) {
      const tc = reporte.tipoCambio ? `TC ${reporte.tipoCambio}` : "Sin tipo de cambio";
      caja(M + (w + gap) * 4, w, "PROPINAS MXN", dineroMxn(reporte.propinasMxn), `${dineroUsd(reporte.propinasUsd)} · ${tc}`);
      caja(M + (w + gap) * 5, w, "EMPLEADOS", String(reporte.empleados), `Bolsa ${dineroMxn(reporte.bolsaMxn)}`);
    } else {
      caja(M + (w + gap) * 4, w, "PROPINAS MXN", dineroMxn(reporte.propinasMxn), `Bolsa ${dineroMxn(reporte.bolsaMxn)}`);
    }
    y += 19;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(110, 106, 92);
    const extra = [
      `${reporte.empleados} empleados`,
      `Bonos ${dineroMxn(reporte.bonos)}`,
      `Adelantos ${dineroMxn(reporte.adelantos)}`,
      reporte.finiquitos ? `Finiquitos ${dineroMxn(reporte.finiquitos)}` : "",
      "Nómina ordinaria y horas extras van aparte. La propina se paga y no es gasto de nómina.",
    ].filter(Boolean).join("   ·   ");
    doc.text(pdfTxt(extra), M, y);
    y += 5;
  };

  const encabezadoTabla = () => {
    doc.setFillColor(230, 236, 230);
    doc.rect(M, y, RIGHT - M, 7, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.6);
    doc.setTextColor(14, 58, 57);
    for (const col of cols) {
      const x = col.align === "right" ? col.x + col.w - 1.6 : col.x + 1.6;
      doc.text(col.t, x, y + 4.6, { align: col.align === "right" ? "right" : "left" });
    }
    y += 7;
  };

  const salto = (alto) => {
    if (y + alto <= BOTTOM) return;
    doc.addPage();
    encabezadoDoc();
    encabezadoTabla();
  };

  encabezadoDoc();
  resumen();
  encabezadoTabla();

  if (!reporte.filas.length) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(110, 106, 92);
    doc.text("Sin empleados en esta semana.", M, y + 6);
    y += 10;
  }

  reporte.filas.forEach((fila, i) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    const altos = cols.map((col) => {
      const lineas = doc.splitTextToSize(pdfTxt(valorCelda(fila, col.k, reporte.conUsd)), Math.max(4, col.w - 3.2));
      return Math.max(1, lineas.length);
    });
    const lineas = Math.max(...altos);
    const alto = Math.max(6.4, lineas * 3.5 + 2.4);
    salto(alto);
    if (i % 2 === 0) {
      doc.setFillColor(250, 248, 243);
      doc.rect(M, y, RIGHT - M, alto, "F");
    }
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.4);
    doc.setTextColor(34, 32, 26);
    const base = y + 4.2;
    for (const col of cols) textoCol(doc, col, valorCelda(fila, col.k, reporte.conUsd), base);
    y += alto;
  });

  salto(8);
  doc.setFillColor(230, 236, 230);
  doc.rect(M, y, RIGHT - M, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(14, 58, 57);
  const totFila = {
    empleado: "TOTAL",
    puesto: "",
    dias: reporte.filas.reduce((a, f) => a + f.dias, 0),
    sueldo: reporte.filas.reduce((a, f) => a + f.sueldo, 0),
    horasExtra: reporte.horasExtra,
    pagoHorasExtra: reporte.pagoHorasExtra,
    bonos: reporte.bonos,
    adelanto: reporte.adelantos,
    neto: reporte.neto,
    propinaMxn: reporte.propinasMxn,
    propinaUsd: reporte.propinasUsd,
    total: reporte.pagar,
    notas: "",
    finiquito: false,
  };
  const baseTot = y + 5.2;
  for (const col of cols) {
    const v = col.k === "notas" ? "" : valorCelda(totFila, col.k, reporte.conUsd);
    textoCol(doc, col, v, baseTot);
  }
  y += 10;

  const paginas = doc.getNumberOfPages();
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    pie(p, paginas);
  }
  return doc;
}

function esIOS() {
  const ua = navigator.userAgent || "";
  return /iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export function descargarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  // En iPhone el atributo download a veces se ignora: abrir el PDF
  // deja compartirlo desde el visor.
  if (esIOS()) window.open(url, "_blank");
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function entregarPdf(blob, nombre) {
  const archivo = typeof File === "function" ? new File([blob], nombre, { type: "application/pdf" }) : null;
  if (archivo && navigator.canShare && navigator.share) {
    try {
      if (navigator.canShare({ files: [archivo] })) {
        await navigator.share({ files: [archivo], title: nombre, text: "Nómina" });
        return "compartido";
      }
    } catch (err) {
      if (err && err.name === "AbortError") return "cancelado";
    }
  }
  descargarBlob(blob, nombre);
  return "descargado";
}

export async function exportarNominaPdf({ restaurante, periodo, lineas, generadoEn } = {}) {
  const reporte = armarReporteNomina({ restaurante, periodo, lineas, generadoEn });
  const JsPDF = await cargarJsPdf();
  const doc = dibujarNominaPdf(JsPDF, reporte);
  const blob = doc.output("blob");
  const modo = await entregarPdf(blob, reporte.archivo);
  return { reporte, modo };
}
