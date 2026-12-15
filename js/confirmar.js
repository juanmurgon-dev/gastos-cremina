import { fechaBonita, money } from "./store.js";

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

export function tituloAvisos({ alzas = [], duplicados = [] } = {}) {
  if (alzas.length && duplicados.length) return "Revisa antes de guardar";
  if (duplicados.length) return "¿Este ticket ya está?";
  return "Precios que subieron";
}

export function htmlAvisos({ alzas = [], duplicados = [] } = {}) {
  const partes = [];
  if (alzas.length) {
    partes.push(alzas.map((a) =>
      `<p style="margin:0 0 10px"><b>${esc(a.nombre)}</b> con ${esc(a.proveedor)} iba en ${money(a.antes)} y ahora en ${money(a.ahora)} (${Math.round(a.pct * 100)}% más).</p>`
    ).join(""));
  }
  if (duplicados.length) {
    partes.push(duplicados.map((d) =>
      `<p style="margin:0 0 10px">Ya hay un ticket de <b>${esc(d.proveedor)}</b> del ${esc(fechaBonita(d.fecha))} por <b>${money(d.total)}</b>.</p>`
    ).join("") + `<p style="margin:0">Si es otra compra, guárdalo. Si es el mismo recibo, regresa.</p>`);
  }
  return partes.join("");
}

// Pregunta de sí o no, en una hoja que cabe en el celular.
// Resolver true = seguir, false = regresar a revisar.
export function confirmar(titulo, cuerpoHtml) {
  return new Promise((resolve) => {
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <h2>${titulo}</h2>
        <div style="font-size:16px;line-height:1.45">${cuerpoHtml}</div>
        <button type="button" class="btn" data-si style="margin-top:16px;min-height:48px;font-size:16px">Guardar de todos modos</button>
        <button type="button" class="btn sec" data-no style="margin-top:8px;min-height:48px;font-size:16px">Regresar a revisar</button>
      </div>`;
    const cerrar = (si) => { bg.remove(); resolve(si); };
    bg.addEventListener("click", (e) => { if (e.target === bg) cerrar(false); });
    bg.querySelector("[data-si]").addEventListener("click", () => cerrar(true));
    bg.querySelector("[data-no]").addEventListener("click", () => cerrar(false));
    document.body.appendChild(bg);
  });
}
