// Resumen de asistencia (solo administradores): por músico, por acto y por cuerda, con filtros y exportación.
// El servidor manda una vez el detalle de cada acto; los filtros y totales se calculan aquí, al instante.
import { crear, boton, campo, esqueleto, estado, fechaHora, botonAtras, normalizar } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir } from "../router.js";

// Se conserva al volver de una ficha o de una lista
const vista = { pestana: "musicos", periodo: "anio", desde: "", hasta: "", tipo: "", busca: "", orden: "nombre", inverso: false };

const SIN_TIPO = "Sin tipo";
const porcentaje = (a, b) => b ? Math.round(100 * a / b) : null;
const conSigno = p => p === null ? "—" : p + " %";
const dia = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function actosFiltrados(actos) {
  const anio = new Date().getFullYear();
  const [desde, hasta] = {
    anio: [anio + "-01-01", anio + "-12-31"],
    anterior: [(anio - 1) + "-01-01", (anio - 1) + "-12-31"],
    todo: ["", ""],
    fechas: [vista.desde, vista.hasta]
  }[vista.periodo];
  return actos.filter(a => (!desde || dia(a.ini) >= desde) && (!hasta || dia(a.ini) <= hasta)
    && (!vista.tipo || (a.tipo || SIN_TIPO) === vista.tipo));
}

const cuenta = () => ({ convocados: 0, asistidos: 0, porCorroborar: 0 });
function sumar(c, e) { c.convocados++; if (e === "A") c.asistidos++; else if (e === "C") c.porCorroborar++; }

/** Totales por músico, por acto y por cuerda. Quien toca dos instrumentos cuenta en las dos cuerdas. */
function calcular(personas, actos) {
  const musicos = personas.map(p => ({ correo: p.correo, nombre: p.nombre, instrumentos: p.instrumentos.join(", "), ...cuenta() }));
  const cuerdas = {};
  const porActo = actos.map(a => {
    const x = { id: a.id, nombre: a.nombre, ini: a.ini, tipo: a.tipo || SIN_TIPO, ...cuenta(), cuerdas: {}, faltan: [], dudosos: [] };
    Object.entries(a.estados).forEach(([i, e]) => {
      const p = personas[i];
      sumar(musicos[i], e); sumar(x, e);
      p.instrumentos.forEach(ins => {
        sumar(cuerdas[ins] || (cuerdas[ins] = { nombre: ins, ...cuenta() }), e);
        sumar(x.cuerdas[ins] || (x.cuerdas[ins] = cuenta()), e);
      });
      if (e === "N") x.faltan.push(p.nombre); else if (e === "C") x.dudosos.push(p.nombre);
    });
    return x;
  });
  [...musicos, ...porActo, ...Object.values(cuerdas)].forEach(x => { x.pct = porcentaje(x.asistidos, x.convocados); });
  return { musicos, actos: porActo, cuerdas: Object.values(cuerdas).sort((a, b) => a.nombre.localeCompare(b.nombre, "es")) };
}

function ordenar(filas) {
  const k = vista.orden, signo = vista.inverso ? -1 : 1;
  return [...filas].sort((a, b) => signo * (k === "nombre" ? a.nombre.localeCompare(b.nombre, "es") : (a[k] ?? -1) - (b[k] ?? -1))
    || a.nombre.localeCompare(b.nombre, "es"));
}

/** CSV que Excel en español abre directamente (separador ";" y marca UTF-8). */
function descargar(nombre, filas) {
  // Un texto que empiece por = + - @ se ejecutaría como fórmula: se le antepone un apóstrofo
  const celda = v => { const t = String(v ?? ""); return '"' + (/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""') + '"'; };
  const url = URL.createObjectURL(new Blob(["\uFEFF" + filas.map(f => f.map(celda).join(";")).join("\r\n")], { type: "text/csv;charset=utf-8" }));
  const a = crear("a"); a.href = url; a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function selector(etiqueta, opciones, valor) {
  const s = crear("select");
  s.setAttribute("aria-label", etiqueta);
  opciones.forEach(([v, t]) => { const o = crear("option", t); o.value = v; s.append(o); });
  s.value = valor;
  return s;
}

/** Tabla con la primera columna de texto y el resto numéricas. */
function tabla(cabeceras, filas) {
  const t = crear("table", "", "resumen");
  const cab = crear("tr");
  cabeceras.forEach((h, i) => { const th = crear("th", "", i ? "num" : ""); th.append(h); cab.append(th); });
  t.append(cab);
  filas.forEach(celdas => {
    const tr = crear("tr");
    celdas.forEach((v, i) => { const td = crear("td", "", i ? "num" : ""); td.append(...[].concat(v)); tr.append(td); });
    t.append(tr);
  });
  const caja = crear("div", "", "tabla-caja");
  caja.append(t);
  return caja;
}

const enlace = (texto, ruta) => { const b = crear("button", texto, "enlace-fila"); b.type = "button"; b.onclick = () => ir(ruta); return b; };

export async function pintarResumen(c, mio) {
  c.append(botonAtras("Inicio"), esqueleto(5));
  let r;
  try { r = await pedir({ accion: "resumen" }); }
  catch (e) { if (mio === S.turno) estado(e.message, "error"); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras("Inicio"), crear("h1", "Resumen de asistencia"));
  if (!r.detalle) { estado("Falta publicar la versión nueva del servidor en Apps Script.", "error"); return; }

  const periodo = selector("Periodo", [["anio", "Este año"], ["anterior", "Año anterior"], ["todo", "Todo"], ["fechas", "Entre fechas"]], vista.periodo);
  const tipos = [...new Set(r.detalle.map(a => a.tipo || SIN_TIPO))].sort();
  if (!tipos.includes(vista.tipo)) vista.tipo = "";
  const tipo = selector("Tipo de acto", [["", "Todos los tipos"], ...tipos.map(t => [t, t])], vista.tipo);
  const fecha = (etiqueta, clave) => {
    const l = crear("label", etiqueta), i = crear("input");
    i.type = "date"; i.value = vista[clave]; i.onchange = () => { vista[clave] = i.value; pintar(); };
    l.append(i);
    return l;
  };
  const fechas = crear("div", "", "filtros");
  fechas.append(fecha("Desde", "desde"), fecha("Hasta", "hasta"));
  const filtros = crear("div", "", "filtros");
  filtros.append(periodo, tipo);

  const pestanas = crear("div", "", "pestanas");
  const botones = [["musicos", "Músicos"], ["actos", "Actos"], ["cuerdas", "Cuerdas"]].map(([id, texto]) => {
    const b = boton(texto, "accion gris");
    b.onclick = () => { vista.pestana = id; pintar(); };
    pestanas.append(b);
    return { id, b };
  });

  const nota = crear("p", "", "nota");
  const caja = crear("div");
  const exportar = boton("Exportar a Excel", "accion gris", "descargar");
  c.append(filtros, fechas, pestanas, nota, caja, exportar);

  let csv = [];
  periodo.onchange = () => { vista.periodo = periodo.value; pintar(); };
  tipo.onchange = () => { vista.tipo = tipo.value; pintar(); };
  exportar.onclick = () => descargar("asistencia-" + vista.pestana + "-" + dia(Date.now()) + ".csv", csv);

  function pintar() {
    fechas.hidden = vista.periodo !== "fechas";
    botones.forEach(x => { x.b.classList.toggle("gris", x.id !== vista.pestana); x.b.setAttribute("aria-pressed", x.id === vista.pestana); });
    const d = calcular(r.personas, actosFiltrados(r.detalle));
    nota.textContent = d.actos.length + (d.actos.length === 1 ? " acto celebrado" : " actos celebrados") + " con estos filtros. Solo cuentan los actos a los que cada persona estaba convocada.";
    caja.replaceChildren();
    exportar.hidden = !d.actos.length;
    if (!d.actos.length) return;
    ({ musicos: pintarMusicos, actos: pintarPorActo, cuerdas: pintarCuerdas })[vista.pestana](d);
  }

  function pintarMusicos(d) {
    const buscador = campo("Buscar por nombre o instrumento…", "Buscar músico");
    buscador.type = "search";
    buscador.value = vista.busca;
    const lista = crear("div");
    const filas = () => {
      const q = normalizar(vista.busca.trim());
      const visibles = ordenar(d.musicos.filter(m => normalizar(m.nombre + " " + m.instrumentos).includes(q)));
      const cabeceras = [["Músico", "nombre"], ["Asistidos", "asistidos"], ["Convocados", "convocados"], ["%", "pct"], ["Por corroborar", "porCorroborar"]].map(([t, k]) => {
        const b = crear("button", t + (vista.orden === k ? (vista.inverso ? " ▼" : " ▲") : ""), "orden");
        b.type = "button";
        b.onclick = () => { vista.inverso = vista.orden === k && !vista.inverso; vista.orden = k; filas(); };
        return b;
      });
      lista.replaceChildren(visibles.length
        ? tabla(cabeceras, visibles.map(m => [[enlace(m.nombre, { v: "ficha", persona: m.correo }), crear("small", " " + m.instrumentos, "nota")],
          String(m.asistidos), String(m.convocados), conSigno(m.pct), m.porCorroborar ? String(m.porCorroborar) : ""]))
        : crear("p", "No hay ningún músico que coincida.", "nota"));
      csv = [["Músico", "Instrumentos", "Asistidos", "Convocados", "%", "Por corroborar"],
        ...visibles.map(m => [m.nombre, m.instrumentos, m.asistidos, m.convocados, m.pct, m.porCorroborar])];
    };
    buscador.oninput = () => { vista.busca = buscador.value; filas(); };
    caja.append(buscador, lista);
    filas();
  }

  function pintarPorActo(d) {
    d.actos.forEach(a => {
      const det = crear("details", "", "acto-informe");
      const s = crear("summary");
      s.append(crear("strong", a.nombre), crear("small", fechaHora(a.ini) + " · " + a.tipo, "nota"),
        crear("span", a.asistidos + " de " + a.convocados + " (" + conSigno(a.pct) + ")", "cifra"));
      det.append(s, tabla(["Cuerda", "Asistidos", "Convocados"],
        Object.entries(a.cuerdas).sort(([x], [y]) => x.localeCompare(y, "es")).map(([n, x]) => [n, String(x.asistidos), String(x.convocados)])));
      if (a.faltan.length) det.append(crear("p", "No asistieron (" + a.faltan.length + "): " + a.faltan.join(", ")));
      if (a.dudosos.length) det.append(crear("p", "Por corroborar (" + a.dudosos.length + "): " + a.dudosos.join(", ")));
      det.append(enlace("Ver lista", { v: "lista", acto: a.id }));
      caja.append(det);
    });
    csv = [["Acto", "Fecha", "Tipo", "Asistidos", "Convocados", "%", "Por corroborar", "No asistieron"],
      ...d.actos.map(a => [a.nombre, dia(a.ini), a.tipo, a.asistidos, a.convocados, a.pct, a.porCorroborar, a.faltan.join(", ")])];
  }

  function pintarCuerdas(d) {
    caja.append(tabla(["Cuerda", "Asistencias", "Convocatorias", "%"],
      d.cuerdas.map(x => [x.nombre, String(x.asistidos), String(x.convocados), conSigno(x.pct)])),
      crear("p", "Quien toca dos instrumentos cuenta en las dos cuerdas.", "nota"));
    csv = [["Cuerda", "Asistencias", "Convocatorias", "%"], ...d.cuerdas.map(x => [x.nombre, x.asistidos, x.convocados, x.pct])];
  }

  pintar();
}
