import { getDb } from "./db";

async function loadSiteContent(): Promise<Record<string, string>> {
  const sql = getDb();
  if (!sql) return {};

  try {
    const rows = (await sql`select key, value from site_content`) as Array<{
      key: string;
      value: string;
    }>;
    return Object.fromEntries(rows.map((row) => [row.key, row.value]));
  } catch {
    return {};
  }
}

/**
 * Todo lo editable de site_content (textos, ajustes de secciones...). Se lee
 * una sola vez por petición y se guarda en Astro.locals, así las secciones de
 * la página no repiten la consulta. No se guarda entre peticiones: lo que se
 * cambia en el panel se ve en la siguiente visita.
 */
export function getSiteContent(locals: App.Locals): Promise<Record<string, string>> {
  locals.siteContent ??= loadSiteContent();
  return locals.siteContent;
}

export interface Photo {
  id: string;
  url: string;
  caption: string | null;
}

export async function getPhotos(): Promise<Photo[]> {
  const sql = getDb();
  if (!sql) return [];

  try {
    return (await sql`
      select id, url, caption from photos order by position asc, created_at asc
    `) as Photo[];
  } catch {
    return [];
  }
}
