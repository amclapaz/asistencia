// Sesión: entrada con Google o con usuario y contraseña, refresco y arranque.
// La sesión la emite nuestro servidor y vive en sessionStorage: sobrevive a recargar y se borra al cerrar la pestaña o con "Salir".
import { $, estado } from "./util.js";
import { S } from "./estado.js";
import { llamar, ganchos } from "./api.js";
import { pintar } from "./router.js";

const GUARDA = "asistencia.sesion";

function guardar() { try { sessionStorage.setItem(GUARDA, JSON.stringify({ sesion: S.sesion, correo: S.correo, datos: S.datos })); } catch (e) {} }

function recuperar() {
  try { const d = JSON.parse(sessionStorage.getItem(GUARDA) || "null"); if (d && d.sesion) return d; } catch (e) {}
  return null;
}

function cerrarLocal() {
  Object.assign(S, { sesion: "", correo: "", datos: null });
  try { sessionStorage.removeItem(GUARDA); } catch (e) {}
  $("salir").hidden = true;
  $("contenido").replaceChildren();
  history.replaceState({}, "");
}

function salir() {
  if (window.google && google.accounts) google.accounts.id.disableAutoSelect();
  cerrarLocal();
  mostrarLogin(true);
}

/** Guarda la respuesta de inicio (la pide cada pantalla de inicio al servidor para tener los actos al día). */
export function guardarDatos(json) {
  S.sesion = json.sesion || S.sesion;
  S.correo = json.correo;
  S.datos = json;
  guardar();
}

function entrar(json) {
  guardarDatos(json);
  $("login").hidden = true;
  $("salir").hidden = false;
  estado();
  history.replaceState({}, "");
  pintar({});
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
  const previo = recuperar();
  if (!previo) return;
  S.sesion = previo.sesion; S.correo = previo.correo; S.datos = previo.datos;
  $("login").hidden = true;
  $("salir").hidden = false;
  pintar(history.state || {});
}
