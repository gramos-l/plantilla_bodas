-- Gastos de la boda (área Gastos del panel: /admin/gastos).
-- Los importes van en céntimos (enteros), no en decimales: así las sumas
-- salen exactas. 1.234,56 € se guarda como 123456.
-- El presupuesto total está en site_content (clave expenses_budget).

-- Partidas del presupuesto: Finca, Catering, Fotografía...
create table if not exists expense_categories (
  id serial primary key,
  name text not null,
  budget_cents bigint not null default 0 check (budget_cents >= 0),
  position integer not null default 0
);

-- Cada gasto: importe fijo, o precio por invitado (el total sale de multiplicar
-- por el número de invitados de la lista). Borrar una categoría no borra sus
-- gastos: quedan «Sin categoría».
create table if not exists expenses (
  id serial primary key,
  category_id integer references expense_categories (id) on delete set null,
  concept text not null,
  supplier text not null default '',
  contact text not null default '',
  notes text not null default '',
  pricing text not null default 'fixed' check (pricing in ('fixed', 'per_guest')),
  total_cents bigint not null default 0 check (total_cents >= 0),
  unit_cents bigint not null default 0 check (unit_cents >= 0),
  created_at timestamptz not null default now()
);

-- Pagos de cada gasto (señal, segundo pago, resto...): hechos o pendientes.
create table if not exists expense_payments (
  id serial primary key,
  expense_id integer not null references expenses (id) on delete cascade,
  amount_cents bigint not null check (amount_cents > 0),
  due_date date,
  paid boolean not null default false,
  note text not null default '',
  position integer not null default 0
);

create index if not exists expenses_category_id_idx on expenses (category_id);
create index if not exists expense_payments_expense_id_idx on expense_payments (expense_id);
