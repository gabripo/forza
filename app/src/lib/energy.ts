import { adaptiveTdee, bwsTargets, dailyTargets, dailyWeights, estimateTdee, KCAL_PER_KG, localDay, MAX_MEASURED_SHARE, recentFatPct, weightLine, weightTrend, type Targets, type TdeeEstimate } from './calc'
import type { SessionWithSets } from './data'
import { calorieCheckin, type CalorieCheckin } from './calc'
import type { BodyWeight, DailySteps, FoodDay, FoodLog, Profile, TargetBasis } from './types'

export interface Energy {
  weightKg: number
  /** The energy the body uses, worked out again every day. */
  tdee: TdeeEstimate
  /** The targets in use: from the energy and weight of the last weekly check-in (`basis`), the settings of today
   * (goal, pace, fine-tuning…). Without a check-in yet, today's. */
  targets: Targets
  /** The targets today's energy and weight would give: what the next check-in proposes. */
  live: Targets
  /** The check-in the targets come from (null: none yet, or too old: today's numbers are used). */
  basis: { at: string; tdee: number; weightKg: number } | null
  /** A week since the last check-in (or none yet): time to look at the targets again. */
  checkinDue: boolean
  avgSteps: number | null
  workoutsPerWeek: number
  avgWorkoutMinutes: number
  loggedFoodDays: number
  /** Weigh-in days in the last 4 weeks. */
  weighIns: number
  /** Days of the last 4 weeks left out because their food was not all logged. */
  leftOutDays: number
  /** What the food log and the scale say, when there is enough of both (MIN_DAYS complete days, MIN_WEIGH_INS
   * weigh-ins over at least MIN_SPAN days): the energy balance is the measured value in `tdee.adaptive`. */
  measured: Measured | null
  /** Where `weightKg` comes from: the trend of the logged weigh-ins (first of each day, smoothed), or the start
   * weight in the profile when nothing is logged. `recent`: the last weigh-in days with the trend after each. */
  weight?: { source: 'scale' | 'start'; recent: { day: string; kg: number; trend: number }[] }
}

/** The energy the body uses, measured from the food log and the scale, with how reliable it is. */
export interface Measured {
  /** Average kcal eaten on the complete days of the last 4 weeks, and their day-to-day spread (SD). */
  avgKcal: number
  sdKcal: number
  days: number
  /** The line through the weigh-ins: kg a week (least squares), the change over the span, its uncertainty. */
  kgPerWeek: number
  weightChangeKg: number
  spanDays: number
  weighIns: number
  scatterKg: number
  /** measured = avgKcal − kg a day × 7,700 */
  value: number
  /** Uncertainty (one standard deviation, kcal) and where it comes from: food varying from day to day, the weigh-ins
   * scattering around the line, and what a food log usually misses or miscounts (5%). */
  sd: number
  parts: { intake: number; weight: number; logging: number }
  /** The formula's own uncertainty (people of the same size differ by about 15%). */
  formulaSd: number
  /** How much the measurement counts: formulaSd² ÷ (formulaSd² + sd²), at most 95%. */
  share: number
  reliability: 'high' | 'medium' | 'low'
}

/** Weigh-ins (days) and their span before the measurement counts. */
export const MIN_WEIGH_INS = 4
export const MIN_SPAN = 10
/** Days between weekly check-ins; past twice that, targets from an old check-in are no longer used. */
export const CHECKIN_DAYS = 7
export const BASIS_MAX_DAYS = 14
const DAY_MS = 86_400_000

/** Days since a check-in, at `now` (negative: the check-in is later, as when rebuilding past weeks). */
export const basisAge = (b: Pick<TargetBasis, 'at'>, now = new Date()) => (now.getTime() - new Date(b.at).getTime()) / DAY_MS

/** A check-in that can stand for the targets at `now`: set before it, not older than two weeks, with real numbers. */
export function usableBasis(b: TargetBasis | null | undefined, now = new Date()): TargetBasis | null {
  if (!b || !(Number(b.tdee) > 0) || !(Number(b.weight_kg) > 0)) return null
  const age = basisAge(b, now)
  return age >= 0 && age < BASIS_MAX_DAYS ? b : null
}

/** Formula error, as a share of its value, and what a food log misses or miscounts. */
export const FORMULA_SD = 0.15
export const LOGGING_SD = 0.05

const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0)

export function sessionMinutes(s: { started_at: string; finished_at: string | null }): number {
  if (!s.finished_at) return 0
  return Math.max(0, (new Date(s.finished_at).getTime() - new Date(s.started_at).getTime()) / 60000)
}

/** Midnight `n` days before `now`. */
function before(now: Date, n: number): Date {
  const d = new Date(now)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - n)
  return d
}

/** Complete days of food before the measured energy counts at all, and before it counts its most (80%). */
export const MIN_DAYS = 14
export const FULL_DAYS = 28

/** Under this share of the calorie target, a day counts as logged only in part, unless the person said it was all. */
export const INCOMPLETE_SHARE = 0.7

/**
 * Days whose food is left out of every sum and average: the person said something was not logged, or the day is
 * under 70% of the calorie target and the person did not say it was everything. Today is never judged (not over).
 */
export function incompleteDays(food: Pick<FoodLog, 'eaten_at' | 'kcal'>[], targetKcal: number, notes: Pick<FoodDay, 'day' | 'status'>[] = [], now = new Date()): Set<string> {
  const kcal = new Map<string, number>()
  for (const f of food) {
    const d = localDay(new Date(f.eaten_at))
    kcal.set(d, (kcal.get(d) ?? 0) + Number(f.kcal))
  }
  const said = new Map(notes.map((n) => [n.day, n.status]))
  const today = localDay(now)
  const out = new Set<string>()
  for (const [d, k] of kcal) {
    if (d >= today) continue
    const s = said.get(d)
    if (s === 'incomplete' || (s !== 'complete' && k < targetKcal * INCOMPLETE_SHARE)) out.add(d)
  }
  for (const n of notes) if (n.status === 'incomplete') out.add(n.day)
  return out
}

/**
 * Daily energy needs from everything we know about the person, as of `now` (today, or a past day to rebuild the
 * history of the targets). `notes` are what the person said about past days (all logged or not).
 */
export function computeEnergy(
  profile: Profile,
  weights: BodyWeight[],
  steps: DailySteps[],
  sessions: SessionWithSets[],
  food: Pick<FoodLog, 'eaten_at' | 'kcal'>[],
  notes: Pick<FoodDay, 'day' | 'status'>[] = [],
  now = new Date(),
): Energy {
  const at = now.getTime()
  const today = localDay(now)
  const trend = weightTrend(dailyWeights(weights.filter((w) => new Date(w.measured_at).getTime() <= at)))
  const weightKg = trend.at(-1)?.trend ?? Number(profile.start_weight_kg ?? 70)

  const from14 = localDay(before(now, 14))
  const recentSteps = steps.filter((s) => s.day >= from14 && s.day <= today && s.steps > 0)
  const avgSteps = recentSteps.length >= 4 ? Math.round(avg(recentSteps.map((s) => s.steps))) : null

  const since28 = before(now, 28)
  const recent = sessions.filter((s) => new Date(s.started_at) >= since28 && new Date(s.started_at).getTime() <= at)
  const workoutsPerWeek = recent.length / 4
  const minutes = recent.map(sessionMinutes).filter((m) => m > 5 && m < 240)
  const avgWorkoutMinutes = minutes.length ? avg(minutes) : 50

  const fatPct = recentFatPct(weights, now)
  // The formula's target first: "under 70%" is measured against it.
  const formulaOnly = estimateTdee({ profile, weightKg, avgSteps, workoutsPerWeek, avgWorkoutMinutes, fatPct })
  const reference = dailyTargets(profile, weightKg, formulaOnly.tdee)
  const skip = incompleteDays(food, (bwsTargets(profile, reference) ?? reference).kcal, notes, now)

  // Adaptive estimate: the complete days of the last 4 weeks (not today) against the weight trend of the same
  // weeks. It counts from 14 such days (two weekends) and 4 weigh-ins, and more and more up to 4 weeks: a reliable
  // measurement needs about 28 days of food and weight (Hall & Chow 2011; Basiotis et al. 1987).
  const kcalByDay = new Map<string, number>()
  for (const f of food) {
    const when = new Date(f.eaten_at)
    const d = localDay(when)
    if (when < since28 || d >= today || skip.has(d)) continue
    kcalByDay.set(d, (kcalByDay.get(d) ?? 0) + Number(f.kcal))
  }
  const goodDays = [...kcalByDay]
  let adaptive: number | null = null
  let adaptiveWeight = 0
  let measured: Measured | null = null
  const window = trend.filter((p) => new Date(p.day) >= since28)
  const line = weightLine(window)
  if (goodDays.length >= MIN_DAYS && window.length >= MIN_WEIGH_INS && line && line.spanDays >= MIN_SPAN) {
    const kcals = goodDays.map(([, k]) => k)
    const mean = avg(kcals)
    const sdKcal = Math.sqrt(kcals.reduce((a, k) => a + (k - mean) ** 2, 0) / Math.max(1, kcals.length - 1))
    const parts = {
      intake: sdKcal / Math.sqrt(kcals.length),
      weight: line.se * KCAL_PER_KG,
      logging: mean * LOGGING_SD,
    }
    const sd = Math.sqrt(parts.intake ** 2 + parts.weight ** 2 + parts.logging ** 2)
    const formulaSd = formulaOnly.tdee * FORMULA_SD
    const value = adaptiveTdee(mean, line.slopePerDay * line.spanDays, line.spanDays)
    const share = Math.min(MAX_MEASURED_SHARE, formulaSd ** 2 / (formulaSd ** 2 + sd ** 2))
    adaptive = value
    adaptiveWeight = share
    measured = {
      avgKcal: Math.round(mean),
      sdKcal: Math.round(sdKcal),
      days: kcals.length,
      kgPerWeek: Math.round(line.slopePerDay * 7 * 100) / 100,
      weightChangeKg: Math.round(line.slopePerDay * line.spanDays * 100) / 100,
      spanDays: Math.round(line.spanDays),
      weighIns: window.length,
      scatterKg: Math.round(line.scatter * 100) / 100,
      value: Math.round(value),
      sd: Math.round(sd),
      parts: { intake: Math.round(parts.intake), weight: Math.round(parts.weight), logging: Math.round(parts.logging) },
      formulaSd: Math.round(formulaSd),
      share: Math.round(share * 100) / 100,
      reliability: sd <= 200 ? 'high' : sd <= 350 ? 'medium' : 'low',
    }
  }

  const tdee = estimateTdee({ profile, weightKg, avgSteps, workoutsPerWeek, avgWorkoutMinutes, adaptive, adaptiveWeight, fatPct })
  const own = dailyTargets(profile, weightKg, tdee.tdee)
  // The targets move once a week: worked out from the energy and weight of the last check-in, with today's settings
  // (a new goal or pace counts at once). The energy itself is worked out every day.
  const basis = usableBasis(profile.target_basis, now)
  const set = basis ? dailyTargets(profile, Number(basis.weight_kg), Number(basis.tdee)) : own
  return {
    weightKg,
    tdee,
    targets: bwsTargets(profile, set) ?? set,
    live: bwsTargets(profile, own) ?? own,
    basis: basis ? { at: basis.at, tdee: Number(basis.tdee), weightKg: Number(basis.weight_kg) } : null,
    checkinDue: !basis || basisAge(basis, now) >= CHECKIN_DAYS,
    avgSteps,
    workoutsPerWeek,
    avgWorkoutMinutes,
    loggedFoodDays: goodDays.length,
    weighIns: window.length,
    leftOutDays: [...skip].filter((d) => d >= localDay(since28)).length,
    measured,
    weight: { source: trend.length ? 'scale' : 'start', recent: trend.slice(-5) },
  }
}

/** The daily targets of one day: as they were then, or worked out again from what was logged up to that day. */
export interface TargetPoint {
  day: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  tdee: number | null
  method: string | null
  weight_kg: number | null
  /** Worked out again now (before targets were kept), with today's settings. */
  estimated?: boolean
}

/**
 * The targets of past weeks (one a week), worked out as the app would have then, from what was logged up to each
 * week: the history before targets were kept. Today's settings are used (goal, pace, a target set by hand).
 */
export function pastTargets(
  profile: Profile,
  weights: BodyWeight[],
  steps: DailySteps[],
  sessions: SessionWithSets[],
  food: Pick<FoodLog, 'eaten_at' | 'kcal'>[],
  notes: Pick<FoodDay, 'day' | 'status'>[] = [],
  weeks = 26,
  now = new Date(),
): TargetPoint[] {
  const out: TargetPoint[] = []
  for (let i = weeks; i >= 1; i--) {
    const at = new Date(now)
    at.setDate(at.getDate() - 7 * i)
    at.setHours(21, 0, 0, 0)
    // Only from the first thing logged: before it there is nothing to work out.
    if (!weights.some((w) => new Date(w.measured_at) <= at) && !food.some((f) => new Date(f.eaten_at) <= at)) continue
    const e = computeEnergy(profile, weights, steps, sessions, food, notes, at)
    out.push({ day: localDay(at), kcal: e.targets.kcal, protein_g: e.targets.protein_g, carbs_g: e.targets.carbs_g, fat_g: e.targets.fat_g, tdee: e.tdee.tdee, method: e.tdee.method, weight_kg: Math.round(e.weightKg * 100) / 100, estimated: true })
  }
  return out
}

/** The targets kept day by day, with the weeks before the first one worked out again: one line, oldest first. */
export function targetSeries(kept: TargetPoint[], past: TargetPoint[]): TargetPoint[] {
  const first = kept[0]?.day
  return [...past.filter((p) => !first || p.day < first), ...kept].sort((a, b) => a.day.localeCompare(b.day))
}

/** The weekly check-in: the targets in use, the ones today's energy and weight give, and what changes. */
export interface WeeklyCheckin {
  /** A week since the last one (or none yet). */
  due: boolean
  /** The last check-in, or null. */
  since: Energy['basis']
  tdee: number
  weightKg: number
  method: TdeeEstimate['method']
  current: Targets
  proposed: Targets
  /** The weekly correction (kcal_adjust) after this check-in. With the energy measured from the food log and the
   * scale, what the scale did is in it already: the correction goes back to 0. Without it, the target is nudged by
   * the weight trend against the pace (100–150 kcal; at most ±600 in all). */
  adjust: number
  measured: boolean
  nudge: CalorieCheckin
  /** Nothing to change: the same targets within a few kcal and grams. */
  same: boolean
}

/** Who answers a check-in: the targets worked out by Forza!, or set by hand (the macros still follow the weight).
 * Build With Science's targets are its own: their basis is renewed without asking. */
export const asksCheckin = (p: Profile) => (p.kcal_source ?? 'forza') !== 'bws' || !p.bws_targets?.kcal

export function weeklyCheckin(profile: Profile, energy: Energy, weights: BodyWeight[], now = new Date()): WeeklyCheckin {
  const nudge = calorieCheckin(profile, weights, now)
  const measured = energy.measured !== null && energy.tdee.adaptiveWeight > 0
  const current = profile.kcal_adjust ?? 0
  const forza = (profile.kcal_source ?? 'forza') === 'forza'
  const adjust = !forza ? current : measured ? 0 : nudge.verdict === 'not_enough_data' ? current : current + nudge.change
  const own = dailyTargets({ ...profile, kcal_adjust: adjust }, energy.weightKg, energy.tdee.tdee)
  const proposed = bwsTargets(profile, own) ?? own
  const t = energy.targets
  const same = Math.abs(proposed.kcal - t.kcal) < 20 && (['protein_g', 'carbs_g', 'fat_g'] as const).every((k) => Math.abs(proposed[k] - t[k]) < 5)
  return { due: energy.checkinDue, since: energy.basis, tdee: energy.tdee.tdee, weightKg: energy.weightKg, method: energy.tdee.method, current: t, proposed, adjust, measured, nudge, same }
}

/** The basis a check-in saves: today's energy and weight trend. */
export const basisNow = (energy: Energy, now = new Date()): TargetBasis => ({ at: now.toISOString(), tdee: energy.tdee.tdee, weight_kg: Math.round(energy.weightKg * 100) / 100 })
