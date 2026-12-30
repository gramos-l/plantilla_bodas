import { useMemo, useRef, useState } from "react";
import { normalizeHeader } from "../lib/guests";
import {
  MAX_PAYMENTS,
  centsToInput,
  expenseStatus,
  expensesWithoutDuplicates,
  findPayer,
  formatDate,
  formatMoney,
  parseMoney,
  payerTotals,
  summarize,
  todayInMadrid,
  type Expense,
  type ExpenseCategory,
  type ParsedExpenses,
  type Payer,
  type Pricing,
} from "../lib/expenses";

// Editor de /admin/gastos/lista: gastos agrupados por categoría, cada uno con
// sus pagos (hechos o pendientes, con fecha). Cada gasto se guarda al pulsar
// «Guardar» en su ficha; /api/admin/expenses devuelve el estado completo.
// También importa desde Excel (con vista previa) y exporta.

interface State {
  categories: ExpenseCategory[];
  expenses: Expense[];
  totalBudgetCents: number;
  guestCount: number;
  payers: Payer[];
}

interface Props {
  initial: State;
  canSave: boolean;
}

/** Ficha en edición: los importes como texto, tal y como se escriben. */
interface Draft {
  categoryId: number | null;
  concept: string;
  supplier: string;
  contact: string;
  notes: string;
  pricing: Pricing;
  total: string;
  unit: string;
  payments: Array<{ amount: string; dueDate: string; paid: boolean; note: string; payerId: number | null }>;
}

const toDraft = (e: Expense): Draft => ({
  categoryId: e.categoryId,
  concept: e.concept,
  supplier: e.supplier,
  contact: e.contact,
  notes: e.notes,
  pricing: e.pricing,
  total: centsToInput(e.totalCents),
  unit: centsToInput(e.unitCents),
  payments: e.payments.map((p) => ({ amount: centsToInput(p.amountCents), dueDate: p.dueDate ?? "", paid: p.paid, note: p.note, payerId: p.paid ? p.payerId : null })),
});

const emptyDraft = (categoryId: number | null): Draft => ({
  categoryId,
  concept: "",
  supplier: "",
  contact: "",
  notes: "",
  pricing: "fixed",
  total: "",
  unit: "",
  payments: [],
});

/** La ficha como gasto, para calcular en vivo lo pagado y lo pendiente. */
const draftAsExpense = (d: Draft): Expense => ({
  id: 0,
  categoryId: d.categoryId,
  concept: d.concept,
  supplier: d.supplier,
  contact: d.contact,
  notes: d.notes,
  pricing: d.pricing,
  totalCents: parseMoney(d.total) ?? 0,
  unitCents: parseMoney(d.unit) ?? 0,
  payments: d.payments
    .map((p) => ({ amountCents: parseMoney(p.amount) ?? 0, dueDate: p.dueDate || null, paid: p.paid, note: p.note, payerId: p.payerId }))
    .filter((p) => p.amountCents > 0),
});

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const invalid = (text: string) => text.trim() !== "" && parseMoney(text) === null;

const inputClass = "border border-line bg-paper px-3 py-2 text-sm text-ink";
const labelClass = "text-xs tracking-wider uppercase text-ink-soft";
const mainButton =
  "border border-accent text-accent uppercase text-xs tracking-wider px-5 py-2.5 hover:bg-accent hover:text-surface transition-colors disabled:opacity-40";

export default function EditorGastos({ initial, canSave }: Props) {
  const [state, setState] = useState<State>(initial);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft(null));
  const [search, setSearch] = useState("");
  const [onlyPending, setOnlyPending] = useState(false);
  const [preview, setPreview] = useState<(ParsedExpenses & { fileName: string }) | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const today = todayInMadrid();
  const summary = useMemo(
    () => summarize(state.categories, state.expenses, state.guestCount, state.totalBudgetCents, today),
    [state, today],
  );
  const categoryName = useMemo(() => new Map(state.categories.map((c) => [c.id, c.name])), [state.categories]);
  const payerName = useMemo(() => new Map(state.payers.map((p) => [p.id, p.name])), [state.payers]);
  const byPayer = useMemo(() => payerTotals(state.payers, state.expenses), [state]);
  /** Nombres de quienes han pagado lo ya pagado de un gasto. */
  const paidByNames = (e: Expense) => [...new Set(e.payments.filter((p) => p.paid && p.payerId !== null).map((p) => payerName.get(p.payerId!)).filter(Boolean))].join(", ");

  const matches = (e: Expense) => {
    if (onlyPending && expenseStatus(e, state.guestCount).pendingCents === 0) return false;
    if (!search) return true;
    const q = normalizeHeader(search);
    return [e.concept, e.supplier, e.contact, e.notes].some((v) => normalizeHeader(v).includes(q));
  };

  async function send(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setStatus({ kind: "error", text: data.error ?? "No se ha podido guardar." });
        return false;
      }
      setState({ categories: data.categories, expenses: data.expenses, totalBudgetCents: data.totalBudgetCents, guestCount: data.guestCount, payers: data.payers });
      setStatus({ kind: "ok", text: data.message });
      return true;
    } catch {
      setStatus({ kind: "error", text: "Sin conexión. Probad de nuevo." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  // ---------- Ficha ----------

  const startEdit = (expense: Expense | null, categoryId: number | null = null) => {
    setEditing(expense ? expense.id : "new");
    setDraft(expense ? toDraft(expense) : emptyDraft(categoryId));
    setStatus(null);
  };

  const draftInvalid = invalid(draft.total) || invalid(draft.unit) || draft.payments.some((p) => invalid(p.amount));

  async function saveDraft() {
    const expense = draftAsExpense(draft);
    const ok = await send({ action: "save", id: editing === "new" ? null : editing, expense });
    if (ok) setEditing(null);
  }

  async function remove(expense: Expense) {
    if (window.confirm(`¿Borrar «${expense.concept}» y sus ${plural(expense.payments.length, "pago", "pagos")}?`)) await send({ action: "delete", id: expense.id });
  }

  async function removeAll() {
    const typed = window.prompt(`Se borrarán los ${state.expenses.length} gastos y todos sus pagos (las categorías se quedan). Escribe BORRAR para confirmar.`);
    if (typed === null) return;
    if (typed.trim() !== "BORRAR") {
      setStatus({ kind: "error", text: "No se ha borrado nada: hay que escribir BORRAR exactamente." });
      return;
    }
    await send({ action: "delete-all", confirm: "BORRAR" });
  }

  const setPayment = (index: number, patch: Partial<Draft["payments"][number]>) =>
    setDraft((d) => ({ ...d, payments: d.payments.map((p, i) => (i === index ? { ...p, ...patch } : p)) }));

  const draftStatus = expenseStatus(draftAsExpense(draft), state.guestCount);

  const form = (
    <div className="border border-accent/60 bg-surface/60 p-4 flex flex-col gap-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={labelClass}>Concepto</span>
          <input className={inputClass} value={draft.concept} placeholder="Reportaje de fotos, menú, autobús…" autoFocus onChange={(e) => setDraft({ ...draft, concept: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Categoría</span>
          <select className={inputClass} value={draft.categoryId ?? ""} onChange={(e) => setDraft({ ...draft, categoryId: e.target.value ? Number(e.target.value) : null })}>
            <option value="">Sin categoría</option>
            {state.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Proveedor</span>
          <input className={inputClass} value={draft.supplier} onChange={(e) => setDraft({ ...draft, supplier: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={labelClass}>Contacto</span>
          <input className={inputClass} value={draft.contact} placeholder="Teléfono, email, persona de contacto…" onChange={(e) => setDraft({ ...draft, contact: e.target.value })} />
        </label>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className={labelClass}>Importe</legend>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input type="radio" name="pricing" checked={draft.pricing === "fixed"} onChange={() => setDraft({ ...draft, pricing: "fixed" })} />
            Importe cerrado
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="pricing" checked={draft.pricing === "per_guest"} onChange={() => setDraft({ ...draft, pricing: "per_guest" })} />
            Precio por invitado
          </label>
        </div>
        {draft.pricing === "fixed" ? (
          <label className="flex items-center gap-2">
            <input className={`${inputClass} w-36 text-right tabular-nums ${invalid(draft.total) ? "border-accent" : ""}`} inputMode="decimal" placeholder="0" value={draft.total} aria-label="Importe total" onChange={(e) => setDraft({ ...draft, total: e.target.value })} />
            <span className="text-sm text-ink-soft">€</span>
          </label>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input className={`${inputClass} w-28 text-right tabular-nums ${invalid(draft.unit) ? "border-accent" : ""}`} inputMode="decimal" placeholder="0" value={draft.unit} aria-label="Precio por invitado" onChange={(e) => setDraft({ ...draft, unit: e.target.value })} />
            <span className="text-ink-soft">
              € × {plural(state.guestCount, "invitado", "invitados")} de la lista = <strong className="text-ink">{formatMoney(draftStatus.totalCents)}</strong>
            </span>
          </div>
        )}
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className={labelClass}>Pagos</legend>
        {draft.payments.length === 0 && <p className="text-xs text-ink-soft">Sin pagos apuntados todavía.</p>}
        {draft.payments.map((payment, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2">
            <input className={`${inputClass} w-28 text-right tabular-nums ${invalid(payment.amount) ? "border-accent" : ""}`} inputMode="decimal" placeholder="0" value={payment.amount} aria-label={`Importe del pago ${index + 1}`} onChange={(e) => setPayment(index, { amount: e.target.value })} />
            <span className="text-sm text-ink-soft">€</span>
            <input type="date" className={`${inputClass} py-1.5`} value={payment.dueDate} aria-label={`Fecha del pago ${index + 1}`} onChange={(e) => setPayment(index, { dueDate: e.target.value })} />
            <label className="flex items-center gap-1.5 text-sm">
              {/* Al desmarcar, fuera el pagador: solo se apunta quién ha pagado. */}
              <input type="checkbox" checked={payment.paid} onChange={(e) => setPayment(index, e.target.checked ? { paid: true } : { paid: false, payerId: null })} />
              Pagado
            </label>
            {payment.paid && (
              <label className="flex items-center gap-1.5 text-xs text-ink-soft">
                pagó
                <select
                  className={`${inputClass} py-1.5`}
                  value={payment.payerId ?? ""}
                  aria-label={`Quién pagó el pago ${index + 1}`}
                  onChange={(e) => setPayment(index, { payerId: e.target.value ? Number(e.target.value) : null })}
                >
                  <option value="">Sin pagador</option>
                  {state.payers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <input className={`${inputClass} flex-1 min-w-[8rem] py-1.5`} placeholder="Señal, segundo pago…" value={payment.note} maxLength={200} aria-label={`Nota del pago ${index + 1}`} onChange={(e) => setPayment(index, { note: e.target.value })} />
            <button type="button" className="admin-small-btn" aria-label={`Quitar el pago ${index + 1}`} onClick={() => setDraft((d) => ({ ...d, payments: d.payments.filter((_, i) => i !== index) }))}>
              ×
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="admin-small-btn" disabled={draft.payments.length >= MAX_PAYMENTS} onClick={() => setDraft((d) => ({ ...d, payments: [...d.payments, { amount: "", dueDate: "", paid: false, note: "", payerId: null }] }))}>
            + Añadir pago
          </button>
          {draftStatus.unscheduledCents > 0 && (
            <button
              type="button"
              className="admin-small-btn"
              disabled={draft.payments.length >= MAX_PAYMENTS}
              onClick={() => setDraft((d) => ({ ...d, payments: [...d.payments, { amount: centsToInput(draftStatus.unscheduledCents), dueDate: "", paid: false, note: "Resto", payerId: null }] }))}
            >
              + Pago por lo que falta ({formatMoney(draftStatus.unscheduledCents)})
            </button>
          )}
        </div>
        <p className="text-xs text-ink-soft tabular-nums">
          Total {formatMoney(draftStatus.totalCents)} · pagado {formatMoney(draftStatus.paidCents)} · pendiente {formatMoney(draftStatus.pendingCents)}
          {draftStatus.unscheduledCents > 0 && draftStatus.scheduledCents > 0 && ` (${formatMoney(draftStatus.unscheduledCents)} sin pago apuntado)`}
          {draftStatus.overpaidCents > 0 && <strong className="text-accent"> · pagado de más: {formatMoney(draftStatus.overpaidCents)}</strong>}
        </p>
      </fieldset>

      <label className="flex flex-col gap-1">
        <span className={labelClass}>Notas</span>
        <textarea className={inputClass} rows={2} value={draft.notes} placeholder="Qué incluye, condiciones, horario…" onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={mainButton} disabled={busy || !draft.concept.trim() || draftInvalid} onClick={saveDraft}>
          {editing === "new" ? "Añadir gasto" : "Guardar"}
        </button>
        <button type="button" className="admin-small-btn" onClick={() => setEditing(null)}>
          Cancelar
        </button>
        {draftInvalid && <span className="text-xs text-accent">Hay un importe que no se entiende (en rojo). Escribidlo como 1500 o 1.500,50.</span>}
      </div>
    </div>
  );

  // ---------- Importar ----------

  async function readFile(file: File) {
    setBusy(true);
    setStatus(null);
    setPreview(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const response = await fetch("/api/admin/expenses-parse", { method: "POST", body });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setStatus({ kind: "error", text: data.error ?? "No se ha podido leer el archivo." });
      else if (data.expenses.length === 0) setStatus({ kind: "error", text: "El archivo no tiene ningún gasto (solo los títulos o la fila de ejemplo)." });
      else setPreview({ ...data, fileName: file.name });
    } catch {
      setStatus({ kind: "error", text: "Sin conexión. Probad de nuevo." });
    } finally {
      setBusy(false);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function importPreview(mode: "add" | "replace") {
    if (!preview) return;
    if (mode === "replace" && state.expenses.length > 0) {
      const ok = window.confirm(`Se borrarán los ${state.expenses.length} gastos actuales y todos sus pagos, y se quedarán los ${preview.expenses.length} del Excel. ¿Seguir?`);
      if (!ok) return;
    }
    if (await send({ action: "import", mode, expenses: preview.expenses })) setPreview(null);
  }

  const existingForDuplicates = state.expenses.map((e) => ({ category: e.categoryId === null ? "" : (categoryName.get(e.categoryId) ?? ""), concept: e.concept }));
  const duplicates = preview ? expensesWithoutDuplicates(preview.expenses, existingForDuplicates).duplicates : 0;
  // Pagadores escritos en el Excel que no están en la lista: esos pagos se quedarán sin pagador.
  const unknownPayers = preview
    ? [...new Set(preview.expenses.flatMap((e) => e.payments.map((p) => p.payerName ?? "")).filter((n) => n && findPayer(state.payers, n) === null))]
    : [];

  // ---------- Página ----------

  return (
    <div className="flex flex-col gap-8">
      {status && (
        <p className={`border text-sm px-4 py-3 ${status.kind === "ok" ? "border-accent text-accent" : "border-accent bg-accent/10 text-ink"}`} role={status.kind === "ok" ? "status" : "alert"}>
          {status.text}
        </p>
      )}

      <dl className="grid grid-cols-2 sm:grid-cols-4 gap-px bg-line border border-line">
        {[
          ["Presupuesto", summary.totalBudgetCents > 0 ? formatMoney(summary.totalBudgetCents) : "—"],
          ["Comprometido", formatMoney(summary.committedCents)],
          ["Pagado", formatMoney(summary.paidCents)],
          ["Pendiente", formatMoney(summary.pendingCents)],
        ].map(([label, value]) => (
          <div key={label} className="bg-paper px-4 py-3">
            <dt className={labelClass}>{label}</dt>
            <dd className="font-display italic text-xl tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {byPayer.some((r) => r.paidCents > 0) && (
        <p className="-mt-5 text-xs text-ink-soft tabular-nums">
          {byPayer.map((r, i) => (
            <span key={r.payer?.id ?? "none"}>
              {i > 0 && " · "}
              <span className="text-ink">{r.payer?.name ?? "Sin pagador"}</span> ha pagado {formatMoney(r.paidCents)}
            </span>
          ))}
          {" · "}
          <a href="/admin/gastos/resumen" className="underline hover:text-accent">ver resumen</a>
        </p>
      )}

      {/* ---------- Importar ---------- */}
      <details className="border border-line bg-surface/50 p-5" open={state.expenses.length === 0}>
        <summary className="cursor-pointer font-display italic text-xl">Importar desde Excel</summary>
        <div className="flex flex-col gap-4 mt-4">
          <p className="text-sm text-ink-soft">
            Una fila por gasto. Solo es obligatoria la columna «Concepto»; la fila de ejemplo no se importa. «Pagado» se apunta como un pago
            hecho y «Próximo pago» con su fecha como pendiente. Si una fila trae «Precio por invitado», el total sale de la lista de
            invitados. Las categorías que no existan se crean.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <a href="/api/admin/expenses.xlsx?modelo=1" className="admin-small-btn">
              Descargar modelo
            </a>
            <label className={`${mainButton} cursor-pointer ${!canSave || busy ? "pointer-events-none opacity-40" : ""}`}>
              Subir Excel
              <input
                ref={fileInput}
                type="file"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="sr-only"
                disabled={!canSave || busy}
                onChange={(e) => e.target.files?.[0] && readFile(e.target.files[0])}
              />
            </label>
            {busy && <span className="text-xs text-ink-soft">Un momento…</span>}
          </div>

          {preview && (
            <div className="border-t border-line pt-4 flex flex-col gap-3">
              <p className="text-sm text-ink">
                <strong>{plural(preview.expenses.length, "gasto", "gastos")}</strong> en «{preview.fileName}».
                {duplicates > 0 && ` ${plural(duplicates, "ya está", "ya están")} (misma categoría y concepto): al añadir no se repiten.`}
              </p>
              {preview.ignoredColumns.length > 0 && <p className="text-xs text-ink-soft">Columnas que no se usan: {preview.ignoredColumns.join(", ")}.</p>}
              {preview.skippedRows.length > 0 && <p className="text-xs text-ink-soft">Sin concepto, no se importan: filas {preview.skippedRows.slice(0, 15).join(", ")}.</p>}
              {unknownPayers.length > 0 && (
                <p className="text-xs text-accent">
                  Pagadores que no están en la lista: {unknownPayers.join(", ")}. Esos pagos se quedarán sin pagador; si son personas nuevas,
                  añadidlas antes en <a href="/admin/gastos/presupuesto" className="underline">Presupuesto</a>.
                </p>
              )}
              {preview.badAmountRows.length > 0 && (
                <p className="text-xs text-accent">Importes que no se entienden (se ponen a 0): filas {preview.badAmountRows.slice(0, 15).join(", ")}. Revisadlas en el Excel.</p>
              )}
              <div className="overflow-x-auto border border-line">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-line text-left">
                      {["Categoría", "Concepto", "Importe", "Pagado", "Próximo pago"].map((t) => (
                        <th key={t} className="px-3 py-2 text-[10px] tracking-wider uppercase text-ink-soft">{t}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {preview.expenses.slice(0, 8).map((e, i) => {
                      const s = expenseStatus({ ...e, id: 0 }, state.guestCount);
                      const next = e.payments.find((p) => !p.paid);
                      return (
                        <tr key={i} className="border-b border-line last:border-0">
                          <td className="px-3 py-1.5 text-ink-soft">{e.category || "—"}</td>
                          <td className="px-3 py-1.5">{e.concept}</td>
                          <td className="px-3 py-1.5 tabular-nums">{formatMoney(s.totalCents)}{e.pricing === "per_guest" && <span className="text-ink-soft"> ({formatMoney(e.unitCents)}/inv.)</span>}</td>
                          <td className="px-3 py-1.5 tabular-nums text-ink-soft">{s.paidCents ? formatMoney(s.paidCents) : "—"}</td>
                          <td className="px-3 py-1.5 tabular-nums text-ink-soft">{next ? `${formatMoney(next.amountCents)} ${formatDate(next.dueDate)}` : "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {preview.expenses.length > 8 && <p className="text-xs text-ink-soft">… y {preview.expenses.length - 8} más.</p>}
              <div className="flex flex-wrap gap-3">
                <button type="button" className={mainButton} disabled={busy || duplicates === preview.expenses.length} onClick={() => importPreview("add")}>
                  Añadir
                </button>
                <button type="button" className="admin-small-btn" disabled={busy} onClick={() => importPreview("replace")}>
                  Reemplazar todos los gastos
                </button>
                <button type="button" className="admin-small-btn" disabled={busy} onClick={() => setPreview(null)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      </details>

      {/* ---------- Lista ---------- */}
      <div className="flex flex-wrap items-center gap-3">
        <input className={`${inputClass} flex-1 min-w-[12rem]`} type="search" placeholder="Buscar concepto, proveedor…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
          Solo con algo pendiente
        </label>
        <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => startEdit(null)}>
          + Añadir gasto
        </button>
      </div>

      {editing === "new" && form}

      {state.categories.length === 0 && state.expenses.length === 0 && (
        <p className="text-sm text-ink-soft">
          Todavía no hay gastos. Conviene crear antes las categorías en <a href="/admin/gastos/presupuesto" className="underline hover:text-accent">Presupuesto</a>, aunque
          también podéis añadir gastos sin categoría.
        </p>
      )}

      {summary.categories.map((group) => {
        const list = group.expenses.filter(matches);
        if ((search || onlyPending) && list.length === 0) return null;
        const over = group.overBudgetCents > 0;
        const key = group.category?.id ?? "none";
        return (
          <section key={key} className="flex flex-col gap-2">
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-1">
              <h2 className="font-display italic text-xl">{group.category?.name ?? "Sin categoría"}</h2>
              <span className={`text-xs tabular-nums ${over ? "text-accent font-semibold" : "text-ink-soft"}`}>
                {formatMoney(group.committedCents)}
                {group.budgetCents > 0 && ` de ${formatMoney(group.budgetCents)}`}
                {over && ` · os pasáis ${formatMoney(group.overBudgetCents)}`}
                {group.pendingCents > 0 && ` · pendiente ${formatMoney(group.pendingCents)}`}
              </span>
            </div>

            <ul className="divide-y divide-line">
              {list.map((expense) => {
                if (editing === expense.id) return <li key={expense.id} className="py-2">{form}</li>;
                const s = expenseStatus(expense, state.guestCount);
                const overdue = s.next?.dueDate ? s.next.dueDate < today : false;
                return (
                  <li key={expense.id} className="flex flex-wrap items-start gap-3 py-3">
                    <div className="flex-1 min-w-[12rem]">
                      <p className="text-ink">{expense.concept}</p>
                      <p className="text-xs text-ink-soft">
                        {[expense.supplier, expense.contact].filter(Boolean).join(" · ") || "—"}
                        {expense.notes && <span title={expense.notes}> · {expense.notes.length > 60 ? `${expense.notes.slice(0, 60)}…` : expense.notes}</span>}
                      </p>
                    </div>
                    <div className="text-right text-sm tabular-nums">
                      <p className="text-ink">
                        {formatMoney(s.totalCents)}
                        {expense.pricing === "per_guest" && <span className="text-xs text-ink-soft"> ({formatMoney(expense.unitCents)} × {state.guestCount})</span>}
                      </p>
                      <p className="text-xs text-ink-soft">
                        {s.pendingCents === 0 && s.totalCents > 0 ? (
                          <span className="text-accent">Pagado{paidByNames(expense) && ` (${paidByNames(expense)})`}</span>
                        ) : (
                          <>Pagado {formatMoney(s.paidCents)}{paidByNames(expense) && ` (${paidByNames(expense)})`} · falta {formatMoney(s.pendingCents)}</>
                        )}
                      </p>
                      {s.next && (
                        <p className={`text-xs ${overdue ? "text-accent font-semibold" : "text-ink-soft"}`}>
                          {overdue ? "Vencido" : "Próximo"}: {formatMoney(s.next.amountCents)} el {formatDate(s.next.dueDate)}
                        </p>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => startEdit(expense)}>
                        Editar
                      </button>
                      <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => remove(expense)}>
                        Borrar
                      </button>
                    </div>
                  </li>
                );
              })}
              {list.length === 0 && <li className="py-3 text-xs text-ink-soft">Sin gastos.</li>}
            </ul>
            {group.category && (
              <button type="button" className="admin-small-btn self-start" disabled={!canSave || busy || editing !== null} onClick={() => startEdit(null, group.category!.id)}>
                + Gasto en {group.category.name}
              </button>
            )}
          </section>
        );
      })}

      {state.expenses.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
          <a href="/api/admin/expenses.xlsx" className="admin-small-btn">
            Exportar a Excel
          </a>
          <button type="button" className="text-xs tracking-wider uppercase text-ink-soft hover:text-accent" disabled={!canSave || busy} onClick={removeAll}>
            Borrar todos los gastos
          </button>
        </div>
      )}
    </div>
  );
}
