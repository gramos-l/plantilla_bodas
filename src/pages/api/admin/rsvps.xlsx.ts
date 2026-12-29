import type { APIRoute } from "astro";
import { getForm } from "../../../lib/rsvpForm";
import { cellValue, loadRsvps, rsvpColumns } from "../../../lib/rsvpData";
import { buildXlsx } from "../../../lib/xlsx";

export const prerender = false;

// Descarga las confirmaciones como Excel. Las columnas y sus títulos salen del
// formulario configurado en /admin/formulario (mismo criterio que la tabla).
export const GET: APIRoute = async ({ locals }) => {
  const form = await getForm(locals);
  const rows = await loadRsvps(form);
  const columns = rsvpColumns(form, rows);

  const date = (iso: string) =>
    new Date(iso).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" });

  const file = buildXlsx(
    "Confirmaciones",
    ["Fecha", ...columns.map((c) => c.title)],
    rows.map((row) => [date(row.created_at), ...columns.map((c) => cellValue(c, row))]),
  );

  const today = new Date().toISOString().slice(0, 10);
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="confirmaciones-${today}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
};
