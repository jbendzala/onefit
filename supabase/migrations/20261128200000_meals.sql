-- Meals and their ingredients. AI output and user corrections are stored side by side:
-- corrections are future training / eval data (CLAUDE.md, PoC step 2).

create table public.meals (
  id              uuid primary key default gen_random_uuid(),
  -- null while the PoC saves through the local server; required once the app has auth
  user_id         uuid references auth.users (id) on delete cascade,
  created_at      timestamptz not null default now(),
  eaten_at        timestamptz not null default now(),
  photo_path      text,                 -- object path in the private 'meal-photos' bucket
  description     text,
  plate_weight_g  numeric,
  model_id        text not null,
  model_version   text,
  prompt_version  text not null,
  latency_ms      integer,
  cost_usd        numeric,
  ai_output       jsonb not null,       -- validated model output, before rescaling and edits
  totals          jsonb not null        -- final kcal / macros after the user's edits
);

create table public.meal_items (
  id               uuid primary key default gen_random_uuid(),
  meal_id          uuid not null references public.meals (id) on delete cascade,
  position         smallint not null,
  name             text not null,
  name_cs          text not null,
  cooking_method   text,
  confidence       real,
  grams_ai         numeric,             -- model's grams (after plate-weight rescale); null = added by user
  grams            numeric not null,    -- final grams
  removed          boolean not null default false,  -- AI item the user deleted (kept as a signal)
  is_added_fat     boolean not null default false,
  nutrient_source  text not null check (nutrient_source in ('db', 'ai', 'user')),
  food_id          text,                -- food table entry when nutrient_source = 'db'
  per100g          jsonb not null,      -- values actually used
  per100g_ai       jsonb                -- model's own estimate, kept to measure it
);

create index meal_items_meal_id_idx on public.meal_items (meal_id);
create index meals_user_eaten_idx on public.meals (user_id, eaten_at desc);

-- RLS: users see only their own data. The PoC server uses the secret key (bypasses RLS).
alter table public.meals enable row level security;
alter table public.meal_items enable row level security;

create policy "own meals" on public.meals
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "own meal items" on public.meal_items
  for all to authenticated
  using (exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid())))
  with check (exists (select 1 from public.meals m where m.id = meal_id and m.user_id = (select auth.uid())));

-- Private photo bucket; objects live under '<user_id>/...' once auth exists.
insert into storage.buckets (id, name, public)
values ('meal-photos', 'meal-photos', false)
on conflict (id) do nothing;

create policy "own meal photos" on storage.objects
  for all to authenticated
  using (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'meal-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
