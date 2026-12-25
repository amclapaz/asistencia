// Comunicación con el servidor (Apps Script). API_URL viene de config.js.
import { S } from "./estado.js";

// sesion.js rellena este gancho (evita una dependencia circular entre módulos)
export const ganchos = { alCaducar() {} };

export async function llamar(cuerpo) {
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
