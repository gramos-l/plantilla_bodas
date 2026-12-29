import type { APIRoute } from "astro";
import { MENU_COLUMN, MENU_OPTIONS, guestSheet, templateSheet } from "../../../lib/guests";
import { loadGuests, loadTables } from "../../../lib/guestsDb";
import { buildXlsx } from "../../../lib/xlsx";

export const prerender = false;

// ?modelo=1 → el modelo vacío para rellenar (con una fila de ejemplo que no se importa).
// Sin parámetro → la lista actual, con las mismas columnas: se puede editar y volver a subir.
export const GET: APIRoute = async ({ url }) => {
  const isTemplate = url.searchParams.get("modelo") === "1";
  const sheet = isTemplate ? templateSheet() : guestSheet(await loadGuests(), await loadTables());
  const file = buildXlsx("Invitados", sheet.header, sheet.rows, { lists: [{ column: MENU_COLUMN, values: MENU_OPTIONS }] });

  const name = isTemplate ? "modelo-invitados.xlsx" : `invitados-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
};
