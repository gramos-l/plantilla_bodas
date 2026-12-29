// Textos de la web editables desde /admin/textos.
//
// content.ts tiene los textos por defecto. Cada texto cambiado en el panel se
// guarda en site_content con la clave `text:es:<ruta>` (por ejemplo
// `text:es:ceremonia.heading`) y aquí se mezcla encima. Si en el panel se deja
// vacío, vuelve el texto por defecto. El «es» de la clave viene de cuando la
// web tenía inglés; se mantiene para no perder los textos ya guardados.

import { content } from "../data/content";
import { getSiteContent } from "./content";

/** Las mismas formas que content.ts, pero con string en vez de los literales de `as const`. */
type Widen<T> = T extends string
  ? string
  : T extends readonly (infer U)[]
    ? Widen<U>[]
    : T extends object
      ? { -readonly [K in keyof T]: Widen<T[K]> }
      : T;

export type Texts = Widen<typeof content>;

/** Claves que no son texto para personas y no se editan desde el panel. */
const NOT_EDITABLE = new Set(["weddingDate"]);

const KEY_PREFIX = "text:es:";
export const textKey = (path: string) => `${KEY_PREFIX}${path}`;

export interface TextField {
  path: string;
  /** Texto por defecto, de content.ts. */
  value: string;
}

/** Recorre content.ts y devuelve cada texto editable con su ruta y su valor por defecto. */
export function listTextFields(): TextField[] {
  const fields: TextField[] = [];
  const walk = (node: unknown, path: string[]) => {
    if (typeof node === "string") {
      fields.push({ path: path.join("."), value: node });
      return;
    }
    if (node && typeof node === "object") {
      for (const [key, value] of Object.entries(node)) {
        if (!NOT_EDITABLE.has(key)) walk(value, [...path, key]);
      }
    }
  };
  walk(content, []);
  return fields;
}

/** Textos de la web con los cambios del panel ya aplicados. */
export async function getTexts(locals: App.Locals): Promise<Texts> {
  const overrides = await getSiteContent(locals);
  // Copia para no tocar el objeto compartido de content.ts. El `unknown` es porque
  // `as const` tipa los textos como literales exactos y Texts los ensancha a string.
  const texts = structuredClone(content) as unknown as Texts;

  for (const [key, value] of Object.entries(overrides)) {
    if (!key.startsWith(KEY_PREFIX) || value.trim() === "") continue;
    setPath(texts, key.slice(KEY_PREFIX.length).split("."), value);
  }
  return texts;
}

/** Escribe `value` en la ruta solo si esa ruta ya existe y es un texto (una clave vieja no crea campos nuevos). */
function setPath(target: unknown, path: string[], value: string) {
  let node = target as Record<string, unknown>;
  for (const key of path.slice(0, -1)) {
    const next = node?.[key];
    if (!next || typeof next !== "object") return;
    node = next as Record<string, unknown>;
  }
  const last = path[path.length - 1];
  if (typeof node?.[last] === "string") node[last] = value;
}

/**
 * Sustituye {fecha} por la fecha límite para confirmar. Si todavía no hay fecha,
 * usa el texto alternativo sin fecha, para no publicar un hueco.
 */
export function withDeadline(template: string, withoutDeadline: string, deadline: string): string {
  if (!template.includes("{fecha}")) return template;
  return deadline.trim() ? template.replace("{fecha}", deadline.trim()) : withoutDeadline;
}
