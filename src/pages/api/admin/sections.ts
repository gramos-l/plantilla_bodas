import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { MEDIA_KEY, SLOTS, THEME_COLORS, normalizeMedia } from "../../../lib/sectionMedia";

export const prerender = false;

// Guarda /admin/secciones. normalizeMedia valida todo (rangos, colores,
// referencias de imagen), así que lo que se guarda siempre es válido.
export const POST: APIRoute = async ({ request, redirect }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/secciones");

  const form = await request.formData();

  if (form.get("reset") === "1") {
    await sql`delete from site_content where key = ${MEDIA_KEY}`;
    return redirect("/admin/secciones?saved=1");
  }

  const slots = Object.fromEntries(
    SLOTS.map((slot) => {
      const image = String(form.get(`image:${slot.id}`) ?? "");
      return [
        slot.id,
        {
          image: image === "none" ? null : image,
          opacity: form.get(`opacity:${slot.id}`),
          veil: form.get(`veil:${slot.id}`),
        },
      ];
    }),
  );

  // Un color igual al original no se guarda: así un cambio futuro del tema en
  // global.css sigue aplicándose.
  const colors: Record<string, string> = {};
  for (const [key, , original] of THEME_COLORS) {
    const value = String(form.get(`color:${key}`) ?? "").toLowerCase();
    if (value && value !== original) colors[key] = value;
  }

  const media = normalizeMedia({
    slots,
    saturation: form.get("saturation"),
    brightness: form.get("brightness"),
    colors,
  });

  await sql`
    insert into site_content (key, value, updated_at)
    values (${MEDIA_KEY}, ${JSON.stringify(media)}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
  `;

  return redirect("/admin/secciones?saved=1");
};
