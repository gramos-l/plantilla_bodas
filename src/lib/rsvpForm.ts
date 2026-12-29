// Formulario de confirmación configurable desde /admin/formulario.
//
// La tabla rsvps tiene 15 columnas reservadas (field_01 … field_15, ver
// db/004_rsvps_campos.sql). Cada pregunta del formulario ocupa uno de esos
// huecos para siempre: añadir, quitar o reordenar preguntas no cambia las
// columnas, así que lo ya guardado y la exportación a Excel no se rompen.
//
// Los huecos 1 y 2 son fijos (nombre y asistencia): se puede cambiar su texto,
// pero no quitarlos. Se copian también en las columnas name y attending.

import { getSiteContent } from "./content";

export const FORM_KEY = "rsvp:form";
export const SLOT_COUNT = 15;
export const NAME_SLOT = 1;
export const ATTENDING_SLOT = 2;
const MAX_TEXT = 2000;

export type FieldType = "text" | "textarea" | "choice";

export interface ChoiceOption {
  /** Lo que se guarda en la base de datos; no cambia aunque se cambie el texto. */
  value: string;
  label: string;
}

export interface FormField {
  slot: number;
  type: FieldType;
  required: boolean;
  label: string;
  placeholder: string;
  options: ChoiceOption[];
  /** Título de la columna en el Excel exportado. */
  excelTitle: string;
}

export const slotColumn = (slot: number) => `field_${String(slot).padStart(2, "0")}`;

const yesNo = (yes: string, no: string): ChoiceOption[] => [
  { value: "yes", label: yes },
  { value: "no", label: no },
];

export function defaultForm(): FormField[] {
  return [
    {
      slot: NAME_SLOT,
      type: "text",
      required: true,
      label: "Nombre y apellidos",
      placeholder: "Nombre y apellidos",
      options: [],
      excelTitle: "Nombre",
    },
    {
      slot: 3,
      type: "textarea",
      required: false,
      label: "Alergias, intolerancias o menú especial",
      placeholder: "Indícanos cualquier alergia, intolerancia o menú especial",
      options: [],
      excelTitle: "Alergias",
    },
    {
      slot: ATTENDING_SLOT,
      type: "choice",
      required: true,
      label: "Confirmación de asistencia",
      placeholder: "",
      options: yesNo("Sí, asistiré", "No podré asistir"),
      excelTitle: "Asistencia",
    },
    {
      slot: 4,
      type: "choice",
      required: false,
      label: "¿Vendrás acompañado/a?",
      placeholder: "",
      options: yesNo("Sí", "No"),
      excelTitle: "Acompañante",
    },
    {
      slot: 5,
      type: "textarea",
      required: false,
      label: "Información adicional",
      placeholder: "Si hay cualquier otra información que quieras compartir con nosotros, puedes indicarla aquí.",
      options: [],
      excelTitle: "Información adicional",
    },
  ];
}

const str = (value: unknown, max = 300) => (typeof value === "string" ? value.trim().slice(0, max) : "");
/** Un texto, o el formato antiguo bilingüe { es, en } (se queda el español, o el inglés si no hay). */
const textOf = (value: unknown, max = 300): string => {
  if (typeof value === "string") return str(value, max);
  const v = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  return str(v.es, max) || str(v.en, max);
};

/**
 * Valida una configuración (guardada o enviada desde el panel). Garantiza que:
 * cada hueco aparece una vez como mucho, los huecos 1 y 2 siempre están con su
 * tipo, y una pregunta de opciones tiene al menos dos. Lo inválido se descarta.
 */
export function normalizeForm(raw: unknown): FormField[] {
  if (!Array.isArray(raw)) return defaultForm();
  const defaults = defaultForm();
  const seen = new Set<number>();
  const fields: FormField[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const f = item as Record<string, unknown>;
    const slot = Number(f.slot);
    if (!Number.isInteger(slot) || slot < 1 || slot > SLOT_COUNT || seen.has(slot)) continue;

    const fixed = slot === NAME_SLOT || slot === ATTENDING_SLOT;
    const fallback = defaults.find((d) => d.slot === slot);
    const type: FieldType =
      slot === NAME_SLOT ? "text" : slot === ATTENDING_SLOT ? "choice" : (["text", "textarea", "choice"] as const).find((t) => t === f.type) ?? "text";

    let options: ChoiceOption[] = [];
    if (type === "choice") {
      const rawOptions = Array.isArray(f.options) ? f.options : [];
      options = rawOptions
        .map((o, i) => {
          const opt = (o && typeof o === "object" ? o : {}) as Record<string, unknown>;
          const value = str(opt.value, 40).replace(/[^\w-]/g, "") || `opcion-${i + 1}`;
          return { value, label: textOf(opt.label ?? opt) };
        })
        .filter((o, i, all) => o.label && all.findIndex((x) => x.value === o.value) === i);
      // Asistencia: siempre «yes» y «no» (de eso depende el recuento); solo cambian los textos.
      if (slot === ATTENDING_SLOT) {
        const base = fallback!.options;
        options = base.map((b) => ({ ...b, label: options.find((o) => o.value === b.value)?.label || b.label }));
      }
      if (options.length < 2) continue;
    }

    const label = textOf(f.label) || fallback?.label;
    if (!label) continue;

    seen.add(slot);
    fields.push({
      slot,
      type,
      required: fixed ? true : Boolean(f.required),
      label,
      placeholder: textOf(f.placeholder),
      options,
      excelTitle: str(f.excelTitle, 80) || fallback?.excelTitle || `Campo ${slot}`,
    });
  }

  // Los fijos no pueden faltar: si no venían, se añaden con su texto por defecto.
  for (const slot of [ATTENDING_SLOT, NAME_SLOT]) {
    if (!seen.has(slot)) fields.unshift(defaults.find((d) => d.slot === slot)!);
  }
  return fields;
}

export async function getForm(locals: App.Locals): Promise<FormField[]> {
  const stored = (await getSiteContent(locals))[FORM_KEY];
  if (!stored) return defaultForm();
  try {
    return normalizeForm(JSON.parse(stored));
  } catch {
    return defaultForm();
  }
}

export type Answers = Record<number, string | null>;

/**
 * Comprueba las respuestas recibidas contra la configuración. Devuelve las
 * respuestas limpias por hueco, o el primer error.
 */
export function validateAnswers(form: FormField[], raw: unknown): { ok: true; answers: Answers } | { ok: false; error: string } {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const answers: Answers = {};
  for (const field of form) {
    let value = str(input[String(field.slot)], MAX_TEXT) || null;
    if (value && field.type === "choice" && !field.options.some((o) => o.value === value)) value = null;
    if (field.required && !value) return { ok: false, error: `missing_${slotColumn(field.slot)}` };
    answers[field.slot] = value;
  }
  return { ok: true, answers };
}

/** Lo que se ve de una respuesta: el texto de la opción, o el texto tal cual. */
export function displayAnswer(field: FormField | undefined, value: string | null): string {
  if (!value) return "";
  const option = field?.options.find((o) => o.value === value);
  return option ? option.label : value;
}

// ---------- Respuestas guardadas en «message» ----------
//
// Si la tabla aún no tiene las columnas field_XX (migración 004 sin aplicar),
// la API guarda las respuestas en la columna message con este prefijo + JSON,
// para poder leerlas de vuelta exactamente.
const FALLBACK_PREFIX = "rsvp-json:";

export function encodeFallback(answers: Answers): string {
  return FALLBACK_PREFIX + JSON.stringify({ answers });
}

/**
 * Lee las respuestas que pueda haber en message:
 * - formato con prefijo (el actual);
 * - formato de texto «Título: valor» por línea (el primer plan B, ya usado
 *   en producción), reconocido solo si todas las líneas usan títulos del
 *   formulario;
 * - cualquier otro texto es un mensaje libre antiguo y no se interpreta aquí.
 */
export function decodeMessage(message: string | null, form: FormField[]): Answers | null {
  if (!message) return null;
  if (message.startsWith(FALLBACK_PREFIX)) {
    try {
      const parsed = JSON.parse(message.slice(FALLBACK_PREFIX.length)) as { answers?: Record<string, unknown> };
      const answers: Answers = {};
      for (const [slot, value] of Object.entries(parsed.answers ?? {})) {
        const n = Number(slot);
        if (Number.isInteger(n) && n >= 1 && n <= SLOT_COUNT && typeof value === "string" && value) answers[n] = value;
      }
      return answers;
    } catch {
      return null;
    }
  }

  // Las líneas se escribieron en el orden del formulario. Si dos preguntas
  // comparten título, cada línea va a la primera de ellas que no se ha usado.
  const pending = form.filter((f) => f.slot > ATTENDING_SLOT);
  const answers: Answers = {};
  let current: number | null = null;
  for (const line of message.split("\n")) {
    const match = /^([^:]+): (.*)$/.exec(line);
    const index = match ? pending.findIndex((f) => f.excelTitle === match[1]) : -1;
    if (match && index !== -1) {
      current = pending.splice(index, 1)[0].slot;
      answers[current] = match[2];
    } else if (current !== null) {
      // Un texto largo con saltos de línea sigue en las líneas siguientes.
      answers[current] += "\n" + line;
    } else {
      return null;
    }
  }
  return Object.keys(answers).length ? answers : null;
}
