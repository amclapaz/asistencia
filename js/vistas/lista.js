// Lista de un acto: una casilla por músico convocado (marca del administrador o responsable), agrupados por instrumento.
// La casilla responde al instante y se guarda en segundo plano, de una en una.
import { crear, boton, campo, esqueleto, estado, fechaHora, insigniaEstado, botonAtras, normalizar } from "../util.js";
import { S } from "../estado.js";
import { llamar, pedir } from "../api.js";
import { fallo } from "../router.js";

let cola = Promise.resolve(), pendientes = 0;
window.addEventListener("beforeunload", e => { if (pendientes) e.preventDefault(); });

export async function pintarLista(c, mio, ruta) {
  c.append(botonAtras(), esqueleto(5));
  let r;
  try {
    await cola; // lo que aún se esté guardando, antes de volver a leer
    r = await pedir({ accion: "lista", acto: ruta.acto });
  } catch (e) { if (mio === S.turno) fallo(e.message); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras());
  const copiar = boton("Copiar enlace", "peque suave solo-icono", "enlace");
  copiar.title = "Copiar enlace";
  copiar.setAttribute("aria-label", "Copiar enlace");
  copiar.onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); estado("Enlace copiado.", "ok"); }
    catch (e) { estado("No se ha podido copiar. El enlace es: " + location.href, "info"); }
  };
  const cabecera = crear("div", "", "titulo-fila");
  cabecera.append(crear("h1", r.acto.nombre), copiar);
  c.append(cabecera, crear("p", fechaHora(r.acto.ini), "nota"));

  const buscador = campo("Buscar músico…", "Buscar músico");
  buscador.type = "search";
  const soloSin = crear("label", "", "filtro-sin"), chkSin = crear("input");
  chkSin.type = "checkbox";
  soloSin.append(chkSin, "Sin marcar");
  const barraBusca = crear("div", "", "busca-fila");
  barraBusca.append(buscador, soloSin);
  const cuenta = crear("p", "", "cuenta");
  const caja = crear("div");
  const vacio = crear("p", "No hay nadie que coincida.", "nota");
  c.append(barraBusca, cuenta, caja, vacio);

  // Quien toca dos instrumentos sale en los dos grupos, pero es una sola persona con una sola marca
  const personas = r.filas.map(persona);
  const grupos = {};
  personas.forEach(p => (p.f.instrumentos.split(", ").filter(Boolean)).concat(p.f.instrumentos ? [] : ["Sin instrumento"])
    .forEach(nombre => (grupos[nombre] || (grupos[nombre] = [])).push(p)));

  const secciones = Object.keys(grupos).sort((a, b) => a.localeCompare(b, "es")).map(nombre => {
    const titulo = crear("h2", "", "grupo");
    const seccion = crear("section");
    seccion.append(titulo);
    const filas = grupos[nombre].map(p => ({ p, el: p.nuevaFila() }));
    seccion.append(...filas.map(x => x.el));
    caja.append(seccion);
    return { nombre, titulo, seccion, filas };
  });

  /** Estado y guardado de una persona; puede pintarse en más de una fila y todas van a la par. */
  function persona(f) {
    const vistas = [];
    let guardado = f.admin, cambios = 0; // lo último que confirmó el servidor, y cuántos quedan por enviar
    const p = { f, fallo: false, clave: normalizar(f.nombre + " " + f.instrumentos), nuevaFila };

    function nuevaFila() {
      const el = crear("label", "", "persona-fila");
      const chk = crear("input"); chk.type = "checkbox"; chk.checked = f.admin;
      const info = crear("span", "", "info");
      // El instrumento ya lo dice el título del grupo: solo se repite en quien toca más de uno
      const detalle = [f.instrumentos.includes(", ") ? f.instrumentos : "", f.musico ? "ha marcado «Estoy aquí»" : ""].filter(Boolean).join(" · ");
      info.append(crear("strong", f.nombre));
      if (detalle) info.append(crear("small", detalle));
      el.classList.toggle("decidido", !!f.decision); // «No asistió» solo se escribe si hay una decisión; si no, basta la casilla vacía
      const vista = { el, chk, ins: insigniaEstado(f.estado) };
      el.append(chk, info, vista.ins);
      chk.onchange = () => marcar(chk.checked);
      vistas.push(vista);
      return el;
    }
    const mostrar = est => {
      f.estado = est;
      vistas.forEach(v => { const nueva = insigniaEstado(est); v.ins.replaceWith(nueva); v.ins = nueva; });
    };
    const casillas = valor => { f.admin = valor; vistas.forEach(v => { v.chk.checked = valor; }); };
    const senalar = si => { p.fallo = si; vistas.forEach(v => v.el.classList.toggle("fallo", si)); };
    const segun = valor => f.decision ? (f.decision === "SI" ? "asistio" : "no") : valor ? "asistio" : f.musico ? "corroborar" : "no";

    function marcar(valor) {
      const sesion = S.sesion;
      casillas(valor);
      senalar(false);
      mostrar(segun(valor));
      cambios++; pendientes++;
      contar();
      cola = cola.then(async () => {
        try {
          if (S.sesion !== sesion) return; // se ha salido: no se envía nada más
          const x = await llamar({ sesion, accion: "marcarLista", acto: r.acto.id, persona: f.persona, valor });
          guardado = valor;
          if (cambios === 1) mostrar(x.estado);
        } catch (e) {
          if (cambios === 1) { casillas(guardado); mostrar(segun(guardado)); }
          senalar(true); // la fila queda señalada: el aviso de arriba puede no verse
          estado("No se ha guardado a " + f.nombre + ": " + e.message, "error");
        } finally { cambios--; pendientes--; contar(); }
      });
    }
    return p;
  }

  function contar() {
    const marcados = personas.filter(p => p.f.admin).length; // cada persona una vez, aunque salga en dos grupos
    cuenta.textContent = marcados + (marcados === 1 ? " marcado de " : " marcados de ") + personas.length + " convocados"
      + (pendientes ? " · guardando " + pendientes + "…" : "");
    const fallos = personas.filter(p => p.fallo).length;
    if (fallos) cuenta.textContent += " · ⚠ " + fallos + " sin guardar";
    secciones.forEach(s => { s.titulo.textContent = s.nombre + " · " + s.filas.filter(x => x.p.f.admin).length + "/" + s.filas.length; });
  }
  // Se filtra al buscar o al pulsar la casilla, no al marcar: así una pulsación por error se puede deshacer
  function filtrar() {
    const q = normalizar(buscador.value.trim());
    secciones.forEach(s => {
      s.filas.forEach(x => { x.el.hidden = !x.p.clave.includes(q) || (chkSin.checked && x.p.f.admin); });
      s.seccion.hidden = s.filas.every(x => x.el.hidden);
    });
    vacio.hidden = secciones.some(s => !s.seccion.hidden);
  }
  buscador.oninput = chkSin.onchange = filtrar;
  contar();
  filtrar();
}
