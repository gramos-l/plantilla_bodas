import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";

export const prerender = false;

const CONFIRM_WORD = "BORRAR";

// Borra todas las confirmaciones (el Excel se genera de la tabla, así que
// también queda vacío). La página pide dos confirmaciones y escribir BORRAR;
// aquí se vuelve a comprobar la palabra y que no hayan llegado respuestas
// nuevas desde que se abrió la página (expected = las que se veían).
export const POST: APIRoute = async ({ request, redirect }) => {
  const sql = getDb();
  if (!sql) return redirect("/admin/rsvps");
  const form = await request.formData();

  if (String(form.get("confirm") ?? "").trim() !== CONFIRM_WORD) {
    return redirect("/admin/rsvps?error=confirm");
  }

  const expected = Number(form.get("expected"));
  const [{ n }] = (await sql`select count(*)::int as n from rsvps`) as Array<{ n: number }>;
  if (!Number.isInteger(expected) || expected !== n) {
    return redirect("/admin/rsvps?error=changed");
  }

  await sql`delete from rsvps`;
  return redirect(`/admin/rsvps?cleared=${n}`);
};
