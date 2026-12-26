// Resumen de asistencia (solo administradores): cuadrante músico × acto, por músico, por acto y por cuerda, con filtros y exportación.
// El servidor manda una vez el detalle de cada acto; los filtros y totales se calculan aquí, al instante.
import { crear, boton, campo, esqueleto, estado, fechaHora, botonAtras, normalizar } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";
import { ir } from "../router.js";
import { crearExcel } from "../excel.js";

// Se conserva al volver de una ficha o de una lista
const vista = { pestana: "cuadrante", pagina: 0, porPagina: 25, periodo: "anio", desde: "", hasta: "", tipo: "", busca: "", orden: "nombre", inverso: false };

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
  const musicos = personas.map(p => ({ correo: p.correo, nombre: p.nombre, instrumentos: p.instrumentos.join(", "), marcas: {}, ...cuenta() }));
  const cuerdas = {};
  const porActo = actos.map(a => {
    const x = { id: a.id, nombre: a.nombre, ini: a.ini, tipo: a.tipo || SIN_TIPO, ...cuenta(), cuerdas: {}, faltan: [], dudosos: [] };
    Object.entries(a.estados).forEach(([i, e]) => {
      const p = personas[i];
      sumar(musicos[i], e); sumar(x, e);
      musicos[i].marcas[a.id] = e;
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

function descargar(nombre, filas, opciones) {
  const url = URL.createObjectURL(crearExcel(filas, opciones));
  const a = crear("a"); a.href = url; a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const MARCA = { A: ["✓", "asistio", "Asistió", "Sí"], N: ["✗", "no", "No asistió", "No"], C: ["?", "corroborar", "Por corroborar", "?"] };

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
    i.type = "date"; i.value = vista[clave]; i.onchange = () => { vista[clave] = i.value; vista.pagina = 0; pintar(); };
    l.append(i);
    return l;
  };
  const fechas = crear("div", "", "filtros");
  fechas.append(fecha("Desde", "desde"), fecha("Hasta", "hasta"));
  const filtros = crear("div", "", "filtros");
  filtros.append(periodo, tipo);

  const pestanas = crear("div", "", "pestanas");
  const botones = [["cuadrante", "Cuadrante"], ["musicos", "Músicos"], ["actos", "Actos"], ["cuerdas", "Cuerdas"]].map(([id, texto]) => {
    const b = boton(texto, "accion gris");
    b.onclick = () => { vista.pestana = id; pintar(); };
    pestanas.append(b);
    return { id, b };
  });

  const nota = crear("p", "", "nota");
  const caja = crear("div");
  const exportar = boton("Exportar a Excel", "accion gris", "descargar");
  c.append(filtros, fechas, pestanas, nota, caja, exportar);

  let hojaExcel = [], fijas = 1;
  periodo.onchange = () => { vista.periodo = periodo.value; vista.pagina = 0; pintar(); };
  tipo.onchange = () => { vista.tipo = tipo.value; vista.pagina = 0; pintar(); };
  exportar.onclick = () => descargar("asistencia-" + vista.pestana + "-" + dia(Date.now()) + ".xlsx", hojaExcel, { columnasFijas: fijas });

  function pintar() {
    fechas.hidden = vista.periodo !== "fechas";
    botones.forEach(x => { x.b.classList.toggle("gris", x.id !== vista.pestana); x.b.setAttribute("aria-pressed", x.id === vista.pestana); });
    const d = calcular(r.personas, actosFiltrados(r.detalle));
    nota.textContent = d.actos.length + (d.actos.length === 1 ? " acto celebrado" : " actos celebrados") + " con estos filtros. Solo cuentan los actos a los que cada persona estaba convocada.";
    caja.replaceChildren();
    fijas = 1;
    exportar.hidden = !d.actos.length;
    if (!d.actos.length) return;
    ({ cuadrante: pintarCuadrante, musicos: pintarMusicos, actos: pintarPorActo, cuerdas: pintarCuerdas })[vista.pestana](d);
  }

  /** Músicos en filas y actos en columnas (del más antiguo al más reciente), paginado por músicos. */
  function pintarCuadrante(d) {
    const actos = [...d.actos].sort((a, b) => a.ini - b.ini);
    const buscador = campo("Buscar por nombre o instrumento…", "Buscar músico");
    buscador.type = "search";
    buscador.value = vista.busca;
    const lista = crear("div");

    const filas = () => {
      const q = normalizar(vista.busca.trim());
      const visibles = d.musicos.filter(m => normalizar(m.nombre + " " + m.instrumentos).includes(q));
      const paginas = Math.max(1, Math.ceil(visibles.length / vista.porPagina));
      vista.pagina = Math.min(vista.pagina, paginas - 1);

      const cabeceras = ["Músico", ...actos.map(a => {
        const b = enlace("", { v: "lista", acto: a.id });
        b.append(crear("span", a.nombre), crear("small", new Date(a.ini).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit", year: "2-digit" })));
        b.title = a.nombre;
        return b;
      }), "Asistidos", "%"];
      const cuerpo = visibles.slice(vista.pagina * vista.porPagina, (vista.pagina + 1) * vista.porPagina).map(m => [
        [enlace(m.nombre, { v: "ficha", persona: m.correo }), crear("small", m.instrumentos, "nota")],
        ...actos.map(a => {
          const marca = MARCA[m.marcas[a.id]];
          if (!marca) return "";
          const s = crear("span", marca[0], "marca-acto " + marca[1]);
          s.title = marca[2];
          s.setAttribute("aria-label", marca[2]);
          return s;
        }),
        m.asistidos + "/" + m.convocados, conSigno(m.pct)]);

      const t = tabla(cabeceras, cuerpo);
      t.querySelector("table").classList.add("cuadrante");

      const paso = (texto, salto) => {
        const b = boton(texto, "accion gris");
        b.disabled = vista.pagina + salto < 0 || vista.pagina + salto >= paginas;
        b.onclick = () => { vista.pagina += salto; filas(); };
        return b;
      };
      const cuantos = selector("Músicos por página", [["10", "10 por página"], ["25", "25 por página"], ["50", "50 por página"], ["1000", "Todos"]], String(vista.porPagina));
      cuantos.onchange = () => { vista.porPagina = Number(cuantos.value); vista.pagina = 0; filas(); };
      const pie = crear("div", "", "paginas");
      pie.append(paso("Anterior", -1), crear("span", "Página " + (vista.pagina + 1) + " de " + paginas + " · " + visibles.length + " músicos"), paso("Siguiente", 1), cuantos);

      lista.replaceChildren(...(visibles.length ? [t, pie] : [crear("p", "No hay ningún músico que coincida.", "nota")]));

      // Al Excel va todo lo filtrado, no solo la página que se ve
      hojaExcel = [["Músico", "Instrumentos", ...actos.map(a => a.nombre + " (" + new Date(a.ini).toLocaleDateString("es-ES") + ")"), "Asistidos", "Convocados", "%"],
        ...visibles.map(m => [m.nombre, m.instrumentos, ...actos.map(a => MARCA[m.marcas[a.id]]?.[3] ?? ""), m.asistidos, m.convocados, m.pct]),
        ["Total asistentes", "", ...actos.map(a => visibles.filter(m => m.marcas[a.id] === "A").length)]];
    };
    fijas = 2;
    buscador.oninput = () => { vista.busca = buscador.value; vista.pagina = 0; filas(); };
    caja.append(buscador, crear("p", "✓ asistió · ✗ no asistió · ? por corroborar · vacío: no convocado. Desliza de lado para ver más actos.", "nota"), lista);
    filas();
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
      hojaExcel = [["Músico", "Instrumentos", "Asistidos", "Convocados", "%", "Por corroborar"],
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
    hojaExcel = [["Acto", "Fecha", "Tipo", "Asistidos", "Convocados", "%", "Por corroborar", "No asistieron"],
      ...d.actos.map(a => [a.nombre, dia(a.ini), a.tipo, a.asistidos, a.convocados, a.pct, a.porCorroborar, a.faltan.join(", ")])];
  }

  function pintarCuerdas(d) {
    caja.append(tabla(["Cuerda", "Asistencias", "Convocatorias", "%"],
      d.cuerdas.map(x => [x.nombre, String(x.asistidos), String(x.convocados), conSigno(x.pct)])),
      crear("p", "Quien toca dos instrumentos cuenta en las dos cuerdas.", "nota"));
    hojaExcel = [["Cuerda", "Asistencias", "Convocatorias", "%"], ...d.cuerdas.map(x => [x.nombre, x.asistidos, x.convocados, x.pct])];
  }

  pintar();
}
