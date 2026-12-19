// What a few past days were short of (protein, or calories when not losing fat): the check behind the catch-up card,
// on its own so that Forza! Coach can replay it (lib/alerts.ts) without the app's food database.
import { localDay, losesWeight, type Targets } from './calc'
import { logsOfDay, totalsOf } from './dayCheck'
import { incompleteDays } from './energy'
import type { FoodDay, FoodLog, Goal } from './types'

/** The past days looked at: yesterday and the two before. */
export const CATCH_UP_DAYS = 3

/** What a few past days were short of, for one target. */
export interface Shortfall {
  /** Days short of the target, out of the days that count (logged in full). */
  short: number
  of: number
  /** Yesterday counted and was short. */
  yesterday: boolean
  /** Eaten on average on the days short (yesterday alone when it is the only one). */
  eaten: number
  target: number
}

export interface CatchUp {
  protein: Shortfall | null
  kcal: Shortfall | null
}

/**
 * What the last days were short of. A day counts when it was logged in full (not left out of the averages), and is
 * short when protein is under its range (by 10 g or more), or the calories under 90% of the target (by 150 kcal or
 * more; never while losing fat). Asked for when yesterday was short, or two of the last three days; not once today
 * has already caught up.
 */
export function catchUp(food: FoodLog[], notes: FoodDay[], targets: Targets, goal: Goal, now = new Date()): CatchUp {
  const left = incompleteDays(food, targets.kcal, notes, now)
  const days = Array.from({ length: CATCH_UP_DAYS }, (_, i) => {
    const d = new Date(now)
    d.setDate(d.getDate() - i - 1)
    return localDay(d)
  })
  const counted = days.map((day) => ({ day, logs: logsOfDay(food, day) })).filter((d) => d.logs.length && !left.has(d.day))
  const totals = counted.map((d) => ({ day: d.day, t: totalsOf(d.logs) }))
  const today = totalsOf(logsOfDay(food, localDay(now)))

  function shortfall(eaten: (t: ReturnType<typeof totalsOf>) => number, isShort: (n: number) => boolean, target: number, caughtUp: boolean): Shortfall | null {
    const short = totals.filter((d) => isShort(eaten(d.t)))
    const yesterday = short.some((d) => d.day === days[0])
    if (caughtUp || !(yesterday || short.length >= 2)) return null
    const used = short.length >= 2 ? short : short.filter((d) => d.day === days[0])
    return { short: short.length, of: totals.length, yesterday, eaten: Math.round(used.reduce((s, d) => s + eaten(d.t), 0) / used.length), target: Math.round(target) }
  }

  const [pLow] = targets.ranges.protein_g
  const protein = shortfall((t) => t.protein_g, (p) => p <= pLow - 10, targets.protein_g, today.protein_g >= pLow)
  const kcal =
    losesWeight(goal)
      ? null
      : shortfall((t) => t.kcal, (k) => k < targets.kcal * 0.9 && targets.kcal - k >= 150, targets.kcal, today.kcal >= targets.ranges.kcal[0])
  return { protein, kcal }
}
