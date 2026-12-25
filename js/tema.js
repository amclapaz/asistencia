// Tema claro/oscuro. Sin elección guardada se sigue al sistema; el botón de la cabecera fija una elección.
// El atributo data-tema de <html> lo pone también un script mínimo en index.html antes de pintar (evita el parpadeo).
import { $ } from "./util.js";
import { icono } from "./iconos.js";

const GUARDA = "asistencia.tema";

function efectivo() {
  const fijo = document.documentElement.dataset.tema;
  if (fijo) return fijo;
  return window.matchMedia && matchMedia("(prefers-color-scheme: dark)").matches ? "oscuro" : "claro";
}

function pintarBoton() {
  const b = $("tema");
  const oscuro = efectivo() === "oscuro";
  const previo = b.querySelector(".icono");
  if (previo) previo.remove();
  b.prepend(icono(oscuro ? "sol" : "luna"));
  b.setAttribute("aria-label", oscuro ? "Cambiar a tema claro" : "Cambiar a tema oscuro");
  b.title = oscuro ? "Tema claro" : "Tema oscuro";
  b.querySelector(".etq").textContent = oscuro ? "Claro" : "Oscuro";
}

export function iniciarTema() {
  $("tema").onclick = () => {
    const nuevo = efectivo() === "oscuro" ? "claro" : "oscuro";
    document.documentElement.dataset.tema = nuevo;
    try { localStorage.setItem(GUARDA, nuevo); } catch (e) {}
    pintarBoton();
  };
  if (window.matchMedia) matchMedia("(prefers-color-scheme: dark)").addEventListener("change", pintarBoton);
  pintarBoton();
}
