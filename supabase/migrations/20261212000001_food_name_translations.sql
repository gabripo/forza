-- Food names in the reader's language: what someone logged in English or German (Build With Science, Apple
-- Health…) is shown to an Italian reader in Italian, and the other way round. Each name is translated once, by
-- the food AI (food-estimate, mode "translate"), and kept here for everyone: only the name and its translation,
-- never who logged it or when.

create table public.food_name_translations (
  source text not null check (length(source) between 1 and 160),
  lang text not null check (lang in ('it', 'en')),
  translated text not null check (length(translated) between 1 and 200),
  created_at timestamptz not null default now(),
  primary key (source, lang)
);

alter table public.food_name_translations enable row level security;
-- Anyone signed in reads them (a cache of words, the same for all); only the server writes them.
create policy "signed in: read" on public.food_name_translations for select to authenticated using (true);
