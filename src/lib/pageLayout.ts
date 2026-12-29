// Estructura de la página, editable desde /admin/estructura: qué secciones se
// ven, en qué orden, cuáles van en el menú, y secciones nuevas de texto.
//
// Se guarda como un JSON en site_content (LAYOUT_KEY). Igual que el resto de
// ajustes del panel, al leerlo se valida: lo que no cuadre se descarta y una
// sección fija que falte se añade al final, oculta, para no perderla.

import { getSiteContent } from "./content";
import { sections as builtinSections, type NavLabelKey } from "../data/sections";

export const LAYOUT_KEY = "sections:layout";
export const MAX_CUSTOM = 10;

export interface CustomTexts {
  navLabel: string;
  eyebrow: string;
  heading: string;
  body: string;
  buttonText: string;
  buttonHref: string;
}

export interface CustomSection {
  image: string | null;
  /** 0–100 */
  opacity: number;
  /** 0–100 */
  veil: number;
  /** Color de fondo cuando no hay foto. */
  background: "paper" | "surface";
  texts: CustomTexts;
}

export interface LayoutItem {
  id: string;
  visible: boolean;
  inMenu: boolean;
  /** Solo en las secciones añadidas desde el panel. */
  custom?: CustomSection;
}

/** Nombre en el panel de cada sección fija. */
export const BUILTIN_LABELS: Record<string, string> = {
  inicio: "Inicio",
  ceremonia: "Ceremonia",
  celebracion: "Celebración",
  confirmar: "Confirmar asistencia",
  "lista-bodas": "Lista de bodas",
  informacion: "Información útil",
  contacto: "Contacto",
};

export const navKeyOf = (id: string): NavLabelKey | undefined => builtinSections.find((s) => s.id === id)?.navLabelKey;

export function defaultLayout(): LayoutItem[] {
  return builtinSections.map((s) => ({ id: s.id, visible: true, inMenu: s.id === "lista-bodas" ? true : s.inMenu }));
}

const str = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const pct = (value: unknown, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n))) : fallback;
};
const isImageRef = (value: unknown): value is string =>
  typeof value === "string" && (/^asset:[\w.-]+$/.test(value) || /^photo:[\w-]+$/.test(value));

/** Solo enlaces seguros: anclas de la página, rutas propias, http(s), mailto y tel. */
export function safeHref(value: string): string {
  return /^(#[\w-]+|\/[^\s]*|https?:\/\/[^\s]+|mailto:[^\s]+|tel:[+\d\s-]+)$/i.test(value) ? value : "";
}

/**
 * Acepta los textos de una sección o el formato antiguo bilingüe
 * { es: {...}, en: {...} }: de ese se queda cada texto en español, o en
 * inglés si el español estaba vacío.
 */
function normalizeTexts(raw: unknown): CustomTexts {
  const t = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const legacy = t.es && typeof t.es === "object";
  const es = (legacy ? t.es : t) as Record<string, unknown>;
  const en = (legacy && t.en && typeof t.en === "object" ? t.en : {}) as Record<string, unknown>;
  const pick = (key: keyof CustomTexts, max: number) => str(es[key], max) || str(en[key], max);
  return {
    navLabel: pick("navLabel", 40),
    eyebrow: pick("eyebrow", 80),
    heading: pick("heading", 120),
    body: pick("body", 4000),
    buttonText: pick("buttonText", 60),
    buttonHref: safeHref(pick("buttonHref", 500)),
  };
}

function normalizeCustom(raw: unknown): CustomSection {
  const c = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    image: isImageRef(c.image) ? c.image : null,
    opacity: pct(c.opacity, 100),
    veil: pct(c.veil, 50),
    background: c.background === "surface" ? "surface" : "paper",
    texts: normalizeTexts(c.texts),
  };
}

export function normalizeLayout(raw: unknown): LayoutItem[] {
  if (!Array.isArray(raw)) return defaultLayout();
  const builtinIds = new Set(builtinSections.map((s) => s.id));
  const seen = new Set<string>();
  const items: LayoutItem[] = [];
  let customCount = 0;

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const id = str(e.id, 40);
    if (!id || seen.has(id)) continue;

    if (builtinIds.has(id)) {
      seen.add(id);
      items.push({ id, visible: id === "inicio" ? true : Boolean(e.visible), inMenu: id === "inicio" ? false : Boolean(e.inMenu) });
    } else if (/^extra-[a-z0-9]{1,12}$/.test(id) && customCount < MAX_CUSTOM) {
      seen.add(id);
      customCount++;
      items.push({ id, visible: Boolean(e.visible), inMenu: Boolean(e.inMenu), custom: normalizeCustom(e.custom) });
    }
  }

  // Inicio siempre la primera; una sección fija que no venga se añade oculta.
  const inicio = items.findIndex((i) => i.id === "inicio");
  if (inicio > 0) items.unshift(...items.splice(inicio, 1));
  if (inicio === -1) items.unshift({ id: "inicio", visible: true, inMenu: false });
  for (const s of builtinSections) {
    if (!items.some((i) => i.id === s.id)) items.push({ id: s.id, visible: false, inMenu: s.inMenu });
  }
  return items;
}

export async function getLayout(locals: App.Locals): Promise<LayoutItem[]> {
  const stored = (await getSiteContent(locals))[LAYOUT_KEY];
  if (!stored) return defaultLayout();
  try {
    return normalizeLayout(JSON.parse(stored));
  } catch {
    return defaultLayout();
  }
}

/** La sección a la que lleva el botón destacado del menú: el formulario. */
export const MENU_BUTTON_ID = "confirmar";

/**
 * Qué muestra el menú: los enlaces normales (secciones visibles marcadas «en
 * el menú», en su orden) y si se ve el botón destacado, que va al formulario.
 * Confirmar no sale también como enlace, para no repetirla.
 */
export function menuEntries(layout: LayoutItem[]): { links: LayoutItem[]; showButton: boolean } {
  const shown = layout.filter((item) => item.visible && item.inMenu);
  return {
    links: shown.filter((item) => item.id !== MENU_BUTTON_ID),
    showButton: shown.some((item) => item.id === MENU_BUTTON_ID),
  };
}
