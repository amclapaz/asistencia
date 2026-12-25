// Pantallas del administrador: actos, discrepancias y resumen.
import { crear, boton, campo, esqueleto, estado, fechaHora, insigniaEstado, botonAtras } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir } from "../router.js";
import { guardarDatos } from "../sesion.js";

// ---------- Actos: crear y anular ----------
export async function pintarActos(c, mio) {
  c.append(botonAtras("Inicio"), esqueleto(3));
  let d;
  try { d = await pedir({}); guardarDatos(d); }
  catch (e) { if (mio === S.turno) estado(e.message, "error"); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras("Inicio"), crear("h1", "Actos"));

  const f = crear("form", "", "nuevo-acto");
  const nombre = campo("Nombre (p. ej. Procesión del Corpus)", "Nombre del acto"); nombre.maxLength = 80;
  const lab = (t, el) => { const l = crear("label", t); l.append(el); return l; };
  const ini = crear("input"); ini.type = "datetime-local"; ini.required = true;
  const fin = crear("input"); fin.type = "datetime-local"; fin.required = true;
  ini.onchange = () => { if (!fin.value) { const t = new Date(ini.value); t.setHours(t.getHours() + 2); fin.value = new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16); } };
  const todos = crear("label", "", "check"); const chkTodos = crear("input"); chkTodos.type = "checkbox"; chkTodos.checked = true; todos.append(chkTodos, " Convocar a todos los músicos");
  const checks = crear("div", "", "checks"); checks.hidden = true;
  const marcas = d.instrumentos.map(i => { const l = crear("label", "", "check"); const k = crear("input"); k.type = "checkbox"; k.value = i; l.append(k, " " + i); checks.append(l); return k; });
  chkTodos.onchange = () => { checks.hidden = chkTodos.checked; };
  const ok = boton("Crear acto", "accion"); ok.type = "submit";
  f.append(nombre, lab("Inicio", ini), lab("Fin", fin), todos, checks, ok);
  f.onsubmit = async ev => {
    ev.preventDefault();
    const convoca = chkTodos.checked ? [] : marcas.filter(k => k.checked).map(k => k.value);
    if (!chkTodos.checked && !convoca.length) { estado("Elige al menos un instrumento.", "error"); return; }
    ok.disabled = true; estado("Creando…", "cargando");
    try { await pedir({ accion: "crearActo", nombre: nombre.value, inicio: ini.value, fin: fin.value, convoca }); ir({ v: "actos" }); }
    catch (e) { ok.disabled = false; estado(e.message, "error"); }
  };
  c.append(f, crear("h2", "Actos creados"));
  if (!d.actos.length) c.append(crear("p", "Todavía no hay actos.", "nota"));
  d.actos.forEach(a => {
    const fila = crear("div", "", "acto-fila" + (a.anulado ? " anulado" : ""));
    const info = crear("div", "", "info");
    info.append(crear("strong", a.nombre + (a.anulado ? " (anulado)" : "")), crear("small", fechaHora(a.ini) + " · " + (a.convoca === "TODOS" ? "Todos" : a.convoca.replace(/;/g, ", "))));
    const b = boton(a.anulado ? "Reactivar" : "Anular", "peque" + (a.anulado ? "" : " rojo"));
    b.onclick = async () => {
      if (!a.anulado && !confirm("¿Anular «" + a.nombre + "»? Las marcas ya hechas se conservan.")) return;
      b.disabled = true;
      try { await pedir({ accion: "anularActo", acto: a.id, anulado: !a.anulado }); ir({ v: "actos" }); }
      catch (e) { b.disabled = false; estado(e.message, "error"); }
    };
    fila.append(info, b);
    c.append(fila);
  });
}

// ---------- Discrepancias ----------
export async function pintarDiscrepancias(c, mio) {
  c.append(botonAtras("Inicio"), esqueleto(3));
  let r;
  try { r = await pedir({ accion: "discrepancias" }); }
  catch (e) { if (mio === S.turno) estado(e.message, "error"); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras("Inicio"), crear("h1", "Discrepancias"));
  c.append(crear("p", "Solo una de las dos partes ha marcado. Tu decisión es la definitiva y las marcas originales se conservan.", "nota"));
  if (!r.discrepancias.length) c.append(crear("p", "No hay nada por corroborar.", "msg ok"));
  r.discrepancias.forEach(x => {
    const fila = crear("div", "", "acto-fila");
    const info = crear("div", "", "info");
    const quien = x.musico && !x.admin ? "Marcó el músico, no el administrador" : "Marcó el administrador, no el músico";
    info.append(crear("strong", x.nombre), crear("small", x.actoNombre + " · " + fechaHora(x.ini) + " · " + quien + (x.cerrado ? "" : " · plazo abierto")));
    const nota = campo("Nota (opcional)", "Nota de la decisión"); nota.maxLength = 300;
    const bt = crear("div", "", "botones");
    [["Asistió", "SI", "accion"], ["No asistió", "NO", "accion gris"]].forEach(([t, dec, cl]) => {
      const b = boton(t, cl);
      b.onclick = async () => {
        bt.querySelectorAll("button").forEach(k => { k.disabled = true; });
        try { await pedir({ accion: "resolver", acto: x.acto, persona: x.persona, decision: dec, nota: nota.value }); fila.remove(); estado("Decisión guardada.", "ok"); }
        catch (e) { bt.querySelectorAll("button").forEach(k => { k.disabled = false; }); estado(e.message, "error"); }
      };
      bt.append(b);
    });
    fila.append(info, nota, bt);
    c.append(fila);
  });
}

// ---------- Resumen por músico ----------
export async function pintarResumen(c, mio) {
  c.append(botonAtras("Inicio"), esqueleto(5));
  let r;
  try { r = await pedir({ accion: "resumen" }); }
  catch (e) { if (mio === S.turno) estado(e.message, "error"); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras("Inicio"), crear("h1", "Resumen de asistencia"));
  c.append(crear("p", r.actos + " actos ya celebrados. Solo cuentan los actos a los que cada persona estaba convocada.", "nota"));
  const t = crear("table", "", "resumen");
  const cab = crear("tr");
  [["Músico", ""], ["Asistidos", "num"], ["Convocados", "num"], ["%", "num"], ["Por corroborar", "num"]].forEach(([h, cl]) => cab.append(crear("th", h, cl)));
  t.append(cab);
  r.filas.forEach(f => {
    const tr = crear("tr");
    const pct = f.convocados ? Math.round(100 * f.asistidos / f.convocados) + " %" : "—";
    const n = crear("td", f.nombre); n.append(crear("small", " " + f.instrumentos, "nota"));
    tr.append(n, crear("td", String(f.asistidos), "num"), crear("td", String(f.convocados), "num"), crear("td", pct, "num"), crear("td", f.porCorroborar ? String(f.porCorroborar) : "", "num"));
    t.append(tr);
  });
  c.append(t);
}
