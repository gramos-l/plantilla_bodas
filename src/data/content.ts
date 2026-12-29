export const content = {
  meta: {
    title: "Novia & Novio · Nuestra boda",
    description: "Toda la información de nuestra boda.",
  },
  nav: {
    home: "Inicio",
    ceremonia: "Ceremonia",
    celebracion: "Celebración",
    listaBodas: "Lista de bodas",
    confirmar: "Confirmar",
    informacion: "Información",
    contacto: "Contacto",
    // Botón destacado del menú, que lleva al formulario de confirmación.
    rsvpButton: "Confirmar asistencia",
  },
  hero: {
    couple: "Novia & Novio",
    eyebrow: "Ciudad",
    // TODO: fecha real (formato ISO, para la etiqueta <time>).
    weddingDate: "2027-06-12T18:00:00+02:00",
    dateText: "12 · Junio · 2027",
    cta: "Confirmar asistencia",
    discover: "Descubrir",
    discoverLabel: "Bajar a la ceremonia",
  },
  ceremonia: {
    eyebrow: "Nuestra boda",
    heading: "Ceremonia",
    venue: "Nombre de la iglesia",
    address: "Dirección · Ciudad",
    time: "18:00h",
    imageAlt: "Capilla blanca de madera entre árboles",
    mapCta: "Ver en Google Maps",
    mapQuery: "Iglesia",
  },
  celebracion: {
    eyebrow: "Nuestra boda",
    heading: "Celebración",
    venue: "Nombre del lugar de la celebración",
    address: "Dirección · Ciudad",
    imageAlt: "Salón con mesas largas y guirnaldas de luces",
    mapCta: "Ver en Google Maps",
    mapQuery: "Salón de celebraciones",
  },
  listaBodas: {
    eyebrow: "Lista de bodas",
    heading: "Un regalo",
    body: "Vuestra presencia es el mejor regalo. Si además queréis tener un detalle con nosotros, os dejamos por aquí nuestro número de cuenta. Gracias por acompañarnos en el comienzo de esta nueva etapa.",
    // TODO: IBAN real. Se puede poner desde el panel (Textos) sin tocar el código.
    iban: "ES00 0000 0000 0000 0000 0000",
    copy: "Copiar IBAN",
    copied: "Copiado",
  },
  confirmar: {
    eyebrow: "RSVP",
    heading: "Confirmación de asistencia",
    // TODO: fecha límite para confirmar (ej. «15 de mayo de 2027»). Se pone desde
    // el panel; {fecha} en los textos se sustituye por ella y, mientras esté vacía,
    // se usan las versiones «NoDeadline».
    deadline: "",
    body: "Os agradeceríamos que confirmaseis vuestra asistencia antes del {fecha} para poder organizar todos los detalles de nuestro gran día.",
    bodyNoDeadline: "Os agradeceríamos que confirmaseis vuestra asistencia lo antes posible para poder organizar todos los detalles de nuestro gran día.",
    // Las preguntas del formulario se editan en /admin/formulario.
    guest: "Invitado principal",
    submit: "Enviar confirmación",
    success: "¡Gracias! Hemos recibido vuestra confirmación.",
    error: "Algo ha fallado al enviar el formulario. Probad de nuevo en un momento.",
  },
  informacion: {
    eyebrow: "Preguntas frecuentes",
    heading: "Información útil",
    // Una pregunta con la respuesta vacía no se muestra en la web.
    // {fecha} = confirmar.deadline; answerNoDeadline se usa mientras no la haya.
    items: [
      {
        question: "¿A qué hora debo llegar a la ceremonia?",
        answer: "La ceremonia empieza a las 18:00h. Os recomendamos llegar unos 30 minutos antes para poder llegar con calma, encontrar vuestro sitio y disfrutar del inicio de la celebración.",
        answerNoDeadline: "",
      },
      {
        question: "¿Hasta cuándo puedo confirmar asistencia?",
        answer: "Os agradeceríamos que confirmaseis vuestra asistencia antes del {fecha} para poder organizar todos los detalles de nuestro gran día, así como proceder con el envío de las invitaciones.",
        answerNoDeadline: "Os agradeceríamos que confirmaseis vuestra asistencia lo antes posible para poder organizar todos los detalles de nuestro gran día, así como proceder con el envío de las invitaciones.",
      },
      {
        question: "¿Hay aparcamiento?",
        // TODO: aparcamiento. Mientras la respuesta esté vacía, la pregunta no sale.
        answer: "",
        answerNoDeadline: "",
      },
      {
        question: "¿Puedo indicar alergias, menús especiales o necesidades alimentarias?",
        answer: "Por supuesto. Podréis indicarnos cualquier alergia, intolerancia, menú especial o necesidad alimentaria en el formulario de confirmación de asistencia.",
        answerNoDeadline: "",
      },
    ],
  },
  contacto: {
    eyebrow: "Contacto",
    heading: "¿Necesitas algo?",
    body: "Si tenéis cualquier duda antes de la boda, estaremos encantados de ayudaros.",
    // TODO: teléfonos. Mientras estén vacíos se muestra solo el nombre.
    people: [
      { name: "Novia", phone: "" },
      { name: "Novio", phone: "" },
    ],
  },
  footer: {
    monogram: "N & N",
    closing: "Estamos deseando celebrarlo con vosotros.",
    signature: "Novia & Novio",
    place: "Ciudad · 12 junio 2027",
    backToTop: "Volver al inicio",
  },
} as const;
