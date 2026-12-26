// Utilidades de DOM y de texto, sin estado.
import { icono } from "./iconos.js";

export const $ = id => document.getElementById(id);

/** Pone un mensaje con el diseño único (.msg). tipo: "cargando" | "ok" | "error" | "info" (por defecto) | "aviso"; sin texto lo vacía. */
export function mensaje(el, texto = "", tipo = "info") {
  el.textContent = texto;
  el.className = texto ? "msg " + tipo : "";
}
/** Mensaje de la barra de estado de la pantalla. */
export const estado = (texto = "", tipo = "info") => mensaje($("estado"), texto, tipo);

export function crear(tag, texto, clase) {
  const e = document.createElement(tag);
  if (texto) e.textContent = texto;
  if (clase) e.className = clase;
  return e;
}

/** Botón con icono delante: boton("Subir", "accion", "subir"). */
export function boton(texto, clase, nombreIcono) {
  const b = crear("button", "", clase);
  if (nombreIcono) b.append(icono(nombreIcono));
  b.append(crear("span", texto, "txt"));
  return b;
}

/** Campo con placeholder y etiqueta accesible (el placeholder solo no lo lee un lector de pantalla). */
export function campo(placeholder, etiqueta) {
  const i = crear("input");
  i.placeholder = placeholder;
  i.setAttribute("aria-label", etiqueta || placeholder);
  return i;
}

/** Identificador corto de un músico para la dirección, para que su correo no viaje en los enlaces. */
export function huella(texto) {
  let h = 0x811c9dc5;
  for (const c of texto) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
  return h.toString(36);
}

export const normalizar = t => t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();


/** Marcador de carga: barras grises con brillo mientras llegan los datos (más agradable que un "Cargando…"). */
export function esqueleto(n = 4) {
  const d = crear("div", "", "esqueleto");
  d.setAttribute("aria-hidden", "true");
  for (let i = 0; i < n; i++) d.append(crear("div", "", "esq"));
  return d;
}

const PANTALLAS = { inicio: "Inicio", actos: "Actos", discrepancias: "Discrepancias", resumen: "Resumen", lista: "Lista", ficha: "Ficha" };
/** Lleva el nombre de la pantalla a la que de verdad se vuelve. */
export function botonAtras() {
  const b = boton(PANTALLAS[(history.state || {}).desde] || "Inicio", "volver", "izquierda");
  b.onclick = () => history.back();
  return b;
}

/** "sáb 20 dic · 18:30" */
export function fechaHora(t) {
  const d = new Date(t);
  return d.toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }) + " · " + d.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
}

/** Ya terminó y nadie lo ha marcado como celebrado ni anulado: un administrador tiene que cerrarlo. */
export const pendienteDeCerrar = a => !a.anulado && !a.celebrado && a.fin < Date.now();

export const ETIQUETA = { asistio: "Asistió", corroborar: "Por corroborar", no: "No asistió" };
export function insigniaEstado(estado) { return crear("span", ETIQUETA[estado] || estado, "estado " + estado); }
