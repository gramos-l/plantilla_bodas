// Invitados y mesas: tipos, columnas del Excel, lectura de las filas importadas
// y validación. Sin base de datos (eso está en guestsDb.ts), para poder
// probarlo con npm test.

export interface Guest {
  id: number;
  name: string;
  group: string;
  phone: string;
  email: string;
  menu: string;
  allergies: string;
  tableId: number | null;
}

/** Un invitado sin id: lo que llega de un Excel o del formulario de alta. */
export type GuestInput = Omit<Guest, "id" | "tableId"> & {
  /** Nombre de la mesa, solo al importar (columna «Mesa», opcional). */
  table?: string;
};

export interface GuestTable {
  id: number;
  name: string;
  seats: number;
}

export const MAX_GUESTS = 2000;
export const MAX_TABLES = 200;
export const MIN_SEATS = 1;
export const MAX_SEATS = 100;
export const DEFAULT_SEATS = 10;
/** Tope de tamaño del archivo subido (Vercel no admite peticiones de más de 4,5 MB). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_FIELD = 300;

export const MENU_OPTIONS = ["Adulto", "Infantil", "Vegetariano", "Vegano"];

type Field = keyof GuestInput;

/**
 * Columnas del modelo de Excel, en orden. `aliases` son otros títulos que se
 * aceptan al importar (sin tildes ni mayúsculas): así sirve también un Excel
 * que los novios ya tuvieran hecho.
 */
export const GUEST_COLUMNS: Array<{ field: Field; title: string; aliases: string[]; example: string }> = [
  { field: "name", title: "Nombre y apellidos", aliases: ["nombre completo", "nombre", "invitado", "invitada", "name"], example: "Ejemplo: María López García" },
  { field: "group", title: "Grupo", aliases: ["lado", "grupo lado", "relacion", "categoria", "familia", "group"], example: "Familia novia" },
  { field: "phone", title: "Teléfono", aliases: ["telefono", "movil", "tlf", "telf", "tel", "phone", "celular"], example: "600 123 456" },
  { field: "email", title: "Email", aliases: ["email", "e mail", "correo", "correo electronico", "mail"], example: "maria@ejemplo.com" },
  { field: "menu", title: "Menú", aliases: ["menu", "tipo de menu", "tipo menu"], example: "Adulto" },
  { field: "allergies", title: "Alergias y notas", aliases: ["alergias", "alergias notas", "alergias y notas", "intolerancias", "notas", "observaciones"], example: "Sin gluten" },
  { field: "table", title: "Mesa", aliases: ["mesa", "numero de mesa", "mesa asignada", "table"], example: "Mesa 1" },
];

/** Columna aparte de apellidos: si el Excel la tiene, se junta con el nombre. */
const SURNAME_ALIASES = ["apellidos", "apellido", "surname"];

/** La fila de ejemplo del modelo empieza así y no se importa. */
export const EXAMPLE_PREFIX = "Ejemplo:";

/** «Teléfono / Móvil» → «telefono movil»: sin tildes, mayúsculas ni signos. */
export const normalizeHeader = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Para comparar nombres de invitados o de mesas sin que importen tildes, mayúsculas o espacios. */
export const sameName = (a: string, b: string) => normalizeHeader(a) === normalizeHeader(b);

const clean = (value: unknown) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FIELD);

export interface ParsedGuests {
  guests: GuestInput[];
  /** Títulos de columnas del Excel que no se han reconocido (se ignoran). */
  ignoredColumns: string[];
  /** Filas con datos pero sin nombre: no se importan. */
  skippedRows: number[];
  /** Fila (desde 1) donde estaban los títulos. */
  headerRow: number;
}

export class GuestImportError extends Error {
  constructor(public code: "empty" | "no-name-column" | "too-many") {
    super(code);
  }
}

/**
 * Convierte las filas de una hoja en invitados. La primera fila con algo
 * escrito son los títulos; se reconocen por nombre, en cualquier orden.
 */
export function parseGuestRows(rows: string[][]): ParsedGuests {
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() !== ""));
  if (headerIndex < 0) throw new GuestImportError("empty");
  const header = rows[headerIndex];

  const columnOf = new Map<Field, number>();
  let surnameColumn = -1;
  const ignoredColumns: string[] = [];

  header.forEach((title, index) => {
    const key = normalizeHeader(title);
    if (!key) return;
    const column = GUEST_COLUMNS.find((c) => normalizeHeader(c.title) === key || c.aliases.includes(key));
    if (column && !columnOf.has(column.field)) columnOf.set(column.field, index);
    else if (SURNAME_ALIASES.includes(key) && surnameColumn < 0) surnameColumn = index;
    else ignoredColumns.push(title.trim());
  });

  if (!columnOf.has("name")) throw new GuestImportError("no-name-column");

  const guests: GuestInput[] = [];
  const skippedRows: number[] = [];
  const get = (row: string[], field: Field) => clean(columnOf.has(field) ? row[columnOf.get(field)!] : "");

  rows.slice(headerIndex + 1).forEach((row, i) => {
    if (!row.some((cell) => cell.trim() !== "")) return;
    let name = get(row, "name");
    if (surnameColumn >= 0) name = clean(`${name} ${row[surnameColumn] ?? ""}`);
    if (name.startsWith(EXAMPLE_PREFIX)) return;
    if (!name) {
      skippedRows.push(headerIndex + 2 + i);
      return;
    }
    guests.push({
      name,
      group: get(row, "group"),
      phone: get(row, "phone"),
      email: get(row, "email"),
      menu: get(row, "menu"),
      allergies: get(row, "allergies"),
      table: get(row, "table"),
    });
  });

  if (guests.length > MAX_GUESTS) throw new GuestImportError("too-many");
  return { guests, ignoredColumns, skippedRows, headerRow: headerIndex + 1 };
}

/** Valida un invitado que llega del navegador. Devuelve null si no tiene nombre. */
export function normalizeGuestInput(raw: unknown): GuestInput | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const name = clean(value.name);
  if (!name) return null;
  return {
    name,
    group: clean(value.group),
    phone: clean(value.phone),
    email: clean(value.email),
    menu: clean(value.menu),
    allergies: clean(value.allergies),
    table: clean(value.table),
  };
}

/** Número de sitios válido: entero entre MIN_SEATS y MAX_SEATS. */
export function clampSeats(value: unknown): number {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_SEATS;
  return Math.min(MAX_SEATS, Math.max(MIN_SEATS, n));
}

/** Al añadir desde un Excel: quita los que ya están en la lista (mismo nombre) y los repetidos dentro del propio Excel. */
export function withoutDuplicates(incoming: GuestInput[], existing: Array<{ name: string }>): { fresh: GuestInput[]; duplicates: number } {
  const seen = new Set(existing.map((g) => normalizeHeader(g.name)));
  const fresh: GuestInput[] = [];
  for (const guest of incoming) {
    const key = normalizeHeader(guest.name);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(guest);
  }
  return { fresh, duplicates: incoming.length - fresh.length };
}

export interface TableOccupancy {
  table: GuestTable;
  guests: Guest[];
  free: number;
  over: boolean;
}

/** Quién está en cada mesa, cuántos sitios quedan y si se ha pasado. */
export function occupancy(tables: GuestTable[], guests: Guest[]): { tables: TableOccupancy[]; unseated: Guest[] } {
  const byTable = new Map<number, Guest[]>(tables.map((t) => [t.id, []]));
  const unseated: Guest[] = [];
  for (const guest of guests) {
    const list = guest.tableId === null ? undefined : byTable.get(guest.tableId);
    if (list) list.push(guest);
    else unseated.push(guest);
  }
  return {
    tables: tables.map((table) => {
      const seated = byTable.get(table.id)!;
      return { table, guests: seated, free: table.seats - seated.length, over: seated.length > table.seats };
    }),
    unseated,
  };
}

/** Modelo de Excel para descargar: los títulos que entiende la importación y una fila de ejemplo que no se importa. */
export function templateSheet(): { header: string[]; rows: string[][] } {
  return { header: GUEST_COLUMNS.map((c) => c.title), rows: [GUEST_COLUMNS.map((c) => c.example)] };
}

/** La lista actual con las mismas columnas que el modelo: se puede editar y volver a subir. */
export function guestSheet(guests: Guest[], tables: GuestTable[]): { header: string[]; rows: string[][] } {
  const tableName = new Map(tables.map((t) => [t.id, t.name]));
  return {
    header: GUEST_COLUMNS.map((c) => c.title),
    rows: guests.map((g) =>
      GUEST_COLUMNS.map((c) => (c.field === "table" ? (g.tableId === null ? "" : (tableName.get(g.tableId) ?? "")) : String(g[c.field] ?? ""))),
    ),
  };
}

/** Índice de la columna «Menú», para ponerle el desplegable en el Excel. */
export const MENU_COLUMN = GUEST_COLUMNS.findIndex((c) => c.field === "menu");
