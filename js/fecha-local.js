// El control nativo de fecha en iOS escribe el día en el idioma del
// teléfono ("Dec 14, 2026") y no en el de la página. Encima del campo
// se pinta la misma fecha en español. El input sigue abriendo el
// calendario; el texto de encima no recibe el toque.

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const SEL = 'input[type="date"],input[type="time"],input[type="month"],input[type="datetime-local"],input[type="week"]';

export function textoFecha(input) {
  const v = input.value || "";
  if (input.type === "time") return v || "Elegir hora";
  if (input.type === "month") {
    if (!v) return "Elegir mes";
    const [y, m] = v.split("-");
    return `${MESES[Number(m) - 1] || ""} ${y}`.trim();
  }
  if (input.type === "week") return v ? v.replace("-W", " sem ") : "Elegir semana";
  if (input.type === "datetime-local") {
    if (!v) return "Elegir fecha";
    const [f, h] = v.split("T");
    return `${textoDia(f)}${h ? " " + h.slice(0, 5) : ""}`;
  }
  return v ? textoDia(v) : "Elegir fecha";
}

function textoDia(iso) {
  const [y, m, d] = String(iso).split("-");
  if (!y || !m || !d) return iso;
  return `${Number(d)} ${MESES[Number(m) - 1] || ""} ${y}`;
}

function pintar(input) {
  if (input.dataset.fechaEs === "1") {
    const vista = input.nextElementSibling;
    if (vista && vista.classList.contains("fecha-es")) {
      vista.textContent = textoFecha(input);
      vista.classList.toggle("vacio", !input.value);
    }
    return;
  }
  input.dataset.fechaEs = "1";
  input.lang = input.lang || "es-MX";
  const caja = document.createElement("div");
  caja.className = "fecha-caja";
  input.parentNode.insertBefore(caja, input);
  caja.appendChild(input);
  const vista = document.createElement("span");
  vista.className = "fecha-es";
  vista.setAttribute("aria-hidden", "true");
  vista.textContent = textoFecha(input);
  vista.classList.toggle("vacio", !input.value);
  caja.appendChild(vista);
}

function escanear(raiz) {
  if (!raiz || !raiz.querySelectorAll) return;
  raiz.querySelectorAll(SEL).forEach(pintar);
}

export function montarFechas() {
  if (typeof document === "undefined") return;
  escanear(document);
  const tocar = (e) => {
    const t = e.target;
    if (t && t.matches && t.matches(SEL)) pintar(t);
  };
  document.addEventListener("input", tocar);
  document.addEventListener("change", tocar);
  const obs = new MutationObserver((recs) => {
    for (const r of recs) {
      r.addedNodes.forEach((n) => {
        if (n.nodeType !== 1) return;
        if (n.matches && n.matches(SEL)) pintar(n);
        escanear(n);
      });
    }
  });
  obs.observe(document.body, { childList: true, subtree: true });
}
