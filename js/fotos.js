// Enlaces de corta duración para las fotos de tickets.
// El bucket deja de ser público: la URL guardada ya no abre sola.
import { supabase } from "./supabase-init.js";
import { verFoto } from "./lightbox.js";
import { rutaDeFoto } from "./foto-ruta.js";

export { rutaDeFoto };

const SEGUNDOS = 10 * 60;
const cache = new Map();

export async function urlFirmada(valor) {
  const ruta = rutaDeFoto(valor);
  if (!ruta) return "";
  const hit = cache.get(ruta);
  if (hit && hit.hasta > Date.now() + 15000) return hit.url;
  const { data, error } = await supabase.storage.from("tickets").createSignedUrl(ruta, SEGUNDOS);
  if (error || !data || !data.signedUrl) return "";
  cache.set(ruta, { url: data.signedUrl, hasta: Date.now() + (SEGUNDOS - 60) * 1000 });
  return data.signedUrl;
}

export async function abrirFotoTicket(valor, titulo) {
  const url = await urlFirmada(valor);
  if (!url) {
    alert("No pude abrir la foto. Revisa la conexión o vuelve a entrar.");
    return;
  }
  verFoto(url, titulo || "Ticket");
}
