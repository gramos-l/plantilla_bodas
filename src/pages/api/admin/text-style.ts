import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { getLayout } from "../../../lib/pageLayout";
import { TEXT_STYLE_KEY, textStylesFromForm } from "../../../lib/textStyle";

export const prerender = false;

// Guarda /admin/titulos. Solo se leen las secciones que existen ahora en
// Estructura (así una sección borrada no deja ajustes huérfanos) y
// textStylesFromForm valida colores e ids antes de guardar.
export const POST: APIRoute = async ({ request, redirect, locals }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/titulos");
  const form = await request.formData();

  if (form.get("reset") === "1") {
    await sql`delete from site_content where key = ${TEXT_STYLE_KEY}`;
    return redirect("/admin/titulos?saved=1");
  }

  const ids = (await getLayout(locals)).map((item) => item.id);
  const styles = textStylesFromForm(form, ids);

  await sql`
    insert into site_content (key, value, updated_at)
    values (${TEXT_STYLE_KEY}, ${JSON.stringify(styles)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;
  return redirect("/admin/titulos?saved=1");
};
