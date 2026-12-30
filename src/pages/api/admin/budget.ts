import type { APIRoute } from "astro";
import { getDb } from "../../../lib/db";
import { MAX_CATEGORIES, MAX_PAYERS, toCents } from "../../../lib/expenses";
import { ExpenseLimitError, loadExpensesState, saveBudget, type BudgetPlan } from "../../../lib/expensesDb";

export const prerender = false;

// Guarda /admin/gastos/presupuesto: el presupuesto total y las categorías
// (nombre, presupuesto, orden). Solo JSON.

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

export const POST: APIRoute = async ({ request }) => {
  if (!getDb()) return json({ error: "Base de datos no configurada: no se puede guardar." }, 503);
  if (!request.headers.get("content-type")?.includes("application/json")) return json({ error: "Petición no válida." }, 415);

  const body = (await request.json().catch(() => null)) as Partial<BudgetPlan> | null;
  if (!body || !Array.isArray(body.categories)) return json({ error: "Petición no válida." }, 400);
  if (body.categories.length > MAX_CATEGORIES) return json({ error: `Como mucho ${MAX_CATEGORIES} categorías.` }, 400);

  const keys = new Set<string>();
  const categories = body.categories.flatMap((raw, index) => {
    const key = String(raw?.key ?? "");
    if (!key || keys.has(key)) return [];
    keys.add(key);
    const name = String(raw?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || `Categoría ${index + 1}`;
    return [{ key, name, budgetCents: toCents(raw?.budgetCents) }];
  });

  // Pagadores: sin nombre no valen (se descartan), sin repetir clave.
  const payerKeys = new Set<string>();
  const payers = (Array.isArray(body.payers) ? body.payers : []).slice(0, MAX_PAYERS).flatMap((raw) => {
    const key = String(raw?.key ?? "");
    const name = String(raw?.name ?? "").replace(/\s+/g, " ").trim().slice(0, 80);
    if (!key || !name || payerKeys.has(key)) return [];
    payerKeys.add(key);
    return [{ key, name }];
  });

  try {
    await saveBudget({ totalCents: toCents(body.totalCents), categories, payers });
  } catch (error) {
    if (error instanceof ExpenseLimitError) return json({ error: `Como mucho ${MAX_CATEGORIES} categorías y ${MAX_PAYERS} pagadores.` }, 400);
    console.error("budget", error);
    return json({ error: "No se ha podido guardar. Probad de nuevo." }, 500);
  }
  return json({ message: "Guardado.", ...(await loadExpensesState()) });
};
