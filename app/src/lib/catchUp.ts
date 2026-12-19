// After days short of protein or of calories: what was missing, and a few foods that bring it back, so today
// ends on target. Protein counts for everyone. Calories do not while losing fat: eating under the target is then
// part of the plan, and only protein is asked for (it keeps the muscles while the weight goes down).
import { FOODS, PROCESSED_FOODS, foodAt, type Food } from '../data/foods'
import { dbFoodAt, frequentFoods, type FoodDbState, type LoggedItem } from './foodDb'
import { losesWeight } from './calc'
import type { Goal, Locale } from './types'

export { CATCH_UP_DAYS, catchUp, type CatchUp, type Shortfall } from './shortfall'

/** A food suggested, as it would be logged: one usual portion. */
export interface CatchUpPick {
  item: LoggedItem
  /** "1 pot", or null when the portion is just grams. */
  unit: string | null
  /** One of the person's own usual foods. */
  usual: boolean
}

const builtinPick = (food: Food, locale: Locale, usual: boolean): CatchUpPick => ({
  item: { name: food.name[locale], grams: food.portion, ...foodAt(food, food.portion), foodId: food.id },
  unit: food.unit ? food.unit[locale] : null,
  usual,
})

/**
 * Easy additions, the easiest first: a pot of yogurt, a can of tuna. Lean ones while losing fat. Legumes are there
 * for whoever eats no meat or fish.
 */
const PROTEIN_ADDS: Record<'lean' | 'any', string[]> = {
  lean: ['greek_yogurt_0', 'tuna_water', 'bresaola', 'skyr', 'cottage', 'chicken_breast', 'egg_white', 'lentils'],
  any: ['greek_yogurt_0', 'tuna_water', 'egg', 'cottage', 'chicken_breast', 'skyr', 'bresaola', 'lentils'],
}
/** Calories that come easily and well: nuts, wholegrain bread, fruit, oats, milk; with protein first for muscle. */
const KCAL_ADDS: Record<'muscle' | 'any', string[]> = {
  muscle: ['peanut_butter', 'oats', 'whole_milk', 'greek_yogurt', 'almonds', 'banana', 'bread_wholegrain'],
  any: ['almonds', 'bread_wholegrain', 'banana', 'oats', 'olive_oil', 'whole_milk', 'walnuts'],
}
const byId = new Map(FOODS.map((f) => [f.id, f]))

/**
 * The person's own foods first (two at most), then the list, each of another kind (dairy, fish or meat, legumes…)
 * so that one of them is easy to fit in, up to `count`.
 */
function choose(own: CatchUpPick[], list: string[], locale: Locale, count: number): CatchUpPick[] {
  const out = own.slice(0, 2)
  const groups = new Set(out.flatMap((p) => (p.item.foodId ? [byId.get(p.item.foodId)?.group] : [])))
  for (const f of list.map((id) => byId.get(id)).filter((f): f is Food => Boolean(f))) {
    if (out.length >= count) break
    if (out.some((p) => p.item.foodId === f.id) || groups.has(f.group)) continue
    groups.add(f.group)
    out.push(builtinPick(f, locale, false))
  }
  return out
}

/**
 * Foods that bring protein: the person's own foods with plenty of it in one usual portion (12 g or more, a good
 * share of their calories, lean ones while losing fat; 400 kcal at most), then easy additions.
 */
export function proteinPicks(goal: Goal, db: FoodDbState, locale: Locale, count = 3): CatchUpPick[] {
  const list = PROTEIN_ADDS[losesWeight(goal) ? 'lean' : 'any']
  const share = losesWeight(goal) ? 0.4 : 0.25
  const rich = (i: { kcal: number; protein_g: number }) => i.protein_g >= 12 && i.kcal > 0 && i.kcal <= 400 && (i.protein_g * 4) / i.kcal >= share
  const own: CatchUpPick[] = []
  for (const p of frequentFoods(db, 30)) {
    if (p.kind === 'builtin') {
      const plain = !PROCESSED_FOODS.has(p.food.id) && !['dishes', 'drinks', 'treats'].includes(p.food.group)
      if (plain && rich(foodAt(p.food, p.food.portion))) own.push(builtinPick(p.food, locale, true))
    } else if (p.food.source !== 'recipe') {
      const item = { ...dbFoodAt(p.food, p.food.portion_g || 100), dbId: p.food.id }
      if (rich(item)) own.push({ item, unit: null, usual: true })
    }
  }
  return choose(own, list, locale, count)
}

/** Foods that bring calories easily and well, those the person has often first. Never ultra-processed. */
export function kcalPicks(goal: Goal, db: FoodDbState, locale: Locale, count = 3): CatchUpPick[] {
  const list = KCAL_ADDS[goal === 'muscle_gain' ? 'muscle' : 'any']
  const own = frequentFoods(db, 30).flatMap((p) => (p.kind === 'builtin' && list.includes(p.food.id) ? [builtinPick(p.food, locale, true)] : []))
  return choose(own, list, locale, count)
}
