// Tests del menú del panel: qué área y qué página corresponden a cada ruta.
// Ejecutar con: npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let vite, N;
before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  N = await vite.ssrLoadModule("/src/lib/adminNav.ts");
});
after(() => vite?.close());

test("las 7 opciones de siempre están dentro de Web", () => {
  const web = N.ADMIN_AREAS.find((a) => a.id === "web");
  assert.deepEqual(
    web.pages.map((p) => p.href),
    ["/admin/textos", "/admin/estructura", "/admin/secciones", "/admin/titulos", "/admin/formulario", "/admin/fotos", "/admin/rsvps"],
  );
  for (const page of web.pages) {
    assert.equal(N.areaOf(page.href)?.id, "web", page.href);
    assert.equal(N.pageOf(page.href)?.href, page.href);
  }
});

test("la página del área y las barras finales", () => {
  assert.equal(N.areaOf("/admin/web")?.id, "web");
  assert.equal(N.pageOf("/admin/web"), undefined, "la portada de Web no es una de sus opciones");
  assert.equal(N.areaOf("/admin/textos/")?.id, "web");
  assert.equal(N.pageOf("/admin/textos/")?.label, "Textos");
});

test("rutas que no son de ningún área", () => {
  assert.equal(N.areaOf("/admin"), undefined);
  assert.equal(N.areaOf("/admin/login"), undefined);
  assert.equal(N.areaOf("/admin/textosx"), undefined, "no confunde prefijos");
});

test("áreas pendientes: Invitados, Gastos, Ceremonia, Celebración, sin enlace", () => {
  const soon = N.ADMIN_AREAS.filter((a) => a.soon);
  assert.deepEqual(soon.map((a) => a.id), ["invitados", "gastos", "ceremonia", "celebracion"]);
  for (const area of soon) assert.equal(area.href, undefined);
  const ids = N.ADMIN_AREAS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
});
