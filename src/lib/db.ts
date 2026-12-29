import { neon, type NeonQueryFunction } from "@neondatabase/serverless";

let cachedSql: NeonQueryFunction<false, false> | null = null;

export function getDb(): NeonQueryFunction<false, false> | null {
  const url = import.meta.env.DATABASE_URL;
  if (!url) return null;

  if (!cachedSql) {
    cachedSql = neon(url);
  }

  return cachedSql;
}
