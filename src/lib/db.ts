import postgres from "postgres";

// Conexión a Postgres (Prisma Postgres en producción; cualquier Postgres sirve).
// Se usa como plantilla etiquetada: sql`select ... where id = ${id}`. Los
// valores van siempre como parámetros, nunca pegados al texto de la consulta.
//
// Una sola instancia por proceso: en Vercel (Fluid Compute) se reutiliza entre
// peticiones. Pocas conexiones (los planes gratuitos tienen límite), que se
// cierran solas tras 20 s sin uso. prepare: false para que funcione también
// detrás de un pooler de conexiones.
let cachedSql: postgres.Sql | null = null;

export function getDb(): postgres.Sql | null {
  const url = import.meta.env.DATABASE_URL;
  if (!url) return null;

  if (!cachedSql) {
    cachedSql = postgres(url, { max: 3, idle_timeout: 20, prepare: false });
  }

  return cachedSql;
}
