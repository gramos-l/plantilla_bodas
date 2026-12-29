import { useState } from "react";
import type { ChoiceOption, FieldType, FormField } from "../lib/rsvpForm";

// Editor de /admin/formulario. Trabaja sobre una copia de las preguntas y, al
// guardar, la manda entera como JSON en un campo oculto; el servidor la valida.

interface Props {
  initial: FormField[];
  /** Respuestas ya guardadas en cada hueco (1–15). */
  answers: Record<number, number>;
  slotCount: number;
}

const FIXED = new Set([1, 2]);
const TYPE_LABELS: Record<FieldType, string> = {
  text: "Texto corto",
  textarea: "Texto largo",
  choice: "Opciones",
};

export default function EditorFormulario({ initial, answers, slotCount }: Props) {
  const [fields, setFields] = useState<FormField[]>(initial);

  const used = new Set(fields.map((f) => f.slot));
  const titleCount = (title: string) => fields.filter((f) => f.excelTitle.trim() === title.trim()).length;
  const free = Array.from({ length: slotCount }, (_, i) => i + 1).filter((slot) => !used.has(slot));
  // Un hueco nuevo usa primero uno sin respuestas, para no mezclar datos de preguntas distintas.
  const nextSlot = free.find((slot) => !answers[slot]) ?? free[0];

  const update = (slot: number, change: Partial<FormField>) =>
    setFields((all) => all.map((f) => (f.slot === slot ? { ...f, ...change } : f)));

  const move = (index: number, delta: number) =>
    setFields((all) => {
      const target = index + delta;
      if (target < 0 || target >= all.length) return all;
      const copy = [...all];
      [copy[index], copy[target]] = [copy[target], copy[index]];
      return copy;
    });

  const remove = (slot: number) => setFields((all) => all.filter((f) => f.slot !== slot));

  const add = () => {
    if (nextSlot === undefined) return;
    setFields((all) => [
      ...all,
      {
        slot: nextSlot,
        type: "text",
        required: false,
        label: "Nueva pregunta",
        placeholder: "",
        options: [],
        excelTitle: `Pregunta ${nextSlot}`,
      },
    ]);
  };

  const setType = (field: FormField, type: FieldType) => {
    const options: ChoiceOption[] =
      type === "choice" && field.options.length < 2
        ? [
            { value: "opcion-1", label: "Sí" },
            { value: "opcion-2", label: "No" },
          ]
        : field.options;
    update(field.slot, { type, options });
  };

  const setOption = (field: FormField, index: number, change: Partial<ChoiceOption>) =>
    update(field.slot, { options: field.options.map((o, i) => (i === index ? { ...o, ...change } : o)) });

  const addOption = (field: FormField) => {
    let n = field.options.length + 1;
    while (field.options.some((o) => o.value === `opcion-${n}`)) n++;
    update(field.slot, { options: [...field.options, { value: `opcion-${n}`, label: "" }] });
  };

  return (
    <form method="POST" action="/api/admin/form" className="flex flex-col gap-6">
      <input type="hidden" name="config" value={JSON.stringify(fields)} />

      {fields.map((field, index) => {
        const fixed = FIXED.has(field.slot);
        return (
          <fieldset key={field.slot} className="border border-line bg-surface/50 p-5 flex flex-col gap-4">
            <legend className="px-2 text-xs tracking-wider uppercase text-ink-soft">
              Columna {field.slot} {fixed && "· fija"}
              {answers[field.slot] > 0 && ` · ${answers[field.slot]} respuestas guardadas`}
            </legend>

            <div className="flex flex-wrap items-center gap-3">
              <select
                value={field.type}
                disabled={fixed}
                onChange={(e) => setType(field, e.target.value as FieldType)}
                className="border border-line bg-paper px-3 py-2 text-sm"
                aria-label="Tipo de pregunta"
              >
                {(Object.keys(TYPE_LABELS) as FieldType[]).map((type) => (
                  <option key={type} value={type}>
                    {TYPE_LABELS[type]}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={field.required}
                  disabled={fixed}
                  onChange={(e) => update(field.slot, { required: e.target.checked })}
                />
                Obligatoria
              </label>
              <span className="flex-1" />
              <button type="button" onClick={() => move(index, -1)} disabled={index === 0} className="admin-small-btn" aria-label="Subir">
                ↑
              </button>
              <button
                type="button"
                onClick={() => move(index, 1)}
                disabled={index === fields.length - 1}
                className="admin-small-btn"
                aria-label="Bajar"
              >
                ↓
              </button>
              {!fixed && (
                <button type="button" onClick={() => remove(field.slot)} className="admin-small-btn">
                  Quitar
                </button>
              )}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <TextInput label="Pregunta" value={field.label} onChange={(label) => update(field.slot, { label })} />
              {field.type !== "choice" && (
                <TextInput label="Texto de ayuda (dentro del campo)" value={field.placeholder} onChange={(placeholder) => update(field.slot, { placeholder })} />
              )}
              <div className="flex flex-col gap-1">
                <TextInput label="Título de la columna en el Excel" value={field.excelTitle} onChange={(excelTitle) => update(field.slot, { excelTitle })} />
                {titleCount(field.excelTitle) > 1 && (
                  <p className="text-xs text-accent">Otra pregunta tiene este mismo título: en el Excel no se distinguirán. Mejor uno distinto.</p>
                )}
              </div>
            </div>

            {field.type === "choice" && (
              <div className="flex flex-col gap-2">
                <p className="text-xs tracking-wider uppercase text-ink-soft">Opciones</p>
                {field.options.map((option, i) => (
                  <div key={option.value} className="grid grid-cols-[1fr_auto] gap-2">
                    <input
                      value={option.label}
                      onChange={(e) => setOption(field, i, { label: e.target.value })}
                      aria-label={`Opción ${i + 1}`}
                      className="border border-line bg-paper px-3 py-2 text-sm"
                    />
                    {field.slot !== 2 && field.options.length > 2 ? (
                      <button type="button" onClick={() => update(field.slot, { options: field.options.filter((_, j) => j !== i) })} className="admin-small-btn">
                        Quitar
                      </button>
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
                {field.slot !== 2 && (
                  <button type="button" onClick={() => addOption(field)} className="admin-small-btn self-start">
                    + Añadir opción
                  </button>
                )}
              </div>
            )}
          </fieldset>
        );
      })}

      {nextSlot !== undefined ? (
        <div className="flex flex-col gap-1">
          <button type="button" onClick={add} className="admin-small-btn self-start">
            + Añadir pregunta (columna {nextSlot})
          </button>
          {answers[nextSlot] > 0 && (
            <p className="text-xs text-accent">
              Ojo: la columna {nextSlot} ya tiene {answers[nextSlot]} respuestas de una pregunta anterior; se mezclarían con las nuevas.
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-ink-soft">Las {slotCount} columnas están en uso.</p>
      )}

      <div className="sticky bottom-0 bg-paper py-4 border-t border-line flex flex-wrap gap-4">
        <button
          type="submit"
          className="border border-accent text-accent uppercase text-xs tracking-wider px-6 py-3 hover:bg-accent hover:text-surface transition-colors"
        >
          Guardar
        </button>
        <button type="submit" name="reset" value="1" className="text-xs tracking-wider uppercase text-ink-soft hover:text-accent px-2">
          Volver al formulario original
        </button>
      </div>
    </form>
  );
}

function TextInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs tracking-wider uppercase text-ink-soft">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} className="border border-line bg-paper px-3 py-2 text-sm text-ink" />
    </label>
  );
}
