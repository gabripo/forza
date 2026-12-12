-- Weekly check-in of the targets. The energy the body uses is worked out every day (steps, workouts, food log and
-- weigh-ins); the calorie and macro targets follow it once a week: they are worked out from the energy and the
-- weight trend saved at the last check-in, with today's settings (goal, pace, fine-tuning). Null: none yet (the
-- phone sets it on its own, from today's numbers).
alter table public.profiles add column if not exists target_basis jsonb
  check (target_basis is null or (jsonb_typeof(target_basis -> 'tdee') = 'number' and jsonb_typeof(target_basis -> 'weight_kg') = 'number' and jsonb_typeof(target_basis -> 'at') = 'string'));
