// The energy used (TDEE) measured from the food log and the scale in several ordinary ways, side by side: to find
// which one another app (Build With Science+) uses, by comparing with the number it shows. Forza! Coach only.
import { dailyWeights, DAY, KCAL_PER_KG, localDay, palOf, recentFatPct, weightLine, weightTrend } from './calc'
import { leftOutDays, TREND_LEAD_DAYS, WINDOW_DAYS } from './energy'
import type { BodyWeight, FoodDay, FoodLog, Profile } from './types'

/** The windows tried, in days (2 to 12 weeks). */
export const VARIANT_WINDOWS = [14, 21, 28, 35, 42, 56, 70, 84]

export interface TdeeVariant {
  /** Days before today (today never counts: it is not over). */
  window: number
  /** `complete`: the days all logged, as Forza! does; `all`: every day with food logged. */
  days: 'complete' | 'all'
  /** `line`: least-squares line through the day's first weigh-ins, as Forza! does; `trend`: the change of the
   * smoothed trend weight (15% a day) from the start of the window to its end. */
  weight: 'line' | 'trend'
  /** null: not enough data in the window (7 food days and 3 weigh-ins at least). */
  kcal: number | null
  avgKcal: number | null
  foodDays: number
  weighIns: number
  kgPerWeek: number | null
  /** kcal ÷ energy at rest. */
  pal: number | null
  /** The way Forza! measures it (10 weeks, complete days, the smoothed trend; a straight line with a shorter history). */
  forza: boolean
}

export function tdeeVariants(
  profile: Profile,
  weights: BodyWeight[],
  food: Pick<FoodLog, 'eaten_at' | 'kcal'>[],
  notes: Pick<FoodDay, 'day' | 'status'>[] = [],
  now = new Date(),
): TdeeVariant[] {
  const at = now.getTime()
  const today = localDay(now)
  const daily = dailyWeights(weights.filter((w) => new Date(w.measured_at).getTime() <= at))
  const trend = weightTrend(daily)
  const weightKg = trend.at(-1)?.trend ?? Number(profile.start_weight_kg ?? 70)
  const { start, skip } = leftOutDays(profile, weightKg, recentFatPct(weights, now), food, notes, now)
  const kcalByDay = new Map<string, number>()
  for (const f of food) {
    const d = localDay(new Date(f.eaten_at))
    if (d < today) kcalByDay.set(d, (kcalByDay.get(d) ?? 0) + Number(f.kcal))
  }
  const out: TdeeVariant[] = []
  for (const window of VARIANT_WINDOWS) {
    const since = new Date(now)
    since.setHours(0, 0, 0, 0)
    since.setDate(since.getDate() - window)
    const from = localDay(since)
    const inWindow = daily.filter((p) => p.day >= from)
    const line = weightLine(inWindow)
    // The trend at the last weigh-in before the window (or its first one) and at the last one (this morning's counts,
    // as in Forza!'s own measurement).
    const lead = [...trend].reverse().find((p) => new Date(p.day) < since && since.getTime() - new Date(p.day).getTime() <= TREND_LEAD_DAYS * DAY)
    const t0 = lead ?? trend.find((p) => p.day >= from)
    const t1 = trend.at(-1)
    const trendPerDay = t0 && t1 && t1.day > t0.day ? (t1.trend - t0.trend) / ((new Date(t1.day).getTime() - new Date(t0.day).getTime()) / DAY) : null
    for (const days of ['complete', 'all'] as const) {
      const kcals = [...kcalByDay].filter(([d]) => d >= from && (days === 'all' || !skip.has(d))).map(([, k]) => k)
      const avgKcal = kcals.length ? kcals.reduce((a, b) => a + b, 0) / kcals.length : null
      for (const weight of ['line', 'trend'] as const) {
        const perDay = weight === 'line' ? (line ? line.slopePerDay : null) : trendPerDay
        const enough = avgKcal !== null && kcals.length >= 7 && inWindow.length >= 3 && perDay !== null
        const kcal = enough ? Math.round(avgKcal - perDay * KCAL_PER_KG) : null
        out.push({
          window,
          days,
          weight,
          kcal,
          avgKcal: avgKcal === null ? null : Math.round(avgKcal),
          foodDays: kcals.length,
          weighIns: inWindow.length,
          kgPerWeek: perDay === null ? null : Math.round(perDay * 7 * 100) / 100,
          pal: kcal === null ? null : palOf(kcal, start.bmr),
          // Forza!'s way: 10 weeks, complete days, the trend (a straight line while the history is shorter).
          forza: window === WINDOW_DAYS && days === 'complete' && weight === (lead ? 'trend' : 'line'),
        })
      }
    }
  }
  return out
}
