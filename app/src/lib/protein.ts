// Nudges towards whole food and the protein target, for people who log faithfully but eat the same as ever:
// the usual meal upgraded (not forbidden), the protein still missing today said as food, the days in a row on the
// protein target, and a 7-day experiment of their own choosing. The motivation behind each is in docs/design.md.
import { FOODS, PROCESSED_FOODS, foodAt, type Food } from '../data/foods'
import { localDay, type Targets } from './calc'
import { isSynced } from './synced'
import type { FoodItem, FoodLog, Locale, Meal } from './types'

/** A day is on the protein target from the bottom of its range (the same as everywhere in the app). */
export const proteinHit = (protein: number, targets: Pick<Targets, 'ranges'>) => protein >= targets.ranges.protein_g[0]

/** The share of the day's protein a meal should bring, roughly. */
const MEAL_SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.3, snack: 0.15, dinner: 0.3 }

/** Whole foods that add protein to each meal, the easiest first (no cooking for breakfast and snacks). */
const ADD_ONS: Record<Meal, string[]> = {
  breakfast: ['greek_yogurt_0', 'skyr', 'egg', 'cottage'],
  snack: ['greek_yogurt_0', 'skyr', 'cottage', 'bresaola'],
  lunch: ['tuna_water', 'chicken_breast', 'egg', 'lentils'],
  dinner: ['chicken_breast', 'tuna_water', 'egg', 'chickpeas'],
}
const byId = new Map(FOODS.map((f) => [f.id, f]))

const keyOf = (title: string) => title.trim().toLowerCase().replace(/\s+/g, ' ')

/** Processed: a food of the app's processed list, or marked so when logged. */
const processedItem = (i: FoodItem & { foodId?: string; processed?: boolean }) => Boolean(i.processed || (i.foodId && PROCESSED_FOODS.has(i.foodId)))

export interface RepeatedMeal {
  meal: Meal
  key: string
  title: string
  /** Times logged in the last 7 days (today included). */
  times: number
  /** The latest one, its protein, and what the meal should bring. */
  latest: FoodLog
  protein: number
  aim: number
  processed: boolean
}

/**
 * The same meal (same name, same part of the day) logged 3 times or more in the last 7 days, with too little
 * protein for that meal (under 80% of its share of the day) or processed foods in it: the habit worth upgrading.
 * The most repeated first. Meals from another app are left out (they are changed there).
 */
export function repeatedMeals(food: FoodLog[], targets: Pick<Targets, 'protein_g'>, now = new Date()): RepeatedMeal[] {
  const since = new Date(now)
  since.setDate(since.getDate() - 6)
  since.setHours(0, 0, 0, 0)
  const groups = new Map<string, FoodLog[]>()
  for (const f of food) {
    if (isSynced(f) || new Date(f.eaten_at) < since || new Date(f.eaten_at) > now || !f.title.trim()) continue
    const k = `${f.meal}|${keyOf(f.title)}`
    groups.set(k, [...(groups.get(k) ?? []), f])
  }
  const out: RepeatedMeal[] = []
  for (const [k, logs] of groups) {
    const days = new Set(logs.map((l) => localDay(new Date(l.eaten_at))))
    if (days.size < 3) continue
    const latest = logs.reduce((a, b) => (a.eaten_at > b.eaten_at ? a : b))
    const aim = Math.round(targets.protein_g * MEAL_SHARE[latest.meal])
    const protein = Math.round(Number(latest.protein_g))
    const processed = (latest.items ?? []).some(processedItem)
    if (protein >= aim * 0.8 && !processed) continue
    out.push({ meal: latest.meal, key: k, title: latest.title, times: days.size, latest, protein, aim, processed })
  }
  return out.sort((a, b) => b.times - a.times)
}

export interface Upgrade {
  food: Food
  /** The add-on as it would be logged (one usual portion), and the meal's protein with it. */
  item: FoodItem & { foodId: string }
  unit: string | null
  proteinAfter: number
}

/** The whole food that upgrades this meal: the first of its list not already in it. */
export function upgradeFor(r: RepeatedMeal, locale: Locale): Upgrade | null {
  const has = new Set((r.latest.items ?? []).map((i) => (i as { foodId?: string }).foodId).filter(Boolean))
  for (const id of ADD_ONS[r.meal]) {
    const f = byId.get(id)
    if (!f || has.has(id)) continue
    const item = { name: f.name[locale], grams: f.portion, ...foodAt(f, f.portion), foodId: f.id }
    return { food: f, item, unit: f.unit ? f.unit[locale] : null, proteinAfter: Math.round(r.protein + item.protein_g) }
  }
  return null
}

export interface ProteinFood {
  name: string
  amount: string
  protein: number
  item: FoodItem & { foodId: string }
}

/** The protein still missing today said as food: one whole food, or two, that cover it (lean ones first). */
export function gapAsFood(gap: number, locale: Locale, lean: boolean): ProteinFood[] {
  const ids = lean ? ['greek_yogurt_0', 'tuna_water', 'chicken_breast', 'skyr', 'egg_white', 'bresaola'] : ['greek_yogurt_0', 'tuna_water', 'chicken_breast', 'egg', 'skyr', 'cottage']
  const foods = ids.map((id) => byId.get(id)).filter((f): f is Food => Boolean(f))
  const pf = (f: Food, n = 1): ProteinFood => {
    const grams = f.portion * n
    const item = { name: f.name[locale], grams, ...foodAt(f, grams), foodId: f.id }
    const unit = f.unit ? f.unit[locale] : null
    return { name: f.name[locale], amount: unit && n === 1 ? unit : `${grams} g`, protein: Math.round(item.protein_g), item }
  }
  // One portion that covers it, the closest above; else two different foods; else the biggest twice.
  const one = foods.map((f) => pf(f)).filter((p) => p.protein >= gap - 2).sort((a, b) => a.protein - b.protein)[0]
  if (one) return [one]
  for (let i = 0; i < foods.length; i++)
    for (let j = i + 1; j < foods.length; j++) {
      const a = pf(foods[i])
      const b = pf(foods[j])
      if (a.protein + b.protein >= gap - 2) return [a, b]
    }
  // A big gap: the two richest, twice the first one (the rest comes with the meals still to come).
  const rich = [...foods].sort((a, b) => pf(b).protein - pf(a).protein)
  return rich.length >= 2 ? [pf(rich[0], 2), pf(rich[1])] : rich.map((f) => pf(f))
}

/** Protein of each day (YYYY-MM-DD) from the meals. */
export function proteinByDay(food: Pick<FoodLog, 'eaten_at' | 'protein_g'>[]): Map<string, number> {
  const out = new Map<string, number>()
  for (const f of food) {
    const d = localDay(new Date(f.eaten_at))
    out.set(d, (out.get(d) ?? 0) + (Number(f.protein_g) || 0))
  }
  return out
}

/**
 * Days in a row on the protein target, up to today: today counts once reached, and a today not reached yet does not
 * break the run (it can still be reached).
 */
export function proteinStreak(byDay: Map<string, number>, low: (day: string) => number | null, now = new Date()): { days: number; todayDone: boolean } {
  const d = new Date(now)
  const today = localDay(d)
  const hit = (day: string) => {
    const l = low(day)
    return l !== null && (byDay.get(day) ?? 0) >= l
  }
  const todayDone = hit(today)
  let days = todayDone ? 1 : 0
  for (let i = 1; i <= 60; i++) {
    d.setDate(d.getDate() - 1)
    if (!hit(localDay(d))) break
    days++
  }
  return { days, todayDone }
}

/** Of the last 7 days before today, how many were on the protein target, and how many were logged. */
export function proteinWeek(food: FoodLog[], targets: Pick<Targets, 'ranges'>, now = new Date()): { hit: number; logged: number } {
  const byDay = proteinByDay(food)
  let hit = 0
  let logged = 0
  for (let i = 1; i <= 7; i++) {
    const d = new Date(now)
    d.setDate(d.getDate() - i)
    const p = byDay.get(localDay(d))
    if (p === undefined) continue
    logged++
    if (proteinHit(p, targets)) hit++
  }
  return { hit, logged }
}
