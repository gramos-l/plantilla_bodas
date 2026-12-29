import type { APIRoute } from "astro";
import { expenseSheet, expenseTemplateSheet } from "../../../lib/expenses";
import { loadExpensesState } from "../../../lib/expensesDb";
import { buildXlsx } from "../../../lib/xlsx";

export const prerender = false;

// ?modelo=1 → el modelo vacío para rellenar (con una fila de ejemplo que no se importa).
// Sin parámetro → los gastos actuales, con las mismas columnas más «Pendiente».
export const GET: APIRoute = async ({ url }) => {
  const isTemplate = url.searchParams.get("modelo") === "1";
  let sheet;
  let lists: Array<{ column: number; values: string[] }> = [];
  if (isTemplate) {
    sheet = expenseTemplateSheet();
  } else {
    const { categories, expenses, guestCount } = await loadExpensesState();
    sheet = expenseSheet(categories, expenses, guestCount);
    // Desplegable de categorías en la primera columna, con las que ya existen.
    if (categories.length > 0) lists = [{ column: 0, values: categories.map((c) => c.name) }];
  }
  const file = buildXlsx("Gastos", sheet.header, sheet.rows, { lists });

  const name = isTemplate ? "modelo-gastos.xlsx" : `gastos-${new Date().toISOString().slice(0, 10)}.xlsx`;
  return new Response(file, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}"`,
      "Cache-Control": "no-store",
    },
  });
};
