import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { MAX_GUESTS, normalizeGuestInput, type GuestInput } from "../../../lib/guests";
import { GuestLimitError, addGuest, deleteAllGuests, deleteGuest, importGuests, loadGuests, loadTables, updateGuest } from "../../../lib/guestsDb";

export const prerender = false;

// Cambios en la lista de invitados desde /admin/invitados. Recibe JSON
// { action, ... } y devuelve la lista actualizada. Solo acepta JSON: así un
// formulario de otra web no puede lanzar acciones con la sesión de los novios.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const POST: APIRoute = async ({ request }) => {
  if (!getDb()) return json({ error: "Base de datos no configurada: no se puede guardar." }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Petición no válida." }, 415);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  const id = Number(body?.id);
  let message = "Guardado.";

  try {
    if (action === "import") {
      const mode = body?.mode === "replace" ? "replace" : "add";
      const list = Array.isArray(body?.guests) ? body.guests : [];
      if (list.length > MAX_GUESTS) return json({ error: `Como mucho ${MAX_GUESTS} invitados.` }, 400);
      const guests = list.map(normalizeGuestInput).filter((g): g is GuestInput => g !== null);
      const result = await importGuests(guests, mode);
      message = `Importados: ${plural(result.added, "invitado", "invitados")}.`;
      if (result.duplicates > 0) message += ` ${plural(result.duplicates, "ya estaba", "ya estaban")} en la lista y no se ${result.duplicates === 1 ? "ha" : "han"} repetido.`;
      if (result.createdTables > 0) message += ` ${plural(result.createdTables, "mesa nueva", "mesas nuevas")} según la columna «Mesa».`;
    } else if (action === "add" || action === "update") {
      const guest = normalizeGuestInput(body?.guest);
      if (!guest) return json({ error: "El nombre no puede estar vacío." }, 400);
      if (action === "add") await addGuest(guest);
      else if (Number.isInteger(id)) await updateGuest(id, guest);
      else return json({ error: "Petición no válida." }, 400);
    } else if (action === "delete" && Number.isInteger(id)) {
      await deleteGuest(id);
      message = "Borrado.";
    } else if (action === "delete-all" && body?.confirm === "BORRAR") {
      message = `Borrados: ${plural(await deleteAllGuests(), "invitado", "invitados")}.`;
    } else {
      return json({ error: "Petición no válida." }, 400);
    }
  } catch (error) {
    if (error instanceof GuestLimitError) return json({ error: `Se pasaría del máximo (${MAX_GUESTS} invitados o 200 mesas).` }, 400);
    console.error("guests", error);
    return json({ error: "No se ha podido guardar. Probad de nuevo." }, 500);
  }

  return json({ message, guests: await loadGuests(), tables: await loadTables() });
};
