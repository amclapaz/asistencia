// Navegación: el estado de cada pantalla vive en history.state, así que "atrás" del móvil funciona.
// Las pantallas se registran desde main.js (así este módulo no depende de ninguna vista).
// Si el navegador lo permite (View Transitions API), el cambio de pantalla se anima con un fundido suave.
import { $, estado } from "./util.js";
import { S } from "./estado.js";

const vistas = {};
export function registrarVistas(mapa) { Object.assign(vistas, mapa); }

export function ir(ruta) { history.pushState(ruta, ""); pintar(ruta); }

function conTransiciones() {
  if (typeof document.startViewTransition !== "function") return false;
  return !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function dibujar(ruta, mio) {
  const c = $("contenido");
  c.replaceChildren();
  estado();
  return (vistas[ruta.v] || vistas.inicio)(c, mio, ruta);
}

/** Pinta la pantalla de la ruta. Devuelve una promesa con lo que devuelva la vista (algunas son asíncronas). */
export function pintar(ruta) {
  const mio = ++S.turno; // invalida lo que aún cargue una pantalla anterior
  if (!conTransiciones()) return Promise.resolve(dibujar(ruta, mio));
  return new Promise(resolve => {
    let resultado;
    // La función de la transición NO devuelve la promesa de la vista: si no, la página se quedaría congelada esperando a la red
    const vt = document.startViewTransition(() => {
      try { resultado = dibujar(ruta, mio); } catch (e) { console.error(e); }
    });
    vt.ready.catch(() => {});
    vt.finished.then(() => resolve(resultado), () => resolve(resultado));
  });
}

export function iniciarRouter() {
  window.onpopstate = e => {
    if (document.documentElement.dataset.visor) return; // el visor de PDF se cierra solo con «atrás»
    if (S.sesion) pintar(e.state || {});
  };
}
