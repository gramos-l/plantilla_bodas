// Lectura de las confirmaciones para el panel y la exportación a Excel.

import { getDb } from "./db";
import { SLOT_COUNT, decodeMessage, displayAnswer, slotColumn, type FormField } from "./rsvpForm";

export interface RsvpRow {
  id: string;
  created_at: string;
  lang: string;
  name: string;
  attending: string;
  message: string | null;
  /** Respuesta de cada hueco (1–15), o null. */
  slots: Record<number, string | null>;
}

export interface RsvpColumn {
  slot: number;
  title: string;
  field?: FormField;
}

/** Todas las confirmaciones, de la más reciente a la más antigua. */
export async function loadRsvps(form: FormField[]): Promise<RsvpRow[]> {
  const sql = getDb();
  if (!sql) return [];
  const rows = (await sql`select * from rsvps order by created_at desc`) as Array<Record<string, unknown>>;
  return rows.map((row) => rowFromDb(row, form));
}

const text = (value: unknown) => (typeof value === "string" && value !== "" ? value : null);

/**
 * Convierte una fila de la tabla en respuestas por hueco, sirva o no la
 * migración 004. Por orden de preferencia:
 *   1. columnas field_01…field_15;
 *   2. name y attending para los huecos 1 y 2;
 *   3. respuestas guardadas en message por el plan B (ver decodeMessage);
 *   4. filas antiguas: allergies → hueco 3 y message libre → hueco 5.
 * Un hueco ya relleno nunca se sobrescribe con una fuente posterior.
 */
export function rowFromDb(row: Record<string, unknown>, form: FormField[]): RsvpRow {
  const slots: Record<number, string | null> = {};
  for (let slot = 1; slot <= SLOT_COUNT; slot++) slots[slot] = text(row[slotColumn(slot)]);
  const fill = (slot: number, value: string | null | undefined) => {
    if (!slots[slot] && value) slots[slot] = value;
  };

  fill(1, text(row.name));
  fill(2, text(row.attending));

  const message = text(row.message);
  const decoded = decodeMessage(message, form);
  if (decoded) {
    for (const [slot, value] of Object.entries(decoded)) fill(Number(slot), value);
  } else {
    fill(5, message);
  }
  fill(3, text(row.allergies));

  const created = row.created_at;
  return {
    id: String(row.id),
    // El driver de Postgres devuelve Date; se guarda como ISO para que sea estable.
    created_at: created instanceof Date ? created.toISOString() : String(created),
    lang: String(row.lang),
    name: String(row.name ?? ""),
    attending: String(row.attending ?? ""),
    message,
    slots,
  };
}

/**
 * Columnas a mostrar: primero las preguntas del formulario actual (en su orden
 * y con su título de Excel) y después los huecos que ya no están en el
 * formulario pero tienen respuestas guardadas, para no esconder datos.
 */
export function rsvpColumns(form: FormField[], rows: RsvpRow[]): RsvpColumn[] {
  const columns: RsvpColumn[] = form.map((field) => ({ slot: field.slot, title: field.excelTitle, field }));
  for (let slot = 1; slot <= SLOT_COUNT; slot++) {
    if (columns.some((c) => c.slot === slot)) continue;
    if (rows.some((row) => row.slots[slot])) columns.push({ slot, title: `Campo ${slot} (ya no está en el formulario)` });
  }
  return columns;
}

export const cellValue = (column: RsvpColumn, row: RsvpRow) => displayAnswer(column.field, row.slots[column.slot]);

/** Cuántas respuestas tiene cada hueco: el editor avisa antes de reutilizar uno con datos. */
export function answersPerSlot(rows: RsvpRow[]): Record<number, number> {
  const counts: Record<number, number> = {};
  for (let slot = 1; slot <= SLOT_COUNT; slot++) counts[slot] = rows.filter((row) => row.slots[slot]).length;
  return counts;
}
