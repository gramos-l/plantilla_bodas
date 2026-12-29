import type { APIRoute } from "astro";
import { ExpenseImportError, MAX_EXPENSES, parseExpenseRows } from "../../../lib/expenses";
import { MAX_UPLOAD_BYTES } from "../../../lib/guests";
import { SpreadsheetError, readSpreadsheet } from "../../../lib/xlsxRead";

export const prerender = false;

// Primer paso de la importación de gastos: lee el Excel y devuelve lo que ha
// encontrado, sin guardar nada (igual que guests-parse).

const messages: Record<string, string> = {
  "no-file": "No ha llegado ningún archivo.",
  "too-big": "El archivo es demasiado grande (máximo 4 MB).",
  xls: "Es un Excel antiguo (.xls). Ábrelo en Excel y guárdalo como .xlsx, o usa el modelo.",
  "not-zip": "No parece un archivo de Excel (.xlsx) ni un CSV.",
  "bad-zip": "No se ha podido abrir el Excel. Prueba a guardarlo otra vez como .xlsx.",
  "no-sheet": "El Excel no tiene ninguna hoja con datos.",
  empty: "El archivo está vacío.",
  "no-concept-column": "No encuentro la columna «Concepto». La primera fila tiene que tener los títulos, como en el modelo.",
  "too-many": `Hay más de ${MAX_EXPENSES} gastos: es el máximo.`,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return json({ error: messages["no-file"] }, 400);
  if (file.size > MAX_UPLOAD_BYTES) return json({ error: messages["too-big"] }, 400);

  try {
    return json(parseExpenseRows(readSpreadsheet(file.name, new Uint8Array(await file.arrayBuffer()))));
  } catch (error) {
    if (error instanceof SpreadsheetError || error instanceof ExpenseImportError) {
      const code = error instanceof ExpenseImportError ? error.code : error.message;
      return json({ error: messages[code] ?? messages["bad-zip"] }, 400);
    }
    console.error("expenses-parse", error);
    return json({ error: messages["bad-zip"] }, 400);
  }
};
