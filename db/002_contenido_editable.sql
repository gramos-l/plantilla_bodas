create table if not exists site_content (
  key text primary key,
  value text not null default '',
  updated_at timestamptz not null default now()
);

create table if not exists gift_items (
  id uuid primary key default gen_random_uuid(),
  position int not null default 0,
  category_es text not null default '',
  category_en text not null default '',
  name_es text not null default '',
  name_en text not null default '',
  price numeric not null default 0,
  image_url text,
  created_at timestamptz not null default now()
);
