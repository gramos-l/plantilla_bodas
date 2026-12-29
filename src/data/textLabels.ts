// Nombres legibles para el editor de textos del panel (/admin/textos).
// Si falta una etiqueta, el panel muestra la ruta tal cual: no se rompe nada.

export const GROUP_LABELS: Record<string, string> = {
  meta: "Pestaña del navegador y buscadores",
  nav: "Menú",
  hero: "Inicio",
  ceremonia: "Ceremonia",
  celebracion: "Celebración",
  confirmar: "Confirmar asistencia",
  listaBodas: "Lista de bodas",
  informacion: "Información útil",
  contacto: "Contacto",
  footer: "Pie de página",
};

export const KEY_LABELS: Record<string, string> = {
  title: "Título",
  description: "Descripción",
  home: "Inicio",
  ceremonia: "Ceremonia",
  celebracion: "Celebración",
  listaBodas: "Lista de bodas",
  confirmar: "Confirmar",
  informacion: "Información",
  contacto: "Contacto",
  rsvpButton: "Botón destacado (lleva al formulario)",
  couple: "Nombres",
  eyebrow: "Antetítulo",
  heading: "Título",
  dateText: "Fecha (como se lee)",
  cta: "Botón",
  discover: "Texto de «Descubrir»",
  discoverLabel: "«Descubrir» para lector de pantalla",
  venue: "Lugar",
  address: "Dirección",
  time: "Hora",
  imageAlt: "Descripción de la acuarela (accesibilidad)",
  mapCta: "Botón del mapa",
  mapQuery: "Búsqueda en Google Maps",
  body: "Texto",
  bodyNoDeadline: "Texto mientras no hay fecha límite",
  deadline: "Fecha límite para confirmar",
  guest: "Rótulo «Invitado principal»",
  name: "Nombre",
  allergies: "Alergias",
  allergiesPlaceholder: "Ejemplo dentro de «Alergias»",
  attending: "Pregunta de asistencia",
  attendingYes: "Opción «sí»",
  attendingNo: "Opción «no»",
  message: "Información adicional",
  messagePlaceholder: "Ejemplo dentro de «Información adicional»",
  submit: "Botón de enviar",
  success: "Mensaje al enviar bien",
  error: "Mensaje si falla el envío",
  iban: "IBAN",
  copy: "Botón «Copiar IBAN»",
  copied: "Aviso «Copiado»",
  question: "Pregunta",
  answer: "Respuesta (vacía = no se muestra)",
  answerNoDeadline: "Respuesta mientras no hay fecha límite",
  phone: "Teléfono (vacío = no se muestra)",
  monogram: "Monograma",
  closing: "Frase de cierre",
  signature: "Firma",
  place: "Lugar y fecha",
  backToTop: "Volver arriba",
};

/** «informacion.items.1.answer» → «Pregunta 2 · Respuesta». */
export function fieldLabel(path: string): string {
  const parts = path.split(".").slice(1);
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (/^\d+$/.test(part)) {
      const parent = parts[i - 1];
      out[out.length - 1] = `${parent === "people" ? "Persona" : "Pregunta"} ${Number(part) + 1}`;
      continue;
    }
    out.push(KEY_LABELS[part] ?? part);
  }
  return out.join(" · ");
}
