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

test("Invitados: portada del área, Lista y Mesas", () => {
  const area = N.ADMIN_AREAS.find((a) => a.id === "invitados");
  assert.equal(area.soon, undefined);
  assert.equal(area.href, "/admin/invitados");
  assert.deepEqual(area.pages.map((p) => p.href), ["/admin/invitados/lista", "/admin/invitados/mesas"]);
  assert.equal(N.areaOf("/admin/invitados")?.id, "invitados");
  assert.equal(N.pageOf("/admin/invitados"), undefined, "la portada no es una de sus opciones");
  assert.equal(N.pageOf("/admin/invitados/mesas/")?.label, "Mesas");
});

test("Gastos: portada del área, Resumen, Gastos y pagos, Presupuesto", () => {
  const area = N.ADMIN_AREAS.find((a) => a.id === "gastos");
  assert.equal(area.soon, undefined);
  assert.equal(area.href, "/admin/gastos");
  assert.deepEqual(area.pages.map((p) => p.href), ["/admin/gastos/resumen", "/admin/gastos/lista", "/admin/gastos/presupuesto"]);
  assert.equal(N.pageOf("/admin/gastos"), undefined);
  assert.equal(N.pageOf("/admin/gastos/lista")?.label, "Gastos y pagos");
});

test("áreas pendientes: Ceremonia, Celebración, sin enlace", () => {
  const soon = N.ADMIN_AREAS.filter((a) => a.soon);
  assert.deepEqual(soon.map((a) => a.id), ["ceremonia", "celebracion"]);
  for (const area of soon) assert.equal(area.href, undefined);
  const ids = N.ADMIN_AREAS.map((a) => a.id);
  assert.equal(new Set(ids).size, ids.length, "ids únicos");
});
