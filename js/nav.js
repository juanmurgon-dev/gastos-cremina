// Qué pestañas y qué destinos de "Más" ve esta persona.
// El plan (plan.js) dice qué compró el restaurante. El rol dice qué le toca
// a ella. Los dos se aplican juntos. No es el candado: ese es la RLS.
import * as plan from "./plan.js";
import * as store from "./store.js";

export const TAB_CLAVES = ["inicio", "capturar", "insumos", "nomina", "mas"];

// Quien no está aquí (owner, admin, gerente) o una base sin roles ve todo
// lo que el plan permita. barista y ayudante no ven Inicio ni Capturar:
// ahí están la venta y lo que se le paga a cada proveedor.
const TABS_ROL = {
  chef: ["inicio", "capturar", "insumos", "mas"],
  compras: ["inicio", "insumos", "mas"],
  staff: ["inicio", "insumos", "mas"],
  barista: ["insumos", "mas"],
  ayudante: ["insumos", "mas"],
};

// Destinos que viven bajo Más. `roles` es quién, además de owner/admin/gerente,
// puede entrar. Un arreglo vacío = solo la gerencia.
export const DESTINOS_MAS = [
  { id: "ventas", plan: "ventas", ic: "ventas", titulo: "Ventas",
    sub: "Platillos, cortes e importar de Parrot", roles: ["chef"] },
  { id: "meseros", plan: "v.semana", ic: "equipo", titulo: "Meseros",
    sub: "Venta, órdenes y ticket de la semana", roles: ["chef"] },
  { id: "proveedores", plan: "i.proveedores", ic: "proveedor", titulo: "Proveedores",
    sub: "Directorio y nombres repetidos", roles: ["chef"] },
  { id: "reportes", plan: "reportes", ic: "gastos", titulo: "Gastos",
    sub: "Variables, fijos y meta de compras", roles: [] },
  { id: "inventario", plan: "inventario", ic: "inventario", titulo: "Inventario",
    sub: "Conteo, catálogo y cierre", roles: ["chef", "compras", "staff", "barista", "ayudante"] },
  { id: "equipo", plan: "equipo", ic: "equipo", titulo: "Equipo",
    sub: "Capacitación", roles: ["chef"] },
];

function rolAbierto() {
  if (!store.state.multiTenant) return true;
  const rol = store.state.miRol;
  return !rol || !TABS_ROL[rol];
}

function tabPorPlan(clave) {
  if (clave === "mas") return true;
  if (clave === "capturar") return plan.ve("i.capturar");
  if (clave === "insumos") return plan.ve("insumos");
  if (clave === "inicio") return plan.ve("inicio");
  if (clave === "nomina") return store.esDuenoOAdmin() && plan.ve("nomina");
  return false;
}

export function tabsPermitidas() {
  const permit = TABS_ROL[store.state.miRol];
  return TAB_CLAVES.filter((k) => tabPorPlan(k) && (rolAbierto() || !permit || permit.includes(k)));
}

export function vistaInicial() {
  return tabsPermitidas()[0] || "inicio";
}

export function puedeDestino(id) {
  const d = DESTINOS_MAS.find((x) => x.id === id);
  if (!d || !plan.ve(d.plan)) return false;
  if (rolAbierto()) return true;
  return d.roles.includes(store.state.miRol);
}

export function puedeVer(clave) {
  if (TAB_CLAVES.includes(clave)) return tabsPermitidas().includes(clave);
  return puedeDestino(clave);
}

export function esDestinoMas(clave) {
  return DESTINOS_MAS.some((d) => d.id === clave);
}
