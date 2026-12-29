import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SEATS, MAX_SEATS, MAX_TABLES, MIN_SEATS, type Guest, type GuestTable } from "../lib/guests";

// Editor de /admin/mesas: crear mesas, cambiar su nombre y su número de sitios
// (cada una el suyo), ordenarlas, y elegir en qué mesa se sienta cada invitado.
// Los cambios se quedan en el navegador hasta pulsar «Guardar»; entonces se
// manda todo junto a /api/admin/tables.

interface Props {
  initialTables: GuestTable[];
  initialGuests: Guest[];
  canSave: boolean;
}

/** Mesa en el editor. `key` es el id (en texto) si ya está guardada, o "new-…" si es nueva. */
interface DraftTable {
  key: string;
  name: string;
  seats: number;
}

const toDraft = (tables: GuestTable[]): DraftTable[] => tables.map((t) => ({ key: String(t.id), name: t.name, seats: t.seats }));
const toSeats = (guests: Guest[]): Record<string, string | null> =>
  Object.fromEntries(guests.map((g) => [String(g.id), g.tableId === null ? null : String(g.tableId)]));
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const clamp = (n: number) => Math.min(MAX_SEATS, Math.max(MIN_SEATS, Math.round(n) || MIN_SEATS));

const inputClass = "border border-line bg-paper px-3 py-2 text-sm text-ink";

/**
 * Menús que no son el normal, para el resumen de cada mesa: «2 Vegetariano · 1 Infantil».
 * «Adulto» y vacío no se cuentan: es lo que lleva casi todo el mundo.
 */
function menuSummary(guests: Guest[]): string {
  const counts = new Map<string, number>();
  for (const { menu } of guests) {
    const name = menu.trim();
    if (!name || name.toLowerCase() === "adulto") continue;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, n]) => `${n} ${name}`).join(" · ");
}

export default function EditorMesas({ initialTables, initialGuests, canSave }: Props) {
  const [guests, setGuests] = useState<Guest[]>(initialGuests);
  const [tables, setTables] = useState<DraftTable[]>(toDraft(initialTables));
  const [seats, setSeats] = useState<Record<string, string | null>>(toSeats(initialGuests));
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [group, setGroup] = useState("");

  // Aviso del navegador si se sale de la página sin guardar.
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

  const guestsAt = useMemo(() => {
    const map = new Map<string | null, Guest[]>();
    for (const guest of guests) {
      const key = seats[String(guest.id)] ?? null;
      const table = key !== null && tables.some((t) => t.key === key) ? key : null;
      map.set(table, [...(map.get(table) ?? []), guest]);
    }
    return map;
  }, [guests, seats, tables]);

  const unseated = guestsAt.get(null) ?? [];
  const groups = [...new Set(unseated.map((g) => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const visibleUnseated = group ? unseated.filter((g) => g.group === group) : unseated;
  const totalSeats = tables.reduce((sum, t) => sum + t.seats, 0);
  const overTables = tables.filter((t) => (guestsAt.get(t.key)?.length ?? 0) > t.seats);

  const updateTable = (key: string, patch: Partial<DraftTable>) => {
    setTables((all) => all.map((t) => (t.key === key ? { ...t, ...patch } : t)));
    change();
  };

  const addTable = () => {
    setTables((all) => [...all, { key: `new-${Date.now().toString(36)}`, name: `Mesa ${all.length + 1}`, seats: DEFAULT_SEATS }]);
    change();
  };

  const removeTable = (table: DraftTable) => {
    const count = guestsAt.get(table.key)?.length ?? 0;
    if (count > 0 && !window.confirm(`«${table.name}» tiene ${plural(count, "invitado", "invitados")}. Se quedarán sin mesa. ¿Borrarla?`)) return;
    setTables((all) => all.filter((t) => t.key !== table.key));
    setSeats((all) => Object.fromEntries(Object.entries(all).map(([g, t]) => [g, t === table.key ? null : t])));
    change();
  };

  const move = (index: number, delta: number) => {
    setTables((all) => {
      const target = index + delta;
      if (target < 0 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });
    change();
  };

  const seat = (guestId: number, tableKey: string | null) => {
    setSeats((all) => ({ ...all, [String(guestId)]: tableKey }));
    change();
  };

  async function save() {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/tables", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tables, seats }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setStatus({ kind: "error", text: data.error ?? "No se ha podido guardar." });
        return;
      }
      // Lo guardado manda: las mesas nuevas ya tienen id.
      setTables(toDraft(data.tables));
      setGuests(data.guests);
      setSeats(toSeats(data.guests));
      setDirty(false);
      setStatus({ kind: "ok", text: data.message });
    } catch {
      setStatus({ kind: "error", text: "Sin conexión. Los cambios siguen aquí: probad a guardar de nuevo." });
    } finally {
      setBusy(false);
    }
  }

  /** Desplegable para elegir la mesa de un invitado, con los sitios libres de cada una. */
  const tableSelect = (guest: Guest, current: string | null) => (
    <select
      className="border border-line bg-paper px-2 py-1 text-xs text-ink max-w-[11rem]"
      value={current ?? ""}
      aria-label={`Mesa de ${guest.name}`}
      onChange={(e) => seat(guest.id, e.target.value || null)}
    >
      <option value="">Sin mesa</option>
      {tables.map((t) => {
        const free = t.seats - (guestsAt.get(t.key)?.length ?? 0);
        return (
          <option key={t.key} value={t.key}>
            {t.name} {t.key === current ? "" : free > 0 ? `(${free} libres)` : "(llena)"}
          </option>
        );
      })}
    </select>
  );

  return (
    <div className="flex flex-col gap-8">
      {/* ---------- Resumen: solo lectura, refleja también los cambios sin guardar ---------- */}
      <section aria-labelledby="resumen-mesas" className="border border-line bg-surface/50 p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="resumen-mesas" className="font-display italic text-xl">Resumen</h2>
          {dirty && <span className="text-xs text-accent">Incluye cambios sin guardar</span>}
        </div>

        <p className="text-sm text-ink-soft">
          {plural(tables.length, "mesa", "mesas")} · {plural(totalSeats, "sitio", "sitios")} · {plural(guests.length, "invitado", "invitados")} ·{" "}
          <span className={unseated.length > 0 ? "text-accent" : ""}>{unseated.length} sin sentar</span>
          {totalSeats < guests.length && tables.length > 0 && <> · <strong className="text-accent">faltan {guests.length - totalSeats} sitios</strong></>}
          {overTables.length > 0 && <> · <strong className="text-accent">{plural(overTables.length, "mesa se pasa", "mesas se pasan")} de sitios</strong></>}
        </p>

        {tables.length === 0 ? (
          <p className="text-sm text-ink-soft">Todavía no hay mesas. Añadidlas más abajo.</p>
        ) : (
          <ol className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {tables.map((table) => {
              const seated = guestsAt.get(table.key) ?? [];
              const over = seated.length > table.seats;
              const special = menuSummary(seated);
              return (
                <li key={table.key} className="flex flex-col gap-1 border-t border-line pt-2">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="font-display italic text-ink">{table.name || "Sin nombre"}</span>
                    <span className={`text-xs tabular-nums whitespace-nowrap ${over ? "text-accent font-semibold" : "text-ink-soft"}`}>
                      {seated.length}/{table.seats}
                      {over ? ` · sobran ${seated.length - table.seats}` : seated.length === table.seats ? " · llena" : ""}
                    </span>
                  </div>
                  {seated.length === 0 ? (
                    <p className="text-xs text-ink-soft">Vacía.</p>
                  ) : (
                    <p className="text-sm text-ink leading-snug">
                      {seated.map((guest, i) => (
                        <span key={guest.id}>
                          {guest.name}
                          {guest.allergies && <span className="text-accent" title={guest.allergies}>*</span>}
                          {i < seated.length - 1 && ", "}
                        </span>
                      ))}
                    </p>
                  )}
                  {special && <p className="text-xs text-ink-soft">{special}</p>}
                </li>
              );
            })}
          </ol>
        )}

        {unseated.length > 0 && tables.length > 0 && (
          <p className="text-sm border-t border-line pt-3">
            <span className="text-accent">Sin mesa ({unseated.length}):</span>{" "}
            <span className="text-ink-soft">{unseated.map((g) => g.name).join(", ")}</span>
          </p>
        )}
      </section>

      {/* ---------- Mesas ---------- */}
      <div className="grid gap-4 sm:grid-cols-2">
        {tables.map((table, index) => {
          const seated = guestsAt.get(table.key) ?? [];
          const over = seated.length > table.seats;
          return (
            <section key={table.key} className={`border bg-surface/50 flex flex-col ${over ? "border-accent" : "border-line"}`}>
              <div className="p-3 flex flex-col gap-2 border-b border-line">
                <div className="flex items-center gap-2">
                  <input
                    className={`${inputClass} flex-1 min-w-0 font-display italic`}
                    value={table.name}
                    aria-label="Nombre de la mesa"
                    maxLength={80}
                    onChange={(e) => updateTable(table.key, { name: e.target.value })}
                  />
                  <button type="button" className="admin-small-btn" aria-label="Subir" disabled={index === 0} onClick={() => move(index, -1)}>↑</button>
                  <button type="button" className="admin-small-btn" aria-label="Bajar" disabled={index === tables.length - 1} onClick={() => move(index, 1)}>↓</button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs tracking-wider uppercase text-ink-soft">Sitios</span>
                  <button type="button" className="admin-small-btn" aria-label="Un sitio menos" disabled={table.seats <= MIN_SEATS} onClick={() => updateTable(table.key, { seats: clamp(table.seats - 1) })}>−</button>
                  <input
                    type="number"
                    className="border border-line bg-paper px-2 py-1 text-sm text-ink w-16 text-center tabular-nums"
                    min={MIN_SEATS}
                    max={MAX_SEATS}
                    value={table.seats}
                    aria-label={`Sitios de ${table.name}`}
                    onFocus={(e) => e.target.select()}
                    onChange={(e) => updateTable(table.key, { seats: clamp(Number(e.target.value)) })}
                  />
                  <button type="button" className="admin-small-btn" aria-label="Un sitio más" disabled={table.seats >= MAX_SEATS} onClick={() => updateTable(table.key, { seats: clamp(table.seats + 1) })}>+</button>
                  <span className={`ml-auto text-sm tabular-nums ${over ? "text-accent font-semibold" : "text-ink-soft"}`}>
                    {seated.length}/{table.seats}
                    {over && ` · sobran ${seated.length - table.seats}`}
                  </span>
                </div>
              </div>

              <ul className="flex-1 divide-y divide-line">
                {seated.map((guest) => (
                  <li key={guest.id} className="flex items-center gap-2 px-3 py-1.5">
                    <span className="flex-1 min-w-0 text-sm truncate" title={[guest.group, guest.menu, guest.allergies].filter(Boolean).join(" · ")}>
                      {guest.name}
                      {guest.allergies && <span className="ml-1 text-accent" title={guest.allergies}>*</span>}
                    </span>
                    {tableSelect(guest, table.key)}
                  </li>
                ))}
                {seated.length === 0 && <li className="px-3 py-3 text-xs text-ink-soft">Vacía.</li>}
              </ul>

              <div className="p-3 border-t border-line flex flex-wrap items-center gap-2">
                {unseated.length > 0 && (
                  <select
                    className="border border-line bg-paper px-2 py-1 text-xs text-ink flex-1 min-w-0"
                    value=""
                    aria-label={`Sentar a alguien en ${table.name}`}
                    onChange={(e) => e.target.value && seat(Number(e.target.value), table.key)}
                  >
                    <option value="">+ Sentar a…</option>
                    {groups.map((g) => (
                      <optgroup key={g} label={g}>
                        {unseated.filter((u) => u.group === g).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                      </optgroup>
                    ))}
                    {unseated.filter((u) => !u.group).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                  </select>
                )}
                <button type="button" className="text-xs tracking-wider uppercase text-ink-soft hover:text-accent ml-auto" onClick={() => removeTable(table)}>
                  Borrar mesa
                </button>
              </div>
            </section>
          );
        })}

        <button
          type="button"
          className="border border-dashed border-line text-ink-soft hover:text-accent hover:border-accent min-h-[8rem] text-xs tracking-wider uppercase disabled:opacity-40"
          disabled={tables.length >= MAX_TABLES}
          onClick={addTable}
        >
          + Añadir mesa
        </button>
      </div>

      {/* ---------- Sin sentar ---------- */}
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display italic text-xl">Sin mesa ({unseated.length})</h2>
          {groups.length > 0 && (
            <select className={inputClass} value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filtrar por grupo">
              <option value="">Todos los grupos</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          )}
        </div>
        {guests.length === 0 ? (
          <p className="text-sm text-ink-soft">
            Todavía no hay invitados. Añadidlos en <a href="/admin/invitados" className="underline hover:text-accent">Lista de invitados</a>.
          </p>
        ) : unseated.length === 0 ? (
          <p className="text-sm text-accent">Todos los invitados tienen mesa.</p>
        ) : (
          <ul className="border border-line divide-y divide-line">
            {visibleUnseated.map((guest) => (
              <li key={guest.id} className="flex flex-wrap items-center gap-2 px-4 py-2">
                <span className="flex-1 min-w-[10rem] text-sm">
                  {guest.name}
                  {guest.group && <span className="ml-2 text-xs text-ink-soft">{guest.group}</span>}
                </span>
                {tables.length > 0 ? tableSelect(guest, null) : <span className="text-xs text-ink-soft">Primero añadid una mesa</span>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---------- Guardar ---------- */}
      <div className="sticky bottom-0 bg-paper py-4 border-t border-line flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="border border-accent text-accent uppercase text-xs tracking-wider px-6 py-3 hover:bg-accent hover:text-surface transition-colors disabled:opacity-40"
          disabled={!canSave || busy || !dirty}
          onClick={save}
        >
          {busy ? "Guardando…" : "Guardar"}
        </button>
        {dirty && !busy && <span className="text-xs text-ink-soft">Hay cambios sin guardar.</span>}
        {status && (
          <span className={`text-sm ${status.kind === "ok" ? "text-accent" : "text-ink"}`} role={status.kind === "ok" ? "status" : "alert"}>
            {status.text}
          </span>
        )}
      </div>
    </div>
  );
}
