// Iconos SVG en línea (trazo, 24x24). Se construyen con createElementNS: nada de innerHTML.
// Cada icono es una lista de formas: ["path", d] o ["circle", cx, cy, r].
const FORMAS = {
  sol: [["circle", 12, 12, 4], ["path", "M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"]],
  luna: [["path", "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"]],
  llave: [["circle", 7.5, 15.5, 5.5], ["path", "m21 2-9.6 9.6"], ["path", "m15.5 7.5 3 3L22 7l-3-3"]],
  salir: [["path", "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"], ["path", "m16 17 5-5-5-5"], ["path", "M21 12H9"]],
  carpeta: [["path", "M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"]],
  ojoOculto: [["path", "M9.9 4.2A9.1 9.1 0 0 1 12 4c7 0 10 8 10 8a13.2 13.2 0 0 1-1.7 2.7"], ["path", "M6.6 6.6C3.4 8.4 2 12 2 12s3 8 10 8a9.7 9.7 0 0 0 5.4-1.6"], ["path", "m2 2 20 20"], ["path", "M9.9 9.9a3 3 0 0 0 4.2 4.2"]],
  usuarios: [["path", "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"], ["circle", 9, 7, 4], ["path", "M22 21v-2a4 4 0 0 0-3-3.9"], ["path", "M16 3.1a4 4 0 0 1 0 7.8"]],
  subir: [["path", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"], ["path", "m17 8-5-5-5 5"], ["path", "M12 3v12"]],
  descargar: [["path", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"], ["path", "m7 10 5 5 5-5"], ["path", "M12 15V3"]],
  archivo: [["path", "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"], ["path", "M14 2v4a2 2 0 0 0 2 2h4"]],
  mas: [["path", "M12 5v14M5 12h14"]],
  lapiz: [["path", "M17 3a2.8 2.8 0 0 1 4 4L7.5 20.5 2 22l1.5-5.5z"]],
  enlace: [["path", "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"], ["path", "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"]],
  papelera: [["path", "M3 6h18"], ["path", "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"], ["path", "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"], ["path", "M10 11v6M14 11v6"]],
  izquierda: [["path", "m15 18-6-6 6-6"]],
  derecha: [["path", "m9 18 6-6-6-6"]]
};

const NS = "http://www.w3.org/2000/svg";

export function icono(nombre, clase) {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "2");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "icono" + (clase ? " " + clase : ""));
  (FORMAS[nombre] || []).forEach(([tipo, ...v]) => {
    const e = document.createElementNS(NS, tipo);
    if (tipo === "path") e.setAttribute("d", v[0]);
    else { e.setAttribute("cx", v[0]); e.setAttribute("cy", v[1]); e.setAttribute("r", v[2]); }
    svg.append(e);
  });
  return svg;
}
