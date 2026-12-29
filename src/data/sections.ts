// Única fuente de verdad para el orden de las secciones de la página única.
// La usan Navegacion.astro (menú + resaltado de sección activa) y middleware.ts
// (redirección de las rutas antiguas /nosotros, /preboda, etc. a su ancla).

export type NavLabelKey =
  | "home"
  | "ceremonia"
  | "celebracion"
  | "listaBodas"
  | "confirmar"
  | "informacion"
  | "contacto";

export interface SectionDef {
  /** id del <section> y ancla de navegación, ej. "ceremonia" -> "#ceremonia" */
  id: string;
  /** clave dentro de t.nav para la etiqueta del menú */
  navLabelKey: NavLabelKey;
  /** ruta antigua (sin barra inicial) que esta sección sustituye, para los redirects */
  oldPath: string | null;
  /** si aparece como enlace en el menú de navegación */
  inMenu: boolean;
}

export const sections: SectionDef[] = [
  { id: "inicio", navLabelKey: "home", oldPath: null, inMenu: false },
  { id: "ceremonia", navLabelKey: "ceremonia", oldPath: "ceremonia", inMenu: true },
  // Celebración sustituye a la antigua Recepción: /recepcion lleva aquí.
  { id: "celebracion", navLabelKey: "celebracion", oldPath: "recepcion", inMenu: true },
  { id: "confirmar", navLabelKey: "confirmar", oldPath: "confirmar", inMenu: true },
  // Antes era una página propia; el menú la enlaza aparte, como botón.
  { id: "lista-bodas", navLabelKey: "listaBodas", oldPath: "lista-bodas", inMenu: false },
  { id: "informacion", navLabelKey: "informacion", oldPath: null, inMenu: true },
  { id: "contacto", navLabelKey: "contacto", oldPath: null, inMenu: true },
];

// Rutas de secciones que ya no existen (Nosotros, Preboda, Alojamiento): los
// enlaces antiguos que ya se compartieron llevan al inicio en vez de dar 404.
const removedPaths = ["nosotros", "preboda", "alojamiento"];

/** Mapa "ruta-antigua" -> "id-de-ancla", para los redirects del middleware. */
export const oldPathToAnchor: Record<string, string> = {
  ...Object.fromEntries(removedPaths.map((path) => [path, "inicio"])),
  ...Object.fromEntries(sections.filter((s) => s.oldPath).map((s) => [s.oldPath as string, s.id])),
};
