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

## Variables de entorno

Copia `.env.example` a `.env.local` y rellena:

- `DATABASE_URL`: base de datos Postgres (Neon). Sin ella la web funciona con los textos
  por defecto, pero el panel no puede guardar nada ni el formulario recibir respuestas.
  Las tablas se crean con los scripts de `db/`, en orden.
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
