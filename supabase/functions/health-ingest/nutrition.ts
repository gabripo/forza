// Food from Apple Health, as the iPhone Shortcut sends it.
//
// Build With Science+ (and other food apps) write each food to Apple Health as separate samples:
// dietary energy, protein, carbohydrates and fat, all with the time the food was logged. Shortcuts can
// read them one type at a time but not the food's name, so the Shortcut sends one text per type,
// one "yyyy-MM-dd'T'HH:mmZ<space>value" line per sample:
//
//   kcal_text     "2026-12-10T08:30+0100 412"
//   protein_text  "2026-12-10T08:30+0100 31,5"
//   carbs_text, fat_text  the same
//
// Samples at the same minute are one food; the foods of a day are grouped into breakfast, lunch, snack
// and dinner by the hour they were logged at.

export type Nutrient = 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g'
export type MealName = 'breakfast' | 'lunch' | 'snack' | 'dinner'

export interface AppleFood {
  name: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

export interface AppleMeal {
  /** Local day, as on the phone. */
  day: string
  meal: MealName
  /** When the first food of the meal was logged (ISO, UTC). */
  at: string
  items: AppleFood[]
}

const MAX: Record<Nutrient, number> = { kcal: 5000, protein_g: 500, carbs_g: 500, fat_g: 500 }

// 2026-12-10T08:30+0100, 2026-12-10 08:30:00 +01:00, 2026-12-10T07:30Z, or without the zone.
const STAMP = /(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(Z|[+-]\d{2}:?\d{2})?/

/** The family lives in Italy: a time sent without its zone is read as Italian time. */
export const DEFAULT_ZONE = 'Europe/Rome'

/** Minutes ahead of UTC in a time zone at a given moment. */
function zoneOffset(zone: string, utcMs: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).formatToParts(new Date(utcMs))
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value)
  return Math.round((Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute')) - utcMs) / 60_000)
}

/** A wall-clock time in a time zone ("2026-12-12", "07:30" in Rome) as the moment it is (06:30 UTC). */
export function zonedTime(date: string, time: string, zone = DEFAULT_ZONE): Date {
  const [y, mo, d] = date.split('-').map(Number)
  const [h, mi] = time.split(':').map(Number)
  const wall = Date.UTC(y, mo - 1, d, h, mi)
  // Twice: the offset at the guess can differ from the one at the answer on the night the clocks change.
  let at = wall - zoneOffset(zone, wall) * 60_000
  at = wall - zoneOffset(zone, at) * 60_000
  return new Date(at)
}

function offsetMinutes(zone: string): number {
  if (zone === 'Z') return 0
  const m = /([+-])(\d{2}):?(\d{2})/.exec(zone)!
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3]))
}

/** Decimals may arrive with a decimal comma ("31,5") and a unit after them ("412 kcal"). */
function decimal(text: string): number {
  const m = /-?\d+(?:[.,]\d+)?/.exec(text.replace(/(\d)[\s'](?=\d{3}\b)/g, '$1'))
  return m ? Number(m[0].replace(',', '.')) : NaN
}

/** Breakfast until 11, lunch until 15, a snack until 18, then dinner. */
export function mealOfHour(hour: number): MealName {
  if (hour < 11) return 'breakfast'
  if (hour < 15) return 'lunch'
  if (hour < 18) return 'snack'
  return 'dinner'
}

interface Sample {
  /** Local "yyyy-MM-ddTHH:mm" as on the phone. */
  local: string
  at: number
}

function parseSamples(text: string, zone: string): { sample: Sample; value: number }[] {
  return text
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      const m = STAMP.exec(line)
      if (!m) return []
      const [, y, mo, d, h, mi, z] = m
      const local = `${y}-${mo}-${d}T${h.padStart(2, '0')}:${mi}`
      const wall = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi))
      // Without a zone, the zone's offset at about that time (twice, to land right around a change of hour).
      const offset = z ? offsetMinutes(z) : zoneOffset(zone, wall - zoneOffset(zone, wall) * 60_000)
      const value = decimal(line.slice((m.index ?? 0) + m[0].length))
      if (!Number.isFinite(value) || value < 0) return []
      return [{ sample: { local, at: wall - offset * 60_000 }, value }]
    })
}

/**
 * The meals in the Shortcut's texts. Foods with nothing in them are left out (Apple Health keeps a zero
 * for a nutrient the food app did not know).
 */
export function appleMeals(texts: Partial<Record<Nutrient, string | null>>, label: string, zone = DEFAULT_ZONE): AppleMeal[] {
  const foods = new Map<string, { at: number; food: AppleFood }>()
  for (const key of Object.keys(MAX) as Nutrient[]) {
    const text = texts[key]
    if (!text) continue
    for (const { sample, value } of parseSamples(text, zone)) {
      const known = foods.get(sample.local)
      const entry = known ?? { at: sample.at, food: { name: `${label} · ${sample.local.slice(11)}`, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 } }
      // Two foods logged in the same minute: their samples add up.
      entry.food[key] = Math.min(MAX[key], Math.round((entry.food[key] + value) * 10) / 10)
      foods.set(sample.local, entry)
    }
  }
  const meals = new Map<string, AppleMeal & { first: number }>()
  for (const [local, { at, food }] of [...foods].sort(([a], [b]) => a.localeCompare(b))) {
    if (!food.kcal && !food.protein_g && !food.carbs_g && !food.fat_g) continue
    const day = local.slice(0, 10)
    const meal = mealOfHour(Number(local.slice(11, 13)))
    const key = `${day}:${meal}`
    const m = meals.get(key) ?? { day, meal, at: new Date(at).toISOString(), first: at, items: [] }
    m.items.push(food)
    meals.set(key, m)
  }
  return [...meals.values()].map(({ first: _first, ...m }) => m)
}

/** Whether any of the texts holds a line the parser can read. */
export function readable(text: string | null): boolean {
  return text !== null && text.split(/[\n;]+/).some((l) => STAMP.test(l))
}

/** The local day ("yyyy-MM-dd") of a moment in a time zone. */
export function localDayOf(iso: string, zone = DEFAULT_ZONE): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso))
}
