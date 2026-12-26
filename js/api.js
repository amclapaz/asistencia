// Comunicación con el servidor (Apps Script). API_URL viene de config.js.
import { S } from "./estado.js";

// sesion.js rellena este gancho (evita una dependencia circular entre módulos)
export const ganchos = { alCaducar() {} };

const ESCRITURAS = ["marcar", "marcarLista", "crearActo", "editarActo", "anularActo", "borrarActo", "estadoActo", "resolver"];
const vistos = new Map(); // consulta -> última respuesta, solo en memoria
const clave = d => JSON.stringify([d.accion || "", d.persona || ""]);
export const recordado = d => vistos.get(clave(d));
export const recordar = (d, r) => vistos.set(clave(d), r);
export const olvidarConsultas = () => vistos.clear();

export async function llamar(cuerpo) {
  if (!ESCRITURAS.includes(cuerpo.accion)) return enviar(cuerpo);
  try { return await enviar(cuerpo); }
  finally { olvidarConsultas(); }
}

async function enviar(cuerpo) {
  let r;
  try {
    // Sin cabeceras: así el navegador no hace preflight CORS, que Apps Script no admite
    r = await fetch(API_URL, { method: "POST", body: JSON.stringify(cuerpo) });
  } catch (e) {
    throw new Error("Sin conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.");
  }
  let json;
  try { json = await r.json(); }
  catch (e) { throw new Error("El servidor no ha respondido como se esperaba. Inténtalo de nuevo en un momento."); }
  if (json.caducada && cuerpo.sesion) ganchos.alCaducar(); // al entrar (sin sesión) el error se muestra tal cual, no se vuelve a pintar el login
  if (json.error) { const e = new Error(json.error); e.servidor = true; e.datos = json; throw e; }
  return json;
}

export const pedir = datos => llamar({ sesion: S.sesion, ...datos });
