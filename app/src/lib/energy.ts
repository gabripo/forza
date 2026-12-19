import { adaptiveTdee, bwsTargets, PAL_MAX, PAL_MIN, palOf, dailyTargets, dailyWeights, estimateTdee, KCAL_PER_KG, localDay, recentFatPct, weightLine, weightTrend, type Targets, type TdeeEstimate } from './calc'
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
  /** The goal, pace and target weight of today (planKey), and whether the last check-in was set for others. */
  plan: string
  planChanged: boolean
  /** Average steps of the last 14 days (shown, not counted: the measurement already contains them). */
  avgSteps: number | null
  /** Complete food days in the window (WINDOW_DAYS). */
  loggedFoodDays: number
  /** Weigh-in days in the window. */
  weighIns: number
  /** Days of the window left out because their food was not all logged. */
  leftOutDays: number
  /** What the food log and the scale say, when there is enough of both (MIN_DAYS complete days, MIN_WEIGH_INS
   * weigh-ins over at least MIN_SPAN days): the energy balance, used as it is when plausible (`tdee.adaptive`). */
  measured: Measured | null
  /** Where `weightKg` comes from: the trend of the logged weigh-ins (first of each day, smoothed), or the start
   * weight in the profile when nothing is logged. `recent`: the last weigh-in days with the trend after each. */
  weight?: { source: 'scale' | 'start'; recent: { day: string; kg: number; trend: number }[] }
}

/** The energy the body uses, measured from the food log and the scale, with how reliable it is. */
export interface Measured {
  /** Average kcal eaten on the complete days of the window, and their day-to-day spread (SD). */
  avgKcal: number
  sdKcal: number
  days: number
  /** How the weight change is read: `trend`, the smoothed trend from just before the window to the last weigh-in
   * (with 10 weeks of weigh-ins); `line`, the least-squares line through the weigh-ins (a shorter history). */
  weightMethod: 'trend' | 'line'
  /** kg a week, the change over the span, the span in days. */
  kgPerWeek: number
  weightChangeKg: number
  spanDays: number
  weighIns: number
  scatterKg: number
  /** The trend at both ends (`trend` only). */
  trendFrom?: number
  trendTo?: number
  /** measured = avgKcal − kg a day × 7,700 */
  value: number
  /** Uncertainty (one standard deviation, kcal) and where it comes from: food varying from day to day, the weigh-ins
   * scattering around the line, and what a food log usually misses or miscounts (5%). */
  sd: number
  parts: { intake: number; weight: number; logging: number }
  reliability: 'high' | 'medium' | 'low'
  /** The activity factor it gives: value ÷ the energy at rest. */
  pal: number
  /** Its activity factor (÷ the energy at rest) between PAL_MIN and PAL_MAX. Below, the food log is missing food;
   * above, food is counted twice: the starting estimate stays. */
  plausible: boolean
}

/**
 * The window the energy is measured over: the last 10 whole weeks. With 10 weeks of weigh-ins the weight change is
 * read from the smoothed trend, the way that came closest to Build With Science+ on the family's own data (December
 * 2026); a longer window also measures more precisely (Hall & Chow 2011: more than 28 days for about ±300 kcal a
 * day with daily weigh-ins; Basiotis et al. 1987: about 31 days of food records to know the usual intake within
 * 10%), and whole weeks even out the weekend swing of weight and food (Orsama et al. 2014; Racette et al. 2008).
 * Until there are 10 weeks, what there is counts, from 3 weeks on (MIN_DAYS, MIN_SPAN), with a straight line.
 */
export const WINDOW_DAYS = 70
/** The trend is read from a weigh-in at most this many days before the window. */
export const TREND_LEAD_DAYS = 14
/** Before the measurement is used: complete food days, weigh-in days, and the days between the first and last of them. */
export const MIN_DAYS = 21
export const MIN_WEIGH_INS = 8
export const MIN_SPAN = 21
/** Days between weekly check-ins; past twice that, targets from an old check-in are no longer used. */
export const CHECKIN_DAYS = 7
export const BASIS_MAX_DAYS = 14
const DAY_MS = 86_400_000

/** Days since a check-in, at `now` (negative: the check-in is later, as when rebuilding past weeks). */
export const basisAge = (b: Pick<TargetBasis, 'at'>, now = new Date()) => (now.getTime() - new Date(b.at).getTime()) / DAY_MS

/** The goal, pace and target weight, as a check-in keeps them: when one changes, the targets start again from today. */
export const planKey = (p: Pick<Profile, 'goal' | 'goal_pace' | 'target_weight_kg'>): string =>
  `${p.goal ?? 'maintain'}|${p.goal_pace ?? 'normal'}|${p.target_weight_kg != null ? Number(p.target_weight_kg) : ''}`

/** The check-in was set for another goal, pace or target weight (one set before they were kept: never). */
export const planChanged = (p: Pick<Profile, 'goal' | 'goal_pace' | 'target_weight_kg' | 'target_basis'>): boolean =>
  !!p.target_basis?.plan && p.target_basis.plan !== planKey(p)

/**
 * A check-in that can stand for the targets at `now`: set before it, not older than two weeks, with real numbers,
 * and for the goal, pace and target weight of today (`plan`, when given). With `plan` given, a check-in saved
 * without one is not used either: it was saved before the energy was measured over 10 weeks with the smoothed trend
 * (December 2026), so its energy can be far off (Gabriele's: about 2,330 kcal against 2,645). The targets come from
 * today's numbers and the app saves a new check-in, keeping the weekly corrections.
 */
export function usableBasis(b: TargetBasis | null | undefined, now = new Date(), plan?: string): TargetBasis | null {
  if (!b || !(Number(b.tdee) > 0) || !(Number(b.weight_kg) > 0)) return null
  if (plan && b.plan !== plan) return null
  const age = basisAge(b, now)
  return age >= 0 && age < BASIS_MAX_DAYS ? b : null
}

/** What a food log usually misses or miscounts, as a share of it (for the uncertainty shown). */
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

/** The starting estimate, and the days left out as not all logged ("under 70%" is measured against its target). */
export function leftOutDays(
  profile: Profile,
  weightKg: number,
  fatPct: number | null,
  food: Pick<FoodLog, 'eaten_at' | 'kcal'>[],
  notes: Pick<FoodDay, 'day' | 'status'>[],
  now: Date,
): { start: TdeeEstimate; skip: Set<string> } {
  const start = estimateTdee({ profile, weightKg, fatPct })
  const reference = dailyTargets(profile, weightKg, start.tdee)
  return { start, skip: incompleteDays(food, (bwsTargets(profile, reference) ?? reference).kcal, notes, now) }
}

/**
 * Daily energy needs from everything we know about the person, as of `now` (today, or a past day to rebuild the
 * history of the targets). `notes` are what the person said about past days (all logged or not).
 */
export function computeEnergy(
  profile: Profile,
  weights: BodyWeight[],
  steps: DailySteps[],
  _sessions: SessionWithSets[],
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

  const fatPct = recentFatPct(weights, now)
  const { start, skip } = leftOutDays(profile, weightKg, fatPct, food, notes, now)

  // The energy balance over the window (not today): the average of the complete days, minus what the weight stored
  // (the slope of the weigh-ins × 7,700 kcal per kg, Hall 2008), or plus what it gave back.
  const since = before(now, WINDOW_DAYS)
  const kcalByDay = new Map<string, number>()
  for (const f of food) {
    const when = new Date(f.eaten_at)
    const d = localDay(when)
    if (when < since || d >= today || skip.has(d)) continue
    kcalByDay.set(d, (kcalByDay.get(d) ?? 0) + Number(f.kcal))
  }
  const goodDays = [...kcalByDay]
  let measured: Measured | null = null
  const window = trend.filter((p) => new Date(p.day) >= since)
  const line = weightLine(window)
  // How the weight moved: with weigh-ins from before the window (10 weeks of history), the change of the smoothed
  // trend from its last value before the window to its last one; with a shorter history, the straight line through
  // the weigh-ins there are (a trend that has only just started follows the first weigh-in too closely).
  // (The weigh-in before the window must be close to it: after a long pause the history starts again.)
  const before0 = [...trend].reverse().find((p) => new Date(p.day) < since && since.getTime() - new Date(p.day).getTime() <= TREND_LEAD_DAYS * DAY_MS)
  const last = trend.at(-1)
  const useTrend = !!before0 && !!last && last.day > before0.day
  const trendSpan = useTrend ? (new Date(last!.day).getTime() - new Date(before0!.day).getTime()) / DAY_MS : 0
  if (goodDays.length >= MIN_DAYS && window.length >= MIN_WEIGH_INS && line && line.spanDays >= MIN_SPAN) {
    const kcals = goodDays.map(([, k]) => k)
    const mean = avg(kcals)
    const sdKcal = Math.sqrt(kcals.reduce((a, k) => a + (k - mean) ** 2, 0) / Math.max(1, kcals.length - 1))
    const perDay = useTrend ? (last!.trend - before0!.trend) / trendSpan : line.slopePerDay
    const spanDays = useTrend ? trendSpan : line.spanDays
    const parts = {
      intake: sdKcal / Math.sqrt(kcals.length),
      // The line's standard error stands for either way: both read the same weigh-ins over the same weeks.
      weight: line.se * KCAL_PER_KG,
      logging: mean * LOGGING_SD,
    }
    const sd = Math.sqrt(parts.intake ** 2 + parts.weight ** 2 + parts.logging ** 2)
    const value = adaptiveTdee(mean, perDay * spanDays, spanDays)
    measured = {
      avgKcal: Math.round(mean),
      sdKcal: Math.round(sdKcal),
      days: kcals.length,
      weightMethod: useTrend ? 'trend' : 'line',
      kgPerWeek: Math.round(perDay * 7 * 100) / 100,
      weightChangeKg: Math.round(perDay * spanDays * 100) / 100,
      spanDays: Math.round(spanDays),
      weighIns: window.length,
      scatterKg: Math.round(line.scatter * 100) / 100,
      ...(useTrend ? { trendFrom: before0!.trend, trendTo: last!.trend } : {}),
      value: Math.round(value),
      sd: Math.round(sd),
      parts: { intake: Math.round(parts.intake), weight: Math.round(parts.weight), logging: Math.round(parts.logging) },
      reliability: sd <= 200 ? 'high' : sd <= 350 ? 'medium' : 'low',
      pal: palOf(value, start.bmr),
      plausible: palOf(value, start.bmr) >= PAL_MIN && palOf(value, start.bmr) <= PAL_MAX,
    }
  }

  const tdee = estimateTdee({ profile, weightKg, adaptive: measured?.value ?? null, fatPct })
  const own = dailyTargets(profile, weightKg, tdee.tdee)
  // The targets move once a week: worked out from the energy and weight of the last check-in. A new goal, pace or
  // target weight ends that check-in: the targets start again from today's energy and weight (the app keeps them as
  // the new check-in, and drops the old weekly corrections). The energy itself is worked out every day.
  const plan = planKey(profile)
  const basis = usableBasis(profile.target_basis, now, plan)
  const set = basis ? dailyTargets(profile, Number(basis.weight_kg), Number(basis.tdee)) : own
  return {
    weightKg,
    tdee,
    targets: bwsTargets(profile, set) ?? set,
    live: bwsTargets(profile, own) ?? own,
    basis: basis ? { at: basis.at, tdee: Number(basis.tdee), weightKg: Number(basis.weight_kg) } : null,
    checkinDue: !basis || basisAge(basis, now) >= CHECKIN_DAYS,
    plan,
    planChanged: planChanged(profile),
    avgSteps,
    loggedFoodDays: goodDays.length,
    weighIns: window.length,
    leftOutDays: [...skip].filter((d) => d >= localDay(since)).length,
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
  const measured = energy.tdee.method === 'measured'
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
export const basisNow = (energy: Energy, now = new Date()): TargetBasis => ({ at: now.toISOString(), tdee: energy.tdee.tdee, weight_kg: Math.round(energy.weightKg * 100) / 100, plan: energy.plan })
