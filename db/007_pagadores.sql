-- Quién ha pagado cada pago hecho de los gastos. Es informativo: no hay
-- reparto ni se asigna quién paga los pendientes.

create table if not exists expense_payers (
  id serial primary key,
  name text not null,
  position integer not null default 0
);

-- Un pago puede no tener pagador. Borrar a un pagador no borra sus pagos:
-- se quedan sin pagador (on delete set null).
alter table expense_payments
  add column if not exists payer_id integer references expense_payers (id) on delete set null;

create index if not exists expense_payments_payer_id_idx on expense_payments (payer_id);

-- Para empezar, los dos novios (solo si la lista está vacía; luego se editan en Presupuesto).
insert into expense_payers (name, position)
select name, position from (values ('Novia', 0), ('Novio', 1)) as defaults (name, position)
where not exists (select 1 from expense_payers);
