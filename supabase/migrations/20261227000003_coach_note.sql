-- A personal message from the family coach to one person: why something is off for them (`profiles.food_logging_off`).
-- Only that person and the family coach can read it (profiles are readable by their owner; the coach goes through
-- family_food_logging). It lasts as long as something is off: once everything is on again it is cleared.

alter table public.profiles add column if not exists coach_note text not null default ''
  check (char_length(coach_note) <= 500);

-- As for the switches: the person's own profile update cannot change it.
create or replace function public.food_logging_off_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.food_logging_off is distinct from old.food_logging_off or new.coach_note is distinct from old.coach_note)
     and (select auth.uid()) is not null and not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if new.food_logging_off = '{}' then
    new.coach_note := '';
  end if;
  return new;
end;
$$;
drop trigger if exists profiles_food_logging_off on public.profiles;
create trigger profiles_food_logging_off before update of food_logging_off, coach_note on public.profiles
  for each row execute function public.food_logging_off_guard();

create or replace function public.family_food_logging()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.display_name, 'off', to_jsonb(p.food_logging_off), 'note', p.coach_note) order by p.display_name)
    from public.profiles p
    where p.id <> (select auth.uid()) and p.display_name <> '' and p.onboarded_at is not null), '[]'::jsonb);
end;
$$;

-- The family coach writes the message for someone with something off; empty takes it away.
create function public.set_coach_note(p_user uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_family_coach() then
    raise exception 'not_family_coach';
  end if;
  if p_note is null or char_length(btrim(p_note)) > 500 then
    raise exception 'bad_note';
  end if;
  update public.profiles set coach_note = btrim(p_note)
  where id = p_user and id <> (select auth.uid()) and onboarded_at is not null and food_logging_off <> '{}';
  if not found then
    raise exception 'bad_person';
  end if;
end;
$$;
revoke execute on function public.set_coach_note(uuid, text) from public, anon;
grant execute on function public.set_coach_note(uuid, text) to authenticated;
