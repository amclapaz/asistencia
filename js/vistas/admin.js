// Pantallas del administrador: actos, discrepancias y ficha de un músico (el resumen está en informes.js).
import { crear, boton, campo, esqueleto, estado, fechaHora, insigniaEstado, botonAtras, normalizar, huella, pendienteDeCerrar } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir, recargar, consultar, pintarBarra, fallo } from "../router.js";
import { guardarDatos } from "../sesion.js";

// ---------- Estado de un acto ----------
/** Pide confirmación y lo guarda. Devuelve false si no se ha cambiado. «Celebrado» es definitivo. */
export async function cambiarEstado(a, nuevo) {
  const pregunta = {
    celebrado: "¿Marcar «" + a.nombre + "» como celebrado?\n\nEs definitivo: ya no se podrá eliminar ni anular.",
    anulado: "¿Anular «" + a.nombre + "»? Las marcas ya hechas se conservan."
  }[nuevo];
  if (pregunta && !confirm(pregunta)) return false;
  estado("Guardando…", "cargando");
  try { await pedir({ accion: "estadoActo", acto: a.id, estado: nuevo }); recargar(); return true; }
  catch (e) { estado(e.message, "error"); return false; }
}

// ---------- Actos: crear y cambiar de estado ----------
export async function pintarActos(c, mio) {
  c.append(botonAtras(), esqueleto(3));
  await consultar({}, mio, d => { guardarDatos(d); dibujarActos(c, d); }, S.datos && S.datos.admin ? S.datos : null);
}

function dibujarActos(c, d) {
  if (!d.admin) { fallo("Esta pantalla es solo para administradores."); return; }
  const nuevo = boton("Nuevo acto", "peque", "mas");
  const cabecera = crear("div", "", "titulo-fila");
  cabecera.append(crear("h1", "Actos"), nuevo);
  c.replaceChildren(botonAtras(), cabecera);

  const f = crear("form", "", "nuevo-acto");
  f.hidden = true;
  const nombre = campo("Nombre (p. ej. Procesión del Corpus)", "Nombre del acto"); nombre.maxLength = 80;
  const tipo = crear("select"); tipo.required = true;
  [["", "Elige el tipo…"], ["Procesión", "Procesión"], ["Concierto", "Concierto"], ["Ensayo", "Ensayo"], ["Otro", "Otro"]].forEach(([v, t]) => { const o = crear("option", t); o.value = v; tipo.append(o); });
  const lab = (t, el) => { const l = crear("label", t, "campo"); l.append(el); return l; };
  const ini = crear("input"); ini.type = "datetime-local"; ini.required = true;
  const fin = crear("input"); fin.type = "datetime-local"; fin.required = true;
  ini.onchange = () => { if (!fin.value) { const t = new Date(ini.value); t.setHours(t.getHours() + 2); fin.value = new Date(t - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16); } };
  const todos = crear("label", "", "check"); const chkTodos = crear("input"); chkTodos.type = "checkbox"; chkTodos.defaultChecked = true; todos.append(chkTodos, " Convocar a todos los músicos");
  const checks = crear("div", "", "checks"); checks.hidden = true;
  const marcas = d.instrumentos.map(i => { const l = crear("label", "", "check"); const k = crear("input"); k.type = "checkbox"; k.value = i; l.append(k, " " + i); checks.append(l); return k; });
  chkTodos.onchange = () => { checks.hidden = chkTodos.checked; };
  const ok = boton("Crear acto", "accion"); ok.type = "submit";
  const cancelar = boton("Cancelar", "accion gris"); cancelar.type = "button";
  const titulo = crear("h2", "Nuevo acto");
  const acciones = crear("div", "", "form-botones");
  acciones.append(ok, cancelar);
  f.append(titulo, nombre, lab("Tipo", tipo), lab("Inicio", ini), lab("Fin", fin), todos, checks, acciones);
  const abrir = si => { f.hidden = !si; nuevo.hidden = si; };

  let editando = ""; // id del acto que se está editando; vacío al crear
  const local = t => new Date(t - new Date(t).getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const rellenar = a => {
    f.reset();
    editando = a ? a.id : "";
    titulo.textContent = a ? "Editar «" + a.nombre + "»" : "Nuevo acto";
    ok.querySelector(".txt").textContent = a ? "Guardar cambios" : "Crear acto";
    if (a) {
      nombre.value = a.nombre; tipo.value = a.tipo || ""; ini.value = local(a.ini); fin.value = local(a.fin);
      chkTodos.checked = a.convoca === "TODOS";
      const convocados = a.convoca.split(";").map(normalizar);
      marcas.forEach(k => { k.checked = !chkTodos.checked && convocados.includes(normalizar(k.value)); });
    }
    checks.hidden = chkTodos.checked;
  };
  nuevo.onclick = () => { rellenar(null); abrir(true); nombre.focus(); };
  cancelar.onclick = () => { rellenar(null); abrir(false); estado(); };
  f.onsubmit = async ev => {
    ev.preventDefault();
    const convoca = chkTodos.checked ? [] : marcas.filter(k => k.checked).map(k => k.value);
    if (!chkTodos.checked && !convoca.length) { estado("Elige al menos un instrumento.", "error"); return; }
    ok.disabled = true; estado("Guardando…", "cargando");
    try { await pedir({ accion: editando ? "editarActo" : "crearActo", acto: editando, nombre: nombre.value, tipo: tipo.value, inicio: ini.value, fin: fin.value, convoca }); recargar(); }
    catch (e) { ok.disabled = false; estado(e.message, "error"); }
  };
  c.append(f, crear("h2", "Actos creados"));
  if (!d.actos.length) c.append(crear("p", "Todavía no hay actos.", "nota"));
  // Los pendientes de cerrar, arriba
  [...d.actos].sort((a, b) => pendienteDeCerrar(b) - pendienteDeCerrar(a)).forEach(a => {
    const pendiente = pendienteDeCerrar(a);
    const fila = crear("div", "", "acto-fila compacta" + (a.anulado ? " anulado" : "") + (pendiente ? " pendiente" : ""));
    const info = crear("div", "", "info");
    info.append(crear("strong", a.nombre), crear("small", fechaHora(a.ini) + (a.tipo ? " · " + a.tipo : "") + " · " + (a.convoca === "TODOS" ? "Todos" : a.convoca.replace(/;/g, ", "))));
    const icoBoton = (texto, clase, ico) => {
      const x = boton(texto, "peque solo-icono " + clase, ico);
      x.title = texto; x.setAttribute("aria-label", texto + " «" + a.nombre + "»");
      return x;
    };
    // Estado del acto. Celebrado es definitivo: se muestra fijo y el acto ya no se elimina
    if (pendiente) info.append(crear("span", "⚠ Pendiente de cerrar", "aviso-cierre"));
    if (a.celebrado) info.append(crear("span", "✓ Celebrado", "estado asistio sello"));
    else {
      const actual = a.anulado ? "anulado" : "programado";
      const empezado = a.ini <= Date.now();
      const est = crear("select", "", "estado-acto " + actual);
      est.setAttribute("aria-label", "Estado de «" + a.nombre + "»");
      [["programado", empezado ? "Sin cerrar" : "Programado", false], ["celebrado", "Celebrado", !empezado], ["anulado", "Anulado", false]].forEach(([v, t, no]) => {
        const o = crear("option", t); o.value = v; o.disabled = no; est.append(o);
      });
      est.value = actual;
      est.onchange = async () => {
        const nuevo = est.value;
        est.disabled = true; est.blur();
        if (!await cambiarEstado(a, nuevo)) { est.disabled = false; est.value = actual; }
      };
      info.append(est);
    }
    const editar = icoBoton("Editar", "suave", "lapiz");
    editar.onclick = () => { rellenar(a); abrir(true); f.scrollIntoView({ behavior: "smooth", block: "center" }); };
    const bt = crear("div", "", "botones");
    const borrar = icoBoton("Eliminar", "suave peligro", "papelera");
    borrar.onclick = async () => {
      if (!confirm("¿Eliminar «" + a.nombre + "»?\n\nDesaparecerá de la aplicación junto con su asistencia y no podrás deshacerlo desde aquí.")) return;
      borrar.disabled = true; estado("Eliminando…", "cargando");
      try { await pedir({ accion: "borrarActo", acto: a.id }); recargar(); }
      catch (e) { borrar.disabled = false; estado(e.message, "error"); }
    };
    bt.append(editar);
    if (!a.celebrado) bt.append(borrar);
    fila.append(info, bt);
    c.append(fila);
  });
}

// ---------- Discrepancias ----------
export async function pintarDiscrepancias(c, mio) {
  c.append(botonAtras(), esqueleto(3));
  await consultar({ accion: "discrepancias" }, mio, r => dibujarDiscrepancias(c, r));
}

/** El número de la barra sigue a lo que hay en pantalla. */
function contarDiscrepancias(n) { if (S.datos) { S.datos.discrepancias = n; pintarBarra(); } }

function dibujarDiscrepancias(c, r) {
  contarDiscrepancias(r.discrepancias.length);
  c.replaceChildren(botonAtras(), crear("h1", "Discrepancias"));
  c.append(crear("p", "El músico marcó «Estoy aquí» pero no está marcado en la lista. Tu decisión es la definitiva y las marcas originales se conservan.", "nota"));
  if (!r.discrepancias.length) c.append(crear("p", "No hay nada por corroborar.", "msg ok"));
  r.discrepancias.forEach(x => {
    const fila = crear("div", "", "acto-fila");
    const info = crear("div", "", "info");
    info.append(crear("strong", x.nombre), crear("small", x.actoNombre + " · " + fechaHora(x.ini) + (x.cerrado ? "" : " · plazo abierto")));
    const nota = campo("Nota (opcional)", "Nota de la decisión"); nota.maxLength = 300;
    const bt = crear("div", "", "botones");
    [["Asistió", "SI", "accion"], ["No asistió", "NO", "accion gris"]].forEach(([t, dec, cl]) => {
      const b = boton(t, cl);
      b.onclick = async () => {
        bt.querySelectorAll("button").forEach(k => { k.disabled = true; });
        try { await pedir({ accion: "resolver", acto: x.acto, persona: x.persona, decision: dec, nota: nota.value }); fila.remove(); contarDiscrepancias(Math.max(0, ((S.datos || {}).discrepancias || 1) - 1)); estado("Decisión guardada.", "ok"); }
        catch (e) { bt.querySelectorAll("button").forEach(k => { k.disabled = false; }); estado(e.message, "error"); }
      };
      bt.append(b);
    });
    fila.append(info, nota, bt);
    c.append(fila);
  });
}

// ---------- Ficha de un músico: todos sus actos con el detalle, y su historial de cambios ----------
const hora = t => new Date(t).toLocaleString("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export async function pintarFicha(c, mio, ruta) {
  c.append(botonAtras(), esqueleto(4));
  let persona = ruta.persona;
  if (!persona) { // se llega por un enlace: hay que saber de quién es
    try {
      const r = await pedir({ accion: "resumen" });
      persona = (r.personas.find(p => huella(p.correo) === ruta.huella) || {}).correo;
    } catch (e) { if (mio === S.turno) fallo(e.message); return; }
    if (mio !== S.turno) return;
    if (!persona) { fallo("Ese músico ya no existe."); return; }
  }
  await consultar({ accion: "ficha", persona }, mio, r => dibujarFicha(c, r));
}

function dibujarFicha(c, r) {
  c.replaceChildren(botonAtras(), crear("h1", r.persona.nombre));
  c.append(crear("p", r.persona.instrumentos + " · " + r.persona.correo, "nota"));

  const t = r.totales;
  const pct = t.convocados ? Math.round(100 * t.asistio / t.convocados) + " %" : "—";
  c.append(crear("p", "Asistió a " + t.asistio + " de " + t.convocados + " actos (" + pct + ") · por corroborar: " + t.corroborar + " · no asistió: " + t.no + ". Los actos anulados y los que aún no han empezado no cuentan.", "msg info"));

  // Filtro por estado
  const filtro = crear("select");
  filtro.setAttribute("aria-label", "Filtrar por estado");
  [["", "Todos los actos"], ["asistio", "Asistió"], ["corroborar", "Por corroborar"], ["no", "No asistió"]].forEach(([v, tx]) => { const o = crear("option", tx); o.value = v; filtro.append(o); });
  c.append(filtro);

  const caja = crear("div");
  c.append(caja);
  const pintarFilas = () => {
    caja.replaceChildren();
    const lista = r.filas.filter(f => !filtro.value || f.estado === filtro.value);
    if (!lista.length) caja.append(crear("p", "No hay actos con ese filtro.", "nota"));
    lista.forEach(f => caja.append(filaFicha(f)));
  };
  filtro.onchange = pintarFilas;
  pintarFilas();

  c.append(crear("h2", "Historial de cambios"));
  if (!r.cambios.length) c.append(crear("p", "Sin cambios registrados.", "nota"));
  else {
    const d = crear("details", "", "historial");
    d.append(crear("summary", r.cambios.length + " cambios (los más recientes primero)"));
    r.cambios.forEach(x => d.append(crear("p", hora(x.fecha) + " · " + x.quien + " · " + x.acto + " · " + x.campo + ": " + x.valor + (x.nota ? " (" + x.nota + ")" : ""), "nota")));
    c.append(d);
  }
}

function filaFicha(f) {
  const fila = crear("div", "", "acto-fila" + (f.anulado ? " anulado" : ""));
  const info = crear("div", "", "info");
  info.append(crear("strong", f.nombre + (f.anulado ? " (anulado)" : f.futuro ? " (aún no ha empezado)" : "")), crear("small", fechaHora(f.ini)));
  const det = crear("div", "", "detalle");
  det.append(
    crear("small", "Músico: " + (f.musico ? "marcó " + hora(f.musico) : "no marcó")),
    crear("small", "Administración: " + (f.admin ? "marcó " + f.adminQuien + " · " + hora(f.admin) : "no marcó")));
  if (f.decision) det.append(crear("small", "Decisión final: " + (f.decision === "SI" ? "asistió" : "no asistió") + " (" + f.decidio + ", " + hora(f.decidioHora) + ")" + (f.nota ? " · " + f.nota : "")));
  info.append(det);
  const bt = crear("div", "", "botones");
  bt.append(insigniaEstado(f.estado));
  if (!f.anulado) { const b = boton("Ver lista", "peque"); b.onclick = () => ir({ v: "lista", acto: f.acto }); bt.append(b); }
  fila.append(info, bt);
  return fila;
}
