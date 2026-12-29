create table if not exists rsvps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  lang text not null check (lang in ('es', 'en')),
  name text not null,
  attending text not null check (attending in ('yes', 'no')),
  bus text check (bus in ('yes', 'no')),
  preboda text check (preboda in ('yes', 'no')),
  allergies text,
  message text
);
