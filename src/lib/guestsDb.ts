// Lectura y escritura de invitados y mesas en Postgres (tablas de db/005_invitados.sql).
// Lo que cambia varias filas va en una transacción: o se guarda todo o nada.

import { getDb } from "./db";
import {
  DEFAULT_SEATS,
  MAX_GUESTS,
  MAX_TABLES,
  clampSeats,
  normalizeHeader,
  withoutDuplicates,
  type Guest,
  type GuestInput,
  type GuestTable,
} from "./guests";

interface GuestRow {
  id: number;
  name: string;
  group_name: string;
  phone: string;
  email: string;
  menu: string;
  allergies: string;
  table_id: number | null;
}

const toGuest = (row: GuestRow): Guest => ({
  id: row.id,
  name: row.name,
  group: row.group_name,
  phone: row.phone,
  email: row.email,
  menu: row.menu,
  allergies: row.allergies,
  tableId: row.table_id,
});

export async function loadGuests(): Promise<Guest[]> {
  const sql = getDb();
  if (!sql) return [];
  const rows = await sql<GuestRow[]>`
    select id, name, group_name, phone, email, menu, allergies, table_id
    from guests order by lower(name), id
  `;
  return rows.map(toGuest);
}

export async function loadTables(): Promise<GuestTable[]> {
  const sql = getDb();
  if (!sql) return [];
  return sql<GuestTable[]>`select id, name, seats from guest_tables order by position, id`;
}

export class GuestLimitError extends Error {}

/**
 * Importa invitados de un Excel.
 * - "add": se suman a la lista; los que ya estaban (mismo nombre) no se repiten.
 * - "replace": la lista pasa a ser la del Excel (las mesas se quedan, vacías o con lo que diga el Excel).
 * Si el Excel trae columna «Mesa», se sienta a cada uno en la mesa con ese
 * nombre, y se crea la mesa si no existe.
 */
export async function importGuests(incoming: GuestInput[], mode: "add" | "replace"): Promise<{ added: number; duplicates: number; createdTables: number }> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");

  return sql.begin(async (tx) => {
    if (mode === "replace") await tx`delete from guests`;

    const existing = mode === "add" ? await tx<{ name: string }[]>`select name from guests` : [];
    const { fresh, duplicates } = withoutDuplicates(incoming, existing);
    if (existing.length + fresh.length > MAX_GUESTS) throw new GuestLimitError();

    // Mesas por nombre (sin tildes ni mayúsculas); las que falten se crean con sitio para todos sus invitados.
    const tables = await tx<{ id: number; name: string }[]>`select id, name from guest_tables`;
    const tableId = new Map(tables.map((t) => [normalizeHeader(t.name), t.id]));
    const wanted = new Map<string, { name: string; count: number }>();
    for (const guest of fresh) {
      const key = normalizeHeader(guest.table ?? "");
      if (!key || tableId.has(key)) continue;
      const entry = wanted.get(key) ?? { name: guest.table!, count: 0 };
      entry.count++;
      wanted.set(key, entry);
    }
    if (tables.length + wanted.size > MAX_TABLES) throw new GuestLimitError();
    let position = tables.length;
    for (const [key, { name, count }] of wanted) {
      const [row] = await tx<{ id: number }[]>`
        insert into guest_tables (name, seats, position)
        values (${name}, ${clampSeats(Math.max(DEFAULT_SEATS, count))}, ${position++})
        returning id
      `;
      tableId.set(key, row.id);
    }

    if (fresh.length > 0) {
      const rows = fresh.map((g) => ({
        name: g.name,
        group_name: g.group,
        phone: g.phone,
        email: g.email,
        menu: g.menu,
        allergies: g.allergies,
        table_id: tableId.get(normalizeHeader(g.table ?? "")) ?? null,
      }));
      // En bloques, para no pasar del límite de parámetros de Postgres (65535).
      for (let i = 0; i < rows.length; i += 500) {
        await tx`insert into guests ${tx(rows.slice(i, i + 500), "name", "group_name", "phone", "email", "menu", "allergies", "table_id")}`;
      }
    }

    return { added: fresh.length, duplicates, createdTables: wanted.size };
  });
}

export async function addGuest(guest: GuestInput): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from guests`;
  if (count >= MAX_GUESTS) throw new GuestLimitError();
  await sql`
    insert into guests (name, group_name, phone, email, menu, allergies)
    values (${guest.name}, ${guest.group}, ${guest.phone}, ${guest.email}, ${guest.menu}, ${guest.allergies})
  `;
}

/** Cambia los datos de un invitado. La mesa se cambia en /admin/mesas, no aquí. */
export async function updateGuest(id: number, guest: GuestInput): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  await sql`
    update guests set name = ${guest.name}, group_name = ${guest.group}, phone = ${guest.phone},
      email = ${guest.email}, menu = ${guest.menu}, allergies = ${guest.allergies}
    where id = ${id}
  `;
}

export async function deleteGuest(id: number): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  await sql`delete from guests where id = ${id}`;
}

export async function deleteAllGuests(): Promise<number> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  const result = await sql`delete from guests`;
  return result.count;
}

/** Lo que manda el editor de mesas: todas las mesas y en cuál está cada invitado. */
export interface SeatingPlan {
  /** Mesas en su orden. `key` es el id de una mesa que ya existe, o "new-…" para una nueva. */
  tables: Array<{ key: string; name: string; seats: number }>;
  /** id de invitado → key de su mesa, o null si no está sentado. */
  seats: Record<string, string | null>;
}

/**
 * Guarda el plano de mesas entero: crea las nuevas, cambia nombre, sitios y
 * orden de las que siguen, borra las que ya no están (sus invitados quedan
 * sin sentar) y coloca a cada invitado.
 */
export async function saveSeatingPlan(plan: SeatingPlan): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  if (plan.tables.length > MAX_TABLES) throw new GuestLimitError();

  await sql.begin(async (tx) => {
    const existing = new Set((await tx<{ id: number }[]>`select id from guest_tables`).map((t) => t.id));
    const idOf = new Map<string, number>();

    for (const [position, table] of plan.tables.entries()) {
      const id = Number(table.key);
      if (Number.isInteger(id) && existing.has(id)) {
        await tx`update guest_tables set name = ${table.name}, seats = ${table.seats}, position = ${position} where id = ${id}`;
        idOf.set(table.key, id);
      } else {
        const [row] = await tx<{ id: number }[]>`
          insert into guest_tables (name, seats, position) values (${table.name}, ${table.seats}, ${position}) returning id
        `;
        idOf.set(table.key, row.id);
      }
    }

    const kept = [...idOf.values()];
    // Al borrar una mesa, sus invitados quedan con table_id null (on delete set null).
    if (kept.length > 0) await tx`delete from guest_tables where id not in ${tx(kept)}`;
    else await tx`delete from guest_tables`;

    // Un update por mesa (y uno para los que quedan sin sentar), no uno por invitado.
    const byTable = new Map<number | null, number[]>();
    for (const [guestKey, tableKey] of Object.entries(plan.seats)) {
      const guestId = Number(guestKey);
      if (!Number.isInteger(guestId)) continue;
      const tableId = tableKey === null ? null : (idOf.get(tableKey) ?? null);
      byTable.set(tableId, [...(byTable.get(tableId) ?? []), guestId]);
    }
    for (const [tableId, guestIds] of byTable) {
      await tx`update guests set table_id = ${tableId} where id in ${tx(guestIds)}`;
    }
  });
}
