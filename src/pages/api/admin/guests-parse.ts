import type { APIRoute } from "astro";
import { GuestImportError, MAX_GUESTS, MAX_UPLOAD_BYTES, parseGuestRows } from "../../../lib/guests";
import { SpreadsheetError, readSpreadsheet } from "../../../lib/xlsxRead";

export const prerender = false;

// Primer paso de la importación: lee el Excel subido y devuelve los invitados
// que ha encontrado, sin guardar nada. El panel los enseña y los novios eligen
// «Añadir» o «Reemplazar» (eso lo guarda /api/admin/guests).

const messages: Record<string, string> = {
  "no-file": "No ha llegado ningún archivo.",
  "too-big": "El archivo es demasiado grande (máximo 4 MB).",
  xls: "Es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx, o usa el modelo.",
  "not-zip": "No parece un archivo de Excel (.xlsx) ni un CSV.",
  "bad-zip": "No se ha podido abrir el Excel. Prueba a guardarlo otra vez como .xlsx.",
  "no-sheet": "El Excel no tiene ninguna hoja con datos.",
  empty: "El archivo está vacío.",
  "no-name-column": "No encuentro la columna «Nombre y apellidos». La primera fila tiene que tener los títulos, como en el modelo.",
  "too-many": `Hay más de ${MAX_GUESTS} invitados: es el máximo.`,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return json({ error: messages["no-file"] }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: messages["too-big"] }, 400);

  try {
    const rows = readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer()));
    return json(parseGuestRows(rows));
  } catch (error) {
    if (error instanceof SpreadsheetError || error instanceof GuestImportError) {
      const code = error instanceof GuestImportError ? error.code : error.message;
      return json({ error: messages[code] ?? messages["bad-zip"] }, 400);
    }
    // Un ZIP mal formado puede fallar al descomprimir con un error de zlib.
    console.error("guests-parse", error);
    return json({ error: messages["bad-zip"] }, 400);
  }
};
