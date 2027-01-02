// Menú secundario. Inicio, Capturar e Insumos responden el día.
// Todo lo demás llega desde aquí, y solo si el plan y el rol lo permiten.
import * as nav from "../nav.js";
import * as store from "../store.js";
import { ic } from "../iconos.js";
import * as ventasHub from "./ventas-hub.js";
import * as inventario from "./inventario.js";
import * as reportes from "./reportes.js";
import * as capacitacion from "./capacitacion.js";
import * as meserosSemana from "./meseros-semana.js";
import * as proveedores from "./proveedores.js";

const MOD = {
  ventas: ventasHub,
  meseros: meserosSemana,
  proveedores,
  reportes,
  inventario,
  equipo: capacitacion,
};

export function render(el, ctx) {
  const sub = (ctx && ctx.sub) || "";
  if (sub && MOD[sub] && nav.puedeDestino(sub)) return abrir(el, ctx, sub);
  return menu(el);
}

function menu(el) {
  const items = nav.DESTINOS_MAS.filter((d) => nav.puedeDestino(d.id));
  el.innerHTML = `
    <h2 style="margin:2px 2px 4px">Más</h2>
    <p class="sub" style="margin:0 2px 12px">Lo que no cabe en la decisión de la semana.</p>
    <div class="menu-lista">
      ${items.map((d) => `
        <a class="menu-item" href="#/mas/${d.id}">
          <span class="mi-ic">${ic(d.ic, 20)}</span>
          <span class="mi-tx"><b>${d.titulo}</b><span class="sub">${d.id === "reportes" && !store.puedeVerGastosFijos() ? "Variables y meta de compras" : d.sub}</span></span>
        </a>`).join("")}
      <button type="button" class="menu-item" id="abrir-ajustes">
        <span class="mi-ic">${ic("ajustes", 20)}</span>
        <span class="mi-tx"><b>Ajustes</b><span class="sub">Apariencia, equipo, marca y sesión</span></span>
      </button>
    </div>`;
  el.querySelector("#abrir-ajustes").addEventListener("click", () => {
    window.dispatchEvent(new CustomEvent("platify-ajustes"));
  });
  return null;
}

function abrir(el, ctx, sub) {
  const d = nav.DESTINOS_MAS.find((x) => x.id === sub);
  el.innerHTML = `
    <button type="button" class="btn light chico" id="volver-mas" style="margin:0 0 12px">${ic("izq", 16)} Más</button>
    <div id="mas-sub"></div>`;
  el.querySelector("#volver-mas").addEventListener("click", () => { location.hash = "#/mas"; });
  const limpiar = MOD[sub].render(el.querySelector("#mas-sub"), ctx);
  el.querySelector("#mas-sub").setAttribute("aria-label", d ? d.titulo : "Sección");
  return () => { if (typeof limpiar === "function") limpiar(); };
}
