// Editor de un ticket (proveedor, fecha y líneas). Se reutiliza al
// capturar un ticket nuevo y al corregir uno existente.
import { AREAS, COLOR_AREA, TIPOS, unidadesConocidas, num, money, comprasHabituales, proveedoresConocidos, sugerirProveedor, proveedoresDir, emparejarProveedorDir, mejorMatchProveedor, normProv } from "../store.js";
import { CUENTAS_LINEA } from "../cuentas-linea.js";

function opciones(lista, sel) {
  return lista.map((o) => `<option value="${o}"${o === sel ? " selected" : ""}>${o}</option>`).join("");
}

function lineaHTML(l = {}) {
  return `
  <div class="linea-edit" data-linea>
    <button type="button" class="quitar" data-quitar title="Quitar línea">×</button>
    <label class="campo"><span>Descripción</span>
      <input data-f="descripcion" value="${escapar(l.descripcion || "")}" placeholder="Ej. Tomate saladet" /></label>
    <label class="campo"><span>Código del proveedor</span>
      <input data-f="codigo" value="${escapar(l.codigo || "")}" placeholder="Código / SKU del proveedor (opcional)" /></label>
    <div class="fila">
      <label class="campo"><span>Cantidad</span>
        <input data-f="cantidad" type="number" step="any" inputmode="decimal" value="${l.cantidad ?? ""}" /></label>
      <label class="campo"><span>Unidad</span>
        <input data-f="unidad" list="unidadDL" autocomplete="off" placeholder="kg, pz, caja…"
               value="${escapar(l.unidad || "")}" /></label>
      <label class="campo"><span>Precio unit.</span>
        <input data-f="precio_unitario" type="number" step="any" inputmode="decimal" value="${l.precio_unitario ?? ""}" /></label>
    </div>
    <div class="fila">
      <label class="campo"><span>Área</span>
        <select data-f="area" data-area style="font-weight:600;color:var(--content1);border:none;background:${COLOR_AREA[AREAS.includes(l.area) ? l.area : "otro"]}">${
          AREAS.map((a) => `<option value="${a}"${a === (l.area || "otro") ? " selected" : ""} style="background:var(--content1);color:var(--foreground)">${a}</option>`).join("")}</select></label>
      <label class="campo"><span>Tipo</span>
        <select data-f="tipo">${opciones(TIPOS, l.tipo || "operativo")}</select></label>
      <label class="campo"><span>Monto total</span>
        <input data-f="monto" type="number" step="any" inputmode="decimal" value="${l.monto ?? ""}" data-monto /></label>
    </div>
    <label class="campo"><span>Cuenta</span>
      <select data-f="cuenta">
        <option value=""${!l.cuenta ? " selected" : ""}>Sin cuenta</option>
        ${CUENTAS_LINEA.map((c) => `<option value="${escapar(c)}"${c === l.cuenta ? " selected" : ""}>${escapar(c)}</option>`).join("")}
      </select>
    </label>
  </div>`;
}

function escapar(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Nombres para el autocompletado: directorio + historial de tickets, sin repetir.
function nombresProveedor() {
  const vistos = new Set(), out = [];
  for (const p of proveedoresDir()) {
    const k = normProv(p.nombre);
    if (p.nombre && !vistos.has(k)) { vistos.add(k); out.push(p.nombre); }
  }
  for (const p of proveedoresConocidos()) {
    const k = normProv(p.nombre);
    if (!vistos.has(k)) { vistos.add(k); out.push(p.nombre); }
  }
  return out;
}

/**
 * Crea un editor dentro de `contenedor`. Devuelve { getValue }.
 */
export function crearEditor(contenedor, ticket = {}) {
  const lineas = (ticket.lineas && ticket.lineas.length) ? ticket.lineas : [{}];
  contenedor.innerHTML = `
    <div class="fila">
      <label class="campo"><span>Proveedor</span>
        <input data-prov list="provDL" autocomplete="off" value="${escapar(ticket.proveedor || "")}" placeholder="Ej. Central de Abastos" />
        <datalist id="provDL">${nombresProveedor().map((n) => `<option value="${escapar(n)}"></option>`).join("")}</datalist>
        <div data-prov-sug></div>
        <div data-hab></div></label>
      <label class="campo"><span>Fecha</span>
        <input data-fecha type="date" lang="es-MX" value="${ticket.fecha || ""}" /></label>
    </div>
    <datalist id="unidadDL">${unidadesConocidas().map((u) => `<option value="${escapar(u)}"></option>`).join("")}</datalist>
    <div class="titulo-seccion" style="margin-top:6px">Líneas</div>
    <p class="sub" style="margin:0 0 8px">Elige la cuenta de cada línea. El tipo sigue decidiendo qué entra al % de compras. Una línea nueva queda en por revisar y no entra sola.</p>
    <div data-lineas>${lineas.map(lineaHTML).join("")}</div>
    <button type="button" class="btn sec chico" data-add>+ Agregar línea</button>
    <div style="text-align:right;margin-top:12px;font-weight:700" data-total></div>
  `;

  const cont = contenedor.querySelector("[data-lineas]");
  const totalEl = contenedor.querySelector("[data-total]");

  // Sugerir un proveedor existente si el escrito se parece (errores de dedo).
  // Prioriza el directorio de proveedores; si no, el historial de tickets.
  const provInput = contenedor.querySelector("[data-prov]");
  const provSug = contenedor.querySelector("[data-prov-sug]");
  function pill(nombre, prefijo) {
    provSug.innerHTML = `<button type="button" class="pill" data-usar style="margin-top:6px;cursor:pointer;border:none">${prefijo} <b style="margin:0 4px">${escapar(nombre)}</b>? Usar</button>`;
    provSug.querySelector("[data-usar]").addEventListener("click", () => {
      provInput.value = nombre; provSug.innerHTML = ""; pintarHabituales();
    });
  }
  function revisarProv() {
    const val = provInput.value.trim();
    if (!val) { provSug.innerHTML = ""; return; }
    // Empareja contra TODOS los proveedores conocidos (directorio + tickets).
    const m = mejorMatchProveedor(val);
    if (!m || normProv(m.nombre) === normProv(val)) { provSug.innerHTML = ""; return; }
    pill(m.nombre, m.exacto ? "Se clasificará como" : "¿Quisiste decir");
  }
  const hab = contenedor.querySelector("[data-hab]");
  function pintarHabituales() {
    const lista = comprasHabituales(provInput.value);
    if (!lista.length) { hab.innerHTML = ""; return; }
    hab.innerHTML = `
      <div class="sub" style="margin:8px 0 4px">Ya le has comprado esto. Toca uno para llenar la línea.</div>
      ${lista.map((s, i) => `
        <button type="button" data-hab-i="${i}" style="display:flex;justify-content:space-between;align-items:center;gap:8px;width:100%;min-height:44px;margin:0 0 6px;padding:8px 12px;text-align:left;font-size:16px;border-radius:10px;border:1px solid var(--linea);background:var(--content2);color:inherit">
          <span style="font-weight:650">${escapar(s.nombre)}</span>
          <span class="sub" style="flex:none">${escapar([s.unidad, s.precio ? money(s.precio) : ""].filter(Boolean).join(" · "))}</span>
        </button>`).join("")}`;
    hab.querySelectorAll("[data-hab-i]").forEach((b) => b.addEventListener("click", () => llenarLinea(lista[Number(b.dataset.habI)])));
  }
  function llenarLinea(s) {
    if (!s) return;
    let row = [...cont.querySelectorAll("[data-linea]")].find((r) => !r.querySelector('[data-f="descripcion"]').value.trim());
    if (!row) {
      cont.insertAdjacentHTML("beforeend", lineaHTML({}));
      row = cont.querySelector("[data-linea]:last-child");
    }
    row.querySelector('[data-f="descripcion"]').value = s.nombre;
    row.querySelector('[data-f="unidad"]').value = s.unidad || "";
    const precio = row.querySelector('[data-f="precio_unitario"]');
    precio.value = s.precio ? String(Math.round(s.precio * 100) / 100) : "";
    const area = row.querySelector("[data-area]");
    if (s.area && [...area.options].some((o) => o.value === s.area)) {
      area.value = s.area;
      area.style.background = COLOR_AREA[s.area] || COLOR_AREA.otro;
    }
    const tipo = row.querySelector('[data-f="tipo"]');
    if (s.tipo && [...tipo.options].some((o) => o.value === s.tipo)) tipo.value = s.tipo;
    const cant = num(row.querySelector('[data-f="cantidad"]').value);
    if (cant && s.precio) row.querySelector("[data-monto]").value = String(Math.round(cant * s.precio * 100) / 100);
    recalc();
    row.scrollIntoView({ block: "nearest" });
  }
  provInput.addEventListener("input", () => { revisarProv(); pintarHabituales(); });
  provInput.addEventListener("change", () => { revisarProv(); pintarHabituales(); });
  provInput.addEventListener("blur", revisarProv);
  pintarHabituales();

  function recalc() {
    let t = 0;
    cont.querySelectorAll("[data-monto]").forEach((i) => (t += num(i.value)));
    totalEl.textContent = "Total: " + money(t);
  }

  contenedor.querySelector("[data-add]").addEventListener("click", () => {
    cont.insertAdjacentHTML("beforeend", lineaHTML({ cuenta: "por revisar", area: "otro", tipo: "operativo" }));
    recalc();
  });

  contenedor.addEventListener("click", (e) => {
    if (e.target.matches("[data-quitar]")) {
      const filas = cont.querySelectorAll("[data-linea]");
      if (filas.length > 1) e.target.closest("[data-linea]").remove();
      recalc();
    }
  });
  contenedor.addEventListener("input", (e) => { if (e.target.matches("[data-monto]")) recalc(); });
  // El selector de área se recolorea al cambiarlo, con el mismo color que usan
  // la requisición, los tickets y los reportes.
  contenedor.addEventListener("change", (e) => {
    if (!e.target.matches("[data-area]")) return;
    e.target.style.background = COLOR_AREA[e.target.value] || COLOR_AREA.otro;
  });
  recalc();

  return {
    getValue() {
      const lineas = [...cont.querySelectorAll("[data-linea]")].map((row) => {
        const g = (f) => { const el = row.querySelector(`[data-f="${f}"]`); return el ? el.value : ""; };
        return {
          descripcion: g("descripcion"), codigo: g("codigo"), cantidad: g("cantidad"), unidad: g("unidad"),
          precio_unitario: g("precio_unitario"), area: g("area"), tipo: g("tipo"),
          cuenta: g("cuenta"), monto: g("monto")
        };
      }).filter((l) => l.descripcion || num(l.monto));
      return {
        proveedor: contenedor.querySelector("[data-prov]").value.trim(),
        fecha: contenedor.querySelector("[data-fecha]").value,
        lineas,
        total: lineas.reduce((a, l) => a + num(l.monto), 0)
      };
    }
  };
}
