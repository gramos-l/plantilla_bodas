// Tests de /admin/titulos: colores de título, subtítulo y texto, y ocultar.
// Ejecutar con: npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let vite, T;
before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  T = await vite.ssrLoadModule("/src/lib/textStyle.ts");
});
after(() => vite?.close());

// Imita FormData con un objeto plano.
const formOf = (entries) => ({ get: (name) => (name in entries ? entries[name] : null) });

test("sin cambios no genera CSS", () => {
  assert.equal(T.textStyleCss(T.defaultTextStyles()), "");
  const styles = T.textStylesFromForm(formOf({ "title:ceremonia": "#ff0000" }), ["ceremonia"]);
  assert.deepEqual(styles.sections, {}, "un color sin «Cambiar» marcado no se guarda");
});

test("colores por sección y ocultar título/subtítulo", () => {
  const styles = T.textStylesFromForm(
    formOf({
      "title-on:ceremonia": "1", "title:ceremonia": "#AA0000",
      "text-on:ceremonia": "1", "text:ceremonia": "#112233",
      "hide-subtitle:ceremonia": "1",
      "hide-title:contacto": "1",
    }),
    ["ceremonia", "contacto", "confirmar"],
  );
  assert.deepEqual(styles.sections.ceremonia, { title: "#aa0000", subtitle: null, text: "#112233", hideTitle: false, hideSubtitle: true, noHalo: false });
  assert.deepEqual(Object.keys(styles.sections).sort(), ["ceremonia", "contacto"], "confirmar sin cambios no se guarda");
  const css = T.textStyleCss(styles);
  assert.match(css, /#ceremonia \.section-title \{ color: #aa0000; \}/);
  assert.match(css, /#ceremonia, #ceremonia \.parallax-content \{ --color-ink: #112233; --color-ink-soft: #112233; \}/);
  assert.match(css, /#ceremonia \.section-eyebrow \{ display: none; \}/);
  assert.match(css, /#contacto \.section-title \{ display: none; \}/);
  assert.doesNotMatch(css, /confirmar/);
});

test("Inicio usa su propio marcado", () => {
  const styles = T.normalizeTextStyles({
    all: { title: "#000000" },
    sections: { inicio: { title: "#ffffff", subtitle: "#eeeeee", text: "#dddddd", hideSubtitle: true } },
  });
  const css = T.textStyleCss(styles);
  assert.match(css, /#inicio \.hero-title \{ color: #ffffff; \}/);
  assert.match(css, /#inicio \.hero-eyebrow \{ color: #eeeeee; \}/);
  assert.match(css, /#inicio \.hero-content \{ color: #dddddd; \}/);
  assert.match(css, /#inicio \.hero-eyebrow \{ display: none; \}/);
  // «Todas las secciones» va por .section-title, que Inicio no tiene.
  assert.match(css, /^main \.section-title \{ color: #000000; \}/m);
});

test("las reglas generales van antes que las de cada sección", () => {
  const css = T.textStyleCss(T.normalizeTextStyles({ all: { title: "#000000" }, sections: { contacto: { title: "#ffffff" } } }));
  assert.ok(css.indexOf("main .section-title") < css.indexOf("#contacto .section-title"));
});

test("secciones añadidas sí; ids y colores raros se descartan (no se cuela CSS)", () => {
  const styles = T.normalizeTextStyles({
    all: { title: "red; } body { display:none", text: "#12345" },
    sections: {
      "extra-ab12": { hideTitle: true },
      "x} body{display:none": { hideTitle: true },
      "extra-": { hideTitle: true },
      ceremonia: { title: "#zzzzzz", hideTitle: "true" },
    },
  });
  assert.deepEqual(styles.all, { title: null, subtitle: null, text: null });
  assert.deepEqual(Object.keys(styles.sections), ["extra-ab12"]);
  const css = T.textStyleCss(styles);
  assert.equal(css, "#extra-ab12 .section-title { display: none; }");
});

test("JSON guardado basura no rompe", () => {
  for (const raw of [null, 42, "x", [], { sections: [] }, { all: 3, sections: { inicio: null } }]) {
    assert.deepEqual(T.normalizeTextStyles(raw), T.defaultTextStyles());
  }
});

test("quitar el halo: solo en secciones que lo llevan", () => {
  const styles = T.textStylesFromForm(
    formOf({ "no-halo:confirmar": "1", "no-halo:extra-ab12": "1", "no-halo:inicio": "1", "no-halo:contacto": "1" }),
    ["confirmar", "extra-ab12", "inicio", "contacto", "lista-bodas"],
  );
  assert.deepEqual(Object.keys(styles.sections).sort(), ["confirmar", "extra-ab12"], "Inicio y Contacto no tienen halo que quitar");
  const css = T.textStyleCss(styles);
  assert.match(css, /#confirmar \.parallax-content \{ text-shadow: none; \}/);
  assert.match(css, /#extra-ab12 \.parallax-content \{ text-shadow: none; \}/);
  assert.doesNotMatch(css, /lista-bodas/, "sin marcar, el halo se queda");
  assert.equal(T.normalizeTextStyles({ sections: { confirmar: { noHalo: "true" } } }).sections.confirmar, undefined);
});
