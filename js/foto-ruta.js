// Saca la ruta del archivo dentro del bucket `tickets`.
//
// Las filas viejas guardan la URL pública completa. Las nuevas guardan
// solo la ruta (`<org>/<fecha>-<id>.jpg`, o el nombre suelto de las fotos
// de antes de las carpetas). Las dos formas tienen que seguir abriendo.

const MARCAS = [
  "/storage/v1/object/public/tickets/",
  "/storage/v1/object/authenticated/tickets/",
  "/storage/v1/object/sign/tickets/",
];

export function rutaDeFoto(valor) {
  const s = String(valor || "").trim();
  if (!s) return "";

  let path = s;
  for (const marca of MARCAS) {
    const i = s.indexOf(marca);
    if (i >= 0) {
      path = s.slice(i + marca.length);
      break;
    }
  }
  if (path === s && /^https?:\/\//i.test(s)) return "";

  path = path.split("?")[0].split("#")[0];
  try { path = decodeURIComponent(path); } catch { /* el texto se queda como venía */ }
  path = path.replace(/^\/+/, "");
  if (!path || path.includes("..") || path.includes("\\") || path.includes("\0")) return "";
  if (/^https?:\/\//i.test(path)) return "";
  return path;
}
