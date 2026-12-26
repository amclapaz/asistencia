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
  const copiar = boton("Copiar enlace", "accion gris");
  copiar.onclick = async () => {
    try { await navigator.clipboard.writeText(location.href); estado("Enlace copiado.", "ok"); }
    catch (e) { estado("No se ha podido copiar. El enlace es: " + location.href, "info"); }
  };
  c.append(crear("h1", r.acto.nombre), crear("p", fechaHora(r.acto.ini), "nota"), copiar);

  const buscador = campo("Buscar músico…", "Buscar músico");
  buscador.type = "search";
  const soloSin = crear("label", "", "check"), chkSin = crear("input");
  chkSin.type = "checkbox";
  soloSin.append(chkSin, " Ver solo sin marcar");
  const cuenta = crear("p", "", "cuenta");
  const caja = crear("div");
  const vacio = crear("p", "No hay nadie que coincida.", "nota");
  c.append(buscador, soloSin, cuenta, caja, vacio);

  const grupos = {};
  r.filas.forEach(f => {
    const nombre = f.instrumentos.split(", ")[0] || "Sin instrumento"; // quien toca dos, en la primera
    (grupos[nombre] || (grupos[nombre] = [])).push(f);
  });

  const secciones = Object.keys(grupos).sort((a, b) => a.localeCompare(b, "es")).map(nombre => {
    const titulo = crear("h2", "", "grupo");
    const seccion = crear("section");
    seccion.append(titulo);
    const filas = grupos[nombre].map(f => fila(f));
    seccion.append(...filas.map(x => x.el));
    caja.append(seccion);
    return { nombre, titulo, seccion, filas };
  });
  const todas = secciones.flatMap(s => s.filas);

  function fila(f) {
    const el = crear("label", "", "persona-fila");
    const chk = crear("input"); chk.type = "checkbox"; chk.checked = f.admin;
    const info = crear("span", "", "info");
    info.append(crear("strong", f.nombre), crear("small", f.instrumentos + (f.musico ? " · ha marcado «Estoy aquí»" : "")));
    let ins = insigniaEstado(f.estado);
    el.append(chk, info, ins);
    const mostrar = est => { const nueva = insigniaEstado(est); ins.replaceWith(nueva); ins = nueva; f.estado = est; };
    let guardado = f.admin, cambios = 0; // lo último que confirmó el servidor, y cuántos quedan por enviar

    chk.onchange = () => {
      const valor = chk.checked, sesion = S.sesion;
      f.admin = valor;
      el.classList.remove("fallo");
      mostrar(f.decision ? (f.decision === "SI" ? "asistio" : "no") : valor ? "asistio" : f.musico ? "corroborar" : "no");
      cambios++; pendientes++;
      contar();
      cola = cola.then(async () => {
        try {
          if (S.sesion !== sesion) return; // se ha salido: no se envía nada más
          const x = await llamar({ sesion, accion: "marcarLista", acto: r.acto.id, persona: f.persona, valor });
          guardado = valor;
          if (cambios === 1) mostrar(x.estado);
        } catch (e) {
          if (cambios === 1) { chk.checked = f.admin = guardado; mostrar(f.decision ? f.estado : guardado ? "asistio" : f.musico ? "corroborar" : "no"); }
          el.classList.add("fallo"); // la fila queda señalada: el aviso de arriba puede no verse
          estado("No se ha guardado a " + f.nombre + ": " + e.message, "error");
        } finally { cambios--; pendientes--; contar(); }
      });
    };
    return { f, el, clave: normalizar(f.nombre + " " + f.instrumentos) };
  }

  function contar() {
    cuenta.textContent = todas.filter(x => x.f.admin).length + " marcados de " + todas.length + " convocados"
      + (pendientes ? " · guardando " + pendientes + "…" : "");
    const fallos = todas.filter(x => x.el.classList.contains("fallo")).length;
    if (fallos) cuenta.textContent += " · ⚠ " + fallos + " sin guardar";
    secciones.forEach(s => { s.titulo.textContent = s.nombre + " · " + s.filas.filter(x => x.f.admin).length + "/" + s.filas.length; });
  }
  // Se filtra al buscar o al pulsar la casilla, no al marcar: así una pulsación por error se puede deshacer
  function filtrar() {
    const q = normalizar(buscador.value.trim());
    todas.forEach(x => { x.el.hidden = !x.clave.includes(q) || (chkSin.checked && x.f.admin); });
    secciones.forEach(s => { s.seccion.hidden = s.filas.every(x => x.el.hidden); });
    vacio.hidden = todas.some(x => !x.el.hidden);
  }
  buscador.oninput = chkSin.onchange = filtrar;
  contar();
  filtrar();
}
