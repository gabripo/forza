// The energy used and the weight trend, week by week, and what they say together: what Forza! Coach's dashboard
// and the app's "Energy and weight in detail" page show (the same numbers, from the same functions).
import { dailyWeights, KCAL_PER_KG, localDay, LOSS_PCT_PER_WEEK, PACE_KCAL, weightTrend, weekStart } from './calc'
import { computeEnergy, incompleteDays, WINDOW_DAYS, type Energy } from './energy'
import type { SessionWithSets } from './data'
import type { BodyWeight, DailySteps, FoodDay, FoodLog, Profile } from './types'

export interface TrendWeek {
  /** The Monday the week starts on (local day). */
  start: string
  /** Days whose food was all logged (today never counts: it is not over). */
  days: number
  /** The average eaten on those days, in kcal (null: no complete day). */
  kcal: number | null
  /** The energy used a day, as worked out at the end of the week (or now, for this week). */
  tdee: number
  method: Energy['tdee']['method']
  /** The calorie target in use at the end of the week. */
  target: number
  /** The weight trend at the end of the week (null: no weigh-in yet). */
  trendKg: number | null
  /** The trend's change over the week, in kg (null: no trend the week before). */
  changeKg: number | null
  weighIns: number
}

export type InsightKey =
  | 'needData'
  | 'balance'
  | 'onTrack'
  | 'fasterThanPlanned'
  | 'notMoving'
  | 'slowerThanPlanned'
  | 'gainingFast'
  | 'notGaining'
  | 'steady'
  | 'drifting'
  | 'estimateOff'
  | 'belowRest'
  | 'water'

export interface Insight {
  key: InsightKey
  tone: 'good' | 'info' | 'warn'
  /** The numbers the sentence uses (kcal, kg a week, and words: up/down, more/less). */
  params: Record<string, number | string>
}

export interface EnergyTrend {
  weeks: TrendWeek[]
  /** Over the measuring window (the last 10 weeks): what was eaten, what the weight did, what the body used. */
  window: {
    days: number
    weighIns: number
    kcal: number | null
    kgPerWeek: number | null
    /** What the body used: eaten minus what the weight stored (or plus what it gave back). */
    used: number | null
    /** The change a week the goal and pace plan for, in kg. */
    plannedKgPerWeek: number
  }
  energy: Energy
  insights: Insight[]
}

const DAY = 86_400_000
const round = (n: number, d = 0) => Math.round(n * 10 ** d) / 10 ** d
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

/** Least-squares slope through (day, kg), in kg a week; null with fewer than 4 points or under 10 days. */
function slope(points: { day: string; kg: number }[]): number | null {
  if (points.length < 4) return null
  const t = points.map((p) => new Date(`${p.day}T12:00:00`).getTime() / DAY)
  if (t[t.length - 1] - t[0] < 10) return null
  const mt = mean(t)
  const mk = mean(points.map((p) => p.kg))
  let num = 0
  let den = 0
  for (let i = 0; i < t.length; i++) {
    num += (t[i] - mt) * (points[i].kg - mk)
    den += (t[i] - mt) ** 2
  }
  return den ? (num / den) * 7 : null
}

/** The change a week the goal and pace plan for, in kg (negative: losing). */
export function plannedKgPerWeek(profile: Pick<Profile, 'goal' | 'goal_pace'>, weightKg: number): number {
  const goal = profile.goal ?? 'maintain'
  const pace = profile.goal_pace ?? 'normal'
  if (goal === 'fat_loss') return round((-LOSS_PCT_PER_WEEK[pace] / 100) * weightKg, 2)
  if (goal === 'muscle_gain') return round((PACE_KCAL.muscle_gain[pace] * 7) / KCAL_PER_KG, 2)
  return 0
}

/**
 * The last `weeks` weeks (this one included), and what the food log and the scale say together. `now` is today
 * (or a past day, for tests).
 */
export function energyTrend(
  profile: Profile,
  weights: BodyWeight[],
  steps: DailySteps[],
  sessions: SessionWithSets[],
  food: Pick<FoodLog, 'eaten_at' | 'kcal'>[],
  notes: Pick<FoodDay, 'day' | 'status'>[] = [],
  weeks = 12,
  now = new Date(),
): EnergyTrend {
  const energy = computeEnergy(profile, weights, steps, sessions, food, notes, now)
  const today = localDay(now)
  const trend = weightTrend(dailyWeights(weights.filter((w) => new Date(w.measured_at) <= now)))
  const trendAt = (day: string) => trend.filter((p) => p.day < day).at(-1)?.trend ?? null

  // Food by day, only days all logged and over (as the energy estimate counts them).
  const skip = incompleteDays(food, energy.live.kcal, notes, now)
  const kcalByDay = new Map<string, number>()
  for (const f of food) {
    const d = localDay(new Date(f.eaten_at))
    if (d >= today || skip.has(d)) continue
    kcalByDay.set(d, (kcalByDay.get(d) ?? 0) + Number(f.kcal))
  }

  const out: TrendWeek[] = []
  const monday = weekStart(now)
  for (let i = weeks - 1; i >= 0; i--) {
    const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * i)
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7)
    const from = localDay(start)
    const to = localDay(end)
    // Nothing logged or weighed yet by the end of this week: it is left out.
    const hasData = trend.some((p) => p.day < to) || [...kcalByDay.keys()].some((d) => d < to)
    if (!hasData) continue
    const at = end > now ? now : new Date(end.getTime() - 3 * 3_600_000)
    const e = i === 0 ? energy : computeEnergy(profile, weights, steps, sessions, food, notes, at)
    const days = [...kcalByDay].filter(([d]) => d >= from && d < to).map(([, k]) => k)
    const before = trendAt(from)
    const after = trendAt(to)
    out.push({
      start: from,
      days: days.length,
      kcal: days.length ? round(mean(days)) : null,
      tdee: e.tdee.tdee,
      method: e.tdee.method,
      target: e.targets.kcal,
      trendKg: after,
      changeKg: before !== null && after !== null ? round(after - before, 2) : null,
      weighIns: trend.filter((p) => p.day >= from && p.day < to).length,
    })
  }

  // The measuring window: the same days the energy estimate reads.
  const since = localDay(new Date(now.getTime() - WINDOW_DAYS * DAY))
  const windowDays = [...kcalByDay].filter(([d]) => d >= since).map(([, k]) => k)
  const windowWeights = dailyWeights(weights).filter((p) => p.day >= since && p.day <= today)
  const kgPerWeek = energy.measured?.kgPerWeek ?? (() => {
    const s = slope(windowWeights)
    return s === null ? null : round(s, 2)
  })()
  const kcal = windowDays.length ? round(mean(windowDays)) : null
  const used = kcal !== null && kgPerWeek !== null ? round(kcal - (kgPerWeek * KCAL_PER_KG) / 7) : null
  const planned = plannedKgPerWeek(profile, energy.weightKg)
  const window = { days: windowDays.length, weighIns: windowWeights.length, kcal, kgPerWeek, used, plannedKgPerWeek: planned }
  return { weeks: out, window, energy, insights: insights(profile, energy, window, out) }
}

/** What the food log and the scale say together, most important first. */
function insights(profile: Profile, energy: Energy, w: EnergyTrend['window'], weeks: TrendWeek[]): Insight[] {
  const out: Insight[] = []
  if (w.kcal === null || w.kgPerWeek === null || w.days < 7 || w.weighIns < 4) {
    out.push({ key: 'needData', tone: 'info', params: { days: w.days, weighIns: w.weighIns, minDays: 7, minWeighIns: 4 } })
    return out
  }
  const kg = w.kgPerWeek
  const used = w.used ?? energy.tdee.tdee
  out.push({ key: 'balance', tone: 'info', params: { kcal: w.kcal, days: w.days, kg, used, diff: Math.abs(round(w.kcal - used)), dir: w.kcal < used ? 'less' : 'more' } })

  const goal = profile.goal ?? 'maintain'
  const plan = w.plannedKgPerWeek
  if (goal === 'fat_loss') {
    if (kg >= -0.05) out.push({ key: 'notMoving', tone: 'warn', params: { kg, plan } })
    else if (kg < plan * 1.6 && kg < plan - 0.2) out.push({ key: 'fasterThanPlanned', tone: 'warn', params: { kg, plan } })
    else if (kg > plan * 0.5) out.push({ key: 'slowerThanPlanned', tone: 'info', params: { kg, plan } })
    else out.push({ key: 'onTrack', tone: 'good', params: { kg, plan } })
  } else if (goal === 'muscle_gain') {
    if (kg <= 0.02) out.push({ key: 'notGaining', tone: 'warn', params: { kg, plan } })
    else if (kg > plan * 2 + 0.1) out.push({ key: 'gainingFast', tone: 'warn', params: { kg, plan } })
    else out.push({ key: 'onTrack', tone: 'good', params: { kg, plan } })
  } else if (Math.abs(kg) <= 0.15) out.push({ key: 'steady', tone: 'good', params: { kg } })
  else out.push({ key: 'drifting', tone: 'info', params: { kg, dir: kg > 0 ? 'up' : 'down' } })

  // What was logged against the energy at rest: below it, with the weight not falling as fast as that would mean,
  // food is missing from the log.
  const expected = ((w.kcal - energy.tdee.tdee) * 7) / KCAL_PER_KG
  if (w.kcal < energy.tdee.bmr && kg > expected + 0.3) out.push({ key: 'belowRest', tone: 'warn', params: { kcal: w.kcal, bmr: energy.tdee.bmr } })
  // Not measured yet: the scale already says whether the starting estimate is high or low.
  else if (energy.tdee.method !== 'measured' && Math.abs(used - energy.tdee.tdee) >= 250)
    out.push({ key: 'estimateOff', tone: 'info', params: { used, estimate: energy.tdee.tdee, dir: used > energy.tdee.tdee ? 'more' : 'less' } })

  // A last week against the trend of the window: mostly water (salt, carbohydrates, the weekend).
  const last = weeks.filter((x) => x.changeKg !== null).at(-1)
  if (last && last.changeKg !== null && Math.abs(last.changeKg) >= 0.5 && Math.sign(last.changeKg) !== Math.sign(kg))
    out.push({ key: 'water', tone: 'info', params: { kg: last.changeKg } })
  return out
}

/** The sentence of one consideration: its key, and a variant for "more/less" or "up/down" when it has one. */
export function insightKey(i: Insight): string {
  return typeof i.params.dir === 'string' ? `trend.insight.${i.key}_${i.params.dir}` : `trend.insight.${i.key}`
}
