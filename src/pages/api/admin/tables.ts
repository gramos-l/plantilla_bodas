import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { MAX_TABLES, clampSeats } from "../../../lib/guests";
import { GuestLimitError, loadGuests, loadTables, saveSeatingPlan, type SeatingPlan } from "../../../lib/guestsDb";

export const prerender = false;

// Guarda /admin/mesas: todas las mesas (nombre, sitios, orden) y en cuál está
// cada invitado. Solo JSON, por el mismo motivo que /api/admin/guests.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!getDb()) return json({ error: "Base de datos no configurada: no se puede guardar." }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Petición no válida." }, 415);

  const body = (await request.json().catch(() => null)) as Partial<SeatingPlan> | null;
  if (!body || !Array.isArray(body.tables) || typeof body.seats !== "object" || body.seats === null) {
    return json({ error: "Petición no válida." }, 400);
  }
  if (body.tables.length > MAX_TABLES) return json({ error: `Como mucho ${MAX_TABLES} mesas.` }, 400);

  // Validación: claves únicas, nombre no vacío (si no, «Mesa N») y sitios dentro de los límites.
  const keys = new Set<string>();
  const tables = body.tables.flatMap((raw, index) => {
    const key = String(raw?.key ?? "");
    if (!key || keys.has(key)) return [];
    keys.add(key);
    const name = String(raw?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || `Mesa ${index + 1}`;
    return [{ key, name, seats: clampSeats(raw?.seats) }];
  });
  const seats: SeatingPlan["seats"] = {};
  for (const [guestId, tableKey] of Object.entries(body.seats)) {
    seats[guestId] = typeof tableKey === "string" && keys.has(tableKey) ? tableKey : null;
  }

  try {
    await saveSeatingPlan({ tables, seats });
  } catch (error) {
    if (error instanceof GuestLimitError) return json({ error: `Como mucho ${MAX_TABLES} mesas.` }, 400);
    console.error("tables", error);
    return json({ error: "No se ha podido guardar. Probad de nuevo." }, 500);
  }
  // Devuelve el estado guardado: las mesas nuevas ya tienen su id definitivo.
  return json({ message: "Guardado.", tables: await loadTables(), guests: await loadGuests() });
};
