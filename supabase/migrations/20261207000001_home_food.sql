-- Home Food: Heinrich's personal food app (recipes from YouTube, weekly plan, pantry, shopping, budget, calories).
-- Lives in the personal "tuis" Supabase project; every object is prefixed hf_. One household.

create schema if not exists hf_private;
revoke all on schema hf_private from public, anon, authenticated;
create table hf_private.config (key text primary key, value text not null);

-- People in the household. Rows are only added by the hf-join edge function.
create table public.hf_members (
  user_id uuid primary key references auth.users on delete cascade,
  name text not null check (length(name) between 1 and 40),
  created_at timestamptz not null default now()
);

create or replace function public.hf_is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.hf_members where user_id = auth.uid());
$$;
revoke execute on function public.hf_is_member() from public, anon;
grant execute on function public.hf_is_member() to authenticated;

create or replace function public.hf_touch() returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end $$;

alter table public.hf_members enable row level security;
create policy hf_members_read on public.hf_members for select to authenticated using (public.hf_is_member());
create policy hf_members_update_own on public.hf_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Each person's body facts (for their own calorie target).
create table public.hf_profiles (
  user_id uuid primary key default auth.uid() references public.hf_members(user_id) on delete cascade,
  sex text not null default 'male' check (sex in ('male','female')),
  age int not null default 25 check (age between 10 and 110),
  height_cm numeric not null default 175 check (height_cm between 100 and 250),
  weight_kg numeric not null default 75 check (weight_kg between 25 and 300),
  activity numeric not null default 1.375 check (activity between 1.1 and 2.0),
  goal text not null default 'keep' check (goal in ('lose','keep','gain')),
  allergies text[] not null default '{}',
  updated_at timestamptz not null default now()
);
create trigger hf_profiles_touch before update on public.hf_profiles for each row execute function public.hf_touch();
alter table public.hf_profiles enable row level security;
create policy hf_profiles_read on public.hf_profiles for select to authenticated using (public.hf_is_member());
create policy hf_profiles_write on public.hf_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.hf_is_member());

-- Shared household settings (one row).
create table public.hf_settings (
  id int primary key default 1 check (id = 1),
  people int not null default 1 check (people between 1 and 8),
  budget numeric not null default 1000 check (budget >= 0),
  shop text not null default 'Checkers' check (shop in ('Checkers','Pick n Pay','Woolies')),
  updated_at timestamptz not null default now()
);
insert into public.hf_settings default values;
create trigger hf_settings_touch before update on public.hf_settings for each row execute function public.hf_touch();
alter table public.hf_settings enable row level security;
create policy hf_settings_read on public.hf_settings for select to authenticated using (public.hf_is_member());
create policy hf_settings_update on public.hf_settings for update to authenticated
  using (public.hf_is_member()) with check (public.hf_is_member());

-- Recipe book. Only from videos Heinrich sends (made by the hf-recipe function, then checked and saved by him).
-- Nutrition is per serving. ingredients: [{name, qty, unit, note}] with unit g | ml | '' (count). steps: [{t, text}] t = seconds in video.
create table public.hf_recipes (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 120),
  channel text,
  video_url text,
  video_id text,
  minutes int check (minutes between 0 and 1440),
  servings int not null default 2 check (servings between 1 and 30),
  kcal int not null default 0 check (kcal between 0 and 5000),
  protein numeric not null default 0,
  carbs numeric not null default 0,
  fat numeric not null default 0,
  ingredients jsonb not null default '[]',
  steps jsonb not null default '[]',
  allergens text[] not null default '{}',
  notes text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger hf_recipes_touch before update on public.hf_recipes for each row execute function public.hf_touch();
alter table public.hf_recipes enable row level security;
create policy hf_recipes_all on public.hf_recipes for all to authenticated using (public.hf_is_member()) with check (public.hf_is_member());

-- Weekly plan: one entry per day per slot. A slot holds a recipe, or a free label + kcal (e.g. a quick snack).
create table public.hf_plan (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  slot text not null check (slot in ('breakfast','lunch','supper','snack')),
  recipe_id uuid references public.hf_recipes on delete cascade,
  label text check (length(label) <= 80),
  kcal int check (kcal between 0 and 5000),
  created_at timestamptz not null default now(),
  unique (day, slot),
  check (recipe_id is not null or label is not null)
);
alter table public.hf_plan enable row level security;
create policy hf_plan_all on public.hf_plan for all to authenticated using (public.hf_is_member()) with check (public.hf_is_member());

-- What each person ate (calorie tracking). Copies the numbers so later recipe edits don't change history.
create table public.hf_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.hf_members(user_id) on delete cascade,
  day date not null,
  slot text check (slot in ('breakfast','lunch','supper','snack','extra')),
  recipe_id uuid references public.hf_recipes on delete set null,
  label text not null check (length(label) between 1 and 120),
  kcal int not null check (kcal between 0 and 10000),
  protein numeric not null default 0,
  carbs numeric not null default 0,
  fat numeric not null default 0,
  created_at timestamptz not null default now()
);
create index on public.hf_log (user_id, day);
alter table public.hf_log enable row level security;
create policy hf_log_own on public.hf_log for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and public.hf_is_member());

-- Pantry: what's at home. unit g | ml | '' (count).
create table public.hf_pantry (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 80),
  qty numeric not null default 0 check (qty >= 0),
  unit text not null default '' check (unit in ('g','ml','')),
  place text not null default 'Cupboard' check (place in ('Fridge','Freezer','Cupboard')),
  expires date,
  updated_at timestamptz not null default now()
);
create trigger hf_pantry_touch before update on public.hf_pantry for each row execute function public.hf_touch();
alter table public.hf_pantry enable row level security;
create policy hf_pantry_all on public.hf_pantry for all to authenticated using (public.hf_is_member()) with check (public.hf_is_member());

-- Prices per item per shop (typed once, remembered). item = lower-case ingredient name.
create table public.hf_prices (
  id uuid primary key default gen_random_uuid(),
  item text not null check (length(item) between 1 and 80),
  shop text not null check (shop in ('Checkers','Pick n Pay','Woolies')),
  pack_qty numeric not null check (pack_qty > 0),
  unit text not null default '' check (unit in ('g','ml','')),
  price numeric not null check (price >= 0),
  updated_at timestamptz not null default now(),
  unique (item, shop)
);
create trigger hf_prices_touch before update on public.hf_prices for each row execute function public.hf_touch();
alter table public.hf_prices enable row level security;
create policy hf_prices_all on public.hf_prices for all to authenticated using (public.hf_is_member()) with check (public.hf_is_member());

-- Shopping list: ticks on the auto list + extra items typed by hand, per week (week = Monday).
create table public.hf_shop (
  id uuid primary key default gen_random_uuid(),
  week date not null,
  item text not null check (length(item) between 1 and 80),
  manual boolean not null default false,
  qty numeric,
  unit text check (unit in ('g','ml','')),
  got boolean not null default false,
  created_at timestamptz not null default now(),
  unique (week, item)
);
alter table public.hf_shop enable row level security;
create policy hf_shop_all on public.hf_shop for all to authenticated using (public.hf_is_member()) with check (public.hf_is_member());

-- Live updates between phones.
alter publication supabase_realtime add table public.hf_recipes, public.hf_plan, public.hf_pantry, public.hf_shop, public.hf_settings, public.hf_prices;

-- Server-only config reader for edge functions.
create or replace function public.hf_server_config(p_key text) returns text
language sql stable security definer set search_path = hf_private, public as $$
  select value from hf_private.config where key = p_key;
$$;
revoke execute on function public.hf_server_config(text) from public, anon, authenticated;
grant execute on function public.hf_server_config(text) to service_role;
