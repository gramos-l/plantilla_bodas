create table if not exists photos (
  id uuid primary key default gen_random_uuid(),
  url text not null,
  caption text,
  position int not null default 0,
  created_at timestamptz not null default now()
);
