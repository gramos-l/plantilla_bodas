import { useMemo, useRef, useState } from "react";
import { MENU_OPTIONS, normalizeHeader, withoutDuplicates, type Guest, type GuestInput, type GuestTable, type ParsedGuests } from "../lib/guests";

// Editor de /admin/invitados: importar desde Excel (con vista previa), buscar,
// añadir, editar y borrar invitados. Cada cambio se guarda al momento en
// /api/admin/guests, que devuelve la lista actualizada.

interface Props {
  initial: Guest[];
  tables: GuestTable[];
  canSave: boolean;
}

type Draft = Omit<GuestInput, "table">;
const emptyDraft = (): Draft => ({ name: "", group: "", phone: "", email: "", menu: "", allergies: "" });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const inputClass = "border border-line bg-paper px-3 py-2 text-sm text-ink";
const labelClass = "text-xs tracking-wider uppercase text-ink-soft";
const mainButton = "border border-accent text-accent uppercase text-xs tracking-wider px-5 py-2.5 hover:bg-accent hover:text-surface transition-colors disabled:opacity-40";

export default function EditorInvitados({ initial, tables: initialTables, canSave }: Props) {
  const [guests, setGuests] = useState<Guest[]>(initial);
  const [tables, setTables] = useState<GuestTable[]>(initialTables);
  const tableNames = useMemo(() => new Map(tables.map((t) => [t.id, t.name])), [tables]);
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<(ParsedGuests & { fileName: string }) | null>(null);
  const [search, setSearch] = useState("");
  const [group, setGroup] = useState("");
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft());
  const fileInput = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => [...new Set(guests.map((g) => g.group).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es")), [guests]);
  const menus = useMemo(() => {
    const counts = new Map<string, number>();
    for (const g of guests) counts.set(g.menu || "Sin indicar", (counts.get(g.menu || "Sin indicar") ?? 0) + 1);
    return [...counts];
  }, [guests]);

  const visible = guests.filter((g) => {
    if (group && g.group !== group) return false;
    if (!search) return true;
    const q = normalizeHeader(search);
    return [g.name, g.group, g.phone, g.email, g.allergies].some((v) => normalizeHeader(v).includes(q));
  });

  async function send(body: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setStatus(null);
    try {
      const response = await fetch("/api/admin/guests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setStatus({ kind: "error", text: data.error ?? "No se ha podido guardar." });
        return false;
      }
      setGuests(data.guests);
      setTables(data.tables);
      setStatus({ kind: "ok", text: data.message });
      return true;
    } catch {
      setStatus({ kind: "error", text: "Sin conexión. Probad de nuevo." });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function readFile(file: File) {
    setBusy(true);
    setStatus(null);
    setPreview(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await fetch("/api/admin/guests-parse", { method: "POST", body: form });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setStatus({ kind: "error", text: data.error ?? "No se ha podido leer el archivo." });
      else if (data.guests.length === 0) setStatus({ kind: "error", text: "El archivo no tiene ningún invitado (solo los títulos o la fila de ejemplo)." });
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
    if (mode === "replace" && guests.length > 0) {
      const ok = window.confirm(
        `Se borrarán los ${guests.length} invitados actuales (y su mesa asignada) y se quedarán los ${preview.guests.length} del Excel. ¿Seguir?`,
      );
      if (!ok) return;
    }
    if (await send({ action: "import", mode, guests: preview.guests })) setPreview(null);
  }

  function startEdit(guest: Guest | null) {
    setEditing(guest ? guest.id : "new");
    setDraft(guest ? { name: guest.name, group: guest.group, phone: guest.phone, email: guest.email, menu: guest.menu, allergies: guest.allergies } : emptyDraft());
  }

  async function saveDraft() {
    const ok = editing === "new" ? await send({ action: "add", guest: draft }) : await send({ action: "update", id: editing, guest: draft });
    if (ok) setEditing(null);
  }

  async function remove(guest: Guest) {
    if (window.confirm(`¿Borrar a «${guest.name}»?`)) await send({ action: "delete", id: guest.id });
  }

  async function removeAll() {
    const typed = window.prompt(`Se borrarán los ${guests.length} invitados. Escribe BORRAR para confirmar.`);
    if (typed === null) return;
    if (typed.trim() !== "BORRAR") {
      setStatus({ kind: "error", text: "No se ha borrado nada: hay que escribir BORRAR exactamente." });
      return;
    }
    await send({ action: "delete-all", confirm: "BORRAR" });
  }

  const duplicates = preview ? withoutDuplicates(preview.guests, guests).duplicates : 0;

  const form = (
    <div className="border border-accent/60 bg-surface/50 p-4 flex flex-col gap-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={labelClass}>Nombre y apellidos</span>
          <input className={inputClass} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} autoFocus />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Grupo</span>
          <input className={inputClass} list="grupos-invitados" value={draft.group} onChange={(e) => setDraft({ ...draft, group: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Menú</span>
          <input className={inputClass} list="menus-invitados" value={draft.menu} onChange={(e) => setDraft({ ...draft, menu: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Teléfono</span>
          <input className={inputClass} type="tel" value={draft.phone} onChange={(e) => setDraft({ ...draft, phone: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1">
          <span className={labelClass}>Email</span>
          <input className={inputClass} type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 sm:col-span-2">
          <span className={labelClass}>Alergias y notas</span>
          <input className={inputClass} value={draft.allergies} onChange={(e) => setDraft({ ...draft, allergies: e.target.value })} />
        </label>
      </div>
      <div className="flex flex-wrap gap-3">
        <button type="button" className={mainButton} disabled={busy || !draft.name.trim()} onClick={saveDraft}>
          {editing === "new" ? "Añadir" : "Guardar"}
        </button>
        <button type="button" className="admin-small-btn" onClick={() => setEditing(null)}>
          Cancelar
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-8">
      <datalist id="grupos-invitados">{groups.map((g) => <option key={g} value={g} />)}</datalist>
      <datalist id="menus-invitados">{MENU_OPTIONS.map((m) => <option key={m} value={m} />)}</datalist>

      {status && (
        <p className={`border text-sm px-4 py-3 ${status.kind === "ok" ? "border-accent text-accent" : "border-accent bg-accent/10 text-ink"}`} role={status.kind === "ok" ? "status" : "alert"}>
          {status.text}
        </p>
      )}

      {/* ---------- Importar ---------- */}
      <section className="border border-line bg-surface/50 p-5 flex flex-col gap-4">
        <h2 className="font-display italic text-xl">Importar desde Excel</h2>
        <p className="text-sm text-ink-soft">
          Descargad el modelo, rellenadlo (una fila por invitado) y subidlo. Solo es obligatoria la columna «Nombre y apellidos»; la
          fila de ejemplo no se importa. También vale un .csv o un Excel vuestro, si la primera fila tiene los títulos.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <a href="/api/admin/guests.xlsx?modelo=1" className="admin-small-btn">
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
              <strong>{plural(preview.guests.length, "invitado", "invitados")}</strong> en «{preview.fileName}».
              {duplicates > 0 && ` ${plural(duplicates, "ya está", "ya están")} en la lista: al añadir no se repiten.`}
            </p>
            {preview.ignoredColumns.length > 0 && (
              <p className="text-xs text-ink-soft">Columnas que no se usan: {preview.ignoredColumns.join(", ")}.</p>
            )}
            {preview.skippedRows.length > 0 && (
              <p className="text-xs text-ink-soft">
                Sin nombre, no se importan: {preview.skippedRows.length === 1 ? "fila" : "filas"} {preview.skippedRows.slice(0, 15).join(", ")}
                {preview.skippedRows.length > 15 ? "…" : ""}.
              </p>
            )}
            <div className="overflow-x-auto border border-line">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-line text-left">
                    {["Nombre", "Grupo", "Menú", "Alergias", "Mesa"].map((t) => (
                      <th key={t} className="px-3 py-2 text-[10px] tracking-wider uppercase text-ink-soft">{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.guests.slice(0, 8).map((g, i) => (
                    <tr key={i} className="border-b border-line last:border-0">
                      <td className="px-3 py-1.5">{g.name}</td>
                      <td className="px-3 py-1.5 text-ink-soft">{g.group || "—"}</td>
                      <td className="px-3 py-1.5 text-ink-soft">{g.menu || "—"}</td>
                      <td className="px-3 py-1.5 text-ink-soft">{g.allergies || "—"}</td>
                      <td className="px-3 py-1.5 text-ink-soft">{g.table || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.guests.length > 8 && <p className="text-xs text-ink-soft">… y {preview.guests.length - 8} más.</p>}
            <div className="flex flex-wrap gap-3">
              <button type="button" className={mainButton} disabled={busy || duplicates === preview.guests.length} onClick={() => importPreview("add")}>
                Añadir a la lista
              </button>
              <button type="button" className="admin-small-btn" disabled={busy} onClick={() => importPreview("replace")}>
                Reemplazar la lista
              </button>
              <button type="button" className="admin-small-btn" disabled={busy} onClick={() => setPreview(null)}>
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ---------- Lista ---------- */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="font-display italic text-xl">
            {plural(guests.length, "invitado", "invitados")}
          </h2>
          {guests.length > 0 && (
            <p className="text-xs text-ink-soft">{menus.map(([menu, n]) => `${menu}: ${n}`).join(" · ")}</p>
          )}
        </div>

        <div className="flex flex-wrap gap-3">
          <input className={`${inputClass} flex-1 min-w-[12rem]`} type="search" placeholder="Buscar…" value={search} onChange={(e) => setSearch(e.target.value)} />
          {groups.length > 0 && (
            <select className={inputClass} value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Filtrar por grupo">
              <option value="">Todos los grupos</option>
              {groups.map((g) => <option key={g} value={g}>{g}</option>)}
            </select>
          )}
          <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => startEdit(null)}>
            + Añadir invitado
          </button>
        </div>

        {editing === "new" && form}

        <ul className="border border-line divide-y divide-line">
          {visible.map((guest) =>
            editing === guest.id ? (
              <li key={guest.id} className="p-2">{form}</li>
            ) : (
              <li key={guest.id} className="flex flex-wrap items-start gap-3 px-4 py-3">
                <div className="flex-1 min-w-[12rem]">
                  <p className="text-ink">{guest.name}</p>
                  <p className="text-xs text-ink-soft">
                    {[guest.group, guest.menu, guest.allergies, guest.phone, guest.email].filter(Boolean).join(" · ") || "—"}
                  </p>
                </div>
                <span className={`text-xs ${guest.tableId === null ? "text-ink-soft" : "text-accent"}`}>
                  {guest.tableId === null ? "Sin mesa" : (tableNames.get(guest.tableId) ?? "Mesa")}
                </span>
                <div className="flex gap-2">
                  <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => startEdit(guest)}>
                    Editar
                  </button>
                  <button type="button" className="admin-small-btn" disabled={!canSave || busy || editing !== null} onClick={() => remove(guest)}>
                    Borrar
                  </button>
                </div>
              </li>
            ),
          )}
          {visible.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-ink-soft">
              {guests.length === 0 ? "Todavía no hay invitados. Subid el Excel o añadidlos a mano." : "Nadie coincide con la búsqueda."}
            </li>
          )}
        </ul>

        {guests.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a href="/api/admin/guests.xlsx" className="admin-small-btn">
              Exportar lista a Excel
            </a>
            <button type="button" className="text-xs tracking-wider uppercase text-ink-soft hover:text-accent" disabled={!canSave || busy} onClick={removeAll}>
              Borrar todos
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
