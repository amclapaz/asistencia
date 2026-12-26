/**
 * Servidor de asistencia a actos (A.M.C. Ntra. Sra. de la Paz). Google Apps Script ligado a la hoja "Asistencia".
 *
 * Esta hoja es PROPIA y de acceso restringido a los administradores (puede haber menores). Las personas, los
 * administradores y las contraseñas se leen de la hoja "Partituras" (pestañas Musicos, Admins, Accesos), que no se modifica.
 *
 * Propiedades del script (Configuración del proyecto > Propiedades del script). NINGÚN dato personal va en el código:
 *   PARTITURAS_ID      id de la hoja "Partituras"                      (obligatoria)
 *   MARGEN_ANTES_MIN   minutos antes del inicio en que se puede marcar (opcional, 60)      <- PENDIENTE de decidir
 *   MARGEN_DESPUES_H   horas después del fin en que se puede marcar    (opcional, 6)       <- PENDIENTE de decidir
 *   SESION_SECRETO     DEBE SER IGUAL que en el servidor de partituras: así la sesión iniciada allí vale aquí (sin volver a entrar).
 *                      Copiar el valor a mano de las propiedades del script de partituras. Si no existe, inicializar() crea uno propio
 *                      (entonces cada web pide su propio inicio de sesión).
 *
 * Pestañas de esta hoja (las crea inicializar()):
 *   Actos         Id | Nombre | Inicio | Fin | Convoca | Creado por | Anulado | Tipo
 *   Asistencias   Acto | Correo | Marca músico | Marca admin | Marcó (admin) | Decisión | Decidió | Hora decisión | Nota
 *   Historial     Fecha | Quién | Acto | Persona | Campo | Valor | Nota        (solo se añade, nunca se borra)
 *   Responsables  Correo | Nombre  (pueden marcar la lista de un acto abierto, sin acceso al resto)
 *
 * Estado: la marca del admin o responsable basta para «asistió»; solo la del músico queda «por corroborar».
 * La decisión del admin, si existe, prevalece.
 */
const CLIENT_ID = '4881905404-6kkjrscd81pip5os0rj33ofmi5bidb1a.apps.googleusercontent.com'; // público (también va en config.js)
const SESION_HORAS = 12;
const DEFECTO_ANTES_MIN = 60;
const DEFECTO_DESPUES_H = 6;
const TIPOS = ['Procesión', 'Concierto', 'Ensayo', 'Otro', 'Prueba']; // «Prueba» se puede eliminar aunque esté celebrado
const CAB = {
  Actos: ['Id', 'Nombre', 'Inicio', 'Fin', 'Convoca', 'Creado por', 'Anulado', 'Tipo'],
  Asistencias: ['Acto', 'Correo', 'Marca músico', 'Marca admin', 'Marcó (admin)', 'Decisión', 'Decidió', 'Hora decisión', 'Nota'],
  Historial: ['Fecha', 'Quién', 'Acto', 'Persona', 'Campo', 'Valor', 'Nota'],
  Responsables: ['Correo', 'Nombre']
};

// ---------- Entrada ----------

function doPost(e) {
  try {
    const p = JSON.parse(e.postData.contents);
    let correo = '', sesionNueva = '';
    if (p.sesion) {
      const d = datosSesion(p.sesion);
      if (d && d.d) return responder({ error: 'Tienes que cambiar tu contraseña temporal: hazlo una vez en la plataforma de partituras y vuelve a entrar.', caducada: true });
      correo = d ? d.c : '';
    }
    else if (p.token) { correo = verificarCorreo(p.token); if (correo) sesionNueva = crearSesion(correo); }
    else if (p.usuario) {
      const r = entrarConClave(p.usuario, p.clave);
      if (r.error) return responder({ error: r.error });
      if (r.debe) return responder({ error: 'Tienes que cambiar tu contraseña temporal: hazlo una vez en la plataforma de partituras y vuelve a entrar.' });
      correo = r.correo; sesionNueva = crearSesion(correo);
    }
    if (!correo) return responder({ error: 'Tu sesión ha caducado. Vuelve a entrar.', caducada: true });

    const yo = quienEs(correo);
    if (!yo) return responder({ error: correo + ' no está dado de alta.' });

    if (p.accion) {
      if (ESCRITURAS.indexOf(p.accion) === -1) return responder(accion(p, yo)); // las consultas no hacen cola
      const cerrojo = LockService.getScriptLock();
      cerrojo.waitLock(20000);
      try {
        const r = accion(p, yo);
        SpreadsheetApp.flush(); // que quede escrito antes de dejar pasar al siguiente
        return responder(r);
      } finally { cerrojo.releaseLock(); }
    }
    return responder(inicio(yo, sesionNueva));
  } catch (err) {
    return responder({ error: 'Error: ' + err.message });
  }
}

/** Identidad y permisos. La identidad sale SIEMPRE de la sesión, nunca de un dato de la web. */
function quienEs(correo) {
  const filas = leerPartituras('Musicos').filter(f => limpiar(f[0]) === correo);
  const admin = leerPartituras('Admins').find(f => limpiar(f[0]) === correo);
  const resp = leerHoja('Responsables').some(f => limpiar(f[0]) === correo);
  if (!filas.length && !admin && !resp) return null;
  const nombre = (filas[0] && filas[0][2]) || (admin && admin[1]) || correo;
  return { correo: correo, nombre: String(nombre), musico: filas.length > 0, admin: !!admin, responsable: resp };
}

// Acciones que modifican la hoja: van de una en una
const ESCRITURAS = ['marcar', 'marcarLista', 'crearActo', 'editarActo', 'anularActo', 'borrarActo', 'estadoActo', 'resolver'];

function accion(p, yo) {
  switch (p.accion) {
    case 'marcar': return marcarPropia(p, yo);
    case 'lista': return listaActo(p, yo);
    case 'marcarLista': return marcarLista(p, yo);
    case 'crearActo': return soloAdmin(yo) || crearActo(p, yo);
    case 'editarActo': return soloAdmin(yo) || editarActo(p, yo);
    case 'anularActo': return soloAdmin(yo) || anularActo(p, yo);
    case 'borrarActo': return soloAdmin(yo) || borrarActo(p, yo);
    case 'estadoActo': return soloAdmin(yo) || estadoActo(p, yo);
    case 'discrepancias': return soloAdmin(yo) || discrepancias();
    case 'resolver': return soloAdmin(yo) || resolver(p, yo);
    case 'resumen': return soloAdmin(yo) || resumen();
    case 'ficha': return soloAdmin(yo) || ficha(p);
    default: return { error: 'Acción desconocida.' };
  }
}
function soloAdmin(yo) { return yo.admin ? null : { error: 'Esta acción es solo para administradores.' }; }

// ---------- Lógica de estados ----------

/** Estado a partir de las dos marcas; la decisión del administrador, si la hay, manda. */
function estadoDe(musico, admin, decision) {
  if (decision === 'SI') return 'asistio';
  if (decision === 'NO') return 'no';
  if (admin) return 'asistio';
  if (musico) return 'corroborar';
  return 'no';
}

let _margenes = null; // las propiedades se leen una sola vez por petición: se consultan por cada acto
function margenes() {
  if (_margenes) return _margenes;
  const pr = PropertiesService.getScriptProperties();
  return _margenes = {
    antes: Number(pr.getProperty('MARGEN_ANTES_MIN')) || DEFECTO_ANTES_MIN,
    despues: Number(pr.getProperty('MARGEN_DESPUES_H')) || DEFECTO_DESPUES_H
  };
}

function ventanaAbierta(acto, ahora) {
  const m = margenes();
  return !acto.anulado && ahora >= acto.ini - m.antes * 60000 && ahora <= acto.fin + m.despues * 3600000;
}

// ---------- Lectura ----------

function musicosMapa() { // correo -> {nombre, instrumentos[]}
  const mapa = {};
  leerPartituras('Musicos').forEach(f => {
    const c = limpiar(f[0]);
    const m = mapa[c] || (mapa[c] = { correo: c, nombre: String(f[2] || '').trim() || c, instrumentos: [] });
    if (f[1] && m.instrumentos.indexOf(f[1]) === -1) m.instrumentos.push(f[1]);
  });
  return mapa;
}

/** Los eliminados no existen para la aplicación; siguen en la hoja por si hubiera que recuperarlos. */
function leerActos(conBorrados) {
  return leerHoja('Actos').filter(f => conBorrados || clave(f[6]) !== 'borrado').map(f => ({
    id: String(f[0]), nombre: String(f[1]), ini: ms(f[2]), fin: ms(f[3]), convoca: String(f[4] || 'TODOS'),
    creado: String(f[5] || ''), anulado: clave(f[6]) === 'si', celebrado: clave(f[6]) === 'celebrado', tipo: String(f[7] || '')
  }));
}

function leerAsist() {
  const h = hoja('Asistencias');
  if (h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, CAB.Asistencias.length).getValues().map((r, i) => ({
    fila: i + 2, acto: String(r[0]), correo: limpiar(r[1]), musico: ms(r[2]), admin: ms(r[3]), adminQuien: String(r[4] || ''),
    decision: String(r[5] || ''), decidio: String(r[6] || ''), decidioHora: ms(r[7]), nota: String(r[8] || '')
  })).filter(a => a.acto && a.correo);
}

function ms(v) { return v instanceof Date ? v.getTime() : 0; }
function fecha(t) { return t ? new Date(t) : ''; }

function convoca(acto, persona) {
  if (clave(acto.convoca) === 'todos') return true;
  const lista = acto.convoca.split(';').map(clave);
  return persona.instrumentos.some(i => lista.indexOf(clave(i)) !== -1);
}

function buscarActo(id) {
  const a = leerActos().find(x => x.id === String(id));
  return a || null;
}

// ---------- Pantalla de inicio ----------

function inicio(yo, sesionNueva) {
  const ahora = Date.now();
  const actos = leerActos();
  const asist = leerAsist();
  const m = margenes();
  const r = {
    correo: yo.correo, nombre: yo.nombre, admin: yo.admin, responsable: yo.responsable, musico: yo.musico,
    sesion: sesionNueva || undefined, ahora: ahora, margenes: m
  };
  if (yo.musico) {
    const persona = musicosMapa()[yo.correo];
    r.mis = actos.filter(a => !a.anulado && convoca(a, persona)).sort((a, b) => b.ini - a.ini).map(a => {
      const f = asist.find(x => x.acto === a.id && x.correo === yo.correo) || {};
      return { id: a.id, nombre: a.nombre, ini: a.ini, fin: a.fin, abierto: ventanaAbierta(a, ahora), celebrado: a.celebrado,
        musico: f.musico || 0, estado: estadoDe(!!f.musico, !!f.admin, f.decision || '') };
    });
  }
  if (yo.admin || yo.responsable) {
    r.actos = actos.filter(a => yo.admin || ventanaAbierta(a, ahora)).sort((a, b) => b.ini - a.ini)
      .map(a => ({ id: a.id, nombre: a.nombre, ini: a.ini, fin: a.fin, convoca: a.convoca, tipo: a.tipo, anulado: a.anulado, celebrado: a.celebrado, abierto: ventanaAbierta(a, ahora) }));
  }
  if (yo.admin) {
    const set = {};
    Object.values(musicosMapa()).forEach(p => p.instrumentos.forEach(i => { set[i] = true; }));
    r.instrumentos = Object.keys(set).sort(porClave);
    const celebrados = {};
    actos.forEach(a => { if (!a.anulado && a.ini <= ahora) celebrados[a.id] = true; });
    r.discrepancias = asist.filter(f => celebrados[f.acto] && estadoDe(!!f.musico, !!f.admin, f.decision) === 'corroborar').length;
  }
  return r;
}

// ---------- Marcas ----------

function marcarPropia(p, yo) {
  if (!yo.musico) return { error: 'Solo los músicos marcan su propia asistencia.' };
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  if (!convoca(acto, musicosMapa()[yo.correo])) return { error: 'No estás convocado a este acto.' };
  if (!ventanaAbierta(acto, Date.now())) return { error: 'Este acto no está abierto para marcar (fuera de plazo o anulado).' };
  const a = leerAsist().find(x => x.acto === acto.id && x.correo === yo.correo) || nuevaAsist(acto.id, yo.correo);
  if (!a.musico) {
    a.musico = Date.now();
    guardarAsist(a);
    historial(yo.correo, acto.id, yo.correo, 'marca músico', 'SI', '');
  }
  return { ok: true, estado: estadoDe(true, !!a.admin, a.decision), musico: a.musico };
}

function nuevaAsist(acto, correo) {
  return { fila: 0, acto: acto, correo: correo, musico: 0, admin: 0, adminQuien: '', decision: '', decidio: '', decidioHora: 0, nota: '' };
}

function guardarAsist(a) {
  const h = hoja('Asistencias');
  const v = [a.acto, a.correo, fecha(a.musico), fecha(a.admin), a.adminQuien, a.decision, a.decidio, fecha(a.decidioHora), a.nota];
  if (a.fila) h.getRange(a.fila, 1, 1, v.length).setValues([v]);
  else { h.appendRow(v); a.fila = h.getLastRow(); }
}

function historial(quien, acto, persona, campo, valor, nota) {
  hoja('Historial').appendRow([new Date(), quien, acto, persona, campo, valor, nota || '']);
}

function puedeMarcarLista(yo, acto) {
  if (yo.admin) return true; // el admin marca y corrige también a posteriori
  return yo.responsable && ventanaAbierta(acto, Date.now());
}

function listaActo(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  if (!puedeMarcarLista(yo, acto)) return { error: 'No tienes permiso para ver la lista de este acto.' };
  const asist = leerAsist().filter(x => x.acto === acto.id);
  const filas = Object.values(musicosMapa()).filter(m => convoca(acto, m)).sort((a, b) => porClave(a.nombre, b.nombre)).map(m => {
    const f = asist.find(x => x.correo === m.correo) || {};
    return { persona: m.correo, nombre: m.nombre, instrumentos: m.instrumentos.join(', '),
      musico: !!f.musico, admin: !!f.admin, decision: f.decision || '', estado: estadoDe(!!f.musico, !!f.admin, f.decision || '') };
  });
  return { acto: { id: acto.id, nombre: acto.nombre, ini: acto.ini, fin: acto.fin, anulado: acto.anulado }, filas: filas };
}

function marcarLista(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  if (!puedeMarcarLista(yo, acto)) return { error: 'No tienes permiso para marcar en este acto.' };
  const persona = musicosMapa()[limpiar(p.persona)];
  if (!persona || !convoca(acto, persona)) return { error: 'Esa persona no está convocada a este acto.' };
  const a = leerAsist().find(x => x.acto === acto.id && x.correo === persona.correo) || nuevaAsist(acto.id, persona.correo);
  const poner = !!p.valor;
  if (poner === !!a.admin) return { ok: true, estado: estadoDe(!!a.musico, !!a.admin, a.decision) };
  a.admin = poner ? Date.now() : 0;
  a.adminQuien = poner ? yo.correo : '';
  guardarAsist(a);
  historial(yo.correo, acto.id, persona.correo, 'marca admin', poner ? 'SI' : 'QUITADA', '');
  return { ok: true, estado: estadoDe(!!a.musico, !!a.admin, a.decision) };
}

// ---------- Actos y discrepancias (solo administradores) ----------

/** Valida los datos de un acto (alta o edición). */
function datosActo(p) {
  const nombre = String(p.nombre || '').trim().slice(0, 80);
  if (!nombre) return { error: 'Escribe el nombre del acto.' };
  const tz = Session.getScriptTimeZone();
  let ini, fin;
  try {
    ini = Utilities.parseDate(String(p.inicio), tz, "yyyy-MM-dd'T'HH:mm");
    fin = Utilities.parseDate(String(p.fin), tz, "yyyy-MM-dd'T'HH:mm");
  } catch (e) { return { error: 'Fecha u hora no válidas.' }; }
  if (fin <= ini) return { error: 'El fin debe ser posterior al inicio.' };
  const conocidos = {};
  Object.values(musicosMapa()).forEach(m => m.instrumentos.forEach(i => { conocidos[clave(i)] = i; }));
  let convocatoria = 'TODOS';
  if (Array.isArray(p.convoca) && p.convoca.length) {
    const lista = p.convoca.map(i => conocidos[clave(i)]);
    if (lista.some(i => !i)) return { error: 'Algún instrumento no existe.' };
    convocatoria = lista.join(';');
  }
  return { nombre: nombre, ini: ini, fin: fin, convoca: convocatoria, tipo: TIPOS.indexOf(p.tipo) === -1 ? '' : p.tipo };
}

/** Pestaña Actos, con la cabecera «Tipo» que no tienen las hojas creadas antes. */
function hojaActos() {
  const h = hoja('Actos');
  h.getRange(1, 8).setValue('Tipo');
  return h;
}

function crearActo(p, yo) {
  const d = datosActo(p);
  if (d.error) return d;
  const id = Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  hojaActos().appendRow([id, d.nombre, d.ini, d.fin, d.convoca, yo.correo, '', d.tipo]);
  historial(yo.correo, id, '', 'acto creado', d.nombre, d.convoca);
  return { ok: true, id: id };
}

/** Cambia los datos de un acto. Las marcas ya hechas se conservan. */
function editarActo(p, yo) {
  const h = hojaActos();
  const ids = h.getRange(1, 1, Math.max(h.getLastRow(), 1), 1).getValues();
  const fila = ids.findIndex((f, n) => n > 0 && String(f[0]) === String(p.acto)) + 1; // 0 si no está
  const acto = buscarActo(p.acto);
  if (!fila || !acto) return { error: 'Ese acto no existe.' };
  if (acto.celebrado) return { error: 'Un acto celebrado ya no se puede editar. Solo se puede corregir su lista.' };
  const d = datosActo(p);
  if (d.error) return d;
  h.getRange(fila, 2, 1, 4).setValues([[d.nombre, d.ini, d.fin, d.convoca]]);
  h.getRange(fila, 8).setValue(d.tipo);
  historial(yo.correo, String(p.acto), '', 'acto editado', d.nombre, d.convoca);
  return { ok: true };
}

/** Quita el acto de la aplicación. No se borran filas: queda marcado como BORRADO y sus marcas se conservan en la hoja. */
function borrarActo(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  if (acto.celebrado && acto.tipo !== 'Prueba') return { error: 'Un acto celebrado no se puede eliminar.' };
  ponerEstado(acto.id, 'BORRADO');
  historial(yo.correo, acto.id, '', 'acto', 'ELIMINADO', acto.nombre);
  return { ok: true };
}

/** La columna «Anulado» guarda el estado: vacío (programado), SI (anulado), CELEBRADO o BORRADO. */
function ponerEstado(id, valor) {
  const h = hoja('Actos');
  const ids = h.getRange(1, 1, h.getLastRow(), 1).getValues();
  const fila = ids.findIndex((f, n) => n > 0 && String(f[0]) === id) + 1;
  h.getRange(fila, 7).setValue(valor);
}

function estadoActo(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  const valores = { programado: '', celebrado: 'CELEBRADO', anulado: 'SI' };
  if (!valores.hasOwnProperty(p.estado)) return { error: 'Estado desconocido.' };
  if (p.estado === 'celebrado' && acto.ini > Date.now()) return { error: 'Todavía no ha empezado: no se puede marcar como celebrado.' };
  if (acto.celebrado) return { error: 'Un acto celebrado ya no cambia de estado.' };
  ponerEstado(acto.id, valores[p.estado]);
  historial(yo.correo, acto.id, '', 'acto', p.estado.toUpperCase(), acto.nombre);
  return { ok: true };
}

function anularActo(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  if (acto.celebrado) return { error: 'Un acto celebrado no se puede anular.' };
  const h = hoja('Actos');
  const filas = h.getRange(1, 1, Math.max(h.getLastRow(), 1), 1).getValues();
  for (let i = 1; i < filas.length; i++) {
    if (String(filas[i][0]) === String(p.acto)) {
      const poner = p.anulado === false ? '' : 'SI';
      h.getRange(i + 1, 7).setValue(poner);
      historial(yo.correo, String(p.acto), '', 'acto', poner ? 'ANULADO' : 'REACTIVADO', '');
      return { ok: true };
    }
  }
  return { error: 'Ese acto no existe.' };
}

function discrepancias() {
  const ahora = Date.now();
  const m = musicosMapa();
  const actos = leerActos().filter(a => !a.anulado && a.ini <= ahora);
  const asist = leerAsist();
  const salida = [];
  actos.sort((a, b) => b.ini - a.ini).forEach(a => {
    asist.filter(f => f.acto === a.id).forEach(f => {
      const est = estadoDe(!!f.musico, !!f.admin, f.decision);
      if (est !== 'corroborar') return;
      const per = m[f.correo];
      salida.push({ acto: a.id, actoNombre: a.nombre, ini: a.ini, persona: f.correo, nombre: per ? per.nombre : f.correo,
        musico: f.musico, admin: f.admin, adminQuien: f.adminQuien, nota: f.nota, cerrado: !ventanaAbierta(a, ahora) });
    });
  });
  salida.sort((a, b) => b.ini - a.ini || porClave(a.nombre, b.nombre));
  return { discrepancias: salida };
}

function resolver(p, yo) {
  const acto = buscarActo(p.acto);
  if (!acto) return { error: 'Ese acto no existe.' };
  const persona = musicosMapa()[limpiar(p.persona)];
  if (!persona || !convoca(acto, persona)) return { error: 'Esa persona no está convocada a este acto.' };
  const decision = String(p.decision || '');
  if (['SI', 'NO', ''].indexOf(decision) === -1) return { error: 'Decisión no válida.' };
  const a = leerAsist().find(x => x.acto === acto.id && x.correo === persona.correo) || nuevaAsist(acto.id, persona.correo);
  a.decision = decision;
  a.decidio = decision ? yo.correo : '';
  a.decidioHora = decision ? Date.now() : 0;
  a.nota = String(p.nota || '').trim().slice(0, 300);
  guardarAsist(a);
  historial(yo.correo, acto.id, persona.correo, 'decisión', decision || 'QUITADA', a.nota);
  return { ok: true, estado: estadoDe(!!a.musico, !!a.admin, a.decision) };
}

/** Detalle de cada acto marcado como celebrado (los demás no cuentan); la web calcula con él los totales y aplica los filtros. */
function resumen() {
  const ahora = Date.now();
  const personas = Object.values(musicosMapa()).sort((a, b) => porClave(a.nombre, b.nombre));
  const marcas = {};
  leerAsist().forEach(x => { const k = x.acto + '|' + x.correo; if (!marcas[k]) marcas[k] = x; });
  const letra = { asistio: 'A', corroborar: 'C', no: 'N' };
  const actos = leerActos();
  const sinCerrar = actos.filter(a => !a.anulado && !a.celebrado && a.fin < ahora).length;
  const detalle = actos.filter(a => a.celebrado).sort((a, b) => b.ini - a.ini).map(a => {
    const estados = {}; // posición en «personas» -> A, C o N (solo convocados)
    personas.forEach((per, i) => {
      if (!convoca(a, per)) return;
      const f = marcas[a.id + '|' + per.correo] || {};
      estados[i] = letra[estadoDe(!!f.musico, !!f.admin, f.decision || '')];
    });
    return { id: a.id, nombre: a.nombre, ini: a.ini, tipo: a.tipo, estados: estados };
  });
  // «filas» y «actos» los sigue usando la web anterior mientras no se publique la nueva
  const filas = personas.map((per, i) => {
    const suyos = detalle.map(a => a.estados[i]).filter(e => e);
    return { persona: per.correo, nombre: per.nombre, instrumentos: per.instrumentos.join(', '), convocados: suyos.length,
      asistidos: suyos.filter(e => e === 'A').length, porCorroborar: suyos.filter(e => e === 'C').length };
  });
  return { filas: filas, actos: detalle.length, detalle: detalle, sinCerrar: sinCerrar,
    personas: personas.map(p => ({ correo: p.correo, nombre: p.nombre, instrumentos: p.instrumentos })) };
}

/** Nombre legible de un correo (músico o administrador); si no se conoce, el propio correo. */
let _nombres = null;
function nombreDe(correo) {
  if (!_nombres) {
    _nombres = {};
    leerPartituras('Admins').forEach(f => { _nombres[limpiar(f[0])] = String(f[1] || '').trim(); });
    Object.values(musicosMapa()).forEach(m => { _nombres[m.correo] = m.nombre; });
  }
  const c = limpiar(correo);
  return c ? (_nombres[c] || c) : '';
}

/** Ficha de un músico: todos sus actos con el detalle de cada marca y decisión, y su historial de cambios. */
function ficha(p) {
  const per = musicosMapa()[limpiar(p.persona)];
  if (!per) return { error: 'Esa persona no existe.' };
  const ahora = Date.now();
  const actos = leerActos();
  const asist = leerAsist().filter(x => x.correo === per.correo);
  const filas = actos.filter(a => convoca(a, per)).sort((a, b) => b.ini - a.ini).map(a => {
    const f = asist.find(x => x.acto === a.id) || {};
    return { acto: a.id, nombre: a.nombre, ini: a.ini, fin: a.fin, anulado: a.anulado, celebrado: a.celebrado, futuro: a.ini > ahora,
      estado: estadoDe(!!f.musico, !!f.admin, f.decision || ''),
      musico: f.musico || 0, admin: f.admin || 0, adminQuien: nombreDe(f.adminQuien),
      decision: f.decision || '', decidio: nombreDe(f.decidio), decidioHora: f.decidioHora || 0, nota: f.nota || '' };
  });
  const cuentan = filas.filter(f => f.celebrado);
  const total = e => cuentan.filter(f => f.estado === e).length;
  const nombreActo = {}; leerActos(true).forEach(a => { nombreActo[a.id] = a.nombre; });
  const cambios = leerHoja('Historial').filter(r => limpiar(r[3]) === per.correo).map(r => ({
    fecha: ms(r[0]), quien: nombreDe(r[1]), acto: nombreActo[String(r[2])] || String(r[2]),
    campo: String(r[4]), valor: String(r[5]), nota: String(r[6] || '')
  })).sort((a, b) => b.fecha - a.fecha).slice(0, 200);
  return {
    persona: { correo: per.correo, nombre: per.nombre, instrumentos: per.instrumentos.join(', ') },
    totales: { convocados: cuentan.length, asistio: total('asistio'), corroborar: total('corroborar'), no: total('no') },
    filas: filas, cambios: cambios
  };
}

// ---------- Sesión propia (token firmado con HMAC) ----------

function secreto() {
  const pr = PropertiesService.getScriptProperties();
  let s = pr.getProperty('SESION_SECRETO');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); pr.setProperty('SESION_SECRETO', s); }
  return s;
}
function firmar(texto) { return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(texto, secreto())); }
function crearSesion(correo) {
  // Mismo formato que el servidor de partituras ({c, d, e}) para que las sesiones valgan en los dos
  const carga = Utilities.base64EncodeWebSafe(JSON.stringify({ c: correo, d: 0, e: Date.now() + SESION_HORAS * 3600000 }));
  return carga + '.' + firmar(carga);
}
/** Devuelve {c: correo, d: 1 si debe cambiar la contraseña} o null si la sesión no es válida o ha caducado. */
function datosSesion(s) {
  const partes = String(s || '').split('.');
  if (partes.length !== 2 || firmar(partes[0]) !== partes[1]) return null;
  try {
    const d = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(partes[0])).getDataAsString());
    return d.e > Date.now() ? { c: limpiar(d.c), d: d.d ? 1 : 0 } : null;
  } catch (err) { return null; }
}

function verificarCorreo(token) {
  if (!token) return '';
  const r = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) return '';
  const j = JSON.parse(r.getContentText());
  if (j.aud !== CLIENT_ID || String(j.email_verified) !== 'true' || Number(j.exp) * 1000 < Date.now()) return '';
  return limpiar(j.email);
}

// ---------- Usuario y contraseña (se comprueba contra la pestaña Accesos de Partituras; aquí solo se LEE) ----------
// Debe ser idéntico al servidor de partituras: mismo hash, mismo bloqueo.
const VUELTAS_HASH = 600;
const MAX_FALLOS = 5, BLOQUEO_SEG = 900;

function hashClave(pwd, sal) {
  let b = Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sal + '|' + pwd));
  const k = sal + pwd;
  for (let i = 0; i < VUELTAS_HASH; i++) b = Utilities.base64Encode(Utilities.computeHmacSha256Signature(b, k));
  return b;
}

function entrarConClave(usuario, pwd) {
  const generico = { error: 'Usuario o contraseña incorrectos.' };
  const u = clave(usuario);
  const cache = CacheService.getScriptCache();
  const kf = 'fallos:' + u;
  if (Number(cache.get(kf) || 0) >= MAX_FALLOS) return { error: 'Demasiados intentos. Espera 15 minutos o pide a un administrador que restablezca tu contraseña.' };
  const fila = leerPartituras('Accesos').filter(f => f[0] === u)[0];
  const ok = fila ? hashClave(String(pwd || ''), fila[2]) === fila[3] : (hashClave(String(pwd || ''), 'x'), false);
  if (!ok) {
    cache.put(kf, String(Number(cache.get(kf) || 0) + 1), BLOQUEO_SEG);
    Utilities.sleep(400);
    return generico;
  }
  cache.remove(kf);
  return { correo: limpiar(fila[1]), debe: clave(fila[4]) === 'si' };
}

// ---------- Hojas ----------

let _libroP = null;
function libroPartituras() { return _libroP || (_libroP = SpreadsheetApp.openById(PropertiesService.getScriptProperties().getProperty('PARTITURAS_ID'))); }

/** Filas (sin cabecera) de una pestaña de la hoja Partituras, todo como texto. Solo lectura. */
const _partituras = {}; // se lee una vez por petición: no se vuelve a leer mientras se tiene el cerrojo
function leerPartituras(nombre) {
  return _partituras[nombre] || (_partituras[nombre] = leerPestana(nombre));
}
function leerPestana(nombre) {
  const h = libroPartituras().getSheetByName(nombre);
  if (!h || h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, h.getLastColumn()).getValues()
    .filter(r => String(r[0]).trim() !== '').map(r => r.map(c => String(c)));
}

function hoja(nombre) {
  const libro = SpreadsheetApp.getActive();
  let h = libro.getSheetByName(nombre);
  if (!h) {
    h = libro.insertSheet(nombre);
    h.getRange(1, 1, 1, CAB[nombre].length).setValues([CAB[nombre]]).setFontWeight('bold');
    h.setFrozenRows(1);
  }
  return h;
}

/** Filas con valores originales (fechas como Date) de una pestaña propia. */
function leerHoja(nombre) {
  const h = hoja(nombre);
  if (h.getLastRow() < 2) return [];
  return h.getRange(2, 1, h.getLastRow() - 1, CAB[nombre].length).getValues().filter(r => String(r[0]).trim() !== '');
}

function limpiar(s) { return String(s || '').trim().toLowerCase(); }
function clave(s) { return String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase(); }
function porClave(a, b) { const x = clave(a), y = clave(b); return x < y ? -1 : x > y ? 1 : 0; }
function responder(obj) { return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON); }

// ---------- Puesta en marcha (se ejecutan a mano, una vez) ----------

/** 1) Pon PARTITURAS_ID en las propiedades del script. 2) Ejecuta esta función: crea las pestañas y el secreto de sesión. */
function inicializar() {
  if (!PropertiesService.getScriptProperties().getProperty('PARTITURAS_ID')) throw new Error('Falta la propiedad PARTITURAS_ID.');
  Object.keys(CAB).forEach(hoja);
  secreto();
  console.log('Listo. Musicos: ' + leerPartituras('Musicos').length + ' filas · Admins: ' + leerPartituras('Admins').length);
}

/** Ejecútala una vez para conceder los permisos. */
function autorizar() {
  SpreadsheetApp.getActive();
  libroPartituras();
  LockService.getScriptLock();
  CacheService.getScriptCache();
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=x', { muteHttpExceptions: true });
}
