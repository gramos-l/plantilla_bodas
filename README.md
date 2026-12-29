# barco-y-anita

Plantilla de web de boda: Astro + islas de React + Tailwind, pensada para desplegar en Vercel.
Todos los textos son de ejemplo («Novia», «Novio», direcciones, IBAN de ceros...) y se
cambian desde el panel `/admin`, sin tocar código.

## Desarrollo

```bash
npm install
npm run dev
npm test
```

## Base de datos (Prisma Postgres)

La web usa Postgres con el driver [`postgres`](https://github.com/porsager/postgres) y SQL
directo (sin ORM). En producción, Prisma Postgres:

1. En Vercel, en el proyecto: **Storage → Marketplace → Prisma Postgres → Create**, y
   conectarlo al proyecto. Eso añade las variables de entorno.
2. Comprobar que `DATABASE_URL` es la conexión directa (`postgres://...`), no la de
   Accelerate (`prisma+postgres://...`). Si no, copiar la directa a `DATABASE_URL`.
3. Crear las tablas ejecutando los scripts de `db/` en orden (001, 002, 003, 004), por
   ejemplo con `psql "$DATABASE_URL" -f db/001_rsvps.sql` o desde la consola de Prisma.

Sirve cualquier otro Postgres: solo cambia `DATABASE_URL`.

## Variables de entorno

Copia `.env.example` a `.env.local` (o `vercel env pull .env.local`) y rellena:

- `DATABASE_URL`: conexión a Postgres. Sin ella la web funciona con los textos por
  defecto, pero el panel no puede guardar nada ni el formulario recibir respuestas.
- `BLOB_READ_WRITE_TOKEN`: Vercel Blob, para subir fotos desde el panel.
- `ADMIN_PASSWORD`: contraseña para entrar en `/admin`.
- `ADMIN_SESSION_SECRET`: secreto aleatorio para firmar la cookie de sesión del admin.

## Panel (`/admin`)

- **Textos**: todos los textos de la web (nombres, fecha, lugares, IBAN, teléfonos...).
- **Estructura**: ordenar, ocultar o añadir secciones y elegir cuáles van en el menú.
- **Secciones**: foto, opacidad y velo de cada sección; colores del tema.
- **Títulos y colores**: color de títulos, subtítulos y texto; ocultar títulos; halo de las letras.
- **Formulario**: preguntas del formulario de asistencia y columnas del Excel.
- **Fotos**: subir fotos para usarlas en Secciones.
- **RSVPs**: respuestas, exportar a Excel y borrarlas.

## Imágenes

Las fotos de `src/assets` son de Unsplash, publicadas en Wikimedia Commons con licencia
CC0 (dominio público): se pueden usar sin pedir permiso ni citar al autor. Aun así, aquí
queda de dónde sale cada una:

| Archivo | Autor y fuente |
|---|---|
| anillos.webp | Glen McCallum glen_mccallum, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Wedding_rings_(Unsplash).jpg) |
| capilla.webp | Harry Miller harry_m93, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Small_white_chapel_(Unsplash).jpg) |
| flores-suaves.webp | Alina Sofia alinasofia, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pastel_pink_roses_(Unsplash).jpg) |
| iglesia-bancos.webp | Annie Spratt anniespratt, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Wedding_aisle_in_old_church_(Unsplash).jpg) |
| pasillo-flores.webp | Shardayyy Photography shardayyy, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Aisle_for_a_Wedding_(Unsplash).jpg) |
| portada-manos.webp | Wu Jianxiong yeti, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Bride_and_groom_hold_hands_(Unsplash).jpg) |
| ramo-flores.webp | Jez Timms jeztimms, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Pastel_rose_bouquet_(Unsplash).jpg) |
| salon-luces.webp | Sweet Ice Cream Photography sweeticecreamphotography, Unsplash, vía [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Wedding_reception_tables_and_benches_(Unsplash).jpg) |
