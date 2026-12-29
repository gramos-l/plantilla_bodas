import { useState } from "react";
import type { CustomSection, CustomTexts, LayoutItem } from "../lib/pageLayout";
import type { LibraryItem } from "../lib/sectionMedia";

// Editor de /admin/estructura: ordenar, mostrar u ocultar, meter en el menú,
// y añadir o borrar secciones de texto. Al guardar manda todo como JSON en un
// campo oculto; el servidor lo valida.

interface Props {
  initial: LayoutItem[];
  labels: Record<string, string>;
  library: LibraryItem[];
  maxCustom: number;
}

const emptyTexts = (): CustomTexts => ({ navLabel: "", eyebrow: "", heading: "", body: "", buttonText: "", buttonHref: "" });

export default function EditorEstructura({ initial, labels, library, maxCustom }: Props) {
  const [items, setItems] = useState<LayoutItem[]>(initial);
  const [open, setOpen] = useState<string | null>(null);
  const customCount = items.filter((i) => i.custom).length;

  const update = (id: string, change: Partial<LayoutItem>) => setItems((all) => all.map((i) => (i.id === id ? { ...i, ...change } : i)));
  const updateCustom = (item: LayoutItem, change: Partial<CustomSection>) => update(item.id, { custom: { ...item.custom!, ...change } });
  const updateText = (item: LayoutItem, key: keyof CustomTexts, value: string) =>
    updateCustom(item, { texts: { ...item.custom!.texts, [key]: value } });

  // Inicio (posición 0) no se mueve.
  const move = (index: number, delta: number) =>
    setItems((all) => {
      const target = index + delta;
      if (index === 0 || target < 1 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });

  const add = () => {
    const id = `extra-${Date.now().toString(36)}`;
    const section: CustomSection = {
      image: null,
      opacity: 100,
      veil: 50,
      background: "paper",
      texts: { ...emptyTexts(), heading: "Nueva sección" },
    };
    setItems((all) => [...all, { id, visible: true, inMenu: false, custom: section }]);
    setOpen(id);
  };

  const remove = (item: LayoutItem) => {
    const name = item.custom?.texts.heading || "esta sección";
    if (window.confirm(`¿Borrar «${name}»? Se perderán sus textos al guardar.`)) setItems((all) => all.filter((i) => i.id !== item.id));
  };

  return (
    <form method="POST" action="/api/admin/layout" className="flex flex-col gap-3">
      <input type="hidden" name="layout" value={JSON.stringify(items)} />

      {items.map((item, index) => {
        const isInicio = item.id === "inicio";
        const name = item.custom ? item.custom.texts.heading || "Sección sin título" : labels[item.id] ?? item.id;
        return (
          <div key={item.id} className={`border border-line bg-surface/50 ${item.visible ? "" : "opacity-60"}`}>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <span className="w-6 text-right text-xs tabular-nums text-ink-soft">{index + 1}</span>
              <span className="font-display italic text-lg text-ink flex-1 min-w-[10rem]">
                {name}
                {item.custom && <span className="ml-2 not-italic font-sans text-[10px] tracking-wider uppercase text-accent">nueva</span>}
              </span>

              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={item.visible} disabled={isInicio} onChange={(e) => update(item.id, { visible: e.target.checked })} />
                Visible
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={item.inMenu} disabled={isInicio} onChange={(e) => update(item.id, { inMenu: e.target.checked })} />
                {item.id === "confirmar" ? "Botón en el menú" : "En el menú"}
              </label>

              <button type="button" onClick={() => move(index, -1)} disabled={index <= 1} className="admin-small-btn" aria-label={`Subir ${name}`}>
                ↑
              </button>
              <button type="button" onClick={() => move(index, 1)} disabled={isInicio || index === items.length - 1} className="admin-small-btn" aria-label={`Bajar ${name}`}>
                ↓
              </button>
              {item.custom && (
                <>
                  <button type="button" onClick={() => setOpen(open === item.id ? null : item.id)} className="admin-small-btn" aria-expanded={open === item.id}>
                    {open === item.id ? "Cerrar" : "Editar"}
                  </button>
                  <button type="button" onClick={() => remove(item)} className="admin-small-btn">
                    Borrar
                  </button>
                </>
              )}
            </div>

            {item.custom && open === item.id && <CustomEditor item={item} library={library} updateCustom={updateCustom} updateText={updateText} />}
          </div>
        );
      })}

      {customCount < maxCustom ? (
        <button type="button" onClick={add} className="admin-small-btn self-start mt-3">
          + Añadir sección de texto
        </button>
      ) : (
        <p className="text-sm text-ink-soft mt-3">Máximo {maxCustom} secciones nuevas.</p>
      )}

      <div className="sticky bottom-0 bg-paper py-4 mt-6 border-t border-line flex flex-wrap gap-4">
        <button
          type="submit"
          className="border border-accent text-accent uppercase text-xs tracking-wider px-6 py-3 hover:bg-accent hover:text-surface transition-colors"
        >
          Guardar
        </button>
        <button
          type="submit"
          name="reset"
          value="1"
          onClick={(e) => {
            if (!window.confirm("¿Volver a la estructura original? Se borrarán las secciones nuevas.")) e.preventDefault();
          }}
          className="text-xs tracking-wider uppercase text-ink-soft hover:text-accent px-2"
        >
          Volver a la estructura original
        </button>
      </div>
    </form>
  );
}

interface CustomEditorProps {
  item: LayoutItem;
  library: LibraryItem[];
  updateCustom: (item: LayoutItem, change: Partial<CustomSection>) => void;
  updateText: (item: LayoutItem, key: keyof CustomTexts, value: string) => void;
}

function CustomEditor({ item, library, updateCustom, updateText }: CustomEditorProps) {
  const section = item.custom!;
  const fields: Array<[keyof CustomTexts, string, boolean?]> = [
    ["navLabel", "Nombre en el menú"],
    ["eyebrow", "Antetítulo (texto pequeño encima)"],
    ["heading", "Título"],
    ["body", "Texto (deja una línea en blanco entre párrafos)", true],
    ["buttonText", "Texto del botón (opcional)"],
  ];

  return (
    <div className="border-t border-line p-5 flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        {fields.map(([key, label, long]) => (
          <label key={key} className="flex flex-col gap-1">
            <span className="text-xs tracking-wider uppercase text-ink-soft">{label}</span>
            {long ? (
              <textarea
                rows={5}
                value={section.texts[key]}
                onChange={(e) => updateText(item, key, e.target.value)}
                className="border border-line bg-paper px-3 py-2 text-sm text-ink"
              />
            ) : (
              <input value={section.texts[key]} onChange={(e) => updateText(item, key, e.target.value)} className="border border-line bg-paper px-3 py-2 text-sm text-ink" />
            )}
          </label>
        ))}
        <label className="flex flex-col gap-1">
          <span className="text-xs tracking-wider uppercase text-ink-soft">Enlace del botón</span>
          <input
            value={section.texts.buttonHref}
            onChange={(e) => updateText(item, "buttonHref", e.target.value)}
            placeholder="https://…  ·  #confirmar  ·  mailto:…"
            className="border border-line bg-paper px-3 py-2 text-sm text-ink"
          />
        </label>
      </div>

      <div className="flex flex-col gap-3">
        <p className="text-xs tracking-wider uppercase text-ink-soft">Foto de fondo</p>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
          <button
            type="button"
            onClick={() => updateCustom(item, { image: null })}
            className={`aspect-square bg-paper text-[10px] tracking-wider uppercase text-ink-soft border-2 ${section.image === null ? "border-accent" : "border-transparent"}`}
          >
            Sin foto
          </button>
          {library.map((photo) => (
            <button
              type="button"
              key={photo.ref}
              title={photo.label}
              aria-pressed={section.image === photo.ref}
              onClick={() => updateCustom(item, { image: photo.ref })}
              className={`border-2 ${section.image === photo.ref ? "border-accent" : "border-transparent"}`}
            >
              <img src={photo.thumb} alt={photo.label} loading="lazy" className={`aspect-square w-full ${photo.watercolor ? "object-contain bg-paper" : "object-cover"}`} />
            </button>
          ))}
        </div>
        {section.image ? (
          <>
            <Range label="Opacidad de la foto" value={section.opacity} onChange={(opacity) => updateCustom(item, { opacity })} />
            <Range label="Velo" value={section.veil} onChange={(veil) => updateCustom(item, { veil })} />
          </>
        ) : (
          <label className="flex items-center gap-3 text-sm">
            <span className="text-xs tracking-wider uppercase text-ink-soft">Color de fondo</span>
            <select
              value={section.background}
              onChange={(e) => updateCustom(item, { background: e.target.value === "surface" ? "surface" : "paper" })}
              className="border border-line bg-paper px-3 py-2 text-sm"
            >
              <option value="paper">Papel</option>
              <option value="surface">Claro</option>
            </select>
          </label>
        )}
      </div>
    </div>
  );
}

function Range({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <label className="grid grid-cols-[10rem_1fr_3.5rem] items-center gap-3 text-sm">
      <span className="text-xs tracking-wider uppercase text-ink-soft">{label}</span>
      <input type="range" min={0} max={100} step={5} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output className="tabular-nums text-right">{value} %</output>
    </label>
  );
}
