// Navegación: el estado de cada pantalla vive en history.state, así que "atrás" del móvil funciona.
// Las pantallas se registran desde main.js (así este módulo no depende de ninguna vista).
// Si el navegador lo permite (View Transitions API), el cambio de pantalla se anima con un fundido suave.
import { $, estado, crear, huella, pendienteDeCerrar } from "./util.js";
import { pedir, recordado, recordar } from "./api.js";
import { S } from "./estado.js";

const vistas = {};
export function registrarVistas(mapa) { Object.assign(vistas, mapa); }

// ---------- Historial y posición ----------
// Cada entrada lleva: v (pantalla), nivel (cuántos pasos desde Inicio), desde (pantalla anterior) e id.
const memoria = new Map(); // id de entrada -> por dónde iba la persona
let pendiente = null, ultimoId = Date.now();
const actual = () => history.state || {};

const foto = () => ({
  y: scrollY,
  abiertos: [...$("contenido").querySelectorAll("details")].map(d => d.open),
  lados: [...$("contenido").querySelectorAll(".tabla-caja")].map(t => t.scrollLeft)
});
/** Deja la pantalla como estaba. Las vistas lo llaman cuando ya han dibujado. */
function colocar(f = pendiente) {
  if (!f) return;
  $("contenido").querySelectorAll("details").forEach((d, i) => { d.open = !!f.abiertos[i]; });
  $("contenido").querySelectorAll(".tabla-caja").forEach((t, i) => { t.scrollLeft = f.lados[i] || 0; });
  window.scrollTo(0, f.y);
  pendiente = null;
}
const recordarSitio = () => memoria.set(actual().id || "inicio", foto());

// ---------- Direcciones: #/actos, #/lista/<acto>, #/ficha/<huella>… ----------
const inicioUrl = () => location.pathname + location.search;

export function direccion(ruta) {
  if (!ruta.v || ruta.v === "inicio") return inicioUrl();
  const dato = ruta.v === "lista" ? ruta.acto : ruta.v === "ficha" ? ruta.huella || huella(ruta.persona) : "";
  return "#/" + ruta.v + (dato ? "/" + encodeURIComponent(dato) : "");
}

function leerDireccion() {
  const [, v, dato] = location.hash.match(/^#\/([a-z]+)(?:\/([^/]+))?$/) || [];
  if (!v || v === "inicio" || !vistas[v]) return null;
  if (v === "lista") return dato ? { v, acto: decodeURIComponent(dato) } : null;
  if (v === "ficha") return dato ? { v, huella: decodeURIComponent(dato) } : null;
  return { v };
}

/** Pinta lo que pida la entrada actual o, si se llega por un enlace, la dirección. */
export function arrancar() {
  if (actual().v) return pintar(actual());
  const ruta = leerDireccion();
  history.replaceState({}, "", inicioUrl());
  if (!ruta) return pintar({});
  // Inicio queda debajo, para que «atrás» no saque de la web
  history.pushState({ ...ruta, id: String(++ultimoId), nivel: 1, desde: "inicio" }, "", direccion(ruta));
  return pintar(history.state);
}

export function ir(ruta) {
  recordarSitio();
  const e = actual();
  history.pushState({ ...ruta, id: String(++ultimoId), nivel: (e.nivel || 0) + 1, desde: e.v || "inicio" }, "", direccion(ruta));
  pendiente = null;
  window.scrollTo(0, 0);
  pintar(history.state);
}

/** Cambio de apartado desde la barra. Entre apartados no se acumula historial: «atrás» vuelve a Inicio. */
function irApartado(v) {
  const e = actual();
  if (v === (e.v || "inicio")) return;
  if (v === "inicio") { history.go(-(e.nivel || 1)); return; }
  if (e.nivel !== 1) { ir({ v }); return; }
  recordarSitio();
  history.replaceState({ v, id: String(++ultimoId), nivel: 1, desde: "inicio" }, "", direccion({ v }));
  pendiente = null;
  window.scrollTo(0, 0);
  pintar(history.state);
}

/** Repinta la pantalla actual (tras guardar algo) sin añadir una entrada al historial. */
export function recargar() { pendiente = foto(); pintar(actual()); }

export function olvidarSitios() { memoria.clear(); pendiente = null; }

/** Muestra el error y quita las barras de carga, si las había. */
export function fallo(texto) {
  $("contenido").querySelectorAll(".esqueleto").forEach(e => e.remove());
  estado(texto, "error");
}

// ---------- Consultas: primero lo último visto, después lo que diga el servidor ----------
const sinReloj = d => JSON.stringify({ ...d, ahora: 0, sesion: 0 });

export async function consultar(datos, mio, mostrar, inicial) {
  const previo = recordado(datos) || inicial;
  if (previo) { mostrar(previo); colocar(); }
  let r;
  try { r = await pedir(datos); }
  catch (e) { if (mio === S.turno) fallo(e.message); return; }
  if (mio !== S.turno) return;
  recordar(datos, r);
  // Sin cambios no se repinta; tampoco mientras se está escribiendo, para no borrar lo escrito
  const foco = document.activeElement;
  if (previo && (sinReloj(previo) === sinReloj(r) || (foco && $("contenido").contains(foco) && /INPUT|SELECT|TEXTAREA/.test(foco.tagName)))) return;
  const f = previo ? foto() : pendiente;
  mostrar(r);
  colocar(f);
}

// ---------- Barra de apartados (solo administradores) ----------
export function pintarBarra() {
  const barra = $("barra"), d = S.datos;
  barra.hidden = !(S.sesion && d && d.admin);
  document.body.classList.toggle("con-barra", !barra.hidden);
  if (barra.hidden) { barra.replaceChildren(); return; }
  const aqui = actual().v || "inicio";
  barra.replaceChildren(...[["inicio", "Inicio"], ["actos", "Actos"], ["discrepancias", "Discrepancias"], ["resumen", "Resumen"]].map(([v, texto]) => {
    const b = crear("button", texto);
    b.type = "button";
    if (v === aqui) b.setAttribute("aria-current", "page");
    const [num, que] = v === "discrepancias" ? [d.discrepancias, "por corroborar"]
      : v === "actos" ? [(d.actos || []).filter(pendienteDeCerrar).length, "sin cerrar"] : [0];
    if (num) {
      const n = crear("span", String(num), "aviso-num");
      n.setAttribute("aria-label", num + " " + que);
      b.append(n);
    }
    b.onclick = () => irApartado(v);
    return b;
  }));
}

function conTransiciones() {
  if (typeof document.startViewTransition !== "function") return false;
  return !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
}

function dibujar(ruta, mio) {
  const c = $("contenido");
  c.replaceChildren();
  estado();
  pintarBarra();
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
  history.scrollRestoration = "manual"; // la posición la repone colocar(), cuando ya hay contenido
  window.onpopstate = e => {
    if (document.documentElement.dataset.visor) return; // el visor de PDF se cierra solo con «atrás»
    if (!S.sesion) return;
    if (!e.state && location.hash) { arrancar(); return; } // dirección escrita o pegada a mano
    pendiente = memoria.get((e.state || {}).id || "inicio") || null;
    pintar(e.state || {});
  };
}
