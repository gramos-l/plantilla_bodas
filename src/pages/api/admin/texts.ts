import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { getSiteContent } from "../../../lib/content";
import { listTextFields, textKey } from "../../../lib/texts";

export const prerender = false;

// Guarda los textos de /admin/textos. Solo se aceptan rutas que existen en
// content.ts, así un formulario manipulado no puede meter claves arbitrarias.
// Un campo vacío o igual al texto por defecto borra el cambio guardado.
export const POST: APIRoute = async ({ request, redirect, locals }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/textos");

  const form = await request.formData();
  const upserts: Array<[string, string]> = [];
  const deletes: string[] = [];

  for (const field of listTextFields()) {
    const value = String(form.get(field.path) ?? "").trim();
    const key = textKey(field.path);
    if (value === "" || value === field.value.trim()) deletes.push(key);
    else upserts.push([key, value]);
  }
  // Los textos en inglés de cuando la web tenía dos idiomas ya no se usan.
  deletes.push(...Object.keys(await getSiteContent(locals)).filter((key) => key.startsWith("text:en:")));

  // Todo o nada: si falla un guardado, no queda la mitad de los textos cambiada.
  await sql.begin(async (tx) => {
    await tx`delete from site_content where key = any(${deletes})`;
    for (const [key, value] of upserts) {
      await tx`
        insert into site_content (key, value, updated_at)
        values (${key}, ${value}, now())
        on conflict (key) do update set value = excluded.value, updated_at = now()
      `;
    }
  });

  return redirect("/admin/textos?saved=1");
};
