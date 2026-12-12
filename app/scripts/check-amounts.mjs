// Checks that amounts typed or dictated come out as believable grams: "2 mandorle" is two almonds (2 g), not two
// handfuls (50 g). Run by CI (`npm run check-amounts`); add a line here when a food is counted in a new way.
// Also checks the grocery list's amounts for two people: on their targets, with no processed food.
import { execFileSync } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

// [what is said, locale, the food it is, fewest grams, most grams]
const CASES = [
  ['2 mandorle', 'it', 'almonds', 2, 3],
  ['10 mandorle', 'it', 'almonds', 10, 15],
  ['una manciata di mandorle', 'it', 'almonds', 25, 25],
  ['100 mandorle', 'it', 'almonds', 100, 100],
  ['2 almonds', 'en', 'almonds', 2, 3],
  ['30 pistacchi', 'it', 'pistachios', 15, 25],
  ['3 noci', 'it', 'walnuts', 10, 15],
  ['5 nocciole', 'it', 'hazelnuts', 6, 8],
  ['4 fragole', 'it', 'strawberries', 40, 60],
  ['20 ciliegie', 'it', 'cherries', 140, 180],
  ['15 acini', 'it', 'grapes', 60, 90],
  ['5 pomodorini', 'it', 'cherry_tomatoes', 60, 90],
  ['2 pomodori', 'it', 'tomatoes', 200, 300],
  ['5 asparagi', 'it', 'asparagus', 60, 90],
  ['2 albumi', 'it', 'egg_white', 60, 70],
  ['6 gamberi', 'it', 'prawns', 50, 70],
  ['3 fette di prosciutto', 'it', 'prosciutto', 30, 45],
  ['2 fette di mozzarella', 'it', 'mozzarella', 40, 60],
  ['una mozzarella', 'it', 'mozzarella', 125, 125],
  ['2 uova', 'it', 'egg', 100, 120],
  ['3 biscotti', 'it', 'biscuits', 25, 35],
  ['2 fette di pane', 'it', 'bread', 90, 110],
  ['8 olive', 'it', 'olives', 25, 35],
  ['200 g di pollo', 'it', 'chicken_breast', 200, 200],
  ['2 tuorli di uovo', 'it', 'egg_yolk', 30, 40],
  ['2 uova strapazzate', 'it', 'egg', 100, 120],
  ['pane ai 5 cereali', 'it', 'bread_wholegrain', 50, 50],
  ['2 fette di pan bauletto ai cereali', 'it', 'sandwich_bread', 45, 55],
  ['1 pacchettino di cracker integrali', 'it', 'crackers', 25, 25],
  ['5 chicchi di uva', 'it', 'grapes', 20, 30],
]

// Whole sentences: [what is said, locale, [the food, fewest grams, most grams] for every food it should give]
const MEALS = [
  [
    '4 albumi e 2 tuorli di uovo a frittata con 150g di spinaci e 2 fette di pane ai 5 cereali',
    'it',
    [['egg_white', 120, 140], ['egg_yolk', 30, 40], ['spinach', 150, 150], ['bread_wholegrain', 90, 110]],
  ],
  ['frittata di 3 uova', 'it', [['egg', 160, 170]]],
]

// How many of the same food, and what goes to the food AI whole, with its amount: [what is said, locale, the count
// of each food read on the phone (in order), the words the AI gets]. "Quattro frittelle di mele" is four fritters,
// not four apples; the AI then answers one item "4x Frittelle di mele".
const COUNTS = [
  ['quattro frittelle', 'it', [], ['quattro frittelle']],
  ['quattro frittelle di mele', 'it', [], ['quattro frittelle di mele']],
  ['caffè e quattro frittelle', 'it', [null], ['quattro frittelle']],
  ['pollo e 3 frittelle', 'it', [null], ['3 frittelle']],
  ['4x frittelle', 'it', [], ['4 frittelle']],
  ['due hamburger di tacchino', 'it', [2], []],
  ['tre fette di pane e 4 biscotti', 'it', [3, 4], []],
  ['200 g di pollo', 'it', [null], []],
  ['two eggs', 'en', [2], []],
]

// Two people's four weeks of meals, for the grocery list: [name, kcal and protein a day, a day's meals by day number,
// whether they eat meat and fish]. Foods are [id, grams] of the app's table.
const PEOPLE = [
  [
    'eats everything',
    [2300, 160],
    (d) => [
      d % 3 ? [['biscuits', 40], ['milk', 250]] : [['oats', 60], ['milk', 250], ['banana', 120]],
      d % 2 ? [['pasta_dry', 110], ['tuna_water', 80], ['olive_oil', 15], ['cherry_tomatoes', 100]] : [['pasta_ragu', 350], ['parmesan', 10]],
      d % 4 ? [['greek_yogurt_0', 170], ['walnuts', 15]] : [['crisps', 40]],
      [[d % 2 ? 'chicken_breast' : 'salmon', 150], ['zucchini', 200], ['bread', 80], ['olive_oil', 15]],
    ],
    true,
  ],
  [
    'vegetarian',
    [1800, 110],
    (d) => [
      [['greek_yogurt', 170], ['muesli', 40], ['apple', 180]],
      d % 2 ? [['lentils', 200], ['rice_cooked', 150], ['olive_oil', 10]] : [['pasta_chickpeas_dish', 350]],
      [[d % 3 ? 'mozzarella' : 'egg', 100], ['salad', 100], ['bread_wholegrain', 60], ['olive_oil', 10]],
    ],
    false,
  ],
]

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const dir = await mkdtemp(join(tmpdir(), 'forza-amounts-'))
try {
  const entry = join(dir, 'entry.ts')
  await writeFile(
    entry,
    [
      `export { parseMeal } from ${JSON.stringify(join(app, 'src/lib/voice.ts'))}`,
      `export { FOODS, foodAt } from ${JSON.stringify(join(app, 'src/data/foods.ts'))}`,
      `export { groceryList, GROCERY_FOOD_IDS } from ${JSON.stringify(join(app, 'src/lib/grocery.ts'))}`,
      `export { processedKind } from ${JSON.stringify(join(app, 'src/lib/processed.ts'))}`,
      '',
    ].join('\n'),
  )
  const out = join(dir, 'amounts.mjs')
  execFileSync(join(app, 'node_modules', '.bin', 'rolldown'), [entry, '--format', 'esm', '--file', out], { cwd: app, stdio: 'pipe' })
  const { parseMeal, FOODS, foodAt, groceryList, GROCERY_FOOD_IDS, processedKind } = await import(pathToFileURL(out).href)
  const wrong = []
  for (const [said, locale, id, min, max] of CASES) {
    const items = parseMeal(said, locale).items
    const got = items.map((i) => `${i.foodId} ${i.grams} g`).join(', ') || 'nothing'
    if (items.length !== 1 || items[0].foodId !== id || items[0].grams < min || items[0].grams > max) wrong.push(`"${said}": ${got}, expected ${id} ${min}–${max} g`)
  }
  for (const [said, locale, want] of MEALS) {
    const items = parseMeal(said, locale).items
    const got = items.map((i) => `${i.foodId} ${i.grams} g`).join(', ') || 'nothing'
    const right = items.length === want.length && want.every(([id, min, max]) => items.some((i) => i.foodId === id && i.grams >= min && i.grams <= max))
    if (!right) wrong.push(`"${said}": ${got}, expected ${want.map(([id, min, max]) => `${id} ${min}–${max} g`).join(', ')}`)
  }
  for (const [said, locale, counts, unknown] of COUNTS) {
    const r = parseMeal(said, locale)
    const got = r.items.map((i) => i.count)
    if (got.length !== counts.length || got.some((c, k) => c !== counts[k]) || r.unknown.join('|') !== unknown.join('|'))
      wrong.push(`"${said}": counts ${JSON.stringify(got)}, to the AI ${JSON.stringify(r.unknown)}; expected ${JSON.stringify(counts)}, ${JSON.stringify(unknown)}`)
  }
  // A portion that is a handful, a bunch or a pack is not one piece: such a food needs the weight of one.
  for (const f of FOODS) if (/handful|bunch|pack/.test(f.unit?.en ?? '') && !f.piece) wrong.push(`${f.id}: its portion is ${f.unit.en}, so it needs a piece weight (PIECE in foods.ts)`)
  // The grocery list: foods of the app's table, the targets met, fruit and vegetables every day, nothing processed.
  const byId = new Map(FOODS.map((f) => [f.id, f]))
  for (const id of GROCERY_FOOD_IDS) if (!byId.has(id)) wrong.push(`grocery list: ${id} is not a food of the app's table`)
  const now = new Date('2026-11-21T20:00:00')
  for (const [who, [kcal, protein], day, meatFish] of PEOPLE) {
    const logs = []
    for (let d = 1; d <= 24; d++) {
      day(d).forEach((foods, m) => {
        const at = new Date(now)
        at.setDate(at.getDate() - d)
        at.setHours(8 + m * 4)
        const items = foods.map(([id, g]) => ({ name: byId.get(id).name.it, grams: g, ...foodAt(byId.get(id), g) }))
        logs.push({ id: `${d}-${m}`, meal: 'lunch', eaten_at: at.toISOString(), title: '', items, kcal: items.reduce((s, i) => s + i.kcal, 0) })
      })
    }
    const targets = { kcal, protein_g: protein, carbs_g: Math.round((kcal * 0.45) / 4), fat_g: Math.round((kcal * 0.3) / 9), fiber_g: 28, salt_g: 5, satfat_g: 20 }
    const list = groceryList(logs, [], targets, 7, 'it', now)
    const p = list.perDay
    const say = (what) => wrong.push(`grocery list (${who}): ${what}`)
    if (Math.abs(p.kcal - kcal) > kcal * 0.08) say(`${p.kcal} kcal a day, target ${kcal}`)
    if (p.protein_g < protein * 0.95) say(`${p.protein_g} g of protein a day, target ${protein}`)
    if (p.fruitVeg_g < 480) say(`${p.fruitVeg_g} g of fruit and vegetables a day`)
    for (const i of list.items) if (processedKind(i.name)) say(`${i.name} is processed`)
    if (!meatFish) for (const i of list.items) if (i.aisle === 'meat' || i.aisle === 'fish') say(`${i.name}, for someone who eats no meat or fish`)
  }
  if (wrong.length) {
    console.error(`Amounts that come out wrong:\n- ${wrong.join('\n- ')}`)
    process.exit(1)
  }
  console.log(`Amounts: ${CASES.length} phrases, ${MEALS.length} sentences and ${COUNTS.length} counts read right; grocery lists for ${PEOPLE.length} people on target`)
} finally {
  await rm(dir, { recursive: true, force: true })
}
