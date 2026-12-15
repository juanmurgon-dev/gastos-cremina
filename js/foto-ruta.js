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

const ORG_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Ruta de una foto NUEVA. Siempre <org>/<fecha>-<id>.jpg.
//
// La policy de Storage compara la primera carpeta con el restaurante de
// quien sube. Un archivo en la raíz del bucket no pasa, y el ticket se
// quedaría sin foto (o el guardado entero falla). Sin org no hay ruta:
// mejor un error claro que subir a un lugar que nadie puede borrar.
export function rutaNuevaFoto(orgId, fechaISO, id) {
  const org = String(orgId || "").trim().toLowerCase();
  if (!ORG_UUID.test(org)) {
    const err = new Error("Sin restaurante no se puede guardar la foto.");
    err.code = "sin-org";
    throw err;
  }
  const fecha = /^\d{4}-\d{2}-\d{2}$/.test(String(fechaISO || ""))
    ? fechaISO
    : new Date().toISOString().slice(0, 10);
  const limpio = String(id || "").replace(/[^a-zA-Z0-9-]/g, "").slice(0, 80);
  if (!limpio) throw new Error("Falta el nombre del archivo.");
  return `${org}/${fecha}-${limpio}.jpg`;
}

// JPEG a partir del data URL que ya se mostró en pantalla.
// En algunos celulares el canvas entrega la vista previa y `toBlob`
// regresa null: sin este respaldo la persona ve la foto, guarda, y
// foto_url queda vacío.
export function blobJpegDesdeDataUrl(dataUrl) {
  const m = String(dataUrl || "").match(/^data:image\/jpeg;base64,([a-z0-9+/=\s]+)$/i);
  if (!m) return null;
  let bin;
  try { bin = atob(m[1].replace(/\s/g, "")); } catch { return null; }
  if (!bin) return null;
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: "image/jpeg" });
}
