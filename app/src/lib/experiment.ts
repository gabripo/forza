// The 7-day experiment: one small action the person chooses, said as "if…, then…" (an implementation intention:
// the situation is the cue, the action is planned in advance), tried for a week, checked off each evening, then the
// week with it against the week before, from their own logs. A trial, not a diet: easy to start, and the person
// sees for themselves whether it works.
import { PROCESSED_FOODS } from '../data/foods'
import { localDay, type Targets } from './calc'
import { proteinByDay, proteinHit, type RepeatedMeal } from './protein'
import type { Experiment, FoodItem, FoodLog } from './types'

export const EXPERIMENT_DAYS = 7

/** The actions to choose from; each one can tell from the day's logs whether it seems done. */
export const ACTIONS = ['breakfast_protein', 'protein_lunch_dinner', 'snack_swap', 'whole_day'] as const
export type Action = (typeof ACTIONS)[number]

const processed = (i: FoodItem & { foodId?: string; processed?: boolean }) => Boolean(i.processed || (i.foodId && PROCESSED_FOODS.has(i.foodId)))
const ofDay = (food: FoodLog[], day: string) => food.filter((f) => localDay(new Date(f.eaten_at)) === day)

/** Whether the day's logs show the action done (null: nothing logged that day to tell). */
export function seenDone(action: string, food: FoodLog[], day: string): boolean | null {
  const logs = ofDay(food, day)
  if (!logs.length) return null
  const meal = (m: FoodLog['meal']) => logs.filter((l) => l.meal === m)
  const protein = (ls: FoodLog[]) => ls.reduce((s, l) => s + Number(l.protein_g), 0)
  switch (action) {
    case 'breakfast_protein':
      return meal('breakfast').length ? protein(meal('breakfast')) >= 20 : null
    case 'protein_lunch_dinner':
      return protein(meal('lunch')) >= 25 && protein(meal('dinner')) >= 25
    case 'snack_swap':
      return !meal('snack').some((l) => (l.items ?? []).some(processed))
    case 'whole_day':
      return !logs.some((l) => (l.items ?? []).some(processed))
    default:
      return null
  }
}

const addDays = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + n))
}

export type ExperimentState =
  | { kind: 'none' }
  | { kind: 'offer'; order: Action[] }
  | { kind: 'active'; action: string; start: string; dayNo: number; ask: string | null; done: number }
  | { kind: 'result'; action: string; start: string; done: number }

/**
 * Where the person is with experiments. Offered to whoever logs (4 days of the last 7 or more) and was on the
 * protein target on 3 of them or fewer, or keeps repeating a meal worth upgrading; not while snoozed. During one,
 * the evening (from 7 pm) asks about today, and the next day about yesterday if it was not answered.
 */
export function experimentState(
  exp: Experiment | null | undefined,
  week: { hit: number; logged: number },
  repeats: RepeatedMeal[],
  now = new Date(),
): ExperimentState {
  const today = localDay(now)
  if (exp?.action && exp.start) {
    const checks = exp.checks ?? {}
    const done = Object.values(checks).filter(Boolean).length
    const end = addDays(exp.start, EXPERIMENT_DAYS)
    if (today >= end) return { kind: 'result', action: exp.action, start: exp.start, done }
    const yesterday = addDays(today, -1)
    const ask = now.getHours() >= 19 && !(today in checks) ? today : yesterday >= exp.start && !(yesterday in checks) ? yesterday : null
    const dayNo = Math.round((new Date(`${today}T12:00`).getTime() - new Date(`${exp.start}T12:00`).getTime()) / 86_400_000) + 1
    return { kind: 'active', action: exp.action, start: exp.start, dayNo, ask, done }
  }
  if (exp?.snoozed_until && today < exp.snoozed_until) return { kind: 'none' }
  const needed = (week.logged >= 4 && week.hit <= 3) || repeats.length > 0
  if (!needed) return { kind: 'none' }
  // The action that fits the habit seen first: a repeated breakfast, processed food, or protein in general.
  const order: Action[] = []
  if (repeats.some((r) => r.meal === 'breakfast')) order.push('breakfast_protein')
  if (repeats.some((r) => r.processed)) order.push(repeats.some((r) => r.meal === 'snack') ? 'snack_swap' : 'whole_day')
  for (const a of ['protein_lunch_dinner', 'breakfast_protein', 'snack_swap', 'whole_day'] as const) if (!order.includes(a)) order.push(a)
  return { kind: 'offer', order: order.slice(0, 3) }
}

export interface WeekNumbers {
  logged: number
  proteinAvg: number
  proteinDays: number
  kcalAvg: number
  processedMeals: number
}

/** A week of food in a few numbers, from the day given (7 days). */
export function weekNumbers(food: FoodLog[], start: string, targets: Pick<Targets, 'ranges'>): WeekNumbers {
  const days = Array.from({ length: EXPERIMENT_DAYS }, (_, i) => addDays(start, i))
  const inWeek = food.filter((f) => days.includes(localDay(new Date(f.eaten_at))))
  const protein = proteinByDay(inWeek)
  const kcal = new Map<string, number>()
  for (const f of inWeek) {
    const d = localDay(new Date(f.eaten_at))
    kcal.set(d, (kcal.get(d) ?? 0) + Number(f.kcal))
  }
  const logged = [...protein.keys()]
  const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0)
  return {
    logged: logged.length,
    proteinAvg: avg(logged.map((d) => protein.get(d) ?? 0)),
    proteinDays: logged.filter((d) => proteinHit(protein.get(d) ?? 0, targets)).length,
    kcalAvg: avg(logged.map((d) => kcal.get(d) ?? 0)),
    processedMeals: inWeek.filter((f) => (f.items ?? []).some(processed)).length,
  }
}

/** The week of the experiment, and the week before it. */
export function experimentResult(food: FoodLog[], start: string, targets: Pick<Targets, 'ranges'>): { before: WeekNumbers; during: WeekNumbers } {
  return { before: weekNumbers(food, addDays(start, -EXPERIMENT_DAYS), targets), during: weekNumbers(food, start, targets) }
}

/** The experiment saved when chosen, checked off, ended (kept among the past ones) or put off. */
export const startExperiment = (exp: Experiment | null | undefined, action: Action, now = new Date()): Experiment => ({ action, start: localDay(now), checks: {}, past: exp?.past ?? [] })
export const checkDay = (exp: Experiment, day: string, done: boolean): Experiment => ({ ...exp, checks: { ...(exp.checks ?? {}), [day]: done } })
export function endExperiment(exp: Experiment, next: 'again' | 'other' | 'stop', now = new Date()): Experiment {
  const past = [...(exp.past ?? []), { action: exp.action ?? '', start: exp.start ?? '', done: Object.values(exp.checks ?? {}).filter(Boolean).length }].slice(-6)
  const today = localDay(now)
  if (next === 'again' && exp.action) return { action: exp.action, start: today, checks: {}, past }
  // Another one is offered at once; after "stop", in two weeks.
  return { past, snoozed_until: next === 'stop' ? addDays(today, 14) : today }
}
export const snoozeOffer = (exp: Experiment | null | undefined, now = new Date()): Experiment => ({ past: exp?.past ?? [], snoozed_until: addDays(localDay(now), 7) })
