import { useEffect, useState } from "react";
import { MAX_CATEGORIES, MAX_PAYERS, TYPICAL_CATEGORIES, centsToInput, expenseTotal, formatMoney, parseMoney, type Expense, type ExpenseCategory, type Payer } from "../lib/expenses";

// Editor de /admin/gastos/presupuesto: el presupuesto total, las categorías
// (nombre, presupuesto, orden) y la lista de pagadores. Se guarda todo junto
// con «Guardar».

interface Props {
  initialTotalCents: number;
  initialCategories: ExpenseCategory[];
  /** Lo ya comprometido en gastos, por id de categoría: para ver si el presupuesto se queda corto. */
  committed: Record<number, number>;
  initialPayers: Payer[];
  /** Pagos apuntados a cada pagador, por id: para avisar antes de quitarlo. */
  payerUsage: Record<number, number>;
  canSave: boolean;
}

interface DraftCategory {
  key: string;
  name: string;
  budget: string;
}

const toDraft = (categories: ExpenseCategory[]): DraftCategory[] =>
  categories.map((c) => ({ key: String(c.id), name: c.name, budget: centsToInput(c.budgetCents) }));

const inputClass = "border border-line bg-paper px-3 py-2 text-sm text-ink";
const moneyClass = `${inputClass} w-32 text-right tabular-nums`;

const payersToDraft = (payers: Payer[]) => payers.map((p) => ({ key: String(p.id), name: p.name }));

export default function EditorPresupuesto({ initialTotalCents, initialCategories, committed: initialCommitted, initialPayers, payerUsage: initialUsage, canSave }: Props) {
  const [payers, setPayers] = useState(payersToDraft(initialPayers));
  const [payerUsage, setPayerUsage] = useState(initialUsage);
  const [total, setTotal] = useState(centsToInput(initialTotalCents));
  const [categories, setCategories] = useState<DraftCategory[]>(toDraft(initialCategories));
  const [committed, setCommitted] = useState(initialCommitted);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const change = () => {
    setDirty(true);
    setStatus(null);
  };

  // Un importe mal escrito cuenta como 0 en las sumas y se marca en el campo.
  const totalCents = parseMoney(total) ?? 0;
  const allocatedCents = categories.reduce((sum, c) => sum + (parseMoney(c.budget) ?? 0), 0);
  const unallocatedCents = totalCents - allocatedCents;
  const invalid = (text: string) => text.trim() !== "" && parseMoney(text) === null;
  const anyInvalid = invalid(total) || categories.some((c) => invalid(c.budget));

  const update = (key: string, patch: Partial<DraftCategory>) => {
    setCategories((all) => all.map((c) => (c.key === key ? { ...c, ...patch } : c)));
    change();
  };

  const add = (name = "") => {
    setCategories((all) => [...all, { key: `new-${Date.now().toString(36)}-${all.length}`, name: name || `Categoría ${all.length + 1}`, budget: "" }]);
    change();
  };

  const addTypical = () => {
    setCategories((all) => [...all, ...TYPICAL_CATEGORIES.map((name, i) => ({ key: `new-${Date.now().toString(36)}-${i}`, name, budget: "" }))]);
    change();
  };

  const remove = (category: DraftCategory) => {
    const hasExpenses = (committed[Number(category.key)] ?? 0) > 0;
    if (hasExpenses && !window.confirm(`«${category.name}» tiene gastos. Al guardar se quedarán en «Sin categoría». ¿Borrarla?`)) return;
    setCategories((all) => all.filter((c) => c.key !== category.key));
    change();
  };

  const move = (index: number, delta: number) => {
    setCategories((all) => {
      const target = index + delta;
      if (target < 0 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    change();
  };

  const updatePayer = (key: string, name: string) => {
    setPayers((all) => all.map((p) => (p.key === key ? { ...p, name } : p)));
    change();
  };

  const removePayer = (payer: { key: string; name: string }) => {
    const used = payerUsage[Number(payer.key)] ?? 0;
    if (used > 0 && !window.confirm(`«${payer.name}» tiene ${used} ${used === 1 ? "pago apuntado" : "pagos apuntados"}. Al guardar se quedarán sin pagador. ¿Quitarlo?`)) return;
    setPayers((all) => all.filter((p) => p.key !== payer.key));
    change();
  };

  const movePayer = (index: number, delta: number) => {
    setPayers((all) => {
      const target = index + delta;
      if (target < 0 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    change();
  };

  // Un pagador sin nombre no se puede guardar (el servidor lo descartaría sin avisar).
  const emptyPayer = payers.some((p) => !p.name.trim());

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/budget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          totalCents: totalCents,
          categories: categories.map((c) => ({ key: c.key, name: c.name, budgetCents: parseMoney(c.budget) ?? 0 })),
          payers,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setStatus({ kind: "error", text: data.error ?? "No se ha podido guardar." });
        return;
      }
      setTotal(centsToInput(data.totalBudgetCents));
      setCategories(toDraft(data.categories));
      const byCategory: Record<number, number> = {};
      for (const e of data.expenses as Expense[]) {
        if (e.categoryId !== null) byCategory[e.categoryId] = (byCategory[e.categoryId] ?? 0) + expenseTotal(e, data.guestCount);
      }
      setCommitted(byCategory);
      setPayers(payersToDraft(data.payers));
      const usage: Record<number, number> = {};
      for (const e of data.expenses as Expense[]) for (const p of e.payments) if (p.payerId !== null) usage[p.payerId] = (usage[p.payerId] ?? 0) + 1;
      setPayerUsage(usage);
      setDirty(false);
      setStatus({ kind: "ok", text: data.message });
    } catch {
      setStatus({ kind: "error", text: "Sin conexión. Los cambios siguen aquí: probad a guardar de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-8">
      <section className="border border-line bg-surface/50 p-5 flex flex-col gap-3">
        <label className="flex flex-wrap items-center gap-3">
          <span className="font-display italic text-xl flex-1">Presupuesto total</span>
          <input
            className={`${moneyClass} ${invalid(total) ? "border-accent" : ""}`}
            inputMode="decimal"
            placeholder="0"
            value={total}
            onChange={(e) => {
              setTotal(e.target.value);
              change();
            }}
          />
          <span className="text-sm text-ink-soft">€</span>
        </label>
        <p className="text-sm text-ink-soft">
          Repartido en categorías: {formatMoney(allocatedCents)}
          {totalCents > 0 &&
            (unallocatedCents >= 0 ? (
              <> · sin repartir: {formatMoney(unallocatedCents)}</>
            ) : (
              <> · <strong className="text-accent">os pasáis del total en {formatMoney(-unallocatedCents)}</strong></>
            ))}
        </p>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display italic text-xl">Categorías</h2>
        {categories.length === 0 && (
          <div className="border border-dashed border-line p-5 flex flex-col gap-3 items-start">
            <p className="text-sm text-ink-soft">Todavía no hay categorías. Podéis empezar con las típicas de una boda y luego quitar o renombrar.</p>
            <button type="button" className="admin-small-btn" onClick={addTypical}>
              Crear categorías típicas
            </button>
          </div>
        )}

        <ul className="flex flex-col gap-2">
          {categories.map((category, index) => {
            const budgetCents = parseMoney(category.budget) ?? 0;
            const spent = committed[Number(category.key)] ?? 0;
            const over = budgetCents > 0 && spent > budgetCents;
            return (
              <li key={category.key} className={`border bg-surface/50 p-3 flex flex-wrap items-center gap-2 ${over ? "border-accent" : "border-line"}`}>
                <input
                  className={`${inputClass} flex-1 min-w-[10rem]`}
                  value={category.name}
                  maxLength={80}
                  aria-label="Nombre de la categoría"
                  onChange={(e) => update(category.key, { name: e.target.value })}
                />
                <input
                  className={`${moneyClass} ${invalid(category.budget) ? "border-accent" : ""}`}
                  inputMode="decimal"
                  placeholder="Sin presupuesto"
                  value={category.budget}
                  aria-label={`Presupuesto de ${category.name}`}
                  onChange={(e) => update(category.key, { budget: e.target.value })}
                />
                <span className="text-sm text-ink-soft">€</span>
                <span className={`text-xs tabular-nums w-40 text-right ${over ? "text-accent font-semibold" : "text-ink-soft"}`}>
                  {spent > 0 ? `${formatMoney(spent)} en gastos` : "Sin gastos"}
                  {over && ` · +${formatMoney(spent - budgetCents)}`}
                </span>
                <div className="flex gap-1">
                  <button type="button" className="admin-small-btn" aria-label="Subir" disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                  <button type="button" className="admin-small-btn" aria-label="Bajar" disabled={index === categories.length - 1} onClick={() => move(index, 1)}>↓</button>
                  <button type="button" className="admin-small-btn" onClick={() => remove(category)}>Borrar</button>
                </div>
              </li>
            );
          })}
        </ul>

        <button type="button" className="admin-small-btn self-start" disabled={categories.length >= MAX_CATEGORIES} onClick={() => add()}>
          + Añadir categoría
        </button>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-display italic text-xl">Quién ha pagado</h2>
        <p className="text-sm text-ink-soft">
          Las personas que ponen dinero. En cada pago hecho de <a href="/admin/gastos/lista" className="underline hover:text-accent">Gastos y pagos</a> se
          elige quién lo pagó, o se deja sin pagador.
        </p>
        <ul className="flex flex-col gap-2">
          {payers.map((payer, index) => (
            <li key={payer.key} className="border border-line bg-surface/50 p-3 flex flex-wrap items-center gap-2">
              <input
                className={`${inputClass} flex-1 min-w-[10rem] ${payer.name.trim() ? "" : "border-accent"}`}
                value={payer.name}
                maxLength={80}
                placeholder="Nombre"
                aria-label="Nombre del pagador"
                onChange={(e) => updatePayer(payer.key, e.target.value)}
              />
              <span className="text-xs text-ink-soft w-28 text-right">
                {(() => {
                  const used = payerUsage[Number(payer.key)] ?? 0;
                  return used === 0 ? "Sin pagos" : used === 1 ? "1 pago" : `${used} pagos`;
                })()}
              </span>
              <div className="flex gap-1">
                <button type="button" className="admin-small-btn" aria-label="Subir" disabled={index === 0} onClick={() => movePayer(index, -1)}>↑</button>
                <button type="button" className="admin-small-btn" aria-label="Bajar" disabled={index === payers.length - 1} onClick={() => movePayer(index, 1)}>↓</button>
                <button type="button" className="admin-small-btn" onClick={() => removePayer(payer)}>Quitar</button>
              </div>
            </li>
          ))}
          {payers.length === 0 && <li className="text-sm text-ink-soft">Nadie en la lista: los pagos irán sin pagador.</li>}
        </ul>
        <button
          type="button"
          className="admin-small-btn self-start"
          disabled={payers.length >= MAX_PAYERS}
          onClick={() => {
            setPayers((all) => [...all, { key: `new-${Date.now().toString(36)}`, name: "" }]);
            change();
          }}
        >
          + Añadir pagador
        </button>
      </section>

      <div className="sticky bottom-0 bg-paper py-4 border-t border-line flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="border border-accent text-accent uppercase text-xs tracking-wider px-6 py-3 hover:bg-accent hover:text-surface transition-colors disabled:opacity-40"
          disabled={!canSave || busy || !dirty || anyInvalid || emptyPayer}
          onClick={save}
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
        {anyInvalid && <span className="text-xs text-accent">Hay un importe que no se entiende (marcado en rojo). Escribidlo como 1500 o 1.500,50.</span>}
        {emptyPayer && <span className="text-xs text-accent">Hay un pagador sin nombre: escribidlo o quitadlo.</span>}
        {dirty && !busy && !anyInvalid && !emptyPayer && <span className="text-xs text-ink-soft">Hay cambios sin guardar.</span>}
        {status && (
          <span className={`text-sm ${status.kind === "ok" ? "text-accent" : "text-ink"}`} role={status.kind === "ok" ? "status" : "alert"}>
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}
