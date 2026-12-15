// Pantalla: capturar un ticket (con foto o escrito a mano).
import { supabase } from "../supabase-init.js";
import * as store from "../store.js";
import { crearEditor } from "./ticket-editor.js";
import { leerConTesseract, parsearTicketLocal } from "../ocr.js";
import { blobJpegDesdeDataUrl, rutaNuevaFoto } from "../foto-ruta.js";
import { confirmar, htmlAvisos, tituloAvisos } from "../confirmar.js";
import { ic } from "../iconos.js";

export function render(el, ctx) {
  const user = ctx.user;
  let fotoBlob = null;    // la foto comprimida lista para subir
  let fotoDataUrl = null; // dataURL para leerla y para mostrarla al revisar
  let editores = [];     // editores creados tras la extracción

  el.innerHTML = `
    <div id="paso-inicio">
      <div class="card" style="text-align:center">
        <h2 style="margin-bottom:6px">Registrar un ticket</h2>
        <p class="sub" style="margin:0 0 16px">Toma la foto del recibo o elígela de tu galería, y yo saco los artículos.</p>
        <label class="btn" style="margin-bottom:10px">
          ${ic("camara",18)} Tomar / elegir foto
          <input id="file" type="file" accept="image/*" hidden />
        </label>
        <button class="btn sec" id="btn-texto">Escribir a mano</button>
        <button class="btn light" id="ver-tickets" type="button" style="margin-top:6px">Ver tickets guardados</button>
      </div>
    </div>

    <div id="paso-texto" hidden>
      <div class="card">
        <h2>Escribir el gasto</h2>
        <p class="sub" style="margin-top:0">Pon proveedor, fecha y artículos con su precio.</p>
        <textarea id="txt" rows="7" placeholder="Mercado — 20 jul
Tomate 3kg 90
Cebolla 2kg 40
Cilantro 15"></textarea>
        <label class="btn sec" style="margin-top:12px;min-height:48px;font-size:16px">
          <span id="txt-foto-lbl">${ic("camara",18)} Tomar foto del recibo (opcional)</span>
          <input id="txt-file" type="file" accept="image/*" hidden />
        </label>
        <img id="txt-prev" alt="Foto del recibo" hidden style="width:100%;max-height:180px;object-fit:contain;border-radius:12px;margin-top:10px;background:var(--content2)" />
        <button type="button" class="btn sec chico" id="txt-quitar-foto" hidden style="margin-top:8px">Quitar foto</button>
        <div class="fila" style="margin-top:12px">
          <button class="btn sec" id="txt-cancelar">Cancelar</button>
          <button class="btn" id="txt-analizar">Continuar</button>
        </div>
      </div>
    </div>

    <div id="paso-foto" hidden>
      <div class="card" style="text-align:center">
        <img id="preview" style="max-width:100%;border-radius:12px;margin-bottom:12px" />
        <div class="fila">
          <button class="btn sec" id="otra">Otra foto</button>
          <button class="btn" id="analizar">${ic("lupa",17)} Analizar ticket</button>
        </div>
      </div>
    </div>

    <div id="paso-cargando" hidden>
      <div class="card" style="text-align:center;padding:40px">
        <div class="spinner" style="margin:0 auto 14px;border-color:var(--danger-200);border-top-color:var(--naranja)"></div>
        <p class="sub" id="carg-txt" style="margin:0">Leyendo el ticket…</p>
      </div>
    </div>

    <div id="paso-revisar" hidden>
      <img id="rev-foto" alt="Foto del ticket" hidden style="width:100%;max-height:220px;object-fit:contain;border-radius:12px;margin-bottom:8px;background:var(--content2)" />
      <label class="btn sec" id="rev-adjuntar" style="margin-bottom:12px;min-height:48px;font-size:16px">
        <span id="rev-foto-lbl">${ic("camara",18)} Adjuntar foto (opcional)</span>
        <input id="rev-file" type="file" accept="image/*" hidden />
      </label>
      <div id="msg"></div>
      <div id="editores"></div>
      <button class="btn" id="guardar" style="margin-top:10px">Guardar</button>
      <button class="btn sec" id="descartar" style="margin-top:10px">Descartar</button>
    </div>
  `;

  const paso = (id) => {
    ["inicio", "texto", "foto", "cargando", "revisar"].forEach((p) =>
      el.querySelector(`#paso-${p}`).hidden = (p !== id));
  };

  async function usarFoto(file, irAFoto) {
    const r = await comprimir(file);
    fotoBlob = r.blob; fotoDataUrl = r.dataUrl;
    const prev = el.querySelector("#preview");
    if (prev) prev.src = r.dataUrl;
    const mini = el.querySelector("#txt-prev");
    if (mini) { mini.src = r.dataUrl; mini.hidden = false; }
    const quitar = el.querySelector("#txt-quitar-foto");
    if (quitar) quitar.hidden = false;
    const lbl = el.querySelector("#txt-foto-lbl");
    if (lbl) lbl.innerHTML = `${ic("camara",18)} Cambiar foto`;
    pintarFotoRevision();
    if (irAFoto) paso("foto");
  }
  function quitarFotoManual() {
    fotoBlob = null; fotoDataUrl = null;
    const mini = el.querySelector("#txt-prev");
    if (mini) { mini.removeAttribute("src"); mini.hidden = true; }
    const quitar = el.querySelector("#txt-quitar-foto");
    if (quitar) quitar.hidden = true;
    const lbl = el.querySelector("#txt-foto-lbl");
    if (lbl) lbl.innerHTML = `${ic("camara",18)} Tomar foto del recibo (opcional)`;
    pintarFotoRevision();
  }
  function pintarFotoRevision() {
    const foto = el.querySelector("#rev-foto");
    const lbl = el.querySelector("#rev-foto-lbl");
    if (foto) {
      if (fotoDataUrl) { foto.src = fotoDataUrl; foto.hidden = false; }
      else { foto.removeAttribute("src"); foto.hidden = true; }
    }
    if (lbl) lbl.innerHTML = fotoDataUrl
      ? `${ic("camara",18)} Cambiar foto`
      : `${ic("camara",18)} Adjuntar foto (opcional)`;
  }

  // ── Elegir foto ──
  el.querySelector("#file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { await usarFoto(f, true); }
    catch (err) { alert("No pude leer la imagen. Intenta de nuevo."); }
  });
  el.querySelector("#otra").addEventListener("click", () => el.querySelector("#file").click());
  el.querySelector("#txt-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { await usarFoto(f, false); }
    catch (err) { alert("No pude leer la imagen. Intenta de nuevo."); }
  });
  el.querySelector("#txt-quitar-foto").addEventListener("click", quitarFotoManual);
  el.querySelector("#rev-file").addEventListener("change", async (e) => {
    const f = e.target.files[0];
    e.target.value = "";
    if (!f) return;
    try { await usarFoto(f, false); }
    catch (err) { alert("No pude leer la imagen. Intenta de nuevo."); }
  });

  // ── Modo texto ──
  el.querySelector("#btn-texto").addEventListener("click", () => paso("texto"));
  el.querySelector("#ver-tickets").addEventListener("click", () => { location.hash = "#/insumos?s=tickets"; });
  el.querySelector("#txt-cancelar").addEventListener("click", () => paso("inicio"));
  el.querySelector("#txt-analizar").addEventListener("click", () => {
    const texto = el.querySelector("#txt").value.trim();
    if (!texto && !fotoBlob) return;
    // Modo laxo: lo escribió una persona, no una cámara. Acepta "jitomate 65"
    // sin exigir centavos, y de todos modos se le enseña para que lo revise.
    // La foto, si la adjuntó, se queda: no es obligatoria.
    const local = texto
      ? parsearTicketLocal(texto, { laxo: true })
      : { proveedor: "", fecha: "", lineas: [{}], aviso: "" };
    local.aviso = "";
    mostrarRevision([local.lineas && local.lineas.length ? local : { ...local, lineas: [{}] }], "manual");
  });

  // ── Analizar foto: lectura en el celular y, si no se puede, a mano ──
  el.querySelector("#analizar").addEventListener("click", analizarFoto);

  const setCarg = (t) => { const n = el.querySelector("#carg-txt"); if (n) n.textContent = t; };

  async function analizarFoto() {
    paso("cargando");
    setCarg("Leyendo el ticket… 0%");
    let ocr = null;
    try {
      ocr = await leerConTesseract(fotoDataUrl, (p) => setCarg(`Leyendo el ticket… ${Math.round(p * 100)}%`));
    } catch (e) {
      ocr = null;
    }

    const texto = ocr && ocr.text ? ocr.text.trim() : "";
    if (texto.length < 25) {
      return mostrarRevision([{
        lineas: [{}],
        aviso: "No pude leer la foto. Escríbelo aquí: proveedor, fecha y cada artículo con su precio.",
      }], "vacio");
    }

    // Solo se da por buena la lectura cuando las líneas suman lo que el
    // ticket dice que suma. Si no cuadra, igual se enseña para corregirla
    // a mano: no hay otro lector.
    const local = parsearTicketLocal(texto);
    if (!local.lineas.length) {
      return mostrarRevision([{
        ...local, lineas: [{}],
        aviso: "No pude separar los artículos. Complétalos a mano, con la foto de referencia.",
      }], "vacio");
    }
    if (!local.confiable) {
      local.aviso = "La suma no cuadra con el total del ticket. Revisa cada línea antes de guardar.";
      return mostrarRevision([local], "revisar");
    }
    local.aviso = "";
    mostrarRevision([local], "tesseract");
  }

  function mostrarRevision(tickets, fuente) {
    const cont = el.querySelector("#editores");
    const msg = el.querySelector("#msg");
    cont.innerHTML = "";
    editores = [];
    pintarFotoRevision();

    if (fuente === "manual") {
      msg.innerHTML = `<div class="ok-box">Escrito a mano. Revisa proveedor, fecha y montos, y guarda.</div>`;
    } else if (fuente === "tesseract") {
      msg.innerHTML = `<div class="ok-box">Leí ${tickets.length} ticket(s). Revisa montos y área antes de guardar.</div>`;
    } else if (fuente === "vacio") {
      msg.innerHTML = `<div class="aviso-box">${(tickets[0] && tickets[0].aviso) || "No pude leer la foto. Complétalo a mano."}</div>`;
    } else {
      msg.innerHTML = `<div class="aviso-box">Revisa el ticket antes de guardar. Si algo no cuadra, corrígelo.</div>`;
    }

    (tickets.length ? tickets : [{ lineas: [{}] }]).forEach((t) => {
      const card = document.createElement("div");
      card.className = "card";
      if (t.aviso && fuente !== "vacio") card.innerHTML = `<div class="aviso-box">${t.aviso}</div>`;
      const holder = document.createElement("div");
      card.appendChild(holder);
      cont.appendChild(card);
      editores.push(crearEditor(holder, t));
    });
    paso("revisar");
  }

  el.querySelector("#descartar").addEventListener("click", reset);

  // ── Guardar ──
  el.querySelector("#guardar").addEventListener("click", async () => {
    const btn = el.querySelector("#guardar");
    btn.disabled = true; btn.textContent = "Guardando…";
    try {
      const borradores = editores.map((ed) => ed.getValue()).filter((t) => t.lineas.length);
      if (!borradores.length) {
        alert("Agrega al menos un artículo con nombre o monto.");
        btn.disabled = false; btn.textContent = "Guardar";
        return;
      }
      const rara = borradores.map((t) => store.avisoFechaTicket(t.fecha)).find(Boolean);
      if (rara) {
        const sigueFecha = await confirmar("Fecha rara", `<p style="margin:0">${rara} Si estás seguro, se guarda así.</p>`);
        if (!sigueFecha) { btn.disabled = false; btn.textContent = "Guardar"; return; }
      }
      const avisos = store.avisosAlGuardar(borradores);
      if (avisos.alzas.length || avisos.duplicados.length) {
        const sigue = await confirmar(tituloAvisos(avisos), htmlAvisos(avisos));
        if (!sigue) { btn.disabled = false; btn.textContent = "Guardar"; return; }
      }
      let fotoUrl = "";
      // La vista previa puede existir aunque el canvas no haya entregado
      // el archivo (pasa en algunos iPhone). Sin este respaldo se guardaba
      // el ticket y la foto se perdía en silencio.
      if (!fotoBlob && fotoDataUrl) fotoBlob = blobJpegDesdeDataUrl(fotoDataUrl);
      if (fotoDataUrl && !fotoBlob) {
        throw new Error("La foto no se pudo preparar. Tómala de nuevo; el ticket no se guardó.");
      }
      if (fotoBlob) {
        const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()));
        // Carpeta del restaurante, siempre. Storage no tiene org_id: la
        // policy compara la primera carpeta contra quien sube. Un archivo
        // en la raíz se rechaza, y además un jefe no puede borrarlo.
        const org = await store.orgIdParaFotos();
        const nombre = rutaNuevaFoto(org, new Date().toISOString().slice(0, 10), id);
        const { error: eUp } = await supabase.storage.from("tickets")
          .upload(nombre, fotoBlob, { contentType: "image/jpeg" });
        if (eUp) {
          const msg = String(eUp.message || eUp);
          if (/row-level security|policy/i.test(msg)) {
            throw new Error("No se pudo subir la foto. El ticket no se guardó; vuelve a entrar e inténtalo de nuevo.");
          }
          throw eUp;
        }
        // Se guarda la ruta, no una URL. La pantalla pide un enlace de
        // unos minutos cuando alguien quiere ver la foto.
        fotoUrl = nombre;
      }
      const guardados = [];
      const lineasGasto = [];
      let fechaGasto = "";
      for (const ed of editores) {
        const t = ed.getValue();
        if (!t.lineas.length) continue;
        const typed = (t.proveedor || "").trim();
        const final = await store.guardarTicket({ ...t, fotoUrl, creadoPor: store.miNombre() });
        guardados.push({ typed, final: (final || "").trim() });
        lineasGasto.push(...t.lineas);
        if (!fechaGasto && t.fecha) fechaGasto = t.fecha;
      }
      const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      const provs = [...new Set(guardados.map((g) => g.final).filter(Boolean))];
      const unif = guardados.filter((g) => g.typed && g.final && g.typed !== g.final);
      let extra = "";
      if (provs.length) extra += ` Proveedor: <b>${provs.map(esc).join(", ")}</b>.`;
      if (unif.length) extra += `<br><span style="color:var(--verde)">Unifiqué "${esc(unif[0].typed)}" → "${esc(unif[0].final)}".</span>`;
      el.querySelector("#msg").innerHTML = `<div class="ok-box">Guardado${fotoUrl ? " con foto" : ""}.${extra}</div>`;
      // ¿El gasto coincide con pendientes de alguna requisición? → sugerir marcarlos comprados.
      const candidatos = store.cruzarGastoRequis(lineasGasto);
      if (candidatos.length) confirmarComprados(candidatos, fechaGasto);
      else setTimeout(reset, 900);
    } catch (err) {
      alert("No pude guardar: " + ((err && err.message) || err));
      btn.disabled = false; btn.textContent = "Guardar";
    }
  });

  // Modal: el gasto coincide con pendientes de una requisición → confirma cuáles marcar comprados.
  function confirmarComprados(cands, fecha) {
    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
    const bg = document.createElement("div");
    bg.className = "modal-bg";
    bg.innerHTML = `
      <div class="modal">
        <h2>Cruzar con tu requisición</h2>
        <p class="sub" style="margin:-8px 0 12px">Este gasto coincide con estos <b>pendientes</b>. Marca los que ya compraste y pasan a <b>Comprado</b>.</p>
        <div id="ccList">
          ${cands.map((c, i) => `
            <label class="cc-row" style="display:flex;align-items:flex-start;gap:10px;padding:10px 4px;border-bottom:1px solid var(--linea);cursor:pointer">
              <input type="checkbox" data-i="${i}" checked style="margin-top:3px;width:18px;height:18px;accent-color:var(--verde);flex:none" />
              <span style="flex:1;min-width:0">
                <b>${esc(c.nombre)}</b>
                <span class="sub" style="display:block;font-size:12px">${esc(c.reqTitulo)} · coincide con “${esc(c.linea)}”</span>
              </span>
            </label>`).join("")}
        </div>
        <button class="btn" id="ccOk" style="margin-top:14px">Marcar comprado</button>
        <button class="btn sec" id="ccNo" style="margin-top:8px">Ahora no</button>
      </div>`;
    document.body.appendChild(bg);
    const cerrar = () => { bg.remove(); reset(); };
    bg.addEventListener("click", (e) => { if (e.target === bg) cerrar(); });
    bg.querySelector("#ccNo").addEventListener("click", cerrar);
    bg.querySelector("#ccOk").addEventListener("click", async () => {
      const sel = [...bg.querySelectorAll("input[data-i]:checked")].map((inp) => cands[Number(inp.dataset.i)]);
      const ok = bg.querySelector("#ccOk"); ok.disabled = true; ok.textContent = "Guardando…";
      try {
        if (sel.length) await store.marcarComprados(sel.map((c) => ({ reqId: c.reqId, itemIdx: c.itemIdx })), { fecha });
      } catch (e) { /* no bloquear la captura por esto */ }
      cerrar();
    });
  }

  function reset() {
    fotoBlob = null; fotoDataUrl = null; editores = [];
    el.querySelector("#file").value = "";
    el.querySelector("#txt").value = "";
    const mini = el.querySelector("#txt-prev");
    if (mini) { mini.removeAttribute("src"); mini.hidden = true; }
    const quitar = el.querySelector("#txt-quitar-foto");
    if (quitar) quitar.hidden = true;
    const lbl = el.querySelector("#txt-foto-lbl");
    if (lbl) lbl.innerHTML = `${ic("camara",18)} Tomar foto del recibo (opcional)`;
    const foto = el.querySelector("#rev-foto");
    if (foto) { foto.removeAttribute("src"); foto.hidden = true; }
    const revLbl = el.querySelector("#rev-foto-lbl");
    if (revLbl) revLbl.innerHTML = `${ic("camara",18)} Adjuntar foto (opcional)`;
    const g = el.querySelector("#guardar"); g.disabled = false; g.textContent = "Guardar";
    paso("inicio");
  }
}

// ── Comprime la foto a JPEG ~1600px para que suba rápido y quepa en la API ──
function comprimir(file, max = 1600, calidad = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let { width: w, height: h } = img;
      if (w > h && w > max) { h = Math.round(h * max / w); w = max; }
      else if (h >= w && h > max) { w = Math.round(w * max / h); h = max; }
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, w, h);
      const dataUrl = c.toDataURL("image/jpeg", calidad);
      const base64 = dataUrl.split(",")[1];
      c.toBlob((blob) => {
        const listo = blob || blobJpegDesdeDataUrl(dataUrl);
        if (!listo) { reject(new Error("vacio")); return; }
        resolve({ blob: listo, base64, dataUrl });
      }, "image/jpeg", calidad);
    };
    img.onerror = reject;
    img.src = url;
  });
}
