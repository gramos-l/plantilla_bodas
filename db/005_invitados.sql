-- Invitados y mesas (área Invitados del panel: /admin/invitados y /admin/mesas).
-- La lista de invitados la llevan los novios; no tiene que ver con las
-- respuestas del formulario (rsvps).

-- Cada mesa con su propio número de sitios: no tienen por qué ser iguales.
create table if not exists guest_tables (
  id serial primary key,
  name text not null,
  seats integer not null check (seats between 1 and 100),
  position integer not null default 0,
  created_at timestamptz not null default now()
);

-- Borrar una mesa no borra a sus invitados: se quedan sin sentar (on delete set null).
create table if not exists guests (
  id serial primary key,
  name text not null,
  group_name text not null default '',
  phone text not null default '',
  email text not null default '',
  menu text not null default '',
  allergies text not null default '',
  table_id integer references guest_tables (id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists guests_table_id_idx on guests (table_id);
