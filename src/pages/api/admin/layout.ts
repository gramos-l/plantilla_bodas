import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { LAYOUT_KEY, normalizeLayout } from "../../../lib/pageLayout";

export const prerender = false;

// Guarda /admin/estructura. normalizeLayout descarta lo inválido, mantiene
// Inicio la primera y no deja que se pierda ninguna sección fija.
export const POST: APIRoute = async ({ request, redirect }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/estructura");
  const form = await request.formData();

  if (form.get("reset") === "1") {
    await sql`delete from site_content where key = ${LAYOUT_KEY}`;
    return redirect("/admin/estructura?saved=1");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("layout") ?? ""));
  } catch {
    return redirect("/admin/estructura?error=invalid");
  }

  await sql`
    insert into site_content (key, value, updated_at)
    values (${LAYOUT_KEY}, ${JSON.stringify(normalizeLayout(raw))}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
  return redirect("/admin/estructura?saved=1");
};
