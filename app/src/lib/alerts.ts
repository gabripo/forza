// The messages and alarms the app shows someone, replayed day by day from what they logged: for Forza! Coach's
// "Alerts" tab, so the coach sees what each person was told and when, and how it went. The same rules as the app's
// cards (weekBars.ts, shortfall.ts, protein.ts, processed.ts, experiment.ts), checked each morning.
import { kcalFloor, localDay, type Targets } from './calc'
import { ACTIONS, EXPERIMENT_DAYS } from './experiment'
import { processedHabits } from './processed'
import { proteinByDay, proteinStreak, repeatedMeals } from './protein'
import { catchUp } from './shortfall'
import type { Experiment, FoodDay, FoodLog, Goal, Profile } from './types'
import { OVER, paybackPlan, targetOn, type DayTarget, type PaybackDay } from './weekBars'

export type AlertKind = 'payback' | 'protein_short' | 'kcal_short' | 'protein_run' | 'repeat_meal' | 'processed' | 'experiment'

/** One alert, from the first day it showed to the last (consecutive days), with what it said. */
export interface AlertEpisode {
  kind: AlertKind
  /** Tells episodes of the same kind apart (a meal, a run of days over). */
  key: string
  from: string
  to: string
  /** Still showing today. */
  ongoing: boolean
  /** Days it showed. */
  days: number
  detail: AlertDetail
}

export type AlertDetail =
  | { kind: 'payback'; streak: string[]; surplus: number; paidBack: number; plan: PaybackDay[] }
  | { kind: 'protein_short' | 'kcal_short'; eaten: number; target: number; worstShort: number }
  | { kind: 'protein_run'; best: number }
  | { kind: 'repeat_meal'; title: string; meal: string; times: number; protein: number; aim: number; processed: boolean }
  | { kind: 'processed'; meals: number; days: number; names: string[] }
  | { kind: 'experiment'; action: string; done: number | null; checked: number }

/** Protein runs shown from this many days (the family badge and the coach's cheer). */
export const RUN_FROM = 3

/** The daily targets of a day kept in the history, as the app's Targets (ranges as the app makes them, about). */
function asTargets(t: DayTarget): Targets {
  return {
    kcal: t.kcal,
    protein_g: t.protein_g,
    carbs_g: t.carbs_g,
    fat_g: t.fat_g,
    fiber_g: 25,
    salt_g: 5,
    satfat_g: 0,
    // Protein's range is ±0.2 g per kg around 1.4–1.8 g: its bottom is about 88% of the target.
    ranges: { kcal: [t.kcal - 50, t.kcal + 50], protein_g: [Math.round(t.protein_g * 0.88), Math.round(t.protein_g * 1.12)], carbs_g: [t.carbs_g, t.carbs_g], fat_g: [t.fat_g, t.fat_g] },
  }
}

const shift = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return localDay(new Date(y, m - 1, d + n))
}

/** Morning of a day (09:00), when the cards are first seen; today: now. */
function morning(day: string, now: Date): Date {
  if (day === localDay(now)) return now
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 9, 0, 0, 0)
}

/** Experiments: the current one and the last few, from the person's profile (they are saved, not replayed). */
function experiments(exp: Experiment | null | undefined, now: Date): AlertEpisode[] {
  const today = localDay(now)
  const out: AlertEpisode[] = []
  const add = (action: string, start: string, done: number | null, checked: number) => {
    const last = shift(start, EXPERIMENT_DAYS - 1)
    const to = last < today ? last : today
    out.push({ kind: 'experiment', key: `experiment:${start}`, from: start, to, ongoing: last >= today, days: Math.max(1, Math.round((new Date(to).getTime() - new Date(start).getTime()) / 86_400_000) + 1), detail: { kind: 'experiment', action, done, checked } })
  }
  for (const p of exp?.past ?? []) if ((ACTIONS as readonly string[]).includes(p.action)) add(p.action, p.start, p.done, EXPERIMENT_DAYS)
  if (exp?.action && exp.start) {
    const checks = Object.values(exp.checks ?? {})
    add(exp.action, exp.start, checks.filter(Boolean).length, checks.length)
  }
  return out
}

/**
 * Every alert of the last `days` days, newest first. `targets` are the daily targets over time (kept by the app, or
 * worked out again for the weeks before); `food` should reach 7 days further back than `days` (the checks look back).
 */
export function alertHistory(
  profile: Pick<Profile, 'goal' | 'sex'> & { experiment?: Experiment | null },
  food: FoodLog[],
  notes: FoodDay[],
  targets: DayTarget[],
  days = 56,
  now = new Date(),
): AlertEpisode[] {
  const today = localDay(now)
  const sorted = [...targets].sort((a, b) => a.day.localeCompare(b.day))
  const latest = sorted.at(-1)
  if (!latest) return experiments(profile.experiment, now)
  const goal: Goal = profile.goal ?? 'maintain'
  const floor = kcalFloor(profile)
  const byDay = proteinByDay(food)
  const kcalByDay = new Map<string, number>()
  for (const f of food) {
    const d = localDay(new Date(f.eaten_at))
    kcalByDay.set(d, (kcalByDay.get(d) ?? 0) + (Number(f.kcal) || 0))
  }
  const low = (day: string) => {
    const t = targetOn(day, sorted)
    return t ? t.protein_g * 0.88 : null
  }

  const open = new Map<string, AlertEpisode>()
  const done: AlertEpisode[] = []
  const seen = (day: string, kind: AlertKind, key: string, detail: AlertDetail, merge?: (old: AlertDetail) => AlertDetail) => {
    const ep = open.get(key)
    if (ep && ep.to === shift(day, -1)) {
      ep.to = day
      ep.days++
      ep.detail = merge ? merge(ep.detail) : detail
      return
    }
    if (ep) done.push(ep)
    open.set(key, { kind, key, from: day, to: day, ongoing: false, days: 1, detail })
  }

  for (let i = days - 1; i >= 0; i--) {
    const day = shift(today, -i)
    const at = morning(day, now)
    const dt = targetOn(day, sorted, latest) ?? latest
    const tg = asTargets(dt)

    // Days over: the lighter days that pay them back.
    const pb = paybackPlan(food, sorted, dt, floor, at)
    if (pb) seen(day, 'payback', `payback:${pb.streak[0]}`, { kind: 'payback', streak: pb.streak, surplus: pb.surplus, paidBack: pb.paidBack, plan: pb.days })

    // Days short of protein (or of calories, when not losing fat): the catch-up card.
    const cu = catchUp(food, notes, tg, goal, at)
    for (const [kind, s] of [['protein_short', cu.protein], ['kcal_short', cu.kcal]] as const) {
      if (!s) continue
      seen(day, kind, kind, { kind, eaten: s.eaten, target: s.target, worstShort: s.short }, (old) =>
        old.kind === kind ? { kind, eaten: Math.min(old.eaten, s.eaten), target: s.target, worstShort: Math.max(old.worstShort, s.short) } : old,
      )
    }

    // A run of days on protein (yesterday and before): the family badge, and the coach's cheer.
    const run = proteinStreak(byDay, low, at)
    if (run.days >= RUN_FROM) seen(day, 'protein_run', 'protein_run', { kind: 'protein_run', best: run.days }, (old) => ({ kind: 'protein_run', best: Math.max(old.kind === 'protein_run' ? old.best : 0, run.days) }))

    // The same meal again and again, short of protein or processed: "Upgrade the usual".
    for (const r of repeatedMeals(food, tg, at)) {
      seen(day, 'repeat_meal', `repeat:${r.key}`, { kind: 'repeat_meal', title: r.title, meal: r.meal, times: r.times, protein: Math.round(r.protein), aim: r.aim, processed: r.processed }, (old) =>
        old.kind === 'repeat_meal' ? { ...old, times: Math.max(old.times, r.times), protein: Math.round(r.protein) } : old,
      )
    }

    // Processed foods often: the processed-foods card.
    const ph = processedHabits(food, at)
    if (ph) {
      const names = [...new Set(ph.kinds.flatMap((k) => k.names))].slice(0, 4)
      seen(day, 'processed', 'processed', { kind: 'processed', meals: ph.meals, days: ph.days, names }, (old) =>
        old.kind === 'processed' ? { kind: 'processed', meals: Math.max(old.meals, ph.meals), days: Math.max(old.days, ph.days), names: [...new Set([...old.names, ...names])].slice(0, 6) } : old,
      )
    }
  }

  const all = [...done, ...open.values()]
  for (const ep of all) {
    ep.ongoing = ep.to === today
    // The lighter days as they went: eaten against the lighter target, day by day (today: so far).
    if (ep.detail.kind === 'payback') {
      ep.detail.plan = ep.detail.plan.map((p) => {
        const eaten = Math.round(kcalByDay.get(p.day) ?? 0)
        const state: PaybackDay['state'] = p.day === today ? 'today' : p.day > today ? 'next' : eaten > 0 && eaten <= p.kcal * OVER ? 'done' : 'missed'
        return { ...p, eaten, state }
      })
    }
  }
  return [...all, ...experiments(profile.experiment, now)].sort((a, b) => b.to.localeCompare(a.to) || b.from.localeCompare(a.from))
}
