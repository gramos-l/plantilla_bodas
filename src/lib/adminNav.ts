// Menú del panel de administración. Un único sitio para las áreas (Web,
// Invitados, Gastos...) y sus páginas: de aquí salen el menú de arriba, el
// submenú de cada área y las tarjetas de la portada del panel.
//
// Para añadir un área nueva: quitarle `soon` y darle `href` (y `pages` si
// tiene varias páginas).

export interface AdminPage {
  href: string;
  label: string;
  description: string;
}

export interface AdminArea {
  id: string;
  label: string;
  description: string;
  /** Página principal del área. Sin href, el área aún no existe. */
  href?: string;
  /** Páginas del área (submenú). */
  pages?: AdminPage[];
  /** Todavía no está hecha: se muestra como «Próximamente», sin enlace. */
  soon?: boolean;
}

export const ADMIN_AREAS: AdminArea[] = [
  {
    id: "web",
    label: "Web",
    description: "Textos, secciones, fotos, colores y formulario de la web, y las respuestas recibidas.",
    href: "/admin/web",
    pages: [
      { href: "/admin/textos", label: "Textos", description: "Todos los textos de la web: horas, direcciones, IBAN, fecha límite..." },
      { href: "/admin/estructura", label: "Estructura", description: "Ordenar, ocultar o añadir secciones y elegir cuáles salen en el menú." },
      { href: "/admin/secciones", label: "Secciones", description: "Foto de cada sección, opacidad, velo, saturación, brillo y colores." },
      { href: "/admin/titulos", label: "Títulos y colores", description: "Color de títulos, subtítulos y texto, y ocultar títulos o subtítulos." },
      { href: "/admin/formulario", label: "Formulario", description: "Preguntas del formulario de confirmación y títulos de las columnas del Excel." },
      { href: "/admin/fotos", label: "Fotos", description: "Subir fotos para poder elegirlas en Secciones." },
      { href: "/admin/rsvps", label: "RSVPs", description: "Ver quién ha confirmado asistencia, exportar a Excel y borrar respuestas." },
    ],
  },
  {
    id: "invitados",
    label: "Invitados",
    description: "Lista de invitados (también desde Excel) y reparto en mesas.",
    href: "/admin/invitados",
    pages: [
      { href: "/admin/invitados/lista", label: "Lista de invitados", description: "Subir el Excel de invitados, buscarlos, añadirlos o corregirlos." },
      { href: "/admin/invitados/mesas", label: "Mesas", description: "Crear las mesas, cada una con sus sitios, y sentar a cada invitado." },
    ],
  },
  {
    id: "gastos",
    label: "Gastos",
    description: "Presupuesto por categorías, gastos con sus pagos y lo que queda por pagar.",
    href: "/admin/gastos",
    pages: [
      { href: "/admin/gastos/resumen", label: "Resumen", description: "Cuánto lleváis gastado y pagado, cada categoría frente a su presupuesto, próximos pagos y coste por invitado." },
      { href: "/admin/gastos/lista", label: "Gastos y pagos", description: "Cada gasto con su proveedor y sus pagos (señal, resto...). También desde Excel." },
      { href: "/admin/gastos/presupuesto", label: "Presupuesto", description: "El presupuesto total y cuánto le dais a cada categoría." },
    ],
  },
  { id: "ceremonia", label: "Ceremonia", description: "Organización de la ceremonia: lugar, horarios, lecturas y música.", soon: true },
  { id: "celebracion", label: "Celebración", description: "Organización del convite: lugar, menú, proveedores y horarios.", soon: true },
];

/** El área a la que pertenece una ruta del panel (su página principal o una de sus páginas). */
export function areaOf(pathname: string): AdminArea | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  const matches = (href: string) => path === href || path.startsWith(`${href}/`);
  return ADMIN_AREAS.find((area) => (area.href && matches(area.href)) || area.pages?.some((page) => matches(page.href)));
}

/** La página concreta del submenú que corresponde a una ruta, si la hay. */
export function pageOf(pathname: string): AdminPage | undefined {
  const path = pathname.replace(/\/+$/, "") || "/";
  return areaOf(path)?.pages?.find((page) => path === page.href || path.startsWith(`${page.href}/`));
}
