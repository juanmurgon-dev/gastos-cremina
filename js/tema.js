// Tema claro / oscuro. Por defecto sigue al teléfono ("auto"); quien quiera
// puede fijarlo en Ajustes. Es preferencia de este aparato, no de la cuenta:
// el celular de la cocina puede ir en oscuro y la compu de la oficina en claro.
//
// styles.css ya trae los dos temas: `data-tema="light"|"dark"` en <html> fija
// uno; sin el atributo manda `prefers-color-scheme`. index.html aplica el tema
// guardado antes de pintar, para que no parpadee al abrir.

const CLAVE = "platify.tema";
export const TEMAS = [
  { k: "auto", t: "Automático" },
  { k: "light", t: "Claro" },
  { k: "dark", t: "Oscuro" },
];

export function temaGuardado() {
  try {
    const v = localStorage.getItem(CLAVE);
    return v === "light" || v === "dark" ? v : "auto";
  } catch (e) { return "auto"; }
}

export function aplicarTema(tema) {
  const raiz = document.documentElement;
  if (tema === "light" || tema === "dark") raiz.dataset.tema = tema;
  else delete raiz.dataset.tema;
  pintarBarra();
}

export function cambiarTema(tema) {
  try {
    if (tema === "light" || tema === "dark") localStorage.setItem(CLAVE, tema);
    else localStorage.removeItem(CLAVE);
  } catch (e) { /* sin almacenamiento: aplica solo por esta sesión */ }
  aplicarTema(tema);
}

// La barra de estado del teléfono toma el color del fondo del tema activo.
function pintarBarra() {
  const meta = document.querySelector('meta[name="theme-color"]');
  if (!meta) return;
  const fondo = getComputedStyle(document.body || document.documentElement).backgroundColor;
  if (fondo) meta.setAttribute("content", fondo);
}

// En "auto", si el teléfono cambia de claro a oscuro, la barra lo sigue.
try {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (temaGuardado() === "auto") pintarBarra();
  });
} catch (e) { /* navegador viejo: la barra se queda como esté */ }

aplicarTema(temaGuardado());
