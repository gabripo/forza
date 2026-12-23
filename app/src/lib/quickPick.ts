// Foods had whole, ticked before a photo: a banana and two mandarins need no picture. The person's own whole
// foods come first (how often they logged them, by hand or from a photo), then everyday fruit.
import { FOODS, foodAt, type Food } from '../data/foods'
import { withUsual, type FoodDbState, type LoggedItem } from './foodDb'
import type { L10n } from './types'
import { countedName, nameStems } from './voice'

/** Everyday fruit, for a list the person has not filled yet. */
const EVERYDAY = ['banana', 'mandarin', 'apple', 'orange', 'pear', 'kiwi', 'persimmon', 'peach']

/**
 * One of it, in grams ("1 mandarin": 80 g; "2 plums": 65 g each), or null for a food not had whole: weighed, by
 * the handful (almonds) or by the spoon (sauces, oil, grated cheese).
 */
export function oneOf(food: Food): number | null {
  const unit = food.unit?.en ?? ''
  const n = /^(\d+)\s/.exec(unit)
  return n && !/tbsp|tsp/.test(unit) ? Math.round(food.portion / Number(n[1])) : null
}

/** A shorter name when its unit names the food: "Mandarino" for "Mandarino / clementina" ("1 mandarino"). */
export function shortName(food: Food, l: (t: L10n | undefined) => string): string {
  const name = l(food.name)
  const noun = /^1\s+(.+)$/.exec(l(food.unit))?.[1]
  if (!noun) return name
  const have = nameStems(name)
  const own = nameStems(noun)
  return own.length && own.every((s) => have.includes(s)) ? noun[0].toUpperCase() + noun.slice(1) : name
}

/** How often the person logged a food: the app's own, and the same food recognised in a photo or typed ("Banana"). */
function usesOf(food: Food, st: FoodDbState): number {
  const stems = new Set(nameStems(`${food.name.en} ${food.name.it}`))
  let uses = st.memory.find((m) => m.food_key === `b:${food.id}`)?.uses ?? 0
  for (const m of st.memory) {
    if (m.food_key.startsWith('b:')) continue
    const f = st.foods.find((x) => x.id === m.food_key)
    const own = f ? nameStems(f.name) : []
    if (own.length && own.every((s) => stems.has(s))) uses += m.uses
  }
  return uses
}

/** The foods to tick: the person's whole foods, most logged first, then everyday fruit. */
export function quickFoods(st: FoodDbState, limit = 8): Food[] {
  const theirs = FOODS.filter((f) => f.group !== 'dishes' && oneOf(f))
    .map((f) => ({ f, uses: usesOf(f, st) }))
    .filter((x) => x.uses > 0)
    .sort((a, b) => b.uses - a.uses)
    .map((x) => x.f)
  const everyday = EVERYDAY.map((id) => FOODS.find((f) => f.id === id)).filter((f): f is Food => Boolean(f) && !theirs.includes(f!))
  return [...theirs, ...everyday].slice(0, limit)
}

/** "2x Mandarino": the food for how many were had (the person's own product of it, when they logged one). */
export function quickItem(food: Food, count: number, l: (t: L10n | undefined) => string): LoggedItem {
  const grams = Math.round((oneOf(food) ?? food.portion) * count)
  const name = shortName(food, l)
  return withUsual({ name: countedName(name, count), grams, foodId: food.id, ...foodAt(food, grams) }, name)
}
