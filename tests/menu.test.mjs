// Tests del menú: enlaces y botón destacado que lleva al formulario.
// Ejecutar con: npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let vite, L;
before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  L = await vite.ssrLoadModule("/src/lib/pageLayout.ts");
});
after(() => vite?.close());

const ids = (items) => items.map((i) => i.id);

test("por defecto: botón al formulario y Confirmar no se repite como enlace", () => {
  const { links, showButton } = L.menuEntries(L.defaultLayout());
  assert.equal(L.MENU_BUTTON_ID, "confirmar");
  assert.equal(showButton, true);
  assert.ok(!ids(links).includes("confirmar"));
  assert.deepEqual(ids(links), ["ceremonia", "celebracion", "lista-bodas", "informacion", "contacto"]);
});

test("Confirmar oculta o fuera del menú: no hay botón", () => {
  const hide = (change) => L.defaultLayout().map((i) => (i.id === "confirmar" ? { ...i, ...change } : i));
  assert.equal(L.menuEntries(hide({ visible: false })).showButton, false);
  assert.equal(L.menuEntries(hide({ inMenu: false })).showButton, false);
});

test("Lista de bodas es un enlace normal que se puede quitar del menú", () => {
  const layout = L.defaultLayout().map((i) => (i.id === "lista-bodas" ? { ...i, inMenu: false } : i));
  const { links, showButton } = L.menuEntries(layout);
  assert.ok(!ids(links).includes("lista-bodas"));
  assert.equal(showButton, true, "quitar la lista de bodas no quita el botón del formulario");
});

test("los enlaces siguen el orden de Estructura, con secciones nuevas incluidas", () => {
  const layout = L.normalizeLayout([
    { id: "inicio", visible: true },
    { id: "contacto", visible: true, inMenu: true },
    { id: "extra-x1", visible: true, inMenu: true, custom: { texts: { heading: "Vestimenta" } } },
    { id: "confirmar", visible: true, inMenu: true },
    { id: "ceremonia", visible: false, inMenu: true },
  ]);
  const { links, showButton } = L.menuEntries(layout);
  assert.deepEqual(ids(links), ["contacto", "extra-x1"]);
  assert.equal(showButton, true);
});
