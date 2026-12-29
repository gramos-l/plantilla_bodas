// Tests de Invitados: lectura de Excel/CSV, reconocimiento de columnas,
// modelo descargable y cálculo de ocupación de las mesas.
// Ejecutar con: npm test   (sin base de datos)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let vite, G, R, X;

before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  G = await vite.ssrLoadModule("/src/lib/guests.ts");
  R = await vite.ssrLoadModule("/src/lib/xlsxRead.ts");
  X = await vite.ssrLoadModule("/src/lib/xlsx.ts");
});
after(() => vite?.close());

// Un .xlsx como los que guarda Excel: textos en sharedStrings (uno con formato,
// partido en dos <r>), números, celdas vacías sin escribir, una fila que se
// salta, entidades XML y la hoja en una ruta que no es sheet1.xml.
function excelLikeFile() {
  const sheet = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="20"/></cols><sheetData>
<row r="1" spans="1:5"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="E1" t="s"><v>3</v></c></row>
<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>600123456</v></c><c r="D2" s="1"/><c r="E2" t="s"><v>6</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>Pepe &amp; Co</t></is></c><c r="E4" t="s"><v>7</v></c></row>
</sheetData></worksheet>`;
  const shared = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="8" uniqueCount="8">
<si><t>Nombre</t></si><si><t>Apellidos</t></si><si><t>Móvil</t></si><si><t>Observaciones</t></si>
<si><r><rPr><b/></rPr><t>María</t></r><r><t xml:space="preserve"> José</t></r></si>
<si><t>López Núñez</t></si><si><t>Celíaca &lt;sin gluten&gt;</t></si><si><t>Vegano</t></si></sst>`;
  return X.zip([
    { name: "[Content_Types].xml", content: "<Types/>" },
    {
      name: "xl/workbook.xml",
      content: `<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Lista" sheetId="1" r:id="rId3"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content: `<Relationships><Relationship Id="rId1" Type="styles" Target="styles.xml"/><Relationship Id="rId3" Type="worksheet" Target="worksheets/hoja7.xml"/></Relationships>`,
    },
    { name: "xl/worksheets/hoja7.xml", content: sheet },
    { name: "xl/sharedStrings.xml", content: shared },
  ]);
}

test("lee un .xlsx con sharedStrings, texto con formato, números y huecos", () => {
  const rows = R.readXlsx(excelLikeFile());
  assert.deepEqual(rows[0], ["Nombre", "Apellidos", "Móvil", "", "Observaciones"]);
  assert.deepEqual(rows[1], ["María José", "López Núñez", "600123456", "", "Celíaca <sin gluten>"]);
  assert.deepEqual(rows[2], [], "la fila 3 no existe en el archivo: queda vacía");
  assert.deepEqual(rows[3], ["Pepe & Co", "", "", "", "Vegano"]);
});

test("un Excel propio: junta Nombre + Apellidos y reconoce títulos con otro nombre", () => {
  const parsed = G.parseGuestRows(R.readXlsx(excelLikeFile()));
  assert.equal(parsed.guests.length, 2);
  assert.deepEqual(parsed.guests[0], {
    name: "María José López Núñez",
    group: "",
    phone: "600123456",
    email: "",
    menu: "",
    allergies: "Celíaca <sin gluten>",
    table: "",
  });
  assert.equal(parsed.guests[1].name, "Pepe & Co");
  assert.deepEqual(parsed.ignoredColumns, []);
});

test("el modelo descargable se vuelve a leer igual y la fila de ejemplo no se importa", () => {
  const sheet = G.templateSheet();
  const file = X.buildXlsx("Invitados", sheet.header, sheet.rows, { lists: [{ column: G.MENU_COLUMN, values: G.MENU_OPTIONS }] });
  const rows = R.readXlsx(file);
  assert.deepEqual(rows[0], G.GUEST_COLUMNS.map((c) => c.title));
  assert.ok(rows[1][0].startsWith(G.EXAMPLE_PREFIX));
  assert.deepEqual(G.parseGuestRows(rows).guests, [], "solo hay ejemplo: nada que importar");

});

test("el modelo lleva el desplegable de Menú en la columna E", () => {
  const sheet = G.templateSheet();
  const file = X.buildXlsx("Invitados", sheet.header, sheet.rows, { lists: [{ column: G.MENU_COLUMN, values: G.MENU_OPTIONS }] });
  const xml = new TextDecoder().decode(R.zipEntries(file).get("xl/worksheets/sheet1.xml")());
  assert.equal(G.GUEST_COLUMNS[G.MENU_COLUMN].title, "Menú");
  assert.match(xml, /<dataValidation type="list"[^>]*sqref="E2:E1000"><formula1>"Adulto,Infantil,Vegetariano,Vegano"<\/formula1>/);
  // Sin opciones no se escribe el bloque (el export de RSVPs no cambia).
  const plain = new TextDecoder().decode(R.zipEntries(X.buildXlsx("x", ["a"], [["1"]])).get("xl/worksheets/sheet1.xml")());
  assert.ok(!plain.includes("dataValidation"));
});

test("exportar la lista y volver a subirla conserva los datos y la mesa", () => {
  const tables = [{ id: 7, name: "Mesa presidencial", seats: 4 }];
  const guests = [
    { id: 1, name: "Ana Ruiz", group: "Amigos novia", phone: "611", email: "ana@x.es", menu: "Vegetariano", allergies: "", tableId: 7 },
    { id: 2, name: "Luis Gil", group: "", phone: "", email: "", menu: "", allergies: "Marisco", tableId: null },
  ];
  const sheet = G.guestSheet(guests, tables);
  const parsed = G.parseGuestRows(R.readXlsx(X.buildXlsx("Invitados", sheet.header, sheet.rows)));
  assert.equal(parsed.guests.length, 2);
  assert.equal(parsed.guests[0].table, "Mesa presidencial");
  assert.equal(parsed.guests[0].menu, "Vegetariano");
  assert.equal(parsed.guests[1].table, "");
  assert.equal(parsed.guests[1].allergies, "Marisco");
});

test("CSV con ; comillas y saltos de línea, y CSV de Excel en Windows-1252", () => {
  const rows = R.readCsv('Nombre y apellidos;Grupo;Alergias / notas\r\n"Ruiz; Ana";Familia;"Dice ""hola""\nen dos líneas"\r\nLuis;;\r\n');
  assert.deepEqual(rows[0], ["Nombre y apellidos", "Grupo", "Alergias / notas"]);
  assert.deepEqual(rows[1], ["Ruiz; Ana", "Familia", 'Dice "hola"\nen dos líneas']);
  const parsed = G.parseGuestRows(rows);
  assert.equal(parsed.guests.length, 2);
  assert.equal(parsed.guests[0].allergies, 'Dice "hola" en dos líneas', "los saltos de línea se juntan");

  // «Núñez» en Windows-1252: ú = 0xFA, ñ = 0xF1 (no es UTF-8 válido).
  const latin = new Uint8Array([0x4e, 0xfa, 0xf1, 0x65, 0x7a]);
  assert.equal(R.decodeText(latin), "Núñez");
  // UTF-8 con BOM.
  assert.equal(R.decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x41])), "A");
  // Separador coma.
  assert.deepEqual(R.readCsv("a,b\n1,2"), [["a", "b"], ["1", "2"]]);
});

test("títulos más abajo, filas sin nombre y columnas desconocidas", () => {
  const parsed = G.parseGuestRows([
    [],
    ["", ""],
    ["NOMBRE Y APELLIDOS", "Edad", "MENÚ"],
    ["Ana", "30", "Infantil"],
    ["", "12", "Adulto"],
    ["", "", ""],
    ["  Luis   Gil ", "", ""],
  ]);
  assert.equal(parsed.headerRow, 3);
  assert.deepEqual(parsed.guests.map((g) => g.name), ["Ana", "Luis Gil"]);
  assert.deepEqual(parsed.skippedRows, [5], "fila 5 tiene datos pero no nombre");
  assert.deepEqual(parsed.ignoredColumns, ["Edad"]);
});

test("errores: vacío, sin columna de nombre, archivo .xls o que no es Excel", () => {
  assert.throws(() => G.parseGuestRows([[], [""]]), (e) => e.code === "empty");
  assert.throws(() => G.parseGuestRows([["Grupo", "Email"], ["a", "b"]]), (e) => e.code === "no-name-column");
  assert.throws(() => R.readSpreadsheet("lista.xls", new Uint8Array([0xd0, 0xcf])), (e) => e.message === "xls");
  assert.throws(() => R.readXlsx(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22])), (e) => e.message === "not-zip");
  // Un .xlsx con extensión cambiada se reconoce por su contenido (empieza por PK).
  assert.equal(R.readSpreadsheet("lista.txt", excelLikeFile())[0][0], "Nombre");
});

test("al añadir no se repiten nombres (sin tildes ni mayúsculas), tampoco dentro del Excel", () => {
  const incoming = [{ name: "María López" }, { name: "maria lopez" }, { name: "Luis" }, { name: "Ana" }];
  const { fresh, duplicates } = G.withoutDuplicates(incoming, [{ name: "ANA" }]);
  assert.deepEqual(fresh.map((g) => g.name), ["María López", "Luis"]);
  assert.equal(duplicates, 2);
});

test("ocupación: cada mesa con sus sitios, las que se pasan y quién queda sin sentar", () => {
  const tables = [
    { id: 1, name: "Presidencial", seats: 2 },
    { id: 2, name: "Mesa 2", seats: 10 },
  ];
  const guest = (id, tableId) => ({ id, name: `G${id}`, group: "", phone: "", email: "", menu: "", allergies: "", tableId });
  const result = G.occupancy(tables, [guest(1, 1), guest(2, 1), guest(3, 1), guest(4, 2), guest(5, null), guest(6, 99)]);
  assert.equal(result.tables[0].guests.length, 3);
  assert.equal(result.tables[0].over, true);
  assert.equal(result.tables[0].free, -1);
  assert.equal(result.tables[1].free, 9);
  assert.equal(result.tables[1].over, false);
  assert.deepEqual(result.unseated.map((g) => g.id), [5, 6], "una mesa que ya no existe cuenta como sin sentar");
});

test("sitios fuera de rango y datos del navegador", () => {
  assert.equal(G.clampSeats(0), 1);
  assert.equal(G.clampSeats(500), 100);
  assert.equal(G.clampSeats("8"), 8);
  assert.equal(G.clampSeats("abc"), G.DEFAULT_SEATS);
  assert.equal(G.normalizeGuestInput({ name: "   " }), null);
  assert.equal(G.normalizeGuestInput("x"), null);
  assert.equal(G.normalizeGuestInput({ name: "x".repeat(1000) }).name.length, 300);
});
