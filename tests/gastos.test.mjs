// Tests de Gastos: importes y fechas, cálculos (pagado, pendiente, presupuesto,
// próximos pagos, coste por invitado), importación y exportación a Excel.
// Ejecutar con: npm test   (sin base de datos)

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "vite";

let vite, E, R, X;

before(async () => {
  vite = await createServer({ configFile: false, logLevel: "error", server: { middlewareMode: true }, appType: "custom" });
  E = await vite.ssrLoadModule("/src/lib/expenses.ts");
  R = await vite.ssrLoadModule("/src/lib/xlsxRead.ts");
  X = await vite.ssrLoadModule("/src/lib/xlsx.ts");
});
after(() => vite?.close());

const expense = (over = {}) => ({
  id: 1,
  categoryId: null,
  concept: "Gasto",
  supplier: "",
  contact: "",
  notes: "",
  pricing: "fixed",
  totalCents: 0,
  unitCents: 0,
  payments: [],
  ...over,
});
const pay = (amountCents, paid, dueDate = null, payerId = null) => ({ amountCents, dueDate, paid, note: "", payerId });

test("importes: formato español, el de Excel, miles con punto, € y errores", () => {
  const cases = {
    "1.234,56 €": 123456,
    "1234,56": 123456,
    "1234.56": 123456, // celda numérica de Excel
    "1.500": 150000, // miles con punto
    "12.000": 1200000,
    "1.5": 150,
    "1,5": 150,
    "2400": 240000,
    "1 500 €": 150000,
    "1,234,567": 123456700, // miles al estilo inglés
    "1,234,567.89": 123456789,
    "0,1": 10,
    "300 euros": 30000,
    "": null,
    "abc": null,
    "-50": null,
    "1,2,3": null,
  };
  for (const [text, cents] of Object.entries(cases)) assert.equal(E.parseMoney(text), cents, text);
  // Sin errores de coma flotante: 0,1 + 0,2 en céntimos es 30 exacto.
  assert.equal(E.parseMoney("0,1") + E.parseMoney("0,2"), 30);
  assert.equal(E.parseMoney("20000000"), null, "más de 10 millones: fuera de rango");
});

test("formato de importes para mostrar y para editar", () => {
  assert.match(E.formatMoney(123456), /^1\.234,56\s€$/, "punto de miles también con 4 cifras");
  assert.match(E.formatMoney(1234567), /12\.345,67\s€/);
  assert.equal(E.centsToInput(150000), "1500");
  assert.equal(E.centsToInput(150050), "1500,50");
  assert.equal(E.centsToInput(0), "");
  assert.equal(E.parseMoney(E.centsToInput(98765)), 98765, "lo que se muestra se vuelve a leer igual");
});

test("fechas: dd/mm/aaaa, ISO, año corto, número de serie de Excel y fechas imposibles", () => {
  assert.equal(E.parseDate("15/03/2027"), "2027-03-15");
  assert.equal(E.parseDate("5-3-27"), "2027-03-05");
  assert.equal(E.parseDate("2027-03-15"), "2027-03-15");
  assert.equal(E.parseDate("2027-03-15T00:00:00"), "2027-03-15");
  assert.equal(E.parseDate("46461"), "2027-03-15", "número de serie de Excel");
  assert.equal(E.parseDate("31/02/2027"), null, "no existe");
  assert.equal(E.parseDate("15/13/2027"), null);
  assert.equal(E.parseDate("mañana"), null);
  assert.equal(E.parseDate(""), null);
  assert.equal(E.formatDate("2027-03-15"), "15/03/2027");
  assert.equal(E.todayInMadrid(new Date("2026-12-31T23:30:00Z")), "2027-01-01", "medianoche en Madrid, no en UTC");
});

test("estado de un gasto: pagado, pendiente, sin programar, pagado de más y próximo pago", () => {
  const s = E.expenseStatus(expense({ totalCents: 300000, payments: [pay(60000, true), pay(100000, false, "2027-05-01"), pay(50000, false, "2027-04-01")] }), 0);
  assert.equal(s.totalCents, 300000);
  assert.equal(s.paidCents, 60000);
  assert.equal(s.pendingCents, 240000);
  assert.equal(s.scheduledCents, 150000);
  assert.equal(s.unscheduledCents, 90000);
  assert.equal(s.next.dueDate, "2027-04-01", "el más próximo, aunque esté apuntado después");

  const over = E.expenseStatus(expense({ totalCents: 1000, payments: [pay(1500, true)] }), 0);
  assert.equal(over.pendingCents, 0);
  assert.equal(over.overpaidCents, 500);
});

test("precio por invitado: el total sale de la lista", () => {
  const catering = expense({ pricing: "per_guest", unitCents: 9500, totalCents: 999 });
  assert.equal(E.expenseTotal(catering, 120), 1140000);
  assert.equal(E.expenseTotal(catering, 0), 0);
  assert.equal(E.expenseStatus(catering, 100).pendingCents, 950000);
});

test("resumen: categorías frente a presupuesto, sin categoría, próximos pagos y coste por invitado", () => {
  const categories = [
    { id: 1, name: "Finca", budgetCents: 500000 },
    { id: 2, name: "Fotografía", budgetCents: 200000 },
    { id: 3, name: "Flores", budgetCents: 0 },
  ];
  const expenses = [
    expense({ id: 1, categoryId: 1, concept: "Finca", totalCents: 600000, payments: [pay(100000, true), pay(200000, false, "2027-01-10")] }),
    expense({ id: 2, categoryId: 2, concept: "Fotos", totalCents: 150000, payments: [pay(50000, false, "2026-12-01")] }),
    expense({ id: 3, categoryId: null, concept: "Anillos", totalCents: 80000, payments: [pay(80000, true)] }),
    expense({ id: 4, categoryId: 99, concept: "Categoría borrada", totalCents: 1000 }),
    expense({ id: 5, categoryId: 1, concept: "Catering", pricing: "per_guest", unitCents: 10000 }),
  ];
  const s = E.summarize(categories, expenses, 100, 2000000, "2026-12-29");

  assert.equal(s.committedCents, 600000 + 150000 + 80000 + 1000 + 1000000);
  assert.equal(s.paidCents, 180000);
  assert.equal(s.allocatedCents, 700000);

  const finca = s.categories.find((c) => c.category?.id === 1);
  assert.equal(finca.committedCents, 1600000);
  assert.equal(finca.overBudgetCents, 1100000);
  const flores = s.categories.find((c) => c.category?.id === 3);
  assert.equal(flores.overBudgetCents, 0, "sin presupuesto no se pasa");
  const sinCategoria = s.categories.find((c) => c.category === null);
  assert.deepEqual(sinCategoria.expenses.map((e) => e.id), [3, 4], "sin categoría o con una que ya no existe");

  assert.deepEqual(s.upcoming.map((u) => [u.expense.id, u.overdue]), [[2, true], [1, false]], "el vencido primero");
  assert.equal(s.costPerGuestCents, Math.round(s.committedCents / 100));
  assert.equal(E.summarize([], [], 0, 0).costPerGuestCents, null);
  assert.equal(E.summarize(categories, [], 0, 0).categories.some((c) => c.category === null), false, "«Sin categoría» vacío no sale");
});

test("importar: títulos con otro nombre, pagado y próximo pago, por invitado, ejemplo y filas raras", () => {
  const parsed = E.parseExpenseRows([
    ["Partida", "Gasto", "Empresa", "Total", "Por persona", "Ya pagado", "Próximo pago", "Vencimiento", "Color"],
    ["Ejemplo: no", "Ejemplo: Reportaje", "", "100", "", "", "", "", ""],
    ["Finca", "Alquiler", "Finca El Roble", "6.000", "", "1.500", "2.000", "15/05/2027", "verde"],
    ["Catering", "Menú", "Catering Sol", "", "95,50", "", "", "", ""],
    ["Flores", "", "", "300", "", "", "", "", ""],
    ["Música", "DJ", "", "mucho", "", "", "", "", ""],
  ]);
  assert.deepEqual(parsed.ignoredColumns, ["Color"]);
  assert.deepEqual(parsed.skippedRows, [5], "fila 5: sin concepto");
  assert.deepEqual(parsed.badAmountRows, [6], "fila 6: «mucho» no es un importe");
  assert.equal(parsed.expenses.length, 3);

  const [finca, menu, dj] = parsed.expenses;
  assert.equal(finca.category, "Finca");
  assert.equal(finca.supplier, "Finca El Roble");
  assert.equal(finca.totalCents, 600000);
  assert.deepEqual(finca.payments, [
    { amountCents: 150000, dueDate: null, paid: true, note: "Importado", payerId: null, payerName: "" },
    { amountCents: 200000, dueDate: "2027-05-15", paid: false, note: "", payerId: null, payerName: "" },
  ]);
  assert.equal(menu.pricing, "per_guest");
  assert.equal(menu.unitCents, 9550);
  assert.equal(dj.totalCents, 0);

  assert.throws(() => E.parseExpenseRows([["Categoría", "Importe"], ["a", "1"]]), (e) => e.code === "no-concept-column");
  assert.throws(() => E.parseExpenseRows([[]]), (e) => e.code === "empty");
});

test("el modelo se vuelve a leer y no importa nada (solo ejemplo)", () => {
  const sheet = E.expenseTemplateSheet();
  assert.ok(!sheet.header.includes("Pendiente"), "Pendiente solo sale al exportar");
  const rows = R.readXlsx(X.buildXlsx("Gastos", sheet.header, sheet.rows));
  assert.deepEqual(rows[0], sheet.header);
  assert.deepEqual(E.parseExpenseRows(rows).expenses, []);
});

test("exportar y volver a subir: mismo total, pagado y próximo pago; el de por invitado sigue siéndolo", () => {
  const categories = [{ id: 1, name: "Finca", budgetCents: 0 }];
  const list = [
    expense({ id: 1, categoryId: 1, concept: "Alquiler", supplier: "El Roble", totalCents: 600050, payments: [pay(100000, true), pay(50000, true), pay(200000, false, "2027-05-15")] }),
    expense({ id: 2, concept: "Menú", pricing: "per_guest", unitCents: 9550 }),
  ];
  const sheet = E.expenseSheet(categories, list, 80);
  assert.ok(sheet.header.includes("Pendiente"));
  const parsed = E.parseExpenseRows(R.readXlsx(X.buildXlsx("Gastos", sheet.header, sheet.rows)));
  assert.deepEqual(parsed.ignoredColumns, [], "«Pendiente» se reconoce y se ignora sin avisar");

  const [alquiler, menu] = parsed.expenses;
  assert.equal(alquiler.category, "Finca");
  assert.equal(alquiler.totalCents, 600050);
  assert.equal(alquiler.payments[0].amountCents, 150000, "los pagos hechos se juntan en «Pagado»");
  assert.deepEqual(alquiler.payments[1], { amountCents: 200000, dueDate: "2027-05-15", paid: false, note: "", payerId: null, payerName: "" });
  assert.equal(menu.pricing, "per_guest");
  assert.equal(menu.unitCents, 9550);
});

test("al añadir no se repiten (misma categoría y concepto, sin tildes ni mayúsculas)", () => {
  const { fresh, duplicates } = E.expensesWithoutDuplicates(
    [{ category: "Fotografía", concept: "Reportaje" }, { category: "fotografia", concept: "REPORTAJE" }, { category: "Vídeo", concept: "Reportaje" }],
    [{ category: "", concept: "Anillos" }],
  );
  assert.deepEqual(fresh.map((e) => e.category), ["Fotografía", "Vídeo"]);
  assert.equal(duplicates, 1);
});

test("datos del navegador: sin concepto, importes y pagos raros", () => {
  assert.equal(E.normalizeExpenseInput({ concept: "  " }), null);
  const e = E.normalizeExpenseInput({
    concept: "Fotos",
    categoryId: "abc",
    pricing: "otro",
    totalCents: 150000.5,
    unitCents: "95,5",
    payments: [{ amountCents: 0 }, { amountCents: 5000, dueDate: "31/02/2027", paid: "true", payerId: "3" }, "x", { amountCents: 2000, dueDate: "2027-01-01", paid: true, payerId: 7 }],
  });
  assert.equal(e.categoryId, null);
  assert.equal(e.pricing, "fixed");
  assert.equal(e.totalCents, 0, "un número que no es entero de céntimos no vale");
  assert.equal(e.unitCents, 9550, "un texto sí se interpreta");
  assert.deepEqual(e.payments, [
    { amountCents: 5000, dueDate: null, paid: false, note: "", payerId: null, payerName: "" }, // pendiente: sin pagador
    { amountCents: 2000, dueDate: "2027-01-01", paid: true, note: "", payerId: 7, payerName: "" },
  ]);
  assert.equal(E.toCents(-5), 0);
  assert.equal(E.toCents(E.MAX_CENTS + 1), 0);
});

test("quién ha pagado: solo pagos hechos, con los que no tienen pagador aparte", () => {
  const payers = [
    { id: 1, name: "Novia" },
    { id: 2, name: "Novio" },
    { id: 3, name: "Padres novia" },
  ];
  const list = [
    expense({ totalCents: 600000, payments: [pay(150000, true, null, 1), pay(150000, true, null, 2), pay(300000, false, "2027-05-01")] }),
    expense({ totalCents: 200000, payments: [pay(50000, true), pay(100000, true, null, 99)] }), // sin pagador y uno borrado
  ];
  const rows = E.payerTotals(payers, list);
  assert.deepEqual(Object.fromEntries(rows.map((r) => [r.payer?.name ?? "sin", r.paidCents])), {
    Novia: 150000,
    Novio: 150000,
    "Padres novia": 0,
    sin: 150000,
  });
  assert.equal(rows.at(-1).payer, null, "«Sin pagador» va el último");
  assert.equal(E.payerTotals(payers, []).some((r) => r.payer === null), false, "y solo si tiene algo");
});

test("un pago pendiente no lleva pagador, aunque llegue uno", () => {
  assert.equal(E.normalizePayment({ amountCents: 1000, paid: false, payerId: 2 }).payerId, null);
  assert.equal(E.normalizePayment({ amountCents: 1000, paid: true, payerId: 2 }).payerId, 2);
});

test("pagadores por nombre: sin tildes ni mayúsculas, y los desconocidos no se crean", () => {
  const payers = [{ id: 1, name: "Novia" }, { id: 2, name: "Padres del novio" }];
  assert.equal(E.findPayer(payers, "NOVIA"), 1);
  assert.equal(E.findPayer(payers, " padres del  novio "), 2);
  assert.equal(E.findPayer(payers, "Nvia"), null);
  assert.equal(E.findPayer(payers, "Novia, Padres del novio"), null, "varios nombres: sin pagador");
  assert.equal(E.findPayer(payers, ""), null);
});

test("Excel con pagadores: importar «Pagado por», exportar y volver a leer", () => {
  const parsed = E.parseExpenseRows([
    ["Concepto", "Pagado", "Pagado por", "Próximo pago"],
    ["Finca", "1.000", "Novia", "2.000"],
  ]);
  assert.deepEqual(parsed.expenses[0].payments.map((p) => [p.paid, p.payerName]), [[true, "Novia"], [false, ""]]);

  const payers = [{ id: 1, name: "Novia" }, { id: 2, name: "Novio" }];
  const list = [
    expense({ id: 1, concept: "Uno", totalCents: 300000, payments: [pay(100000, true, null, 1), pay(200000, false, "2027-05-01")] }),
    expense({ id: 2, concept: "Dos", totalCents: 300000, payments: [pay(100000, true, null, 1), pay(100000, true, null, 2)] }),
  ];
  const sheet = E.expenseSheet([], list, 0, payers);
  assert.ok(!sheet.header.some((t) => /toca/i.test(t)), "no hay columna de a quién le toca");
  const col = (title) => sheet.header.indexOf(title);
  assert.equal(sheet.rows[0][col("Pagado por")], "Novia");
  assert.equal(sheet.rows[1][col("Pagado por")], "Novia, Novio", "varios: separados por comas");

  const back = E.parseExpenseRows(R.readXlsx(X.buildXlsx("Gastos", sheet.header, sheet.rows))).expenses;
  assert.equal(E.findPayer(payers, back[0].payments[0].payerName), 1);
  assert.equal(E.findPayer(payers, back[1].payments[0].payerName), null, "al volver a subir, «varios» queda sin pagador");
});

test("exportar: un pago pendiente sin fecha también sale como «Próximo pago» (no se pierde al volver a subir)", () => {
  const sheet = E.expenseSheet([], [expense({ concept: "Fotos", totalCents: 240000, payments: [pay(60000, true), pay(180000, false)] })], 0);
  const back = E.parseExpenseRows(R.readXlsx(X.buildXlsx("Gastos", sheet.header, sheet.rows))).expenses[0];
  assert.deepEqual(back.payments.map((p) => [p.amountCents, p.paid, p.dueDate]), [[60000, true, null], [180000, false, null]]);
});
