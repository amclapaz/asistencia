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

  const menu = crear("div", "", "menu-admin");
  if (d.musico || d.admin) menu.append(enlacePartituras());
  if (d.admin) {
    [["Actos", "actos"], ["Discrepancias", "discrepancias"], ["Resumen", "resumen"]].forEach(([t, v]) => {
      const b = boton(t, "accion gris"); b.onclick = () => ir({ v }); menu.append(b);
    });
  }
  c.append(menu);

  if (d.admin || d.responsable) {
    c.append(crear("h2", "Pasar lista"));
    if (!d.actos.length) c.append(crear("p", d.admin ? "Todavía no hay actos." : "No hay ningún acto abierto ahora mismo.", "nota"));
    porMomento(c, d.actos, a => filaActo(a));
  }

  if (d.musico) {
    c.append(crear("h2", "Mi asistencia"));
    if (!d.mis.length) c.append(crear("p", "No tienes actos convocados.", "nota"));
    else c.append(miPorcentaje(d.mis));
    porMomento(c, d.mis, a => miActo(a, c));
  }
}

/** Reparte los actos en «Hoy» (o abiertos), «Próximos» (el más cercano primero) y «Anteriores» (plegados). */
function porMomento(c, actos, pintarFila) {
  const hoy = new Date().toDateString();
  const esHoy = a => a.abierto || new Date(a.ini).toDateString() === hoy;
  const resto = actos.filter(a => !esHoy(a));
  const grupos = [
    ["Hoy", actos.filter(esHoy).sort((a, b) => a.ini - b.ini)],
    ["Próximos", resto.filter(a => a.ini > Date.now()).sort((a, b) => a.ini - b.ini)],
    ["Anteriores", resto.filter(a => a.ini <= Date.now()).sort((a, b) => b.ini - a.ini)]
  ];
  grupos.forEach(([titulo, lista]) => {
    if (!lista.length) return;
    if (titulo === "Anteriores") {
      const det = crear("details", "", "historial");
      det.append(crear("summary", titulo + " (" + lista.length + ")"), ...lista.map(pintarFila));
      c.append(det);
    } else c.append(crear("h3", titulo), ...lista.map(pintarFila));
  });
}

/** Asistencia propia de este año. Un acto aún abierto no cuenta como falta. */
function miPorcentaje(mis) {
  const anio = new Date().getFullYear();
  const cuentan = mis.filter(a => a.ini <= Date.now() && new Date(a.ini).getFullYear() === anio && !(a.abierto && a.estado === "no"));
  if (!cuentan.length) return crear("p", "Este año todavía no hay actos que cuenten.", "nota");
  const n = cuentan.filter(a => a.estado === "asistio").length;
  return crear("p", "Este año: " + n + " de " + cuentan.length + " actos (" + Math.round(100 * n / cuentan.length) + " %).", "msg info");
}

// Vuelta a la plataforma de partituras (misma pestaña: comparten la sesión). Ruta relativa para que también sirva en local.
function enlacePartituras() {
  const a = crear("a", "", "accion gris");
  a.href = "../plataforma/";
  a.append(icono("archivo"), crear("span", "Partituras", "txt"));
  return a;
}

function filaActo(a) {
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
  if (a.abierto || a.ini <= Date.now()) bt.append(insigniaEstado(a.estado)); // un acto futuro aún no tiene estado
  f.append(info, bt);
  return f;
}
