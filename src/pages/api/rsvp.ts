import type { APIRoute } from "astro";
import { getDb } from "../../lib/db";
import { ATTENDING_SLOT, NAME_SLOT, encodeFallback, getForm, validateAnswers } from "../../lib/rsvpForm";

export const prerender = false;

export const POST: APIRoute = async ({ request, locals }) => {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }

  // Se valida contra el formulario configurado ahora mismo en el panel.
  const form = await getForm(locals);
  const result = validateAnswers(form, body.answers);
  if (!result.ok) return json({ error: result.error }, 400);
  const answers = result.answers;

  const name = answers[NAME_SLOT];
  const attending = answers[ATTENDING_SLOT];
  if (!name || (attending !== "yes" && attending !== "no")) return json({ error: "missing_fields" }, 400);

  const sql = getDb();
  if (!sql) return json({ error: "storage_not_configured" }, 503);

  // La columna lang es obligatoria; desde que la web es solo en español, siempre «es».
  const lang = "es";
  const f = (slot: number) => answers[slot] ?? null;

  try {
    // name y attending se rellenan también: la tabla los exige y el panel cuenta
    // los asistentes con attending.
    await sql`
      insert into rsvps (
        lang, name, attending,
        field_01, field_02, field_03, field_04, field_05, field_06, field_07, field_08,
        field_09, field_10, field_11, field_12, field_13, field_14, field_15
      ) values (
        ${lang}, ${name}, ${attending},
        ${f(1)}, ${f(2)}, ${f(3)}, ${f(4)}, ${f(5)}, ${f(6)}, ${f(7)}, ${f(8)},
        ${f(9)}, ${f(10)}, ${f(11)}, ${f(12)}, ${f(13)}, ${f(14)}, ${f(15)}
      )
    `;
  } catch (error) {
    // 42703 = columna inexistente: la migración db/004_rsvps_campos.sql aún no
    // está aplicada. Se guarda igual, con todas las respuestas en «message»
    // (ver encodeFallback), y el panel y el Excel las leen de ahí.
    if (!isUndefinedColumn(error)) return json({ error: "insert_failed" }, 500);
    try {
      await sql`
        insert into rsvps (lang, name, attending, message)
        values (${lang}, ${name}, ${attending}, ${encodeFallback(answers)})
      `;
    } catch {
      return json({ error: "insert_failed" }, 500);
    }
  }

  return json({ ok: true }, 200);
};

function json(data: unknown, status: number) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

function isUndefinedColumn(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === "42703";
}
