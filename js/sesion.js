// Sesión: entrada con Google o con usuario y contraseña, refresco y arranque.
// La sesión la emite nuestro servidor y vive en sessionStorage: sobrevive a recargar y se borra al cerrar la pestaña o con "Salir".
import { $, estado } from "./util.js";
import { S } from "./estado.js";
import { llamar, ganchos, olvidarConsultas } from "./api.js";
import { arrancar, pintarBarra, olvidarSitios } from "./router.js";

const GUARDA = "asistencia.sesion";
// La plataforma de partituras guarda su sesión en sessionStorage, y las dos webs comparten origen (amclapaz.github.io):
// si hay sesión allí la usamos para no pedir otro login. Ojo: es la sesión TAL CUAL; el servidor la valida (mismo secreto).
const GUARDA_PARTITURAS = "partituras.sesion";
// Tras «Salir» (o si el servidor rechaza la sesión) no se vuelve a tomar la de partituras en esta pestaña
const NO_COMPARTIR = "asistencia.noCompartir";

function guardar() {
  try { sessionStorage.setItem(GUARDA, JSON.stringify({ sesion: S.sesion, correo: S.correo, datos: S.datos })); } catch (e) {}
  compartir();
}

/** Deja la sesión donde la busca partituras, para pasar allí sin volver a entrar. Si ya tiene esta misma, no se toca (guarda además su catálogo). */
function compartir() {
  try {
    const d = JSON.parse(sessionStorage.getItem(GUARDA_PARTITURAS) || "null");
    if (d && d.sesion === S.sesion) return;
    sessionStorage.setItem(GUARDA_PARTITURAS, JSON.stringify({ sesion: S.sesion, correo: S.correo, admin: !!(S.datos && S.datos.admin) }));
  } catch (e) {}
}

function recuperar() {
  try { const d = JSON.parse(sessionStorage.getItem(GUARDA) || "null"); if (d && d.sesion) return d; } catch (e) {}
  return null;
}

/** Sesión de la plataforma de partituras de esta pestaña, si la hay y no la hemos descartado. */
function sesionDePartituras() {
  try {
    if (sessionStorage.getItem(NO_COMPARTIR)) return null;
    const d = JSON.parse(sessionStorage.getItem(GUARDA_PARTITURAS) || "null");
    if (d && typeof d.sesion === "string" && d.sesion) return { sesion: d.sesion, correo: d.correo || "" };
  } catch (e) {}
  return null;
}

function cerrarLocal() {
  S.turno++; // lo que aún esté cargando no debe pintarse ni volver a guardar la sesión
  Object.assign(S, { sesion: "", correo: "", datos: null });
  try { sessionStorage.removeItem(GUARDA); sessionStorage.setItem(NO_COMPARTIR, "1"); } catch (e) {}
  $("salir").hidden = true;
  $("contenido").replaceChildren();
  history.replaceState({}, "");
  olvidarConsultas(); // nada de lo visto queda para quien entre después
  olvidarSitios();
  pintarBarra();
}

function salir() {
  if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
  cerrarLocal();
  history.replaceState({}, "", location.pathname + location.search); // quien entre después empieza en Inicio
  // «Salir» cierra también partituras
  try { sessionStorage.removeItem(GUARDA_PARTITURAS); sessionStorage.removeItem(NO_COMPARTIR); } catch (e) {}
  mostrarLogin(true);
}

/** Guarda la respuesta de inicio (la pide cada pantalla de inicio al servidor para tener los actos al día). */
export function guardarDatos(json) {
  S.sesion = json.sesion || S.sesion;
  S.correo = json.correo;
  S.datos = json;
  guardar();
  pintarBarra();
}

function entrar(json) {
  try { sessionStorage.removeItem(NO_COMPARTIR); } catch (e) {} // quien entra aquí por su cuenta vuelve a poder compartir
  guardarDatos(json);
  $("login").hidden = true;
  $("salir").hidden = false;
  estado();
  history.replaceState({}, "");
  arrancar(); // si se llegó por un enlace, a esa pantalla
}

async function alEntrarConGoogle(respuesta) {
  estado("Entrando…", "cargando");
  try { entrar(await llamar({ token: respuesta.credential })); }
  catch (e) { estado(e.message, "error"); }
}

async function alEntrarConClave(ev) {
  ev.preventDefault();
  const usuario = $("usr").value.trim(), clave = $("pwd").value;
  if (!usuario || !clave) { estado("Escribe usuario y contraseña.", "error"); return; }
  estado("Entrando…", "cargando");
  try { const json = await llamar({ usuario, clave }); $("pwd").value = ""; entrar(json); }
  catch (e) { $("pwd").value = ""; estado(e.message, "error"); }
}

// ---------- Inicio de sesión con Google ----------
let gsiListo = false, loginPreparado = false;

function prepararLogin(sinAuto) {
  if (!gsiListo) return;
  if (!loginPreparado) {
    loginPreparado = true;
    google.accounts.id.initialize({ client_id: CLIENT_ID, callback: alEntrarConGoogle, auto_select: true });
    google.accounts.id.renderButton($("gbtn"), { size: "large", text: "signin_with", width: Math.min(320, Math.max(200, $("gbtn").clientWidth || 280)) });
  }
  if (!sinAuto) google.accounts.id.prompt();
}

function mostrarLogin(sinAuto) {
  $("login").hidden = false;
  estado("Entra con Google o con tu usuario y contraseña.");
  prepararLogin(sinAuto);
}

export function googleListo() { gsiListo = true; if (!S.sesion) prepararLogin(false); }

export function iniciarSesionModulo() {
  ganchos.alCaducar = () => { cerrarLocal(); mostrarLogin(); };
  $("salir").onclick = salir;
  $("formclave").onsubmit = alEntrarConClave;
  // Al volver con «atrás» el navegador puede restaurar la página tal cual estaba: si la sesión ha cambiado, se recarga
  window.addEventListener("pageshow", e => {
    if (e.persisted && ((recuperar() || sesionDePartituras() || {}).sesion || "") !== S.sesion) location.reload();
  });
  const previo = recuperar() || sesionDePartituras(); // la propia primero; si no, la de partituras (sin datos aún)
  if (!previo) return;
  S.sesion = previo.sesion; S.correo = previo.correo; S.datos = previo.datos || null;
  $("login").hidden = true;
  $("salir").hidden = false;
  arrancar();
}
