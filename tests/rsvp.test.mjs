// Tests del formulario de RSVP, la lectura de respuestas y el Excel.
// Ejecutar con: npm test   (node:test + Vite para cargar el TypeScript; sin base de datos)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { inflateRawSync } from "node:zlib";
import { createServer } from "vite";

let vite, F, D, X;

before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  F = await vite.ssrLoadModule("/src/lib/rsvpForm.ts");
  D = await vite.ssrLoadModule("/src/lib/rsvpData.ts");
  X = await vite.ssrLoadModule("/src/lib/xlsx.ts");
});
after(() => vite?.close());

// Lee un .xlsx generado por buildXlsx y devuelve la hoja como filas de texto.
function readXlsx(bytes) {
  const buf = Buffer.from(bytes);
  const files = {};
  for (let at = 0; buf.readUInt32LE(at) === 0x04034b50; ) {
    const size = buf.readUInt32LE(at + 18), nameLen = buf.readUInt16LE(at + 26), extra = buf.readUInt16LE(at + 28);
    const name = buf.toString("utf8", at + 30, at + 30 + nameLen);
    const start = at + 30 + nameLen + extra;
    files[name] = inflateRawSync(buf.subarray(start, start + size)).toString("utf8");
    at = start + size;
  }
  const unescape = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  const rows = [...files["xl/worksheets/sheet1.xml"].matchAll(/<row [^>]*>(.*?)<\/row>/gs)].map((m) =>
    [...m[1].matchAll(/<t xml:space="preserve">(.*?)<\/t>/gs)].map((c) => unescape(c[1])),
  );
  return { files, rows };
}

const formWith = (fields) => F.normalizeForm(fields);

test("fila sin migración: lee las respuestas guardadas en message (formato actual)", () => {
  const form = F.defaultForm();
  const answers = { 1: "Ana", 2: "yes", 3: "Celíaca", 4: "no", 5: "Línea 1\nLínea 2" };
  const row = D.rowFromDb({ id: 1, created_at: new Date("2027-01-02T10:00:00Z"), lang: "es", name: "Ana", attending: "yes", message: F.encodeFallback(answers) }, form);
  assert.deepEqual([1, 2, 3, 4, 5].map((s) => row.slots[s]), ["Ana", "yes", "Celíaca", "no", "Línea 1\nLínea 2"]);
  assert.equal(row.created_at, "2027-01-02T10:00:00.000Z");
});

test("fila sin migración: lee el formato de texto «Título: valor» del primer plan B", () => {
  const form = F.defaultForm();
  const message = "Alergias: Sin lactosa\nAcompañante: Sí\nInformación adicional: Llegamos tarde\ny nos vamos pronto";
  const row = D.rowFromDb({ id: 2, created_at: "2027-01-01", lang: "es", name: "Luis", attending: "no", message }, form);
  assert.equal(row.slots[3], "Sin lactosa");
  assert.equal(row.slots[4], "Sí");
  assert.equal(row.slots[5], "Llegamos tarde\ny nos vamos pronto");
  assert.equal(D.cellValue({ slot: 4, title: "Acompañante", field: form.find((f) => f.slot === 4) }, row), "Sí");
});

test("fila antigua: allergies y mensaje libre van a sus huecos", () => {
  const row = D.rowFromDb({ id: 3, created_at: "2026-01-01", lang: "en", name: "Jo", attending: "yes", allergies: "Nuts", message: "See you there!" }, F.defaultForm());
  assert.equal(row.slots[3], "Nuts");
  assert.equal(row.slots[5], "See you there!");
});

test("con migración: las columnas field_XX mandan sobre message", () => {
  const row = D.rowFromDb(
    { id: 4, created_at: "2027-01-01", lang: "es", name: "Ana", attending: "yes", field_01: "Ana", field_02: "yes", field_03: "Ninguna", message: F.encodeFallback({ 3: "Otra cosa", 7: "Extra" }) },
    F.defaultForm(),
  );
  assert.equal(row.slots[3], "Ninguna");
  assert.equal(row.slots[7], "Extra");
});

test("la API valida: obligatorios, opciones inexistentes y respuestas recortadas", () => {
  const form = F.defaultForm();
  assert.equal(F.validateAnswers(form, { 1: "Ana", 2: "quizás" }).ok, false);
  assert.equal(F.validateAnswers(form, { 2: "yes" }).ok, false);
  const ok = F.validateAnswers(form, { 1: "  Ana  ", 2: "no", 4: "tal vez", 3: "x".repeat(5000) });
  assert.equal(ok.ok, true);
  assert.equal(ok.answers[1], "Ana");
  assert.equal(ok.answers[4], null);
  assert.equal(ok.answers[3].length, 2000);
});

test("quitar una pregunta con respuestas no las esconde", () => {
  const form = F.defaultForm();
  const rows = [D.rowFromDb({ id: 5, created_at: "2027-01-01", lang: "es", name: "A", attending: "yes", message: F.encodeFallback({ 3: "Celíaca" }) }, form)];
  const columns = D.rsvpColumns(form.filter((f) => f.slot !== 3), rows);
  const extra = columns.find((c) => c.slot === 3);
  assert.ok(extra, "la columna 3 sigue apareciendo");
  assert.equal(D.cellValue(extra, rows[0]), "Celíaca");
});

test("Excel con 500 respuestas: archivo válido y celdas idénticas a los datos", () => {
  const form = formWith([
    ...F.defaultForm(),
    { slot: 9, type: "choice", required: false, label: { es: "Menú", en: "Menu" }, placeholder: { es: "", en: "" },
      options: [{ value: "carne", es: "Carne", en: "Meat" }, { value: "pescado", es: "Pescado", en: "Fish" }], excelTitle: "Menú" },
  ]);
  const raros = ["", "Celíaca", "🎉 ¡Qué ilusión!", "<frutos secos> & leche", "=SUMA(A1:A9)", '"comillas"', "a\nb\nc", "\u0007control"];
  const rows = Array.from({ length: 500 }, (_, i) => {
    const r = F.validateAnswers(form, { 1: `Invitado ${i}`, 2: i % 3 ? "yes" : "no", 3: raros[i % raros.length], 4: i % 2 ? "yes" : "", 5: raros[(i + 3) % raros.length], 9: i % 4 ? "carne" : "pescado" });
    assert.equal(r.ok, true);
    return D.rowFromDb({ id: i, created_at: new Date(Date.UTC(2027, 0, 1, 0, i)), lang: "es", name: r.answers[1], attending: r.answers[2], message: F.encodeFallback(r.answers) }, form);
  });
  const columns = D.rsvpColumns(form, rows);
  const header = columns.map((c) => c.title);
  const body = rows.map((row) => columns.map((c) => D.cellValue(c, row)));
  const { files, rows: read } = readXlsx(X.buildXlsx("Confirmaciones", header, body));

  for (const name of ["[Content_Types].xml", "_rels/.rels", "xl/workbook.xml", "xl/_rels/workbook.xml.rels", "xl/worksheets/sheet1.xml", "xl/styles.xml"]) {
    assert.ok(files[name], `falta ${name}`);
  }
  assert.deepEqual(read[0], ["Nombre", "Alergias", "Asistencia", "Acompañante", "Información adicional", "Menú"]);
  assert.equal(read.length, 501);
  // Los caracteres de control no son XML válido: se quitan; el resto, idéntico.
  const expected = body.map((r) => r.map((v) => v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "")));
  assert.deepEqual(read.slice(1), expected);
  assert.equal(read[1][2], "No podré asistir");
  assert.equal(read[2][5], "Carne");
});

test("formato de texto con dos preguntas del mismo título: cada línea a su columna, en orden", () => {
  const form = formWith([
    ...F.defaultForm().filter((f) => f.slot <= 4),
    { slot: 6, type: "text", required: false, label: { es: "Nombre del acompañante", en: "" }, placeholder: { es: "", en: "" }, options: [], excelTitle: "Acompañante" },
  ]);
  const row = D.rowFromDb({ id: 6, created_at: "2027-01-01", lang: "es", name: "A", attending: "yes", message: "Acompañante: Sí\nAcompañante: Novio" }, form);
  assert.equal(row.slots[4], "Sí");
  assert.equal(row.slots[6], "Novio");
});

test("formulario guardado en el formato antiguo bilingüe: se queda el español", () => {
  const form = F.normalizeForm([
    { slot: 1, type: "text", label: { es: "Nombre", en: "Name" }, placeholder: { es: "", en: "Your name" }, excelTitle: "Nombre" },
    { slot: 2, type: "choice", label: { es: "¿Vienes?", en: "Coming?" }, options: [{ value: "yes", es: "Claro", en: "Sure" }, { value: "no", es: "", en: "No way" }], excelTitle: "Asistencia" },
  ]);
  assert.equal(form[0].label, "Nombre");
  assert.equal(form[0].placeholder, "Your name", "si no había español, se usa el inglés");
  assert.deepEqual(form[1].options.map((o) => o.label), ["Claro", "No way"], "cada opción: español, o inglés si estaba vacío");
});

test("sección nueva guardada en el formato antiguo bilingüe: se queda el español", async () => {
  const L = await vite.ssrLoadModule("/src/lib/pageLayout.ts");
  const [, extra] = L.normalizeLayout([
    { id: "inicio", visible: true },
    { id: "extra-a1", visible: true, inMenu: true, custom: { texts: { es: { heading: "Vestimenta", body: "" }, en: { heading: "Dress code", body: "Formal" } } } },
  ]);
  assert.equal(extra.custom.texts.heading, "Vestimenta");
  assert.equal(extra.custom.texts.body, "Formal");
});
