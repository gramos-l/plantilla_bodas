// Gastos: tipos, importes en céntimos, cálculos (comprometido, pagado,
// pendiente, próximos pagos, coste por invitado), lectura del Excel importado
// y filas del Excel exportado. Sin base de datos (eso está en expensesDb.ts),
// para poder probarlo con npm test.

import { normalizeHeader } from "./guests";

export interface ExpenseCategory {
  id: number;
  name: string;
  budgetCents: number;
}

/** Quien pone dinero: los novios, los padres... Lista editable en Presupuesto. */
export interface Payer {
  id: number;
  name: string;
}

export interface Payment {
  amountCents: number;
  /** YYYY-MM-DD, o null si no tiene fecha. */
  dueDate: string | null;
  paid: boolean;
  note: string;
  /** Quién lo pagó (solo en pagos hechos; en los pendientes siempre null). null = sin pagador. */
  payerId: number | null;
  /** Solo al importar: el nombre escrito en el Excel, que se busca en la lista de pagadores. */
  payerName?: string;
}

export type Pricing = "fixed" | "per_guest";

export interface Expense {
  id: number;
  categoryId: number | null;
  concept: string;
  supplier: string;
  contact: string;
  notes: string;
  /** fixed: importe cerrado (totalCents). per_guest: unitCents × invitados de la lista. */
  pricing: Pricing;
  totalCents: number;
  unitCents: number;
  payments: Payment[];
}

/** Un gasto sin id: lo que llega del editor o de un Excel. */
export type ExpenseInput = Omit<Expense, "id" | "categoryId"> & { categoryId: number | null; category?: string };

export const MAX_EXPENSES = 1000;
export const MAX_PAYMENTS = 30;
export const MAX_CATEGORIES = 50;
export const MAX_PAYERS = 20;
/** 10 millones de euros: más que suficiente, y lejos del límite de los números exactos de JavaScript. */
export const MAX_CENTS = 1_000_000_000;
const MAX_FIELD = 500;

export const BUDGET_KEY = "expenses_budget";

/** Para «Crear categorías típicas» cuando aún no hay ninguna. */
export const TYPICAL_CATEGORIES = [
  "Finca",
  "Catering",
  "Bebida",
  "Fotografía y vídeo",
  "Música",
  "Flores y decoración",
  "Vestido y traje",
  "Belleza",
  "Anillos",
  "Invitaciones",
  "Transporte",
  "Ceremonia",
  "Luna de miel",
  "Otros",
];

// ---------- Importes y fechas ----------

// useGrouping "always": punto de miles también con 4 cifras (3.300,50 €). El
// español por defecto no lo pone, y en una tabla de importes queda desigual.
const euros = new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", useGrouping: "always" });
export const formatMoney = (cents: number) => euros.format(cents / 100);

/** Para un campo de texto editable: 123456 → «1234,56» (sin símbolo ni separador de miles). */
export const centsToInput = (cents: number) => (cents === 0 ? "" : (cents / 100).toFixed(2).replace(".", ",").replace(/,00$/, ""));

/**
 * Lee un importe en céntimos. Acepta «1.234,56 €», «1234,56», «1234.56»
 * (como lo guarda Excel en una celda numérica) y «1.500» (miles con punto).
 * Devuelve null si no es un importe válido o es negativo.
 */
export function parseMoney(value: unknown): number | null {
  let text = String(value ?? "")
    .replace(/euros?|eur|€/gi, "")
    .replace(/[\s\u00a0]/g, "");
  if (!text) return null;
  const lastDot = text.lastIndexOf(".");
  const lastComma = text.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    // Los dos: el que va último es el decimal; el otro, separador de miles.
    const decimal = lastDot > lastComma ? "." : ",";
    text = text.replace(decimal === "." ? /,/g : /\./g, "").replace(decimal, ".");
  } else if (lastComma >= 0) {
    // Solo coma: en España es el decimal. «1,234,567» (miles al estilo inglés) también vale.
    text = /^\d{1,3}(,\d{3}){2,}$/.test(text) ? text.replace(/,/g, "") : text.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    // «1.500» o «12.000»: miles con punto. «1.5» o «1234.56» son decimales.
    text = text.replace(/\./g, "");
  }
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const cents = Math.round(Number(text) * 100);
  return Number.isSafeInteger(cents) && cents <= MAX_CENTS ? cents : null;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Lee una fecha y la devuelve como YYYY-MM-DD. Acepta 15/03/2027, 15-3-27,
 * 2027-03-15 y el número de serie de una celda de fecha de Excel (días desde
 * el 30/12/1899). Devuelve null si no es una fecha válida.
 */
export function parseDate(value: unknown): string | null {
  const text = String(value ?? "").trim();
  let y: number, m: number, d: number;
  let match: RegExpMatchArray | null;
  if ((match = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/))) {
    [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  } else if ((match = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/))) {
    [d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (y < 100) y += 2000;
  } else if (/^\d{5}(\.\d+)?$/.test(text)) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(text)) * 86_400_000);
    [y, m, d] = [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()];
  } else {
    return null;
  }
  const check = new Date(Date.UTC(y, m - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) return null;
  if (y < 2000 || y > 2100) return null;
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** 2027-03-15 → 15/03/2027. */
export const formatDate = (iso: string | null) => (iso ? iso.split("-").reverse().join("/") : "");

/** Hoy en Madrid, como YYYY-MM-DD (para saber qué pagos han vencido). */
export const todayInMadrid = (now = new Date()) => now.toLocaleDateString("sv-SE", { timeZone: "Europe/Madrid" });

// ---------- Cálculos ----------

/** Importe total de un gasto: el fijo, o el precio por invitado × invitados de la lista. */
export const expenseTotal = (expense: Pick<Expense, "pricing" | "totalCents" | "unitCents">, guestCount: number) =>
  expense.pricing === "per_guest" ? expense.unitCents * guestCount : expense.totalCents;

export interface ExpenseStatus {
  totalCents: number;
  paidCents: number;
  /** Lo que falta por pagar (total − pagado). Nunca negativo. */
  pendingCents: number;
  /** Pagos pendientes ya apuntados (con o sin fecha). */
  scheduledCents: number;
  /** Lo que falta por pagar y no tiene ningún pago apuntado. */
  unscheduledCents: number;
  /** Se ha pagado más que el total. */
  overpaidCents: number;
  /** El primer pago pendiente con fecha. */
  next: Payment | null;
}

export function expenseStatus(expense: Expense, guestCount: number): ExpenseStatus {
  const totalCents = expenseTotal(expense, guestCount);
  const paidCents = expense.payments.filter((p) => p.paid).reduce((sum, p) => sum + p.amountCents, 0);
  const scheduledCents = expense.payments.filter((p) => !p.paid).reduce((sum, p) => sum + p.amountCents, 0);
  const pendingCents = Math.max(0, totalCents - paidCents);
  const next =
    expense.payments
      .filter((p) => !p.paid && p.dueDate)
      .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))[0] ?? null;
  return {
    totalCents,
    paidCents,
    pendingCents,
    scheduledCents,
    unscheduledCents: Math.max(0, pendingCents - scheduledCents),
    overpaidCents: Math.max(0, paidCents - totalCents),
    next,
  };
}

export interface CategorySummary {
  category: ExpenseCategory | null;
  expenses: Expense[];
  budgetCents: number;
  committedCents: number;
  paidCents: number;
  pendingCents: number;
  /** Comprometido − presupuesto: positivo si se pasa. Solo cuenta si la categoría tiene presupuesto. */
  overBudgetCents: number;
}

export interface UpcomingPayment {
  expense: Expense;
  payment: Payment;
  overdue: boolean;
}

export interface ExpensesSummary {
  totalBudgetCents: number;
  /** Suma de los presupuestos de cada categoría. */
  allocatedCents: number;
  committedCents: number;
  paidCents: number;
  pendingCents: number;
  /** Pendiente sin ningún pago apuntado: conviene preguntar al proveedor. */
  unscheduledCents: number;
  categories: CategorySummary[];
  /** Pagos pendientes con fecha, del más próximo al más lejano (los vencidos primero). */
  upcoming: UpcomingPayment[];
  guestCount: number;
  /** Comprometido ÷ invitados, o null si no hay invitados. */
  costPerGuestCents: number | null;
}

export function summarize(
  categories: ExpenseCategory[],
  expenses: Expense[],
  guestCount: number,
  totalBudgetCents: number,
  today = todayInMadrid(),
): ExpensesSummary {
  const known = new Set(categories.map((c) => c.id));
  const groups: Array<ExpenseCategory | null> = [...categories, null];

  const summaries = groups.map((category): CategorySummary => {
    const list = expenses.filter((e) => (category ? e.categoryId === category.id : e.categoryId === null || !known.has(e.categoryId)));
    const statuses = list.map((e) => expenseStatus(e, guestCount));
    const committedCents = statuses.reduce((s, x) => s + x.totalCents, 0);
    const budgetCents = category?.budgetCents ?? 0;
    return {
      category,
      expenses: list,
      budgetCents,
      committedCents,
      paidCents: statuses.reduce((s, x) => s + x.paidCents, 0),
      pendingCents: statuses.reduce((s, x) => s + x.pendingCents, 0),
      overBudgetCents: budgetCents > 0 ? committedCents - budgetCents : 0,
    };
  });

  const statuses = expenses.map((e) => expenseStatus(e, guestCount));
  const committedCents = statuses.reduce((s, x) => s + x.totalCents, 0);

  const upcoming = expenses
    .flatMap((expense) => expense.payments.filter((p) => !p.paid && p.dueDate).map((payment) => ({ expense, payment, overdue: payment.dueDate! < today })))
    .sort((a, b) => a.payment.dueDate!.localeCompare(b.payment.dueDate!));

  return {
    totalBudgetCents,
    allocatedCents: categories.reduce((s, c) => s + c.budgetCents, 0),
    committedCents,
    paidCents: statuses.reduce((s, x) => s + x.paidCents, 0),
    pendingCents: statuses.reduce((s, x) => s + x.pendingCents, 0),
    unscheduledCents: statuses.reduce((s, x) => s + x.unscheduledCents, 0),
    // «Sin categoría» solo si tiene algo.
    categories: summaries.filter((s) => s.category !== null || s.expenses.length > 0),
    upcoming,
    guestCount,
    costPerGuestCents: guestCount > 0 ? Math.round(committedCents / guestCount) : null,
  };
}

export interface PayerTotal {
  /** null: pagos hechos sin pagador apuntado. */
  payer: Payer | null;
  /** Lo que ha pagado esta persona. */
  paidCents: number;
}

/** Cuánto ha pagado cada uno (solo pagos hechos). Es informativo: no hay reparto. */
export function payerTotals(payers: Payer[], expenses: Expense[]): PayerTotal[] {
  const known = new Set(payers.map((p) => p.id));
  const rows = new Map<number | null, PayerTotal>([...payers.map((p): [number, PayerTotal] => [p.id, { payer: p, paidCents: 0 }]), [null, { payer: null, paidCents: 0 }]]);
  for (const payment of expenses.flatMap((e) => e.payments)) {
    if (!payment.paid) continue;
    rows.get(payment.payerId !== null && known.has(payment.payerId) ? payment.payerId : null)!.paidCents += payment.amountCents;
  }
  // «Sin pagador» solo si tiene algo.
  return [...rows.values()].filter((r) => r.payer !== null || r.paidCents > 0);
}

/** Busca un pagador por nombre (sin tildes ni mayúsculas). Si no está en la lista, null: al importar no se crean pagadores. */
export function findPayer(payers: Payer[], name: string | undefined): number | null {
  const key = normalizeHeader(name ?? "");
  if (!key) return null;
  return payers.find((p) => normalizeHeader(p.name) === key)?.id ?? null;
}

// ---------- Validación de lo que llega del navegador ----------

const clean = (value: unknown, max = MAX_FIELD) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Importe que llega del navegador (céntimos como número, o un texto como «1.234,56»): céntimos válidos o 0. */
export const toCents = (value: unknown) => {
  if (typeof value === "number") return Number.isSafeInteger(value) && value >= 0 && value <= MAX_CENTS ? value : 0;
  return parseMoney(value) ?? 0;
};

export function normalizePayment(raw: unknown): Payment | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const amountCents = toCents(value.amountCents);
  if (amountCents <= 0) return null;
  return {
    amountCents,
    dueDate: value.dueDate ? parseDate(value.dueDate) : null,
    paid: value.paid === true,
    note: clean(value.note, 200),
    // Solo se apunta quién ha pagado: un pago pendiente no lleva pagador.
    payerId: value.paid === true && Number.isInteger(value.payerId) && (value.payerId as number) > 0 ? (value.payerId as number) : null,
    payerName: clean(value.payerName, 80),
  };
}

/** Valida un gasto que llega del editor. Devuelve null si no tiene concepto. */
export function normalizeExpenseInput(raw: unknown): ExpenseInput | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const concept = clean(value.concept, 200);
  if (!concept) return null;
  const categoryId = Number(value.categoryId);
  const payments = Array.isArray(value.payments) ? value.payments.slice(0, MAX_PAYMENTS).map(normalizePayment).filter((p): p is Payment => p !== null) : [];
  return {
    categoryId: Number.isInteger(categoryId) && categoryId > 0 ? categoryId : null,
    category: clean(value.category, 80),
    concept,
    supplier: clean(value.supplier, 200),
    contact: clean(value.contact, 200),
    notes: clean(value.notes),
    pricing: value.pricing === "per_guest" ? "per_guest" : "fixed",
    totalCents: toCents(value.totalCents),
    unitCents: toCents(value.unitCents),
    payments,
  };
}

// ---------- Excel ----------

type Column = "category" | "concept" | "supplier" | "contact" | "total" | "unit" | "paid" | "paidBy" | "nextAmount" | "nextDate" | "notes" | "pending";

/**
 * Columnas del modelo y del Excel exportado. «Pendiente» solo sale al exportar
 * (se calcula) y al importar se ignora. Un gasto puede tener muchos pagos; en
 * el Excel se resumen en «Pagado» y el próximo pago.
 */
export const EXPENSE_COLUMNS: Array<{ key: Column; title: string; aliases: string[]; example: string; exportOnly?: boolean }> = [
  { key: "category", title: "Categoría", aliases: ["categoria", "partida", "tipo"], example: "Fotografía y vídeo" },
  { key: "concept", title: "Concepto", aliases: ["concepto", "gasto", "descripcion", "que"], example: "Ejemplo: Reportaje de fotos" },
  { key: "supplier", title: "Proveedor", aliases: ["proveedor", "empresa"], example: "Estudio Luz" },
  { key: "contact", title: "Contacto", aliases: ["contacto", "telefono", "email", "correo"], example: "600 123 456" },
  { key: "total", title: "Importe total", aliases: ["importe total", "importe", "total", "precio", "coste", "presupuesto"], example: "2.400" },
  { key: "unit", title: "Precio por invitado", aliases: ["precio por invitado", "por invitado", "precio por persona", "por persona", "precio cubierto", "cubierto"], example: "" },
  { key: "paid", title: "Pagado", aliases: ["pagado", "ya pagado", "abonado", "senal"], example: "600" },
  { key: "paidBy", title: "Pagado por", aliases: ["pagado por", "pagador", "quien pago", "lo pago", "quien ha pagado"], example: "Novia" },
  { key: "pending", title: "Pendiente", aliases: ["pendiente", "falta", "queda"], example: "", exportOnly: true },
  { key: "nextAmount", title: "Próximo pago", aliases: ["proximo pago", "siguiente pago", "importe proximo pago"], example: "1.800" },
  { key: "nextDate", title: "Fecha próximo pago", aliases: ["fecha proximo pago", "fecha", "vencimiento", "fecha de pago"], example: "15/05/2027" },
  { key: "notes", title: "Notas", aliases: ["notas", "observaciones", "incluye", "condiciones"], example: "Incluye álbum" },
];

export const EXPENSE_EXAMPLE_PREFIX = "Ejemplo:";

export interface ParsedExpenses {
  expenses: ExpenseInput[];
  ignoredColumns: string[];
  skippedRows: number[];
  /** Filas con un importe que no se ha podido leer (se importan con 0 en ese campo). */
  badAmountRows: number[];
}

export class ExpenseImportError extends Error {
  constructor(public code: "empty" | "no-concept-column" | "too-many") {
    super(code);
  }
}

export function parseExpenseRows(rows: string[][]): ParsedExpenses {
  const headerIndex = rows.findIndex((row) => row.some((cell) => cell.trim() !== ""));
  if (headerIndex < 0) throw new ExpenseImportError("empty");

  const columnOf = new Map<Column, number>();
  const ignoredColumns: string[] = [];
  rows[headerIndex].forEach((title, index) => {
    const key = normalizeHeader(title);
    if (!key) return;
    const column = EXPENSE_COLUMNS.find((c) => normalizeHeader(c.title) === key || c.aliases.includes(key));
    if (column && !columnOf.has(column.key)) columnOf.set(column.key, index);
    else ignoredColumns.push(title.trim());
  });
  if (!columnOf.has("concept")) throw new ExpenseImportError("no-concept-column");

  const expenses: ExpenseInput[] = [];
  const skippedRows: number[] = [];
  const badAmountRows: number[] = [];
  const get = (row: string[], key: Column) => (columnOf.has(key) ? (row[columnOf.get(key)!] ?? "").trim() : "");

  rows.slice(headerIndex + 1).forEach((row, i) => {
    const rowNumber = headerIndex + 2 + i;
    if (!row.some((cell) => cell.trim() !== "")) return;
    const concept = clean(get(row, "concept"), 200);
    if (concept.startsWith(EXPENSE_EXAMPLE_PREFIX)) return;
    if (!concept) {
      skippedRows.push(rowNumber);
      return;
    }

    let bad = false;
    const money = (key: Column) => {
      const text = get(row, key);
      if (!text) return 0;
      const cents = parseMoney(text);
      if (cents === null) bad = true;
      return cents ?? 0;
    };
    const total = money("total");
    const unit = money("unit");
    const paid = money("paid");
    const nextAmount = money("nextAmount");
    if (bad) badAmountRows.push(rowNumber);

    const payments: Payment[] = [];
    if (paid > 0) payments.push({ amountCents: paid, dueDate: null, paid: true, note: "Importado", payerId: null, payerName: clean(get(row, "paidBy"), 80) });
    if (nextAmount > 0) payments.push({ amountCents: nextAmount, dueDate: parseDate(get(row, "nextDate")), paid: false, note: "", payerId: null, payerName: "" });

    expenses.push({
      categoryId: null,
      category: clean(get(row, "category"), 80),
      concept,
      supplier: clean(get(row, "supplier"), 200),
      contact: clean(get(row, "contact"), 200),
      notes: clean(get(row, "notes")),
      // Con precio por invitado, el total sale de la lista de invitados (el «Importe total»
      // de esa fila se ignora: en un Excel exportado es el resultado de esa cuenta).
      pricing: unit > 0 ? "per_guest" : "fixed",
      totalCents: total,
      unitCents: unit,
      payments,
    });
  });

  if (expenses.length > MAX_EXPENSES) throw new ExpenseImportError("too-many");
  return { expenses, ignoredColumns, skippedRows, badAmountRows };
}

/** Al añadir: quita los gastos que ya están (misma categoría y concepto) y los repetidos dentro del Excel. */
export function expensesWithoutDuplicates(
  incoming: ExpenseInput[],
  existing: Array<{ category: string; concept: string }>,
): { fresh: ExpenseInput[]; duplicates: number } {
  const key = (category: string | undefined, concept: string) => `${normalizeHeader(category ?? "")}|${normalizeHeader(concept)}`;
  const seen = new Set(existing.map((e) => key(e.category, e.concept)));
  const fresh = incoming.filter((e) => {
    const k = key(e.category, e.concept);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return { fresh, duplicates: incoming.length - fresh.length };
}

/** Importe para el Excel: «1234,56» (Excel en español lo reconoce como número). */
const sheetMoney = (cents: number) => (cents === 0 ? "" : (cents / 100).toFixed(2).replace(".", ","));

export function expenseTemplateSheet(): { header: string[]; rows: string[][] } {
  return { header: EXPENSE_COLUMNS.filter((c) => !c.exportOnly).map((c) => c.title), rows: [EXPENSE_COLUMNS.filter((c) => !c.exportOnly).map((c) => c.example)] };
}

export function expenseSheet(categories: ExpenseCategory[], expenses: Expense[], guestCount: number, payers: Payer[] = []): { header: string[]; rows: string[][] } {
  const name = new Map(categories.map((c) => [c.id, c.name]));
  const payerName = new Map(payers.map((p) => [p.id, p.name]));
  /** Quién pagó lo ya pagado: un nombre, o varios separados por comas (al volver a importar, varios = sin pagador). */
  const paidBy = (e: Expense) =>
    [...new Set(e.payments.filter((p) => p.paid && p.payerId !== null).map((p) => payerName.get(p.payerId!) ?? ""))].filter(Boolean).join(", ");
  return {
    header: EXPENSE_COLUMNS.map((c) => c.title),
    rows: expenses.map((e) => {
      const status = expenseStatus(e, guestCount);
      // El próximo pago pendiente: el de fecha más próxima o, si ninguno tiene fecha, el primero
      // sin fecha (si no, un pago pendiente sin fecha no saldría en el Excel y se perdería al volver a subirlo).
      const next = status.next ?? e.payments.find((p) => !p.paid) ?? null;
      const values: Record<Column, string> = {
        category: e.categoryId === null ? "" : (name.get(e.categoryId) ?? ""),
        concept: e.concept,
        supplier: e.supplier,
        contact: e.contact,
        // Con precio por invitado, el total exportado es el calculado (informativo): al
        // volver a importar manda el precio por invitado.
        total: sheetMoney(status.totalCents),
        unit: e.pricing === "per_guest" ? sheetMoney(e.unitCents) : "",
        paid: sheetMoney(status.paidCents),
        paidBy: paidBy(e),
        pending: sheetMoney(status.pendingCents),
        nextAmount: next ? sheetMoney(next.amountCents) : "",
        nextDate: next ? formatDate(next.dueDate) : "",
        notes: e.notes,
      };
      return EXPENSE_COLUMNS.map((c) => values[c.key]);
    }),
  };
}
