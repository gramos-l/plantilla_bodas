import type { APIRoute } from "astro";
import { EXPENSE_COLUMNS, expenseSheet, expenseTemplateSheet } from "../../../lib/expenses";
import { loadExpensesState } from "../../../lib/expensesDb";
import { buildXlsx } from "../../../lib/xlsx";

export const prerender = false;

// ?modelo=1 → el modelo vacío para rellenar (con una fila de ejemplo que no se importa).
// Sin parámetro → los gastos actuales, con las mismas columnas más «Pendiente».
// En los dos, desplegables con las categorías y los pagadores que ya existen.
export const GET: APIRoute = async ({ url }) => {
  const isTemplate = url.searchParams.get("modelo") === "1";
  const { categories, expenses, guestCount, payers } = await loadExpensesState();
  const sheet = isTemplate ? expenseTemplateSheet() : expenseSheet(categories, expenses, guestCount, payers);

  // El modelo no lleva «Pendiente»: los índices de columna salen de los títulos de cada hoja.
  const column = (key: string) => sheet.header.indexOf(EXPENSE_COLUMNS.find((c) => c.key === key)!.title);
  const lists = [
    { column: column("category"), values: categories.map((c) => c.name) },
    { column: column("paidBy"), values: payers.map((p) => p.name) },
  ].filter((list) => list.column >= 0 && list.values.length > 0);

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
