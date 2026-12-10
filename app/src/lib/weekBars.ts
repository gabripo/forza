// The week in bars (calories day by day, macros on average), and the lighter days that pay back a run of days over
// the target. Simple to read on purpose: one bar a day, green on target, red over it, grey when nothing was logged.
import { localDay } from './calc'

export interface DayTarget {
  day: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

type Eaten = { eaten_at: string; kcal: number; protein_g: number; carbs_g: number; fat_g: number }

/** Over the target: more than 5% above it, as everywhere in the app. */
export const OVER = 1.05

/** plain: logged, but no target known for that day (nothing to compare with). */
export type DayStatus = 'on' | 'over' | 'plain' | 'empty' | 'today' | 'future'

export interface WeekDay {
  day: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  target: DayTarget | null
  status: DayStatus
}

export interface WeekView {
  days: WeekDay[]
  /** Days logged (today included once something is logged), and how they went. */
  logged: number
  onTarget: number
  over: number
  /** Averages over the days logged, and the average targets of those days. */
  avg: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null
  avgTarget: { kcal: number; protein_g: number; carbs_g: number; fat_g: number } | null
}

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** The seven days (YYYY-MM-DD) of the week starting on this Monday (local time). */
export function daysOfWeek(monday: Date): string[] {
  return Array.from({ length: 7 }, (_, i) => iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i)))
}

/** The target of a day: the latest kept on or before it, else the first one after (a new person), else the fallback. */
export function targetOn(day: string, targets: DayTarget[], fallback: DayTarget | null = null): DayTarget | null {
  let best: DayTarget | null = null
  for (const t of targets) if (t.day <= day && (!best || t.day > best.day)) best = t
  if (best) return best
  const after = [...targets].sort((a, b) => a.day.localeCompare(b.day))[0]
  return after ?? fallback
}

/** Calories and macros of each day, from the meals. */
export function totalsByDay(meals: Eaten[]): Map<string, { kcal: number; protein_g: number; carbs_g: number; fat_g: number }> {
  const out = new Map<string, { kcal: number; protein_g: number; carbs_g: number; fat_g: number }>()
  for (const m of meals) {
    const d = localDay(new Date(m.eaten_at))
    const a = out.get(d) ?? { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 }
    a.kcal += Number(m.kcal) || 0
    a.protein_g += Number(m.protein_g) || 0
    a.carbs_g += Number(m.carbs_g) || 0
    a.fat_g += Number(m.fat_g) || 0
    out.set(d, a)
  }
  return out
}

/** One week of someone's food, day by day, against their targets of those days. */
export function weekView(monday: Date, meals: Eaten[], targets: DayTarget[], fallback: DayTarget | null = null, now = new Date()): WeekView {
  const today = localDay(now)
  const byDay = totalsByDay(meals)
  const days: WeekDay[] = daysOfWeek(monday).map((day) => {
    const t = byDay.get(day)
    const target = targetOn(day, targets, fallback)
    const kcal = Math.round(t?.kcal ?? 0)
    let status: DayStatus
    if (day > today) status = 'future'
    else if (!t || kcal <= 0) status = day === today ? 'today' : 'empty'
    else if (target && kcal > target.kcal * OVER) status = 'over'
    else status = day === today ? 'today' : target ? 'on' : 'plain'
    return { day, kcal, protein_g: Math.round(t?.protein_g ?? 0), carbs_g: Math.round(t?.carbs_g ?? 0), fat_g: Math.round(t?.fat_g ?? 0), target, status }
  })
  // The averages leave today out: it is not over yet.
  const withFood = days.filter((d) => d.kcal > 0 && d.day < today)
  const avg = (xs: number[]) => Math.round(xs.reduce((a, b) => a + b, 0) / xs.length)
  const targeted = withFood.filter((d) => d.target)
  return {
    days,
    logged: withFood.length,
    onTarget: days.filter((d) => d.status === 'on').length,
    over: days.filter((d) => d.status === 'over').length,
    avg: withFood.length ? { kcal: avg(withFood.map((d) => d.kcal)), protein_g: avg(withFood.map((d) => d.protein_g)), carbs_g: avg(withFood.map((d) => d.carbs_g)), fat_g: avg(withFood.map((d) => d.fat_g)) } : null,
    avgTarget: targeted.length
      ? { kcal: avg(targeted.map((d) => d.target!.kcal)), protein_g: avg(targeted.map((d) => d.target!.protein_g)), carbs_g: avg(targeted.map((d) => d.target!.carbs_g)), fat_g: avg(targeted.map((d) => d.target!.fat_g)) }
      : null,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Paying back a run of days over the target
// ---------------------------------------------------------------------------------------------------------------

/** More than 2 days over in a row starts the payback; it lasts 3 days; each day at most 20% lighter. */
export const STREAK_DAYS = 3
export const PAYBACK_DAYS = 3
export const MAX_CUT = 0.2

export interface PaybackDay {
  day: string
  /** The lighter target of that day, and the usual one. */
  kcal: number
  usual: number
  /** Eaten so far that day (0 for a day to come). */
  eaten: number
  state: 'done' | 'missed' | 'today' | 'next'
}

export interface Payback {
  /** The days over in a row (oldest first), and by how much in all (kcal above the targets). */
  streak: string[]
  surplus: number
  /** Of the surplus, what the lighter days pay back (the rest is let go: never more than 20% a day). */
  paidBack: number
  days: PaybackDay[]
  today: PaybackDay
}

const addDay = (day: string, n: number) => {
  const [y, m, d] = day.split('-').map(Number)
  return iso(new Date(y, m - 1, d + n))
}

/**
 * The lighter days after more than two days in a row over the target (each over by more than 5%, not today): the
 * calories over, spread on the next three days, each at most 20% under the usual target and never under the safe
 * floor. Shown while one of those three days is today; null otherwise.
 */
export function paybackPlan(meals: Pick<Eaten, 'eaten_at' | 'kcal'>[], targets: DayTarget[], fallback: DayTarget, floor: number, now = new Date()): Payback | null {
  const today = localDay(now)
  const kcalOf = new Map<string, number>()
  for (const m of meals) {
    const d = localDay(new Date(m.eaten_at))
    kcalOf.set(d, (kcalOf.get(d) ?? 0) + (Number(m.kcal) || 0))
  }
  // Days gone by: their own targets; today and the days to come: the target of now.
  const usual = (day: string) => (day >= today ? fallback : (targetOn(day, targets, fallback) ?? fallback)).kcal
  const over = (day: string) => day < today && (kcalOf.get(day) ?? 0) > usual(day) * OVER
  // The last day of the run: yesterday, or a day before whose payback still covers today (the run ended then). A
  // lighter day eaten over is not a new run: the one before keeps its lighter days.
  for (let k = 1; k <= PAYBACK_DAYS; k++) {
    const end = addDay(today, -k)
    if (!over(end)) continue
    const streak: string[] = []
    for (let d = end; over(d) && streak.length < 14; d = addDay(d, -1)) streak.unshift(d)
    if (streak.length < STREAK_DAYS) continue
    const surplus = Math.round(streak.reduce((s, d) => s + (kcalOf.get(d) ?? 0) - usual(d), 0))
    let paidBack = 0
    const days: PaybackDay[] = Array.from({ length: PAYBACK_DAYS }, (_, i) => {
      const day = addDay(end, i + 1)
      const u = usual(day)
      const cut = Math.min(surplus / PAYBACK_DAYS, u * MAX_CUT, Math.max(0, u - floor))
      paidBack += cut
      const kcal = Math.round((u - cut) / 10) * 10
      const eaten = Math.round(kcalOf.get(day) ?? 0)
      const state: PaybackDay['state'] = day === today ? 'today' : day > today ? 'next' : eaten <= kcal * OVER && eaten > 0 ? 'done' : 'missed'
      return { day, kcal, usual: u, eaten, state }
    })
    return { streak, surplus, paidBack: Math.round(paidBack), days, today: days.find((d) => d.day === today)! }
  }
  return null
}
