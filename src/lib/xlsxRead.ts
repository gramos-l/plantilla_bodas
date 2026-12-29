// Lector mínimo de hojas de cálculo sin dependencias: .xlsx y .csv.
//
// Es la pieza inversa de xlsx.ts. Un .xlsx es un ZIP con XML dentro; aquí se
// abre el ZIP (deflate con node:zlib), se busca la primera hoja y se leen sus
// celdas como texto. No interpreta fórmulas ni formatos: se queda con el valor
// guardado de cada celda, que es lo que hace falta para importar una lista.

import { inflateRawSync } from "node:zlib";

export class SpreadsheetError extends Error {}

// ---------- ZIP ----------

/** Archivos de un ZIP por nombre, sin descomprimir todavía. */
export function zipEntries(bytes: Uint8Array): Map<string, () => Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();

  // El índice del ZIP (directorio central) se encuentra desde el final: la
  // firma 0x06054b50 está en los últimos 22 bytes, más un posible comentario.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new SpreadsheetError("not-zip");

  const count = view.getUint16(end + 10, true);
  let pos = view.getUint32(end + 16, true);
  const entries = new Map<string, () => Uint8Array>();

  for (let n = 0; n < count; n++) {
    if (pos + 46 > bytes.length || view.getUint32(pos, true) !== 0x02014b50) throw new SpreadsheetError("bad-zip");
    const method = view.getUint16(pos + 10, true);
    const compressedSize = view.getUint32(pos + 20, true);
    const nameLength = view.getUint16(pos + 28, true);
    const extraLength = view.getUint16(pos + 30, true);
    const commentLength = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    const name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLength));

    entries.set(name, () => {
      // La cabecera local repite nombre y extra, con longitudes propias.
      const localName = view.getUint16(localOffset + 26, true);
      const localExtra = view.getUint16(localOffset + 28, true);
      const start = localOffset + 30 + localName + localExtra;
      const data = bytes.subarray(start, start + compressedSize);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new SpreadsheetError("bad-zip");
    });

    pos += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

// ---------- XML ----------

const decodeXml = (text: string) =>
  text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, code: string) => {
    const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    if (code[0] !== "#") return named[code.toLowerCase()];
    const point = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return String.fromCodePoint(point);
  });

const attr = (attrs: string, name: string) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

/** Texto de un <si> o <is>: puede venir partido en varios <t> (texto con formato). Se ignora la guía fonética <rPh>. */
const richText = (xml: string) =>
  [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => decodeXml(m[1])).join("");

/** «C12» → índice de columna 2 (A = 0). */
function columnIndex(ref: string): number {
  let index = 0;
  for (const char of ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? "") index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

/** Filas de la primera hoja de un .xlsx, como texto. Las celdas vacías son "". */
export function readXlsx(bytes: Uint8Array): string[][] {
  const entries = zipEntries(bytes);
  const read = (name: string) => {
    const entry = entries.get(name);
    return entry ? new TextDecoder().decode(entry()) : null;
  };

  // Primera hoja según el libro (el orden de las pestañas), y su archivo según las relaciones.
  let sheetPath = "xl/worksheets/sheet1.xml";
  const workbook = read("xl/workbook.xml");
  const rels = read("xl/_rels/workbook.xml.rels");
  const firstSheet = workbook?.match(/<sheet\b([^>]*)\/?>/)?.[1];
  const relId = firstSheet && (attr(firstSheet, "r:id") ?? attr(firstSheet, "[a-z]+:id"));
  if (relId && rels) {
    for (const rel of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
      if (attr(rel[1], "Id") !== relId) continue;
      const target = attr(rel[1], "Target") ?? "";
      sheetPath = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    }
  }

  const sheet = read(sheetPath);
  if (sheet === null) throw new SpreadsheetError("no-sheet");

  const shared = [...(read("xl/sharedStrings.xml") ?? "").matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => richText(m[1]));

  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const rowNumber = Number(attr(row[1], "r")) || rows.length + 1;
    const cells: string[] = [];
    let next = 0;
    for (const c of (row[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = attr(c[1], "r");
      const col = ref ? columnIndex(ref) : next;
      next = col + 1;
      const type = attr(c[1], "t");
      const inner = c[2] ?? "";
      const raw = inner.match(/<v\b[^>]*>([\s\S]*?)<\/v>/)?.[1];
      let value = "";
      if (type === "s") value = shared[Number(raw)] ?? "";
      else if (type === "inlineStr") value = richText(inner);
      else if (type === "b") value = raw === "1" ? "VERDADERO" : "FALSO";
      else if (type === "e") value = "";
      else value = raw === undefined ? "" : decodeXml(raw);
      cells[col] = value.trim();
    }
    // Las filas pueden saltar números (filas vacías no se guardan): se respetan los huecos.
    while (rows.length < rowNumber - 1) rows.push([]);
    rows[rowNumber - 1] = Array.from(cells, (v) => v ?? "");
  }
  return rows;
}

// ---------- CSV ----------

/**
 * Texto de un CSV. Excel en Windows lo guarda en Windows-1252, no en UTF-8:
 * si los bytes no son UTF-8 válido se leen así, para no romper las tildes.
 */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\uFEFF/, "");
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

/** Filas de un CSV. Separador ; , o tabulador, el que más aparezca en la primera línea. Admite comillas. */
export function readCsv(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
  const separator = [";", ",", "\t"].reduce((best, s) => (firstLine.split(s).length > firstLine.split(best).length ? s : best), ";");

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === separator) {
      row.push(field.trim());
      field = "";
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && text[i + 1] === "\n") i++;
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = "";
    } else field += char;
  }
  if (field !== "" || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }
  return rows;
}

// ---------- Entrada única ----------

/**
 * Filas de un archivo subido, según su extensión (o su contenido, si es un ZIP).
 * Lanza SpreadsheetError con un código: "xls" (formato antiguo), "not-zip",
 * "bad-zip", "no-sheet".
 */
export function readSpreadsheet(fileName: string, bytes: Uint8Array): string[][] {
  const extension = fileName.toLowerCase().split(".").pop() ?? "";
  if (extension === "xls") throw new SpreadsheetError("xls");
  const isZip = bytes.length > 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
  if (extension === "xlsx" || isZip) return readXlsx(bytes);
  return readCsv(decodeText(bytes));
}
