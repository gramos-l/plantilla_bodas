// Fotos y ajustes visuales de cada sección, editables desde /admin/secciones.
//
// Todo se guarda en un único JSON en site_content (clave MEDIA_KEY). Al leerlo
// se valida y se mezcla con los valores por defecto, así que un JSON viejo o
// incompleto nunca rompe la página: lo que falte o no cuadre usa el defecto.

import type { ImageMetadata } from "astro";
import { getDb } from "./db";
import { getImage } from "astro:assets";
import { getPhotos, getSiteContent } from "./content";

export const MEDIA_KEY = "sections:media";

/** Las imágenes del repo (src/assets), optimizadas por Astro. Clave = nombre de archivo. */
const assetModules = import.meta.glob<{ default: ImageMetadata }>("../assets/*.{webp,png,jpg,jpeg}", { eager: true });
export const ASSETS: Record<string, ImageMetadata> = Object.fromEntries(
  Object.entries(assetModules).map(([path, mod]) => [path.split("/").pop()!, mod.default]),
);

export type SlotKind = "background" | "illustration" | "hero";

export interface SlotDef {
  id: string;
  label: string;
  kind: SlotKind;
  /** Imagen por defecto: "asset:<archivo>" o null (sin foto). */
  defaultImage: string | null;
  /** Sin velo encima de la foto (y sin barra de velo en el panel). */
  noVeil?: boolean;
}

// Mismo orden que en la página.
export const SLOTS: SlotDef[] = [
  { id: "inicio", label: "Inicio", kind: "hero", defaultImage: "asset:portada-manos.webp" },
  { id: "ceremonia", label: "Ceremonia · imagen", kind: "illustration", defaultImage: "asset:capilla.webp" },
  { id: "celebracion", label: "Celebración · imagen", kind: "illustration", defaultImage: "asset:salon-luces.webp" },
  { id: "confirmar", label: "Confirmar asistencia · fondo", kind: "background", defaultImage: "asset:flores-suaves.webp", noVeil: true },
  { id: "lista-bodas", label: "Lista de bodas · fondo", kind: "background", defaultImage: null },
  { id: "informacion", label: "Información útil · fondo", kind: "background", defaultImage: null },
  { id: "contacto", label: "Contacto · fondo", kind: "background", defaultImage: null },
];

export const THEME_COLORS = [
  ["paper", "Papel (fondo y velo)", "#ede6db"],
  ["surface", "Superficie (tarjetas y pie)", "#f8f4ed"],
  ["ink", "Texto", "#2b2420"],
  ["ink-soft", "Texto suave", "#5c5048"],
  ["accent", "Acento", "#b5563c"],
  ["line", "Líneas", "#d8c9ab"],
  ["gold", "Dorado", "#9c7a3c"],
] as const;
export type ThemeColor = (typeof THEME_COLORS)[number][0];

export interface SlotSettings {
  image: string | null;
  /** 0–100: opacidad de la foto. */
  opacity: number;
  /** 0–100: velo color papel encima (en Inicio, intensidad del degradado oscuro). */
  veil: number;
}

export interface MediaSettings {
  slots: Record<string, SlotSettings>;
  /** 0–200, 100 = sin cambio. */
  saturation: number;
  /** 50–150, 100 = sin cambio. */
  brightness: number;
  colors: Partial<Record<ThemeColor, string>>;
}

export function defaultMedia(): MediaSettings {
  return {
    slots: Object.fromEntries(
      SLOTS.map((slot) => [slot.id, { image: slot.defaultImage, opacity: 100, veil: slot.kind === "hero" ? 100 : 50 }]),
    ),
    saturation: 100,
    brightness: 100,
    colors: {},
  };
}

const clamp = (value: unknown, min: number, max: number, fallback: number) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
const isHex = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
const isImageRef = (value: unknown): value is string =>
  typeof value === "string" && (/^asset:[\w.-]+$/.test(value) || /^photo:[\w-]+$/.test(value));

/** Valida cualquier cosa (JSON guardado o formulario) y la convierte en ajustes completos. */
export function normalizeMedia(raw: unknown): MediaSettings {
  const base = defaultMedia();
  const input = (raw && typeof raw === "object" ? raw : {}) as Partial<MediaSettings>;
  const slots = (input.slots && typeof input.slots === "object" ? input.slots : {}) as Record<string, Partial<SlotSettings>>;

  for (const slot of SLOTS) {
    const saved = slots[slot.id];
    if (!saved) continue;
    const target = base.slots[slot.id];
    // Las acuarelas siempre tienen imagen; los fondos pueden quedarse sin foto.
    if (saved.image === null && slot.kind === "background") target.image = null;
    else if (isImageRef(saved.image)) target.image = saved.image;
    target.opacity = clamp(saved.opacity, 0, 100, target.opacity);
    target.veil = clamp(saved.veil, 0, 100, target.veil);
  }

  base.saturation = clamp(input.saturation, 0, 200, 100);
  base.brightness = clamp(input.brightness, 50, 150, 100);
  for (const [key] of THEME_COLORS) {
    const value = input.colors?.[key];
    if (isHex(value)) base.colors[key] = value.toLowerCase();
  }
  return base;
}

export async function getMedia(locals: App.Locals): Promise<MediaSettings> {
  const stored = (await getSiteContent(locals))[MEDIA_KEY];
  if (!stored) return defaultMedia();
  try {
    return normalizeMedia(JSON.parse(stored));
  } catch {
    return defaultMedia();
  }
}

/** Una imagen lista para pintar: del repo (optimizable) o subida desde el panel (URL). */
export type ResolvedImage = { type: "asset"; meta: ImageMetadata } | { type: "url"; url: string };

export async function resolveImage(ref: string | null): Promise<ResolvedImage | null> {
  if (!ref) return null;
  if (ref.startsWith("asset:")) {
    const meta = ASSETS[ref.slice("asset:".length)];
    return meta ? { type: "asset", meta } : null;
  }
  const sql = getDb();
  if (!sql) return null;
  try {
    const rows = (await sql`select url from photos where id = ${ref.slice("photo:".length)}`) as Array<{ url: string }>;
    return rows[0] ? { type: "url", url: rows[0].url } : null;
  } catch {
    return null;
  }
}

/**
 * CSS global con los ajustes: colores del tema, filtros de las fotos y la
 * intensidad del velo de cada sección. Va en un <style> del layout.
 */
export function mediaCss(media: MediaSettings): string {
  const rules: string[] = [];
  const colors = Object.entries(media.colors).map(([key, value]) => `--color-${key}: ${value};`);
  // La tarjeta del formulario fija sus propios colores (ver global.css): se le pasan también.
  if (colors.length) rules.push(`:root, .rsvp-card { ${colors.join(" ")} }`);

  const filters: string[] = [];
  if (media.saturation !== 100) filters.push(`saturate(${media.saturation / 100})`);
  if (media.brightness !== 100) filters.push(`brightness(${media.brightness / 100})`);
  if (filters.length) rules.push(`.parallax-bg-img, .venue-img img { filter: ${filters.join(" ")}; }`);

  for (const slot of SLOTS) {
    const { veil } = media.slots[slot.id];
    if (slot.noVeil) continue;
    if (slot.kind === "hero") rules.push(`#inicio .hero-gradient { opacity: ${veil / 100}; }`);
    else if (slot.kind === "background") rules.push(`#${slot.id} > .parallax-scrim { opacity: ${veil / 100}; }`);
  }
  return rules.join("\n");
}

/** Ajustes e imagen ya resuelta de una sección. */
export async function getSlot(locals: App.Locals, id: string) {
  const settings = (await getMedia(locals)).slots[id];
  let image = await resolveImage(settings.image);
  // Si la foto elegida ya no existe (se borró en Fotos), una acuarela vuelve a
  // la suya por defecto en vez de dejar el hueco vacío.
  const slot = SLOTS.find((s) => s.id === id);
  if (!image && slot && slot.kind !== "background") image = await resolveImage(slot.defaultImage);
  return { settings, image };
}

export interface LibraryItem {
  ref: string;
  label: string;
  thumb: string;
  watercolor: boolean;
}

/** Miniaturas para elegir foto en el panel: imágenes del repo (reducidas por Astro) y fotos subidas. */
export async function getLibrary(): Promise<LibraryItem[]> {
  const assets = await Promise.all(
    Object.entries(ASSETS).map(async ([file, meta]) => ({
      ref: `asset:${file}`,
      label: file.replace(/\.(webp|png|jpe?g)$/, ""),
      thumb: (await getImage({ src: meta, width: 240 })).src,
      watercolor: meta.format === "png",
    })),
  );
  const photos = (await getPhotos()).map((photo) => ({
    ref: `photo:${photo.id}`,
    label: photo.caption || "Foto subida",
    thumb: photo.url,
    watercolor: false,
  }));
  return [...assets, ...photos];
}
