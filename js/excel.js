// Genera un .xlsx de una hoja sin librerías: unos pocos XML dentro de un ZIP sin compresión.
// Los textos van como texto («inlineStr»), así que Excel nunca los ejecuta como fórmulas.

const TABLA_CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = b => { let c = 0xffffffff; for (const x of b) c = TABLA_CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(ficheros) {
  const cod = new TextEncoder(), partes = [], indice = [];
  let pos = 0;
  const bloque = (campos, ...resto) => {
    const b = new DataView(new ArrayBuffer(campos.reduce((n, [t]) => n + t, 0)));
    let i = 0;
    campos.forEach(([t, v]) => { b[t === 2 ? "setUint16" : "setUint32"](i, v, true); i += t; });
    return [new Uint8Array(b.buffer), ...resto];
  };
  const largo = l => l.reduce((n, x) => n + x.length, 0);
  ficheros.forEach(([nombre, texto]) => {
    const n = cod.encode(nombre), d = cod.encode(texto);
    const comun = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crc32(d)], [4, d.length], [4, d.length], [2, n.length], [2, 0]];
    const local = bloque([[4, 0x04034b50], ...comun], n, d);
    indice.push(...bloque([[4, 0x02014b50], [2, 20], ...comun, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]], n));
    partes.push(...local);
    pos += largo(local);
  });
  const fin = bloque([[4, 0x06054b50], [2, 0], [2, 0], [2, ficheros.length], [2, ficheros.length], [4, largo(indice)], [4, pos], [2, 0]]);
  return [...partes, ...indice, ...fin];
}

const xml = t => String(t).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const columna = i => (i >= 26 ? columna(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + i % 26);

/** filas[0] es la cabecera. Los números van como números; null o "" dejan la celda vacía. */
export function crearExcel(filas, { columnasFijas = 1 } = {}) {
  const anchos = filas[0].map((_, i) => Math.min(40, Math.max(6, ...filas.map(f => String(f[i] ?? "").length + 2))));
  const celda = (v, ref, estilo) => v === null || v === undefined || v === "" ? ""
    : typeof v === "number" ? `<c r="${ref}" s="${estilo}"><v>${v}</v></c>`
    : `<c r="${ref}" s="${estilo}" t="inlineStr"><is><t>${xml(v)}</t></is></c>`;
  const hoja = '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + `<sheetViews><sheetView workbookViewId="0"><pane xSplit="${columnasFijas}" ySplit="1" topLeftCell="${columna(columnasFijas)}2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews>`
    + "<cols>" + anchos.map((a, i) => `<col min="${i + 1}" max="${i + 1}" width="${a}" customWidth="1"/>`).join("") + "</cols><sheetData>"
    + filas.map((f, n) => `<row r="${n + 1}">` + f.map((v, i) => celda(v, columna(i) + (n + 1), n ? 0 : 1)).join("") + "</row>").join("")
    + "</sheetData></worksheet>";

  const doc = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const rels = lista => '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
    + lista.map(([tipo, destino], i) => `<Relationship Id="rId${i + 1}" Type="${doc}/${tipo}" Target="${destino}"/>`).join("") + "</Relationships>";
  const tipo = (parte, t) => `<Override PartName="${parte}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.${t}+xml"/>`;

  return new Blob(zip([
    ["[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
      + tipo("/xl/workbook.xml", "sheet.main") + tipo("/xl/worksheets/sheet1.xml", "worksheet") + tipo("/xl/styles.xml", "styles") + "</Types>"],
    ["_rels/.rels", rels([["officeDocument", "xl/workbook.xml"]])],
    ["xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${doc}"><sheets><sheet name="Asistencia" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", rels([["worksheet", "worksheets/sheet1.xml"], ["styles", "styles.xml"]])],
    ["xl/styles.xml", '<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs>'
      + '<cellXfs count="2"><xf xfId="0"/><xf xfId="0" fontId="1" applyFont="1"/></cellXfs></styleSheet>'],
    ["xl/worksheets/sheet1.xml", hoja]
  ]), { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
