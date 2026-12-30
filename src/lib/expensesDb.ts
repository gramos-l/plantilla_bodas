// Lectura y escritura de gastos, pagos y presupuesto en Postgres (db/006_gastos.sql).
// Los importes son bigint en la base; se leen con ::float8 porque el driver
// devuelve los bigint como texto (para no perder precisión). Hasta 2^53
// céntimos el número es exacto, muy por encima de MAX_CENTS.

import type postgres from "postgres";
import { getDb } from "./db";
import { normalizeHeader } from "./guests";
import {
  BUDGET_KEY,
  MAX_CATEGORIES,
  MAX_CENTS,
  MAX_EXPENSES,
  MAX_PAYERS,
  expensesWithoutDuplicates,
  findPayer,
  type Expense,
  type ExpenseCategory,
  type ExpenseInput,
  type Payer,
  type Payment,
} from "./expenses";

export class ExpenseLimitError extends Error {}

export async function loadCategories(): Promise<ExpenseCategory[]> {
  const sql = getDb();
  if (!sql) return [];
  return sql<ExpenseCategory[]>`
    select id, name, budget_cents::float8 as "budgetCents" from expense_categories order by position, id
  `;
}

export async function loadExpenses(): Promise<Expense[]> {
  const sql = getDb();
  if (!sql) return [];
  const expenses = await sql<Omit<Expense, "payments">[]>`
    select id, category_id as "categoryId", concept, supplier, contact, notes, pricing,
      total_cents::float8 as "totalCents", unit_cents::float8 as "unitCents"
    from expenses order by lower(concept), id
  `;
  const payments = await sql<Array<Payment & { expenseId: number }>>`
    select expense_id as "expenseId", amount_cents::float8 as "amountCents",
      to_char(due_date, 'YYYY-MM-DD') as "dueDate", paid, note, payer_id as "payerId"
    from expense_payments order by position, id
  `;
  const byExpense = new Map<number, Payment[]>();
  for (const { expenseId, ...payment } of payments) byExpense.set(expenseId, [...(byExpense.get(expenseId) ?? []), payment]);
  return expenses.map((e) => ({ ...e, payments: byExpense.get(e.id) ?? [] }));
}

export async function loadPayers(): Promise<Payer[]> {
  const sql = getDb();
  if (!sql) return [];
  return sql<Payer[]>`select id, name from expense_payers order by position, id`;
}

export async function loadBudget(): Promise<number> {
  const sql = getDb();
  if (!sql) return 0;
  const [row] = await sql<{ value: string }[]>`select value from site_content where key = ${BUDGET_KEY}`;
  try {
    const cents = Number(JSON.parse(row?.value ?? "{}").totalCents);
    return Number.isSafeInteger(cents) && cents >= 0 && cents <= MAX_CENTS ? cents : 0;
  } catch {
    return 0;
  }
}

/** Invitados de la lista (/admin/invitados/lista), para el precio por invitado y el coste por persona. */
export async function countGuests(): Promise<number> {
  const sql = getDb();
  if (!sql) return 0;
  const [{ count }] = await sql<{ count: number }[]>`select count(*)::int as count from guests`;
  return count;
}

/** Todo lo que necesitan las páginas de Gastos. */
export async function loadExpensesState() {
  const [categories, expenses, totalBudgetCents, guestCount, payers] = await Promise.all([
    loadCategories(),
    loadExpenses(),
    loadBudget(),
    countGuests(),
    loadPayers(),
  ]);
  return { categories, expenses, totalBudgetCents, guestCount, payers };
}

/**
 * Guarda los pagos de un gasto. Un pagador que ya no existe (borrado en otra
 * pestaña) se queda en null en vez de romper la clave foránea.
 */
async function insertPayments(tx: postgres.TransactionSql, expenseId: number, payments: Payment[]) {
  if (payments.length === 0) return;
  const payerIds = new Set((await tx<{ id: number }[]>`select id from expense_payers`).map((p) => p.id));
  const rows = payments.map((p, position) => ({
    payer_id: p.payerId !== null && payerIds.has(p.payerId) ? p.payerId : null,
    expense_id: expenseId,
    amount_cents: p.amountCents,
    due_date: p.dueDate,
    paid: p.paid,
    note: p.note,
    position,
  }));
  await tx`insert into expense_payments ${tx(rows, "expense_id", "amount_cents", "due_date", "paid", "note", "position", "payer_id")}`;
}

/**
 * Crea (id null) o cambia un gasto con todos sus pagos: los pagos se
 * reemplazan enteros, en la misma transacción.
 */
export async function saveExpense(id: number | null, input: ExpenseInput): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");

  await sql.begin(async (tx) => {
    // Una categoría que ya no existe (borrada en otra pestaña) se queda en «Sin categoría».
    const [category] = input.categoryId ? await tx`select id from expense_categories where id = ${input.categoryId}` : [];
    const categoryId = category ? input.categoryId : null;

    let expenseId = id;
    if (expenseId === null) {
      const [{ count }] = await tx<{ count: number }[]>`select count(*)::int as count from expenses`;
      if (count >= MAX_EXPENSES) throw new ExpenseLimitError();
      const [row] = await tx<{ id: number }[]>`
        insert into expenses (category_id, concept, supplier, contact, notes, pricing, total_cents, unit_cents)
        values (${categoryId}, ${input.concept}, ${input.supplier}, ${input.contact}, ${input.notes}, ${input.pricing}, ${input.totalCents}, ${input.unitCents})
        returning id
      `;
      expenseId = row.id;
    } else {
      const updated = await tx`
        update expenses set category_id = ${categoryId}, concept = ${input.concept}, supplier = ${input.supplier},
          contact = ${input.contact}, notes = ${input.notes}, pricing = ${input.pricing},
          total_cents = ${input.totalCents}, unit_cents = ${input.unitCents}
        where id = ${expenseId}
      `;
      if (updated.count === 0) return; // lo han borrado entretanto: no se recrea
      await tx`delete from expense_payments where expense_id = ${expenseId}`;
    }
    await insertPayments(tx, expenseId, input.payments);
  });
}

export async function deleteExpense(id: number): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  await sql`delete from expenses where id = ${id}`; // sus pagos se borran solos (on delete cascade)
}

export async function deleteAllExpenses(): Promise<number> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  return (await sql`delete from expenses`).count;
}

/**
 * Importa gastos de un Excel. "add" no repite los que ya están (misma
 * categoría y concepto); "replace" borra antes todos los gastos (las
 * categorías y sus presupuestos se quedan). Las categorías que no existan
 * se crean, sin presupuesto.
 */
export async function importExpenses(incoming: ExpenseInput[], mode: "add" | "replace"): Promise<{ added: number; duplicates: number; createdCategories: number }> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");

  return sql.begin(async (tx) => {
    if (mode === "replace") await tx`delete from expenses`;

    const categories = await tx<{ id: number; name: string }[]>`select id, name from expense_categories`;
    const nameOf = new Map(categories.map((c) => [c.id, c.name]));
    const existing =
      mode === "add"
        ? (await tx<{ category_id: number | null; concept: string }[]>`select category_id, concept from expenses`).map((e) => ({
            category: e.category_id === null ? "" : (nameOf.get(e.category_id) ?? ""),
            concept: e.concept,
          }))
        : [];
    const { fresh, duplicates } = expensesWithoutDuplicates(incoming, existing);
    if (existing.length + fresh.length > MAX_EXPENSES) throw new ExpenseLimitError();

    const idOf = new Map(categories.map((c) => [normalizeHeader(c.name), c.id]));
    const missing = new Map<string, string>();
    for (const e of fresh) {
      const key = normalizeHeader(e.category ?? "");
      if (key && !idOf.has(key) && !missing.has(key)) missing.set(key, e.category!);
    }
    if (categories.length + missing.size > MAX_CATEGORIES) throw new ExpenseLimitError();
    let position = categories.length;
    for (const [key, name] of missing) {
      const [row] = await tx<{ id: number }[]>`insert into expense_categories (name, position) values (${name}, ${position++}) returning id`;
      idOf.set(key, row.id);
    }

    // Pagadores por nombre: solo los que ya están en la lista (al importar no se crean).
    const payers = await tx<Payer[]>`select id, name from expense_payers`;

    for (const e of fresh) {
      const categoryId = idOf.get(normalizeHeader(e.category ?? "")) ?? null;
      const [row] = await tx<{ id: number }[]>`
        insert into expenses (category_id, concept, supplier, contact, notes, pricing, total_cents, unit_cents)
        values (${categoryId}, ${e.concept}, ${e.supplier}, ${e.contact}, ${e.notes}, ${e.pricing}, ${e.totalCents}, ${e.unitCents})
        returning id
      `;
      await insertPayments(tx, row.id, e.payments.map((p) => ({ ...p, payerId: p.payerId ?? findPayer(payers, p.payerName) })));
    }
    return { added: fresh.length, duplicates, createdCategories: missing.size };
  });
}

/** Lo que manda el editor de presupuesto: el total y todas las categorías en su orden. */
export interface BudgetPlan {
  totalCents: number;
  /** Pagadores en su orden, con el mismo sistema de claves que las categorías. */
  payers: Array<{ key: string; name: string }>;
  /** `key` es el id de una categoría que ya existe, o "new-…" para una nueva. */
  categories: Array<{ key: string; name: string; budgetCents: number }>;
}

/** Guarda el presupuesto entero. Las categorías que ya no están se borran (sus gastos quedan «Sin categoría»). */
export async function saveBudget(plan: BudgetPlan): Promise<void> {
  const sql = getDb();
  if (!sql) throw new Error("no-db");
  if (plan.categories.length > MAX_CATEGORIES || plan.payers.length > MAX_PAYERS) throw new ExpenseLimitError();

  await sql.begin(async (tx) => {
    await tx`
      insert into site_content (key, value, updated_at)
      values (${BUDGET_KEY}, ${JSON.stringify({ totalCents: plan.totalCents })}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;

    const existing = new Set((await tx<{ id: number }[]>`select id from expense_categories`).map((c) => c.id));
    const kept: number[] = [];
    for (const [position, category] of plan.categories.entries()) {
      const id = Number(category.key);
      if (Number.isInteger(id) && existing.has(id)) {
        await tx`update expense_categories set name = ${category.name}, budget_cents = ${category.budgetCents}, position = ${position} where id = ${id}`;
        kept.push(id);
      } else {
        const [row] = await tx<{ id: number }[]>`
          insert into expense_categories (name, budget_cents, position) values (${category.name}, ${category.budgetCents}, ${position}) returning id
        `;
        kept.push(row.id);
      }
    }
    if (kept.length > 0) await tx`delete from expense_categories where id not in ${tx(kept)}`;
    else await tx`delete from expense_categories`;

    // Pagadores: igual. Al borrar uno, sus pagos quedan sin pagador (on delete set null).
    const existingPayers = new Set((await tx<{ id: number }[]>`select id from expense_payers`).map((p) => p.id));
    const keptPayers: number[] = [];
    for (const [position, payer] of plan.payers.entries()) {
      const id = Number(payer.key);
      if (Number.isInteger(id) && existingPayers.has(id)) {
        await tx`update expense_payers set name = ${payer.name}, position = ${position} where id = ${id}`;
        keptPayers.push(id);
      } else {
        const [row] = await tx<{ id: number }[]>`insert into expense_payers (name, position) values (${payer.name}, ${position}) returning id`;
        keptPayers.push(row.id);
      }
    }
    if (keptPayers.length > 0) await tx`delete from expense_payers where id not in ${tx(keptPayers)}`;
    else await tx`delete from expense_payers`;
  });
}
