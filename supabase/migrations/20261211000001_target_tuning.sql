-- The family coach's fine-tuning of a person's daily targets (Forza! Coach → Profile → Fine-tune the targets):
-- protein in g per kg, the middle of the fat share in % of the calories, and how wide the calorie range is either
-- side of the middle. Each key is optional; null (or a missing key) keeps the app's default. The app clamps the
-- values to safe limits (app/src/lib/calc.ts, tuningOf).
alter table public.profiles add column if not exists target_tuning jsonb;

alter table public.profiles drop constraint if exists profiles_target_tuning_check;
alter table public.profiles add constraint profiles_target_tuning_check check (
  target_tuning is null or (
    jsonb_typeof(target_tuning) = 'object'
    and (target_tuning -> 'protein_per_kg' is null or jsonb_typeof(target_tuning -> 'protein_per_kg') in ('number', 'null'))
    and (target_tuning -> 'fat_pct' is null or jsonb_typeof(target_tuning -> 'fat_pct') in ('number', 'null'))
    and (target_tuning -> 'kcal_band' is null or jsonb_typeof(target_tuning -> 'kcal_band') in ('number', 'null'))
  )
);
