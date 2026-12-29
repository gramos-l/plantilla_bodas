import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { MAX_EXPENSES, normalizeExpenseInput, type ExpenseInput } from "../../../lib/expenses";
import { ExpenseLimitError, deleteAllExpenses, deleteExpense, importExpenses, loadExpensesState, saveExpense } from "../../../lib/expensesDb";

export const prerender = false;

// Cambios en los gastos desde /admin/gastos/lista. Recibe JSON { action, ... }
// y devuelve el estado completo (categorías, gastos, presupuesto, invitados).
// Solo JSON, por el mismo motivo que /api/admin/guests (CSRF).

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export const POST: APIRoute = async ({ request }) => {
  if (!getDb()) return json({ error: "Base de datos no configurada: no se puede guardar." }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Petición no válida." }, 415);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const action = body?.action;
  const id = Number(body?.id);
  let message = "Guardado.";

  try {
    if (action === "save") {
      const expense = normalizeExpenseInput(body?.expense);
      if (!expense) return json({ error: "El concepto no puede estar vacío." }, 400);
      await saveExpense(Number.isInteger(id) && id > 0 ? id : null, expense);
    } else if (action === "delete" && Number.isInteger(id)) {
      await deleteExpense(id);
      message = "Borrado.";
    } else if (action === "import") {
      const list = Array.isArray(body?.expenses) ? body.expenses : [];
      if (list.length > MAX_EXPENSES) return json({ error: `Como mucho ${MAX_EXPENSES} gastos.` }, 400);
      const expenses = list.map(normalizeExpenseInput).filter((e): e is ExpenseInput => e !== null);
      const result = await importExpenses(expenses, body?.mode === "replace" ? "replace" : "add");
      message = `Importados: ${plural(result.added, "gasto", "gastos")}.`;
      if (result.duplicates > 0) message += ` ${plural(result.duplicates, "ya estaba", "ya estaban")} y no se ${result.duplicates === 1 ? "ha" : "han"} repetido.`;
      if (result.createdCategories > 0) message += ` ${plural(result.createdCategories, "categoría nueva", "categorías nuevas")} (sin presupuesto: ponédselo en Presupuesto).`;
    } else if (action === "delete-all" && body?.confirm === "BORRAR") {
      message = `Borrados: ${plural(await deleteAllExpenses(), "gasto", "gastos")}.`;
    } else {
      return json({ error: "Petición no válida." }, 400);
    }
  } catch (error) {
    if (error instanceof ExpenseLimitError) return json({ error: `Se pasaría del máximo (${MAX_EXPENSES} gastos o 50 categorías).` }, 400);
    console.error("expenses", error);
    return json({ error: "No se ha podido guardar. Probad de nuevo." }, 500);
  }

  return json({ message, ...(await loadExpensesState()) });
};
