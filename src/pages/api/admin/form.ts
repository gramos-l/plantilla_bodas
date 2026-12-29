import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { FORM_KEY, normalizeForm } from "../../../lib/rsvpForm";

export const prerender = false;

// Guarda /admin/formulario. normalizeForm descarta lo inválido y garantiza que
// nombre y asistencia siguen ahí, así que el formulario público nunca se rompe.
export const POST: APIRoute = async ({ request, redirect }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/formulario");
  const form = await request.formData();

  if (form.get("reset") === "1") {
    await sql`delete from site_content where key = ${FORM_KEY}`;
    return redirect("/admin/formulario?saved=1");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("config") ?? ""));
  } catch {
    return redirect("/admin/formulario?error=invalid");
  }

  await sql`
    insert into site_content (key, value, updated_at)
    values (${FORM_KEY}, ${JSON.stringify(normalizeForm(raw))}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
  return redirect("/admin/formulario?saved=1");
};
