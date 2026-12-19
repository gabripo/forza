-- Body recomposition: a fourth goal, to lose fat and build muscle together (a small calorie gap, more protein,
-- strength training). The target weight already in the profile now sets the plan: the app aims at the goal's
-- pace until the weight trend is within 0.3 kg of it, then at maintenance (app/src/lib/calc.ts weightPlan).
alter table public.profiles drop constraint if exists profiles_goal_check;
alter table public.profiles add constraint profiles_goal_check check (goal in ('fat_loss', 'recomp', 'muscle_gain', 'maintain'));
