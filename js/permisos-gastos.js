// Gastos Fijos completo: solo owner y admin.
// Gerente, chef, compras, staff, barista y ayudante no ven la pantalla
// ni ningún concepto (renta, luz, Lic. Gloria, nómina…).
export function puedeVerGastosFijos(sesion) {
  const s = sesion || {};
  if (!s.rolCargado) return false;
  if (!s.multiTenant) return true;
  return s.miRol === "owner" || s.miRol === "admin";
}
