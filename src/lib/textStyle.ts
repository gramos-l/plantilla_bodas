// Colores de títulos, subtítulos y texto, y títulos/subtítulos ocultos,
// editables desde /admin/titulos.
//
// Se guarda como un JSON en site_content (TEXT_STYLE_KEY). Igual que el resto
// de ajustes del panel, al leerlo se valida: un color que no sea #rrggbb o una
// sección con un id raro se descartan. Eso importa porque los ids y colores
// acaban dentro de un <style>: validarlos impide colar CSS desde el JSON.
//
// "Subtítulo" es el antetítulo: la línea pequeña en versalitas encima del título.

import { getSiteContent } from "./content";
import { BUILTIN_LABELS } from "./pageLayout";

export const TEXT_STYLE_KEY = "sections:text-style";

export interface TextColors {
  /** null = el color de siempre. */
  title: string | null;
  subtitle: string | null;
  text: string | null;
}

export interface SectionTextStyle extends TextColors {
  hideTitle: boolean;
  hideSubtitle: boolean;
  /** Quita el halo claro que llevan las letras sobre una foto. */
  noHalo: boolean;
}

export interface TextStyles {
  /** Para todas las secciones menos Inicio (su texto va claro sobre la foto). */
  all: TextColors;
  /** Por sección; manda sobre `all`. Solo se guardan las que cambian algo. */
  sections: Record<string, SectionTextStyle>;
}

export const HERO_ID = "inicio";

/**
 * Secciones sin halo que quitar: Inicio lleva su propia sombra oscura, las
 * de lugar no van sobre foto y Contacto pone el texto en una caja con fondo.
 * El resto (y las añadidas) lo llevan cuando tienen foto (.parallax-content).
 */
const NO_HALO_SECTIONS = new Set([HERO_ID, "ceremonia", "celebracion", "contacto"]);
export const hasHalo = (id: string) => !NO_HALO_SECTIONS.has(id);

/** Colores que se ven si no se cambia nada (para rellenar el selector). */
export const DEFAULT_COLORS: TextColors = { title: "#2b2420", subtitle: "#b5563c", text: "#5c5048" };
export const HERO_DEFAULT_COLORS: TextColors = { title: "#f8f4ed", subtitle: "#f8f4ed", text: "#f8f4ed" };

const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const colorOf = (value: unknown) => (isHex(value) ? value.toLowerCase() : null);
export const isSectionId = (id: string) => id in BUILTIN_LABELS || /^extra-[a-z0-9]{1,12}$/.test(id);

export function emptyStyle(): SectionTextStyle {
  return { title: null, subtitle: null, text: null, hideTitle: false, hideSubtitle: false, noHalo: false };
}

export function defaultTextStyles(): TextStyles {
  return { all: { title: null, subtitle: null, text: null }, sections: {} };
}

const isDefault = (s: SectionTextStyle) =>
  !s.title && !s.subtitle && !s.text && !s.hideTitle && !s.hideSubtitle && !s.noHalo;

export function normalizeTextStyles(raw: unknown): TextStyles {
  const result = defaultTextStyles();
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<Record<keyof TextStyles, unknown>>;
  const all = (input.all && typeof input.all === "object" ? input.all : {}) as Record<string, unknown>;
  result.all = { title: colorOf(all.title), subtitle: colorOf(all.subtitle), text: colorOf(all.text) };

  const sections = (input.sections && typeof input.sections === "object" ? input.sections : {}) as Record<string, unknown>;
  for (const [id, value] of Object.entries(sections)) {
    if (!isSectionId(id) || !value || typeof value !== "object") continue;
    const s = value as Record<string, unknown>;
    const style: SectionTextStyle = {
      title: colorOf(s.title),
      subtitle: colorOf(s.subtitle),
      text: colorOf(s.text),
      hideTitle: s.hideTitle === true,
      hideSubtitle: s.hideSubtitle === true,
      noHalo: s.noHalo === true && hasHalo(id),
    };
    if (!isDefault(style)) result.sections[id] = style;
  }
  return result;
}

/**
 * Lee el formulario de /admin/titulos. Cada color va con una casilla
 * «Cambiar»: si no está marcada, ese color se queda como siempre.
 * Fila "all" = todas las secciones; el resto, una por sección.
 */
export function textStylesFromForm(form: { get(name: string): unknown }, sectionIds: string[]): TextStyles {
  const colors = (row: string) =>
    Object.fromEntries(
      (["title", "subtitle", "text"] as const).map((part) => [
        part,
        form.get(`${part}-on:${row}`) ? String(form.get(`${part}:${row}`) ?? "") : null,
      ]),
    );
  const sections: Record<string, unknown> = {};
  for (const id of sectionIds) {
    sections[id] = {
      ...colors(id),
      hideTitle: form.get(`hide-title:${id}`) === "1",
      hideSubtitle: form.get(`hide-subtitle:${id}`) === "1",
      noHalo: form.get(`no-halo:${id}`) === "1",
    };
  }
  return normalizeTextStyles({ all: colors("all"), sections });
}

export async function getTextStyles(locals: App.Locals): Promise<TextStyles> {
  const stored = (await getSiteContent(locals))[TEXT_STYLE_KEY];
  if (!stored) return defaultTextStyles();
  try {
    return normalizeTextStyles(JSON.parse(stored));
  } catch {
    return defaultTextStyles();
  }
}

/**
 * CSS con los ajustes, para el <style> del layout. Notas:
 * - El texto se cambia redefiniendo --color-ink y --color-ink-soft (los usan
 *   párrafos, direcciones, preguntas...). También en .parallax-content, que
 *   pone tonos más oscuros sobre las fotos. El formulario (.rsvp-card) fija sus
 *   propios colores y no se ve afectado.
 * - El título usa --color-heading (ver global.css), así cambiar el texto no
 *   arrastra al título.
 * - Inicio tiene su propio marcado (.hero-*), por eso va aparte y no lo toca
 *   la fila «todas las secciones».
 * - Las reglas por sección (#id …) pesan más que las generales (main …), así
 *   que una sección siempre manda sobre «todas».
 */
export function textStyleCss(styles: TextStyles): string {
  const rules: string[] = [];
  const { all } = styles;
  if (all.text) rules.push(`main, main .parallax-content { --color-ink: ${all.text}; --color-ink-soft: ${all.text}; }`);
  if (all.title) rules.push(`main .section-title { color: ${all.title}; }`);
  if (all.subtitle) rules.push(`main .section-eyebrow { color: ${all.subtitle}; }`);

  for (const [id, s] of Object.entries(styles.sections)) {
    if (!isSectionId(id)) continue;
    const hero = id === HERO_ID;
    const title = hero ? `#${id} .hero-title` : `#${id} .section-title`;
    const subtitle = hero ? `#${id} .hero-eyebrow` : `#${id} .section-eyebrow`;
    if (s.text) {
      rules.push(
        hero
          ? `#${id} .hero-content { color: ${s.text}; }`
          : `#${id}, #${id} .parallax-content { --color-ink: ${s.text}; --color-ink-soft: ${s.text}; }`,
      );
    }
    if (s.title) rules.push(`${title} { color: ${s.title}; }`);
    if (s.subtitle) rules.push(`${subtitle} { color: ${s.subtitle}; }`);
    if (s.hideTitle) rules.push(`${title} { display: none; }`);
    if (s.hideSubtitle) rules.push(`${subtitle} { display: none; }`);
    if (s.noHalo && hasHalo(id)) rules.push(`#${id} .parallax-content { text-shadow: none; }`);
  }
  return rules.join("\n");
}
