// Lista de un acto: una casilla por músico convocado (marca del administrador o responsable).
import { crear, campo, esqueleto, estado, fechaHora, insigniaEstado, botonAtras, normalizar } from "../util.js";
import { S } from "../estado.js";
import { pedir } from "../api.js";

export async function pintarLista(c, mio, ruta) {
  c.append(botonAtras("Inicio"), esqueleto(5));
  let r;
  try { r = await pedir({ accion: "lista", acto: ruta.acto }); }
  catch (e) { if (mio === S.turno) estado(e.message, "error"); return; }
  if (mio !== S.turno) return;
  c.replaceChildren(botonAtras("Inicio"));
  c.append(crear("h1", r.acto.nombre), crear("p", fechaHora(r.acto.ini), "nota"));

  const cuenta = crear("p", "", "nota");
  const buscador = campo("Buscar músico…", "Buscar músico");
  const caja = crear("div");
  c.append(buscador, cuenta, caja);

  const filas = r.filas.map(f => {
    const el = crear("label", "", "persona-fila");
    const chk = crear("input"); chk.type = "checkbox"; chk.checked = f.admin;
    const info = crear("span", "", "info");
    info.append(crear("strong", f.nombre), crear("small", f.instrumentos + (f.musico ? " · ha marcado «Estoy aquí»" : "")));
    let ins = insigniaEstado(f.estado);
    el.append(chk, info, ins);
    chk.onchange = async () => {
      chk.disabled = true;
      try {
        const x = await pedir({ accion: "marcarLista", acto: r.acto.id, persona: f.persona, valor: chk.checked });
        f.admin = chk.checked; f.estado = x.estado;
        const nueva = insigniaEstado(x.estado); ins.replaceWith(nueva); ins = nueva;
        estado();
      } catch (e) { chk.checked = !chk.checked; estado(e.message, "error"); }
      chk.disabled = false;
      contar();
    };
    return { f, el, clave: normalizar(f.nombre) };
  });
  caja.append(...filas.map(x => x.el));

  function contar() { cuenta.textContent = filas.filter(x => x.f.admin).length + " marcados de " + filas.length + " convocados"; }
  buscador.oninput = () => { const q = normalizar(buscador.value.trim()); filas.forEach(x => { x.el.hidden = q && !x.clave.includes(q); }); };
  contar();
}
