// Inicio: lo que ve cada persona según su papel (músico, responsable de lista, administrador).
import { crear, boton, esqueleto, estado, fechaHora, insigniaEstado } from "../util.js";
import { S } from "../estado.js";
import { icono } from "../iconos.js";
import { pedir } from "../api.js";
import { ir } from "../router.js";
import { guardarDatos } from "../sesion.js";

export async function pintarInicio(c, mio) {
  const d0 = S.datos;
  if (d0) dibujar(c, d0); else c.append(esqueleto(3));
  try {
    const d = await pedir({});
    if (mio !== S.turno) return;
    guardarDatos(d);
    c.replaceChildren();
    dibujar(c, d);
  } catch (e) { if (mio === S.turno) estado(e.message, "error"); }
}

function dibujar(c, d) {
  c.append(crear("h1", "Hola, " + d.nombre.split(" ")[0]));
  if (d.musico || d.admin) c.append(enlacePartituras());

  if (d.admin || d.responsable) {
    c.append(crear("h2", "Pasar lista"));
    if (!d.actos.length) c.append(crear("p", d.admin ? "Todavía no hay actos." : "No hay ningún acto abierto ahora mismo.", "nota"));
    d.actos.forEach(a => c.append(filaActo(a, d)));
    if (d.admin) {
      const m = crear("div", "", "menu-admin");
      [["Nuevo acto", "actos"], ["Discrepancias", "discrepancias"], ["Resumen", "resumen"]].forEach(([t, v]) => {
        const b = boton(t, "accion gris"); b.onclick = () => ir({ v }); m.append(b);
      });
      c.append(m);
    }
  }

  if (d.musico) {
    c.append(crear("h2", "Mi asistencia"));
    if (!d.mis.length) c.append(crear("p", "No tienes actos convocados.", "nota"));
    d.mis.forEach(a => c.append(miActo(a, c)));
  }
}

// Vuelta a la plataforma de partituras (misma pestaña: comparten la sesión). Ruta relativa para que también sirva en local.
function enlacePartituras() {
  const a = crear("a", "", "accion gris");
  a.href = "../plataforma/";
  a.append(icono("archivo"), crear("span", "Partituras", "txt"));
  return a;
}

function filaActo(a, d) {
  const f = crear("div", "", "acto-fila" + (a.anulado ? " anulado" : ""));
  const info = crear("div", "", "info");
  info.append(crear("strong", a.nombre + (a.anulado ? " (anulado)" : "")), crear("small", fechaHora(a.ini) + (a.convoca === "TODOS" ? "" : " · " + a.convoca.replace(/;/g, ", "))));
  const bt = crear("div", "", "botones");
  if (!a.anulado) { const b = boton("Pasar lista", "accion"); b.onclick = () => ir({ v: "lista", acto: a.id }); bt.append(b); }
  f.append(info, bt);
  return f;
}

function miActo(a, c) {
  const f = crear("div", "", "acto-fila");
  const info = crear("div", "", "info");
  info.append(crear("strong", a.nombre), crear("small", fechaHora(a.ini)));
  const bt = crear("div", "", "botones");
  if (a.abierto && !a.musico) {
    const b = boton("Estoy aquí", "accion");
    b.onclick = async () => {
      const mio = S.turno;
      b.disabled = true;
      estado("Marcando…", "cargando");
      try {
        await pedir({ accion: "marcar", acto: a.id });
        const d = await pedir({});
        if (mio !== S.turno) return;
        guardarDatos(d);
        c.replaceChildren();
        dibujar(c, d);
        estado("Marcado. ¡Gracias!", "ok");
      }
      catch (e) { if (mio === S.turno) { b.disabled = false; estado(e.message, "error"); } }
    };
    bt.append(b);
  }
  bt.append(insigniaEstado(a.estado));
  f.append(info, bt);
  return f;
}
