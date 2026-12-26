// Inicio: lo que ve cada persona según su papel (músico, responsable de lista, administrador).
import { crear, boton, esqueleto, estado, fechaHora, insigniaEstado, pendienteDeCerrar } from "../util.js";
import { S } from "../estado.js";
import { icono } from "../iconos.js";
import { pedir } from "../api.js";
import { ir, consultar } from "../router.js";
import { guardarDatos } from "../sesion.js";
import { cambiarEstado } from "./admin.js";

export async function pintarInicio(c, mio) {
  if (!S.datos) c.append(esqueleto(3));
  await consultar({}, mio, d => {
    guardarDatos(d);
    c.replaceChildren();
    dibujar(c, d);
  }, S.datos);
}

function dibujar(c, d) {
  const cabecera = crear("div", "", "titulo-fila");
  cabecera.append(crear("h1", "Hola, " + d.nombre.split(" ")[0]));
  if (d.musico || d.admin) cabecera.append(enlacePartituras());
  c.append(cabecera);

  // Lo primero que ve un administrador: los actos ya terminados que faltan por cerrar
  const sinCerrar = d.admin ? d.actos.filter(pendienteDeCerrar).sort((a, b) => a.ini - b.ini) : [];
  if (sinCerrar.length) c.append(crear("h2", "Pendientes de cerrar (" + sinCerrar.length + ")"), ...sinCerrar.map(filaPendiente));

  if (d.admin || d.responsable) {
    c.append(crear("h2", "Pasar lista"));
    if (!d.actos.length) c.append(crear("p", d.admin ? "Todavía no hay actos." : "No hay ningún acto abierto ahora mismo.", "nota"));
    porMomento(c, d.actos.filter(a => !sinCerrar.includes(a)), a => filaActo(a));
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

/** Asistencia propia de este año: solo los actos celebrados. Uno aún abierto no cuenta como falta. */
function miPorcentaje(mis) {
  const anio = new Date().getFullYear();
  const cuentan = mis.filter(a => a.celebrado && new Date(a.ini).getFullYear() === anio && !(a.abierto && a.estado === "no"));
  if (!cuentan.length) return crear("p", "Este año todavía no hay actos que cuenten.", "nota");
  const n = cuentan.filter(a => a.estado === "asistio").length;
  return crear("p", "Este año: " + n + " de " + cuentan.length + " actos (" + Math.round(100 * n / cuentan.length) + " %).", "msg info");
}

// Vuelta a la plataforma de partituras (misma pestaña: comparten la sesión). Ruta relativa para que también sirva en local.
function enlacePartituras() {
  const a = crear("a", "", "peque suave");
  a.href = "../plataforma/";
  a.append(icono("archivo"), crear("span", "Partituras", "txt"));
  return a;
}

function filaActo(a) {
  const f = crear("div", "", "acto-fila compacta" + (a.anulado ? " anulado" : ""));
  const info = crear("div", "", "info");
  info.append(crear("strong", a.nombre + (a.anulado ? " (anulado)" : "")), crear("small", fechaHora(a.ini) + (a.convoca === "TODOS" ? "" : " · " + a.convoca.replace(/;/g, ", "))));
  const bt = crear("div", "", "botones");
  if (!a.anulado) { const b = boton("Pasar lista", "peque"); b.onclick = () => ir({ v: "lista", acto: a.id }); bt.append(b); }
  f.append(info, bt);
  return f;
}

function filaPendiente(a) {
  const f = filaActo(a);
  f.classList.add("pendiente");
  const lista = f.querySelector(".botones button");
  if (lista) { lista.className = "peque suave"; lista.querySelector(".txt").textContent = "Lista"; }
  const cerrar = boton("Celebrado", "peque");
  cerrar.setAttribute("aria-label", "Marcar «" + a.nombre + "» como celebrado");
  cerrar.onclick = async () => { cerrar.disabled = true; if (!await cambiarEstado(a, "celebrado")) cerrar.disabled = false; };
  f.querySelector(".botones").append(cerrar);
  return f;
}

function miActo(a, c) {
  const f = crear("div", "", "acto-fila compacta");
  const info = crear("div", "", "info");
  info.append(crear("strong", a.nombre), crear("small", fechaHora(a.ini)));
  // Aún no se puede marcar: se dice desde cuándo, para que no parezca que falta el botón
  const antes = ((S.datos || {}).margenes || {}).antes;
  const desde = new Date(a.ini - antes * 60000);
  if (!a.abierto && desde > Date.now()) {
    const hora = desde.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" });
    const otroDia = desde.toDateString() !== new Date(a.ini).toDateString(); // acto de madrugada
    info.append(crear("small", "Podrás marcar desde las " + hora + (otroDia ? " del día anterior" : ""), "aviso-hora"));
  }
  const bt = crear("div", "", "botones");
  if (a.abierto && !a.musico) {
    const b = boton("Estoy aquí", "peque");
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
  // Mientras se puede marcar, no haber marcado todavía no es una falta. Un acto futuro aún no tiene estado
  if (a.abierto && a.estado === "no") bt.append(crear("span", "Sin marcar", "estado no"));
  else if (a.abierto || a.ini <= Date.now()) bt.append(insigniaEstado(a.estado));
  f.append(info, bt);
  return f;
}
