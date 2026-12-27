// Resumen de asistencia (solo administradores): cuadrante músico × acto, por músico, por acto y por cuerda, con filtros y exportación.
// El servidor manda una vez el detalle de cada acto; los filtros y totales se calculan aquí, al instante.
import { crear, boton, campo, esqueleto, estado, mensaje, fechaHora, botonAtras, normalizar } from "../util.js";
import { ir, consultar } from "../router.js";
import { crearExcel } from "../excel.js";

// Se conserva al volver de una ficha o de una lista
const vista = { pestana: "cuadrante", pagina: 0, porPagina: 25, periodo: "anio", desde: "", hasta: "", tipo: "", busca: "", orden: "nombre" };

const SIN_TIPO = "Sin tipo";
const porcentaje = (a, b) => b ? Math.round(100 * a / b) : null;
const conSigno = p => p === null ? "—" : p + " %";
const dia = t => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10); };

function actosFiltrados(actos, tipo = vista.tipo) {
  const anio = new Date().getFullYear();
  const [desde, hasta] = {
    anio: [anio + "-01-01", anio + "-12-31"],
    anterior: [(anio - 1) + "-01-01", (anio - 1) + "-12-31"],
    todo: ["", ""],
    fechas: [vista.desde, vista.hasta]
  }[vista.periodo];
  return actos.filter(a => (!desde || dia(a.ini) >= desde) && (!hasta || dia(a.ini) <= hasta)
    && (!tipo || (a.tipo || SIN_TIPO) === tipo));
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

/** Hoja del cuadrante: músicos en filas, actos en columnas (del más antiguo al más reciente) con Sí / No / ?. */
function hojaCuadrante(musicos, actos) {
  return [["Músico", "Instrumentos", ...actos.map(a => a.nombre + " (" + new Date(a.ini).toLocaleDateString("es-ES") + ")"), "Asistidos", "Convocados", "%"],
    ...musicos.map(m => [m.nombre, m.instrumentos, ...actos.map(a => MARCA[m.marcas[a.id]]?.[3] ?? ""), m.asistidos, m.convocados, m.pct]),
    ["Total asistentes", "", ...actos.map(a => musicos.filter(m => m.marcas[a.id] === "A").length)]];
}

const ORDENES = {
  nombre: () => 0,
  mas: (a, b) => b.asistidos - a.asistidos,
  menos: (a, b) => a.asistidos - b.asistidos,
  pendientes: (a, b) => b.porCorroborar - a.porCorroborar
};
const ordenar = filas => [...filas].sort((a, b) => ORDENES[vista.orden](a, b) || a.nombre.localeCompare(b.nombre, "es"));

function descargar(nombre, filas, opciones) {
  const url = URL.createObjectURL(crearExcel(filas, opciones));
  const a = crear("a"); a.href = url; a.download = nombre;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const MARCA = { A: ["✓", "asistio", "Asistió", "Sí"], N: ["✗", "no", "No asistió", "No"], C: ["?", "corroborar", "Por validar", "?"] };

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
  c.append(botonAtras(), esqueleto(5));
  await consultar({ accion: "resumen" }, mio, r => dibujarResumen(c, r));
}

function dibujarResumen(c, r) {
  c.replaceChildren(botonAtras(), crear("h1", "Resumen de asistencia"));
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
    const b = boton(texto, "pestana");
    b.onclick = () => { vista.pestana = id; pintar(); };
    pestanas.append(b);
    return { id, b };
  });

  const nota = crear("p", "", "nota");
  const caja = crear("div");
  const exportar = boton("Exportar a Excel", "peque suave exportar", "descargar");
  // Para la asignación económica: todos los músicos y solo las procesiones del periodo, sin depender del tipo ni del buscador
  const liquidacion = boton("Liquidación de procesiones", "peque suave", "descargar");
  const descargas = crear("div", "", "descargas");
  descargas.append(exportar, liquidacion);
  const aviso = crear("p");
  c.append(filtros, fechas, pestanas, nota, caja, descargas, aviso);

  let hojaExcel = [], fijas = 1;
  periodo.onchange = () => { vista.periodo = periodo.value; vista.pagina = 0; pintar(); };
  tipo.onchange = () => { vista.tipo = tipo.value; vista.pagina = 0; pintar(); };
  exportar.onclick = () => descargar("asistencia-" + vista.pestana + "-" + dia(Date.now()) + ".xlsx", hojaExcel, { columnasFijas: fijas });

  const procesiones = () => actosFiltrados(r.detalle, "Procesión").sort((a, b) => a.ini - b.ini);
  liquidacion.onclick = () => {
    const actos = procesiones(), d = calcular(r.personas, actos);
    descargar("procesiones-" + dia(Date.now()) + ".xlsx", hojaCuadrante(d.musicos, actos), { columnasFijas: 2 });
    const dudas = d.actos.reduce((n, a) => n + a.porCorroborar, 0);
    mensaje(aviso, dudas ? "Hay " + dudas + (dudas === 1 ? " marca" : " marcas") + " por validar (?): no cuentan como asistidas. Revísalas antes de pagar." : "", "aviso");
  };

  function pintar() {
    mensaje(aviso);
    liquidacion.hidden = !procesiones().length;
    fechas.hidden = vista.periodo !== "fechas";
    botones.forEach(x => { x.b.setAttribute("aria-pressed", x.id === vista.pestana); });
    const d = calcular(r.personas, actosFiltrados(r.detalle));
    nota.textContent = d.actos.length + (d.actos.length === 1 ? " acto celebrado" : " actos celebrados") + " · solo cuentan las convocatorias";
    if (r.sinCerrar) nota.append(crear("strong", " · ⚠ " + r.sinCerrar + " sin cerrar no " + (r.sinCerrar === 1 ? "cuenta" : "cuentan"), "aviso-cierre"));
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
        b.append(crear("strong", new Date(a.ini).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" })), crear("small", a.nombre));
        b.title = a.nombre + " · " + fechaHora(a.ini);
        return b;
      }), "Total"];
      const cuerpo = visibles.slice(vista.pagina * vista.porPagina, (vista.pagina + 1) * vista.porPagina).map(m => {
        const quien = enlace("", { v: "ficha", persona: m.correo });
        quien.append(crear("span", m.nombre));
        quien.title = m.nombre + " · " + m.instrumentos;
        return [quien,
        ...actos.map(a => {
          const marca = MARCA[m.marcas[a.id]];
          if (!marca) return "";
          const s = crear("span", marca[0], "marca-acto " + marca[1]);
          s.title = marca[2];
          s.setAttribute("aria-label", marca[2]);
          return s;
        }),
        m.asistidos + "/" + m.convocados];
      });

      const t = tabla(cabeceras, cuerpo);
      t.querySelector("table").classList.add("cuadrante");

      const paso = (texto, salto) => {
        const b = boton(texto, "peque suave solo-icono", salto < 0 ? "izquierda" : "derecha");
        b.setAttribute("aria-label", texto);
        b.disabled = vista.pagina + salto < 0 || vista.pagina + salto >= paginas;
        b.onclick = () => { vista.pagina += salto; filas(); };
        return b;
      };
      const cuantos = selector("Músicos por página", [["10", "10 por página"], ["25", "25 por página"], ["50", "50 por página"], ["1000", "Todos"]], String(vista.porPagina));
      cuantos.onchange = () => { vista.porPagina = Number(cuantos.value); vista.pagina = 0; filas(); };
      const pie = crear("div", "", "paginas");
      pie.append(paso("Anterior", -1), crear("span", (vista.pagina + 1) + " de " + paginas + " · " + visibles.length + " músicos"), paso("Siguiente", 1), cuantos);

      lista.replaceChildren(...(visibles.length ? [t, pie] : [crear("p", "No hay ningún músico que coincida.", "nota")]));

      // Al Excel va todo lo filtrado, no solo la página que se ve
      hojaExcel = hojaCuadrante(visibles, actos);
    };
    fijas = 2;
    buscador.oninput = () => { vista.busca = buscador.value; vista.pagina = 0; filas(); };
    caja.append(buscador, crear("p", "✓ asistió · ✗ faltó · ? por validar · vacío: sin convocar", "nota"), lista);
    filas();
  }

  function pintarMusicos(d) {
    const buscador = campo("Buscar músico…", "Buscar por nombre o instrumento");
    buscador.type = "search";
    buscador.value = vista.busca;
    const orden = selector("Ordenar", [["nombre", "A-Z"], ["mas", "Más asisten"], ["menos", "Menos asisten"], ["pendientes", "Pendientes"]], vista.orden);
    const barra = crear("div", "", "busca-fila");
    barra.append(buscador, orden);
    const lista = crear("div", "", "lista-densa");
    const filas = () => {
      const q = normalizar(vista.busca.trim());
      const visibles = ordenar(d.musicos.filter(m => normalizar(m.nombre + " " + m.instrumentos).includes(q)));
      lista.replaceChildren(...visibles.map(m => {
        const b = crear("button", "", "musico");
        b.type = "button";
        b.onclick = () => ir({ v: "ficha", persona: m.correo });
        const datos = crear("span", "", "datos");
        datos.append(crear("span", m.instrumentos, "instrumento"),
          crear("span", m.asistidos + (m.asistidos === 1 ? " asistido" : " asistidos"), "asistidos"));
        if (m.porCorroborar) datos.append(crear("span", m.porCorroborar + " por validar", "estado corroborar"));
        b.append(crear("strong", m.nombre), datos);
        return b;
      }));
      if (!visibles.length) lista.append(crear("p", "No hay ningún músico que coincida.", "nota"));
      hojaExcel = [["Músico", "Instrumentos", "Asistidos", "Convocados", "%", "Por validar"],
        ...visibles.map(m => [m.nombre, m.instrumentos, m.asistidos, m.convocados, m.pct, m.porCorroborar])];
    };
    buscador.oninput = () => { vista.busca = buscador.value; filas(); };
    orden.onchange = () => { vista.orden = orden.value; filas(); };
    caja.append(barra, lista);
    filas();
  }

  function pintarPorActo(d) {
    d.actos.forEach(a => {
      const det = crear("details", "", "acto-informe");
      const s = crear("summary");
      const info = crear("span", "", "info");
      info.append(crear("strong", a.nombre), crear("small", fechaHora(a.ini) + " · " + a.tipo, "nota"));
      const cifra = crear("span", a.asistidos + "/" + a.convocados, "cifra");
      cifra.append(crear("small", conSigno(a.pct)));
      s.append(info, cifra);
      const cuerdas = crear("ul", "", "cuerdas");
      Object.entries(a.cuerdas).sort(([x], [y]) => x.localeCompare(y, "es")).forEach(([n, x]) => {
        const li = crear("li");
        li.append(crear("span", n), crear("strong", x.asistidos + "/" + x.convocados));
        cuerdas.append(li);
      });
      det.append(s, cuerdas);
      // Los nombres solo se ven si se piden
      [["No asistieron", a.faltan], ["Por validar", a.dudosos]].forEach(([titulo, nombres]) => {
        if (!nombres.length) return;
        const sub = crear("details", "", "historial");
        sub.append(crear("summary", titulo + " (" + nombres.length + ")"), crear("p", nombres.join(", "), "nota"));
        det.append(sub);
      });
      det.append(enlace("Ver lista", { v: "lista", acto: a.id }));
      caja.append(det);
    });
    hojaExcel = [["Acto", "Fecha", "Tipo", "Asistidos", "Convocados", "%", "Por validar", "No asistieron"],
      ...d.actos.map(a => [a.nombre, dia(a.ini), a.tipo, a.asistidos, a.convocados, a.pct, a.porCorroborar, a.faltan.join(", ")])];
  }

  /** Por cuerda: cuántos van de media a cada acto y, al desplegar, cuántos fueron a cada uno. */
  function pintarCuerdas(d) {
    const actos = [...d.actos].sort((a, b) => b.ini - a.ini); // el más reciente primero
    const media = n => n.toLocaleString("es-ES", { maximumFractionDigits: 1 });
    const plural = (n, uno, varios) => n + " " + (n === 1 ? uno : varios);
    const resumen = d.cuerdas.map(x => {
      const suyos = actos.filter(a => a.cuerdas[x.nombre]); // solo los actos a los que se convocó a la cuerda
      return { ...x, suyos, van: x.asistidos / suyos.length, de: x.convocados / suyos.length,
        completa: suyos.filter(a => a.cuerdas[x.nombre].asistidos === a.cuerdas[x.nombre].convocados).length };
    });
    resumen.forEach(x => {
      const det = crear("details", "", "acto-informe");
      const s = crear("summary");
      const info = crear("span", "", "info");
      info.append(crear("strong", x.nombre),
        crear("small", plural(x.suyos.length, "acto", "actos") + " · al completo en " + x.completa, "nota"));
      const cifra = crear("span", media(x.van) + " de " + media(x.de), "cifra");
      cifra.append(crear("small", "de media · " + conSigno(x.pct)));
      s.append(info, cifra);
      const lista = crear("ul", "", "cuerdas por-acto");
      x.suyos.forEach(a => {
        const c = a.cuerdas[x.nombre], li = crear("li");
        const b = enlace(new Date(a.ini).toLocaleDateString("es-ES", { day: "2-digit", month: "2-digit" }) + " · " + a.nombre, { v: "lista", acto: a.id });
        li.append(b, crear("strong", c.asistidos + " de " + c.convocados + (c.porCorroborar ? " (+" + c.porCorroborar + " ?)" : "")));
        lista.append(li);
      });
      det.append(s, lista);
      caja.append(det);
    });
    caja.append(crear("p", "Quien toca dos instrumentos cuenta en las dos cuerdas.", "nota"));
    // En Excel, una columna por acto con «asistentes/convocados» de cada cuerda
    hojaExcel = [["Cuerda", ...actos.map(a => a.nombre + " (" + new Date(a.ini).toLocaleDateString("es-ES") + ")"), "Media de asistentes", "%"],
      ...resumen.map(x => [x.nombre, ...actos.map(a => a.cuerdas[x.nombre] ? a.cuerdas[x.nombre].asistidos + " de " + a.cuerdas[x.nombre].convocados : ""),
        Math.round(10 * x.van) / 10, x.pct])];
  }

  pintar();
}
