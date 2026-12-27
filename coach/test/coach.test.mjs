// Unit tests for Forza! Coach: `npm test` in the coach folder (Node's built-in test runner).
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { platform, tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { parseNodes, parsePower } from '../lib/adb.mjs'
import { appProxy, appTarget, listenOnPort } from '../lib/app-view.mjs'
import { convert, convertFood, effortToRir, parseValue, sessionDate, uuid5 } from '../lib/bws-convert.mjs'
import { BwsExtractor, cleanName, foodTargets, monthsSince } from '../lib/bws-extract.mjs'
import { mediaList } from '../lib/exercises.mjs'
import { memberFor, parseWeightCsv, sameName } from '../../shared/weight-csv.mjs'
import { addMeal, copyMeals, foodPicks, isSynced, mealItems } from '../lib/meals.mjs'
import { computeEnergy, scorePlate } from '../../shared/energy.mjs'
import { regionForTimeZone } from '../lib/project.mjs'

test('session ids match the first import (re-importing never duplicates)', () => {
  assert.equal(uuid5('bws:Workout A:Feb 16'), '65a6632e-b6ec-5b3c-9213-82b8f85220b4')
})

test('set values', () => {
  assert.deepEqual(parseValue('20 kgs x 15'), { weight_kg: 20, reps: 15 })
  assert.deepEqual(parseValue('+12 kgs x 20'), { weight_kg: 12, reps: 20 })
  assert.deepEqual(parseValue('x 12'), { weight_kg: null, reps: 12 })
  assert.deepEqual(parseValue('45s'), { duration_s: 45 })
  assert.deepEqual(parseValue('1m 30s'), { duration_s: 90 })
  assert.deepEqual(parseValue('1:05'), { duration_s: 65 })
  assert.equal(parseValue('-'), null)
  assert.deepEqual(parseValue('45 lbs x 10'), { weight_kg: 20.5, reps: 10 })
  assert.throws(() => parseValue('banana'))
})

test('effort dot colours', () => {
  assert.equal(effortToRir([79, 155, 142]), 3) // green: easy
  assert.equal(effortToRir([240, 190, 40]), 2) // yellow: moderate
  assert.equal(effortToRir([235, 90, 60]), 1) // orange-red: hard
  assert.equal(effortToRir([246, 246, 248]), null) // no dot
})

test('dates without a year land in the last 12 months', () => {
  const now = new Date(2027, 1, 10)
  assert.equal(sessionDate('Feb 3', now).getFullYear(), 2027)
  assert.equal(sessionDate('Feb 20', now).getFullYear(), 2026)
  assert.equal(sessionDate('Oct 26', now).getFullYear(), 2026)
  assert.deepEqual(monthsSince(new Date(2026, 9, 26), new Date(2026, 11, 2)), ['Dec', 'Nov', 'Oct'])
  assert.equal(monthsSince(null, new Date(2026, 11, 2)).length, 12)
})

test('icons are stripped from exercise names', () => {
  assert.equal(cleanName('Barbell Back Squat \u{F0001}'), 'Barbell Back Squat')
})

test('conversion: warm-ups, plan days, unknown exercises', () => {
  const raw = {
    profile: { goal: 'Lose Fat', started: 'Started Oct 6, 2026 78 kgs at start', steps: 7000, program: 'Intermediate' },
    plan: {
      schedule: { thu: 'Workout A', sat: 'Rest' },
      workouts: [{ name: 'Workout A', exercises: [{ bws: 'Barbell Back Squat', sets: 6, reps: '6-10' }, { bws: 'Mystery Plank', sets: 3, reps: '30s' }] }],
    },
    sessions: [
      {
        name: 'Workout A ',
        date: 'Oct 23',
        duration_min: 60,
        exercises: [
          { name: 'Barbell Back Squat', sets: [{ value: '40 kgs x 8', effort_rgb: [79, 155, 142] }, { value: '80 kgs x 8', effort_rgb: [235, 90, 60] }, { value: '80 kgs x 7', effort_rgb: [235, 90, 60] }] },
          { name: 'Mystery Plank', sets: [{ value: '40s', effort_rgb: [246, 246, 248] }] },
        ],
      },
    ],
  }
  const out = convert(raw, [{ id: 'back_squat', kind: 'reps' }], { now: new Date(2026, 9, 29) })
  const [s] = out.sessions
  assert.equal(s.name, 'Workout A')
  assert.equal(s.sets[0].is_warmup, true)
  assert.equal(s.sets[0].rir, null)
  assert.equal(s.sets[1].rir, 1)
  assert.equal(s.sets[3].exercise_id, 'custom:mystery_plank')
  assert.deepEqual(out.custom_exercises.map((c) => [c.key, c.kind]), [['mystery_plank', 'time']])
  const [t] = out.templates
  assert.equal(t.weekday, 3)
  // BWS counts optional sets: the plan keeps what was really done recently (2 working sets).
  assert.equal(t.exercises[0].sets, 2)
  assert.equal(t.exercises[1].rep_min, 30)
  assert.deepEqual(out.profile, { goal: 'fat_loss', start_weight_kg: 78, steps_goal: 7000, workouts_per_week: 1, experience: 'intermediate' })
})

test('plan: workouts done this week use known history, timed targets, never empty', () => {
  const raw = {
    plan: {
      schedule: { sun: 'Workout C', wed: 'Core', thu: 'Ghost' },
      workouts: [
        { name: 'Workout C', exercises: null },
        { name: 'Core', exercises: [{ bws: 'Ground Sit', sets: 3, reps: 'Duration' }] },
        { name: 'Ghost', exercises: null },
      ],
    },
    sessions: [],
  }
  const knownSessions = [
    { id: 'a', name: 'Workout C', started_at: '2026-10-25T17:00:00Z', sets: [
      { exercise_id: 'hip_thrust', is_warmup: true, reps: 10 },
      { exercise_id: 'hip_thrust', is_warmup: false, reps: 12 },
      { exercise_id: 'hip_thrust', is_warmup: false, reps: 10 },
    ] },
  ]
  const out = convert(raw, [{ id: 'hip_thrust', kind: 'reps' }], { now: new Date(2026, 9, 29), knownSessions })
  assert.deepEqual(out.sessions, [])
  const c = out.templates.find((t) => t.name === 'Workout C')
  assert.equal(c.fromHistory, true)
  assert.deepEqual(c.exercises.map((e) => [e.exercise_id, e.sets, e.rep_min, e.rep_max]), [['hip_thrust', 2, 10, 12]])
  const core = out.templates.find((t) => t.name === 'Core')
  assert.deepEqual([core.exercises[0].rep_min, core.exercises[0].rep_max], [20, 45])
  assert.equal(out.custom_exercises[0].kind, 'time')
  assert.equal(out.templates.some((t) => t.name === 'Ghost'), false)
})

test('uiautomator dump parsing', () => {
  const xml = `<?xml version="1.0"?><hierarchy><node text="Workout A, Oct 26, ." content-desc="" clickable="true" bounds="[0,500][1080,600]" /><node text="" content-desc="Settings &amp; more" clickable="false" bounds="[10,10][110,60]" /><node text="" content-desc="" bounds="[0,0][1,1]" /></hierarchy>`
  assert.deepEqual(parseNodes(xml), [
    { x: 540, y: 550, top: 500, bottom: 600, label: 'Workout A, Oct 26, .', click: true },
    { x: 60, y: 35, top: 10, bottom: 60, label: 'Settings & more', click: false },
  ])
})

test('phone idle time from dumpsys power', () => {
  const text = `  mWakefulness=Awake\n  mLastWakeTime=184567155 (180841 ms ago)\n mLastUserActivityTime(excludingAttention)=184570850\n`
  assert.deepEqual(parsePower(text), { awake: true, idleMs: 177146 })
  assert.deepEqual(parsePower('  mWakefulness=Asleep\n'), { awake: false, idleMs: 0 })
})

test('server region from the time zone', () => {
  assert.equal(regionForTimeZone('Europe/Rome'), 'emea')
  assert.equal(regionForTimeZone('America/New_York'), 'americas')
  assert.equal(regionForTimeZone('Australia/Sydney'), 'apac')
})

// Linux only: elsewhere this would write to the real Keychain / Credential Manager.
test('keys fall back to a private file when no password store answers', { skip: platform() !== 'linux' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'forza-coach-'))
  process.env.FORZA_COACH_HOME = dir
  const secrets = await import(`../lib/secrets.mjs?test=${Date.now()}`)
  try {
    await secrets.setSecret('forza-test', 'y')
    assert.equal(await secrets.getSecret('forza-test'), 'y')
    if (secrets.store === 'file') assert.match(await readFile(join(dir, 'secrets.json'), 'utf8'), /"forza-test": "y"/)
    await secrets.deleteSecret('forza-test')
    assert.equal(await secrets.getSecret('forza-test'), null)
  } finally {
    delete process.env.FORZA_COACH_HOME
    await rm(dir, { recursive: true, force: true })
  }
})

// The food log of one day as the phone's accessibility service saw it, screen by screen while scrolling
// (Build With Science 3.x, 1080×2400). The search bar floats over the bottom of the list.
const row = (y, top, bottom, label) => ({ x: 540, y, top, bottom, label, click: true })
const FOOD_SCREENS = [
  [
    row(1253, 1185, 1322, 'Breakfast, 513 Cal, 39 P, 72 C, 8 F'),
    row(1412, 1344, 1480, 'Espresso, 2 shot, 5 cal, 0g protein'),
    { x: 468, y: 1390, top: 1365, bottom: 1416, label: 'Espresso', click: false },
    { x: 468, y: 1437, top: 1416, bottom: 1459, label: '2 shot', click: false },
    row(1600, 1532, 1668, 'Authentic Greek Natural Yogurt 0% Fat, Milbona, 250 g, 124 cal, 21g protein'),
    row(1788, 1720, 1856, 'Oatmeal Whey Protein Choc Flavour, Prozis, 80 g, 294 cal, 17g protein'),
    row(1974, 1908, 2040, 'Kiwi, 1 serving, 90 cal, 2g protein'),
    row(2083, 2040, 2127, 'Lunch, 985 Cal, 93 P, 105 C, 25 F'),
    row(2125, 2062, 2188, '\u{f0349}, Search for a food'),
  ],
  [
    row(339, 273, 405, 'Breakfast, 513 Cal, 39 P, 72 C, 8 F'),
    row(495, 427, 563, 'Espresso, 2 shot, 5 cal, 0g protein'),
    row(683, 615, 751, 'Authentic Greek Natural Yogurt 0% Fat, Milbona, 250 g, 124 cal, 21g protein'),
    row(871, 803, 939, 'Oatmeal Whey Protein Choc Flavour, Prozis, 80 g, 294 cal, 17g protein'),
    row(1059, 991, 1127, 'Kiwi, 1 serving, 90 cal, 2g protein'),
    row(1278, 1210, 1347, 'Lunch, 985 Cal, 93 P, 105 C, 25 F'),
    row(1437, 1369, 1505, 'Uova allevate a terra, Le Contadine, 3 egg, 192 cal, 19g protein'),
    row(1625, 1557, 1693, 'High Protein White Cheese, Milbona, 3 slice, 127 cal, 19g protein'),
    row(1813, 1745, 1881, 'Cauliflower Raw, 300 g, 75 cal, 6g protein'),
    row(1987, 1934, 2040, "Albume D'uovo, Aia, 250 g, 118 cal, 28g protein"),
    row(2081, 2040, 2123, 'Mushrooms White Raw, 300 g, 66 cal, 9g protein'),
  ],
  [
    row(361, 293, 430, 'Lunch, 985 Cal, 93 P, 105 C, 25 F'),
    row(520, 452, 588, 'Uova allevate a terra, Le Contadine, 3 egg, 192 cal, 19g protein'),
    row(708, 640, 776, 'High Protein White Cheese, Milbona, 3 slice, 127 cal, 19g protein'),
    row(896, 828, 964, 'Cauliflower Raw, 300 g, 75 cal, 6g protein'),
    row(1085, 1017, 1153, "Albume D'uovo, Aia, 250 g, 118 cal, 28g protein"),
    row(1274, 1206, 1342, 'Mushrooms White Raw, 300 g, 66 cal, 9g protein'),
    row(1462, 1394, 1530, 'White Bread, 150 g, 399 cal, 13g protein'),
    row(1650, 1582, 1718, 'Olive Oil, 1 g, 9 cal, 0g protein'),
    row(1869, 1801, 1938, 'Dinner, 710 Cal, 63 P, 83 C, 17 F'),
    row(2000, 1960, 2040, 'Sweet Potato Raw, 300 g, 258 cal, 5g protein'),
  ],
  [
    row(357, 289, 425, 'Mushrooms White Raw, 300 g, 66 cal, 9g protein'),
    row(545, 477, 613, 'White Bread, 150 g, 399 cal, 13g protein'),
    row(733, 665, 801, 'Olive Oil, 1 g, 9 cal, 0g protein'),
    row(952, 884, 1021, 'Dinner, 710 Cal, 63 P, 83 C, 17 F'),
    row(1111, 1043, 1179, 'Sweet Potato Raw, 300 g, 258 cal, 5g protein'),
    row(1299, 1231, 1367, "Cuori Di Filetto Di Salmone Selvaggio Dell'Alaska, Conad, 2 serving, 202 cal, 42g protein"),
    row(1487, 1419, 1555, 'Olive Oil, 0.45 g, 4 cal, 0g protein'),
    row(1676, 1608, 1744, 'Zucchini Raw, 320 g, 54 cal, 4g protein'),
    row(1865, 1797, 1933, 'Tomatoes Red Raw, 60 g, 11 cal, 1g protein'),
    row(2013, 1986, 2040, 'Total 0% Fat Greek Yogurt, Fage, 100 g, 53 cal, 10g protein'),
  ],
  [
    row(375, 307, 443, "Cuori Di Filetto Di Salmone Selvaggio Dell'Alaska, Conad, 2 serving, 202 cal, 42g protein"),
    row(563, 495, 631, 'Olive Oil, 0.45 g, 4 cal, 0g protein'),
    row(752, 684, 820, 'Zucchini Raw, 320 g, 54 cal, 4g protein'),
    row(941, 873, 1009, 'Tomatoes Red Raw, 60 g, 11 cal, 1g protein'),
    row(1130, 1062, 1198, 'Total 0% Fat Greek Yogurt, Fage, 100 g, 53 cal, 10g protein'),
    row(1319, 1251, 1387, 'Avocados Raw, 80 g, 128 cal, 2g protein'),
    row(1538, 1470, 1607, 'Snacks, 3 Cal, 0 P, 0 C, 0 F'),
    row(1697, 1629, 1765, 'Espresso, 1 shot, 3 cal, 0g protein'),
    { x: 900, y: 1936, top: 1890, bottom: 1983, label: 'Explore more recipes', click: true },
  ],
]

function fakePhone(screens) {
  let i = 0
  return {
    width: 1080, height: 2400, density: 420, k: 1,
    cx: () => 540, left: (p) => p, right: (p) => p, top: (p) => p, bottom: (p) => p,
    dump: async () => screens[i],
    // Swiping down goes back to the top; swiping up shows the next screen.
    swipe: async (_x1, y1, _x2, y2) => {
      i = y2 > y1 ? 0 : Math.min(i + 1, screens.length - 1)
    },
    tap: async () => {},
    foreground: async () => ({ locked: false, focus: 'com.bws.appv2' }),
  }
}

test('food log: every meal and food of a day, each under its own meal while scrolling', async () => {
  const meals = await new BwsExtractor(fakePhone(FOOD_SCREENS)).readFoodDay()
  assert.deepEqual(meals.map((m) => [m.name, m.kcal, m.protein, m.carbs, m.fat, m.items.length]), [
    ['Breakfast', 513, 39, 72, 8, 4],
    ['Lunch', 985, 93, 105, 25, 7],
    ['Dinner', 710, 63, 83, 17, 7],
    ['Snacks', 3, 0, 0, 0, 1],
  ])
  assert.deepEqual(meals[0].items[0], { name: 'Espresso', detail: '2 shot', kcal: 5, protein: 0 })
  assert.equal(meals[1].items.at(-1).name, 'Olive Oil')
  assert.equal(meals[2].items[0].name, 'Sweet Potato Raw')

  const food = convertFood([{ date: 'Oct 29', meals }], new Date(2026, 9, 30, 9))
  assert.equal(food.length, 4)
  const lunch = food.find((f) => f.meal === 'lunch')
  assert.equal(lunch.day, '2026-10-29')
  assert.equal(new Date(lunch.eaten_at).getHours(), 13)
  assert.deepEqual([lunch.kcal, lunch.protein_g, lunch.carbs_g, lunch.fat_g, lunch.origin], [985, 93, 105, 25, 'Build With Science'])
  assert.deepEqual(lunch.items[0], { name: 'Uova allevate a terra (3 egg)', grams: 0, kcal: 192, protein_g: 19, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0 })
  assert.equal(lunch.items[2].grams, 300)
  // Same day and meal → same id, so reading the day again replaces it.
  assert.equal(convertFood([{ date: 'Oct 29', meals }], new Date(2026, 9, 30, 9))[1].id, lunch.id)
})

test("food log: today's targets from the top of the screen", () => {
  const n = (x, y, label) => ({ x, y, top: y - 20, bottom: y + 20, label, click: false })
  const top = [n(169, 496, '1340'), n(425, 518, '/ 2350-2450 cal'), n(211, 716, 'Protein'), n(540, 716, 'Carbs'), n(868, 716, 'Fat'), n(234, 805, '113 / 109-184g+'), n(517, 805, '170 / 207-388g'), n(818, 805, '19 / 46-93g')]
  assert.deepEqual(foodTargets(top), { kcal: [2350, 2450], protein: [109, 184], carbs: [207, 388], fat: [46, 93] })
  assert.equal(foodTargets([n(540, 300, 'Breakfast, 513 Cal, 39 P, 72 C, 8 F')]), null)
})

test('food log: a meal changed in Coach, with its totals', () => {
  const meal = mealItems([
    { name: ' Pasta ', grams: 80.4, kcal: 285.6, protein_g: 10.04, carbs_g: 57.6, fat_g: 1.2, fiber_g: 2.4, sugar_g: 2.8, per: { kcal: 3.6 } },
    { name: 'Olive oil', grams: 10, kcal: 90, fat_g: 10 },
  ])
  assert.deepEqual(meal.items[0], { name: 'Pasta', grams: 80, kcal: 286, protein_g: 10, carbs_g: 57.6, fat_g: 1.2, fiber_g: 2.4, sugar_g: 2.8 })
  assert.deepEqual([meal.kcal, meal.protein_g, meal.fat_g, meal.sugar_g], [376, 10, 11.2, 2.8])
  assert.throws(() => mealItems([]), /at least one food/)
  assert.throws(() => mealItems([{ name: '', kcal: 10 }]), /needs a name/)
  assert.throws(() => mealItems([{ name: 'Cake', kcal: -5 }]), /kcal must be between/)
  assert.equal(isSynced({ source: 'import', origin: 'Build With Science' }), true)
  assert.equal(isSynced({ source: 'health_connect' }), true)
  assert.equal(isSynced({ source: 'apple_health' }), true)
  assert.equal(isSynced({ source: 'import', origin: null }), false)
  assert.equal(isSynced({ source: 'ai' }), false)
})

test('food log: a meal added in Coach joins the family foods, the app table ones and family ones counted, not copied', async () => {
  const calls = []
  const db = {
    from: () => ({ insert: (row) => ({ select: () => ({ single: async () => ({ data: { ...row, id: 'm1' }, error: null }) }) }) }),
    rpc: async (name, args) => calls.push([name, args]),
  }
  const family = '00000000-0000-4000-8000-000000000001'
  const row = await addMeal(db, 'u1', {
    meal: 'breakfast',
    eaten_at: '2026-11-04T07:00:00Z',
    title: 'Caffè con zucchero',
    items: [
      { name: 'Zucchero', grams: 5, kcal: 19, carbs_g: 5 },
      { name: 'Mozzarella (Granarolo)', grams: 125, kcal: 300, protein_g: 22, fat_g: 23, food_id: family },
      { name: 'Torta della nonna', grams: 80, kcal: 300, carbs_g: 40, builtin: 'not-a-food' },
      { name: 'Chicken breast (cooked)', grams: 100, kcal: 165, protein_g: 31, builtin: 'chicken_breast' },
    ],
  })
  // What Coach writes is what was eaten: all of it.
  assert.equal(row.eaten_share, 1)
  const [[name, { p_user, p_foods }]] = calls
  assert.equal(name, 'remember_foods_as')
  assert.equal(p_user, 'u1')
  assert.deepEqual(p_foods[0], { builtin: 'sugar', grams: 5 })
  assert.deepEqual(p_foods[1], { id: family, grams: 125 })
  assert.equal(p_foods[2].name, 'Torta della nonna')
  assert.equal(p_foods[2].kcal, 375)
  assert.equal(p_foods[2].source, 'manual')
  assert.deepEqual(p_foods[3], { builtin: 'chicken_breast', grams: 100 })
})

test("food log: Coach offers the family's foods and the meals logged before, each once", async () => {
  const rows = {
    foods: [{ id: 'f1', name: 'Mozzarella', brand: 'Granarolo', kcal: 240, source: 'barcode' }],
    food_logs: [
      { user_id: 'angela', title: 'Caffè con zucchero', items: [{ name: 'Zucchero', grams: 5, kcal: 19 }], kcal: 19, source: 'manual' },
      { user_id: 'enzo', title: 'caffe con zucchero', items: [{ name: 'Zucchero', grams: 4, kcal: 15 }], kcal: 15, source: 'manual' },
      { user_id: 'angela', title: 'Caffè con zucchero', items: [{ name: 'Zucchero', grams: 5, kcal: 19 }], kcal: 19, source: 'manual' },
      { user_id: 'enzo', title: 'Pasta e ceci', items: [{ name: 'Pasta', grams: 80, kcal: 285 }, { name: 'Ceci', grams: 100, kcal: 120 }], kcal: 405, source: 'ai' },
      { user_id: 'enzo', title: 'Zucchine', items: [{ name: 'Zucchine', grams: 150, kcal: 25 }], kcal: 25, source: 'manual' },
      { user_id: 'enzo', title: 'Pizza, Melon', items: [{ name: 'Pizza', grams: 0, kcal: 900 }], kcal: 958, source: 'health_connect' },
      { user_id: 'angela', title: 'Risotto', items: [], kcal: 600, protein_g: 14, salt_g: null, source: 'manual' },
    ],
  }
  const query = (data) => {
    const q = { select: () => q, order: () => q, limit: () => q, gte: () => q, then: (ok, ko) => Promise.resolve({ data, error: null }).then(ok, ko) }
    return q
  }
  const picks = await foodPicks({ from: (table) => query(rows[table]) }, 'enzo')
  assert.equal(picks.foods.length, 1)
  // Enzo's own meals first, the most logged first; the most recent one stands for the others.
  assert.deepEqual(
    picks.meals.map((m) => [m.title, m.uses, m.mine]),
    [
      ['Caffè con zucchero', 3, 1],
      ['Pasta e ceci', 1, 1],
      ['Risotto', 1, 0],
    ],
  )
  // A meal logged with its totals only: one food with those totals.
  assert.deepEqual(picks.meals[2].items, [{ name: 'Risotto', grams: 0, kcal: 600, protein_g: 14, carbs_g: null, fat_g: null, fiber_g: null, sugar_g: null, salt_g: null, satfat_g: null }])
})

test('food log: salt is optional, and blank means not known', () => {
  const salted = mealItems([
    { name: 'Bread', grams: 50, kcal: 130, salt_g: 0.65 },
    { name: 'Ham', grams: 40, kcal: 90, salt_g: '0.8' },
    { name: 'Coffee', grams: 30, kcal: 1, salt_g: '' },
  ])
  assert.equal(salted.salt_g, 1.45)
  assert.equal('salt_g' in salted.items[2], false)
  assert.equal(mealItems([{ name: 'Apple', grams: 150, kcal: 80 }]).salt_g, null)
  assert.throws(() => mealItems([{ name: 'Crisps', kcal: 500, salt_g: 80 }]), /salt must be between/)
})

test('exercises: media are web addresses, at most 12, in order', () => {
  assert.deepEqual(mediaList([' https://x.test/a.gif ', 'javascript:alert(1)', 'http://y.test/b.mp4', 42]), ['https://x.test/a.gif', 'http://y.test/b.mp4'])
  assert.equal(mediaList(Array.from({ length: 20 }, (_, i) => `https://x.test/${i}.jpg`)).length, 12)
  assert.deepEqual(mediaList('https://x.test/a.jpg'), [])
})

test('targets in Coach: the app\'s own calculation, with a calorie target set by hand', () => {
  const profile = { sex: 'female', birth_year: 1960, height_cm: 162, start_weight_kg: 72, goal: 'fat_loss', goal_pace: 'normal', activity_level: 'light', steps_goal: 7000, kcal_adjust: 0, kcal_manual: 0, kcal_source: 'forza' }
  const auto = computeEnergy(profile, [], [], [], []).targets
  assert.ok(auto.kcal >= 1200 && auto.kcal < 2200)
  assert.equal(auto.salt_g, 5)
  const byHand = computeEnergy({ ...profile, kcal_source: 'manual', kcal_target: 1650 }, [], [], [], []).targets
  assert.equal(byHand.kcal, 1650)
  assert.equal(byHand.protein_g, auto.protein_g)
  // Every target is the middle of its range: calories ±50, fat 25–35% of the calories, carbohydrates the rest.
  assert.deepEqual(byHand.ranges.kcal, [1600, 1700])
  assert.deepEqual(byHand.ranges.fat_g, [46, 64])
  assert.equal(byHand.fat_g, 55)
  const [lo, hi] = byHand.ranges.carbs_g
  assert.equal(byHand.carbs_g, Math.round((lo + hi) / 2))
  assert.ok(Math.abs(byHand.carbs_g - (1650 - byHand.protein_g * 4 - byHand.fat_g * 9) / 4) <= 2)
  assert.equal(byHand.satfat_g, Math.round((1650 * 0.1) / 9))
  assert.ok(scorePlate({ kcal: 500, protein_g: 35, carbs_g: 50, fat_g: 15, fiber_g: 10, sugar_g: 5 }, 'lunch', 1650, false, new Date(2026, 9, 30, 13)).fatLoss > 50)
})

test('weekly targets: worked out from the last check-in, the energy every day; a new goal starts again from today', async () => {
  const { planKey } = await import('../../shared/energy.mjs')
  const profile = { sex: 'male', birth_year: 1970, height_cm: 178, start_weight_kg: 85, goal: 'fat_loss', goal_pace: 'normal', activity_level: 'light', steps_goal: 7000, kcal_adjust: 0, kcal_manual: 0, kcal_source: 'forza' }
  const now = new Date(2026, 11, 12, 12)
  const ago = (d) => new Date(now.getTime() - d * 86400000).toISOString()
  const live = computeEnergy(profile, [], [], [], [], [], now)
  assert.equal(live.basis, null)
  assert.equal(live.checkinDue, true)
  // Three days after a check-in at 2,600 kcal and 90 kg: those numbers, not today's.
  const basis = { at: ago(3), tdee: 2600, weight_kg: 90, plan: planKey(profile) }
  const week = computeEnergy({ ...profile, target_basis: basis }, [], [], [], [], [], now)
  assert.equal(week.tdee.tdee, live.tdee.tdee)
  assert.equal(week.live.kcal, live.targets.kcal)
  assert.equal(week.targets.kcal, 2100) // 0.5% of 90 kg a week × 7,700 ÷ 7 = 500 kcal a day less
  assert.notEqual(week.targets.protein_g, live.targets.protein_g)
  assert.equal(week.checkinDue, false)
  // A new goal ends the check-in: the targets come from today's energy and weight.
  const kept = computeEnergy({ ...profile, goal: 'maintain', target_basis: basis }, [], [], [], [], [], now)
  assert.equal(kept.basis, null)
  assert.equal(kept.targets.kcal, computeEnergy({ ...profile, goal: 'maintain' }, [], [], [], [], [], now).targets.kcal)
  // A check-in saved before the 10-week measurement (no plan kept) is not used, and the corrections stay.
  const before = computeEnergy({ ...profile, kcal_adjust: -100, target_basis: { at: ago(3), tdee: 2330, weight_kg: 75 } }, [], [], [], [], [], now)
  assert.equal(before.basis, null)
  assert.equal(before.planChanged, false)
  assert.equal(before.targets.kcal, before.live.kcal)
  // A week on: due. Two weeks on: no longer used. Before it (rebuilding past weeks): not used.
  assert.equal(computeEnergy({ ...profile, target_basis: { ...basis, at: ago(8) } }, [], [], [], [], [], now).checkinDue, true)
  assert.equal(computeEnergy({ ...profile, target_basis: { ...basis, at: ago(8) } }, [], [], [], [], [], now).targets.kcal, week.targets.kcal)
  assert.equal(computeEnergy({ ...profile, target_basis: { ...basis, at: ago(15) } }, [], [], [], [], [], now).targets.kcal, live.targets.kcal)
  assert.equal(computeEnergy({ ...profile, target_basis: { ...basis, at: ago(-1) } }, [], [], [], [], [], now).targets.kcal, live.targets.kcal)
})

test("weigh-ins from a CSV: EufyLife's export, with the whole family", () => {
  const csv = [
    'Quando,Membri della famiglia,PESO (kg),IMC,% GRASSO CORPOREO,MASSA GRASSA (kg),GRASSO VISCERALE,CORPORATURA',
    '2026-10-30 07:37:29,Angela,53.3,0.000000,0.000000,0,0.000000,',
    '2026-10-29 07:29:18,Angela,53.75,20.2,21.7,11.6,5.000000,Molto muscolosa',
    '2026-04-26 08:13:37,Angela,56.8,21.3,27.2,15.4,6.000000,Muscolosa nella norma',
    '2026-04-26 08:13:37,Angela,56,21,27,15.1,5.000000,Muscolosa nella norma',
    '2026-10-28 07:50:20,Enzo,66.4,21.1,18.1,12,11.000000,Media',
  ].join('\n')
  const { rows, members, error } = parseWeightCsv(csv)
  assert.equal(error, null)
  assert.deepEqual(members, ['Angela', 'Enzo'])
  // The same second twice counts once; oldest first; local time; body fat 0 means not measured.
  assert.equal(rows.length, 4)
  assert.equal(rows[0].measured_at, new Date(2026, 3, 26, 8, 13, 37).toISOString())
  assert.deepEqual(rows.at(-1), { measured_at: new Date(2026, 9, 30, 7, 37, 29).toISOString(), weight_kg: 53.3, body_fat_pct: null, member: 'Angela' })
  assert.equal(rows.find((r) => r.weight_kg === 53.75).body_fat_pct, 21.7)
  assert.equal(memberFor('Angela', members), 'Angela')
  assert.equal(memberFor('Gabriele', members), null)
  assert.equal(sameName('Angela Rossi', 'Angela'), true)
  assert.equal(sameName('Ange', 'Angela'), false)
  // A plain spreadsheet: day first, comma decimals, pounds.
  const lb = parseWeightCsv('Date;Weight (lb)\n27/10/2026;150,5')
  assert.equal(lb.rows[0].weight_kg, 68.27)
  assert.equal(parseWeightCsv('Name,Height\nA,170').error, 'columns')
})

test("food log: Coach copies meals into another person's log, ones from another app too", async () => {
  const inserted = []
  const filters = []
  const rows = {
    food_logs: [{ id: 'm1', eaten_at: '2026-11-04T12:30:00Z', meal: 'lunch', title: 'Pasta, Chicken Breast', items: [{ name: 'Pasta', grams: 0, kcal: 350 }], kcal: 550, protein_g: 45, carbs_g: 70, fat_g: 8, fiber_g: 4, sugar_g: 3, salt_g: null, satfat_g: null }],
    profiles: [
      { id: 'gabriele', display_name: 'Gabriele' },
      { id: 'gabriella', display_name: 'Gabriella' },
    ],
  }
  const query = (table) => {
    const q = { select: () => q, eq: (k, v) => (filters.push([table, k, v]), q), in: (k, v) => (filters.push([table, k, v]), q), then: (ok, ko) => Promise.resolve({ data: rows[table], error: null }).then(ok, ko) }
    return q
  }
  const db = { from: (table) => ({ ...query(table), insert: async (r) => (inserted.push(...r), { error: null }) }) }
  assert.deepEqual(await copyMeals(db, 'gabriele', { to: 'gabriella', ids: ['m1'] }), { copied: 1 })
  // Only the person's own meals are read.
  assert.deepEqual(filters.filter(([t]) => t === 'food_logs'), [['food_logs', 'user_id', 'gabriele'], ['food_logs', 'id', ['m1']]])
  assert.equal(inserted[0].user_id, 'gabriella')
  assert.equal(inserted[0].source, 'shared')
  assert.equal(inserted[0].origin, 'Gabriele')
  assert.equal(inserted[0].eaten_at, '2026-11-04T12:30:00Z')
  assert.equal(inserted[0].kcal, 550)
  assert.equal(inserted[0].score_fat_loss, null)
  // The person whose meal it was can change the copy later.
  assert.equal(inserted[0].shared_by, 'gabriele')
  assert.equal(inserted[0].shared_from, 'm1')
  assert.equal(inserted[0].id, undefined)
  await assert.rejects(copyMeals(db, 'gabriele', { to: 'gabriele', ids: ['m1'] }), /someone else/)
  await assert.rejects(copyMeals(db, 'gabriele', { to: 'gabriella', ids: [] }), /from 1 to 50/)
})

test('recalibration: maintenance from the food log, without goal, check-ins or adjustments; BWS left out', async () => {
  const { proposal } = await import('../lib/recalibrate.mjs')
  const day = (n, h = 12) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    d.setHours(h, 0, 0, 0)
    return d.toISOString()
  }
  const profile = { id: 'x', display_name: 'X', sex: 'male', birth_year: 1990, height_cm: 180, goal: 'muscle_gain', goal_pace: 'normal', activity_level: 'moderate', kcal_source: 'forza', kcal_adjust: 450, kcal_manual: 200, start_weight_kg: 80 }
  const data = {
    weights: Array.from({ length: 14 }, (_, i) => ({ measured_at: day(i * 2, 7), weight_kg: 80 })),
    steps: [],
    sessions: [],
    food: Array.from({ length: 26 }, (_, i) => ({ eaten_at: day(i + 1), kcal: 2500 })),
    notes: [],
  }
  const r = proposal(profile, data)
  assert.equal(r.skip, null)
  // Steady weight on 2,500 kcal: the food log says 2,500; the formula fills in the rest (20%).
  assert.equal(r.why.measured.avgKcal, 2500)
  assert.ok(Math.abs(r.why.adaptive - 2500) < 5)
  assert.ok(r.after.kcal < r.before.kcal - 600, `${r.after.kcal} vs ${r.before.kcal}`)
  assert.ok(Math.abs(r.after.kcal - Math.round(r.why.tdee / 10) * 10) <= 10)
  assert.equal(r.after.protein_g, 112) // 1.4 g/kg × 80
  assert.equal(proposal({ ...profile, kcal_source: 'bws', bws_targets: { kcal: [2350, 2450] } }, data).skip, 'bws')
})

test('alerts: days over and the lighter days are replayed, a missed lighter day keeps the plan', async () => {
  const { alertHistory } = await import('../../shared/energy.mjs')
  const iso = (n) => {
    const d = new Date()
    d.setDate(d.getDate() - n)
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  }
  const meal = (n, kcal) => ({ eaten_at: new Date(`${iso(n)}T13:00:00`).toISOString(), meal: 'lunch', title: `Lunch ${n}`, items: [], kcal, protein_g: 150, carbs_g: 0, fat_g: 0, source: 'manual' })
  // 3 days over (6, 5, 4 days ago), then lighter, over again, lighter.
  const food = [10, 9, 8, 7].map((n) => meal(n, 2400)).concat([meal(6, 3400), meal(5, 3400), meal(4, 3400), meal(3, 2100), meal(2, 2900), meal(1, 2100)])
  const targets = [{ day: iso(40), kcal: 2500, protein_g: 130, carbs_g: 300, fat_g: 80 }]
  const alerts = alertHistory({ goal: 'maintain', sex: 'male' }, food, [], targets, 14)
  const pb = alerts.filter((a) => a.kind === 'payback')
  assert.equal(pb.length, 1)
  assert.equal(pb[0].days, 3)
  assert.deepEqual(pb[0].detail.streak, [iso(6), iso(5), iso(4)])
  assert.deepEqual(pb[0].detail.plan.map((p) => p.state), ['done', 'missed', 'done'])
  assert.ok(alerts.some((a) => a.kind === 'protein_run'))
})

test('targets: changing the goal moves the calories, the deficit follows the weight, and the coach can fine-tune', async () => {
  const { computeEnergy, explainTargets, paceKcal } = await import('../../shared/energy.mjs')
  const base = { sex: 'male', birth_year: 1980, height_cm: 180, start_weight_kg: 80, activity_level: 'light', goal: 'maintain', goal_pace: 'normal', kcal_source: 'forza', kcal_adjust: 0, kcal_manual: 0 }
  const weights = Array.from({ length: 10 }, (_, i) => ({ measured_at: new Date(Date.now() - (i + 1) * 86_400_000).toISOString(), weight_kg: 80 }))
  const at = (p) => computeEnergy(p, weights, [], [], [], [])
  const keep = at(base)
  const lose = at({ ...base, goal: 'fat_loss' })
  // 0.5% of 80 kg a week × 7,700 ÷ 7 = 440 kcal a day less.
  assert.equal(keep.targets.kcal - lose.targets.kcal, 440)
  assert.equal(paceKcal({ goal: 'fat_loss', goal_pace: 'normal' }, 120), -660)
  // At most a quarter of the energy used.
  assert.equal(paceKcal({ goal: 'fat_loss', goal_pace: 'fast' }, 200, 2400), -600)
  assert.ok(at({ ...base, goal: 'muscle_gain' }).targets.kcal > keep.targets.kcal)
  // Ranges: the middle is the target; tuning widens the calories and moves protein and fat.
  assert.deepEqual(keep.targets.ranges.kcal, [keep.targets.kcal - 50, keep.targets.kcal + 50])
  const tuned = at({ ...base, target_tuning: { protein_per_kg: 2, fat_pct: 25, kcal_band: 100 } })
  assert.deepEqual(tuned.targets.ranges.kcal, [tuned.targets.kcal - 100, tuned.targets.kcal + 100])
  assert.deepEqual(tuned.targets.ranges.protein_g, [144, 176])
  assert.deepEqual(tuned.targets.ranges.fat_g, [Math.round((tuned.targets.kcal * 0.2) / 9), Math.round((tuned.targets.kcal * 0.3) / 9)])
  assert.deepEqual(explainTargets({ ...base, target_tuning: { protein_per_kg: 2 } }, tuned).tuned, ['protein_per_kg'])
  // Out-of-range tuning is held to safe limits.
  assert.equal(explainTargets({ ...base, target_tuning: { protein_per_kg: 9 } }, keep).protein.perKg, 2.6)
  // A body fat reading from the scale averages in the lean-mass formula.
  const lean = computeEnergy(base, weights.map((w) => ({ ...w, body_fat_pct: 15 })), [], [], [], [])
  const b = explainTargets(base, lean)
  assert.equal(b.rest.lean, Math.round(370 + 21.6 * 80 * 0.85))
  assert.equal(b.rest.used, Math.round((b.rest.mifflin + b.rest.lean) / 2))
})

test('adb: a screen that never goes still turns animations off, and the error says what the phone answered', async () => {
  const { Device } = await import('../lib/adb.mjs')
  const calls = []
  const settings = { window_animation_scale: '1.0', transition_animation_scale: '1.0', animator_duration_scale: 'null' }
  const fake = (answers) => {
    const d = new Device('adb', 'razr')
    d.run = async (args) => {
      calls.push(args.join(' '))
      if (args[1] === 'uiautomator') return answers.shift() ?? 'ERROR: could not get idle state.'
      if (args[0] === 'exec-out') return '<hierarchy><node text="Workouts" bounds="[0,0][100,100]" /></hierarchy>'
      if (args[1] === 'settings' && args[2] === 'get') return settings[args[4]]
      if (args[1] === 'settings' && args[2] === 'put') settings[args[4]] = args[5]
      if (args[1] === 'settings' && args[2] === 'delete') delete settings[args[4]]
      if (args[1] === 'dumpsys') return 'mWakefulness=Awake isKeyguardShowing=false'
      return ''
    }
    return d
  }
  // Two "idle" failures, then it reads: animations were turned off in between, and come back after.
  const d = fake(['ERROR: could not get idle state.', 'ERROR: could not get idle state.', 'UI hierchary dumped to: /sdcard/forza-ui.xml'])
  const nodes = await d.dump()
  assert.ok(nodes.length >= 0)
  assert.equal(settings.window_animation_scale, '0')
  await d.restoreAnimations()
  assert.equal(settings.window_animation_scale, '1.0')
  assert.equal(settings.animator_duration_scale, '1', 'never set: back to 1×, not deleted (Android would keep 0)')
  // Never readable: the phone's own answer is in the message.
  await assert.rejects(fake([]).dump(), /could not get idle state/)
})

test('adb: when uiautomator never answers, the screen is read through the Forza! Health helper', async () => {
  const { Device, helperLog } = await import('../lib/adb.mjs')
  const node = { x: 50, y: 60, top: 40, bottom: 80, label: 'Workouts', click: true }
  const log = (body, t = 1765400000) =>
    [`${t}.100  4242  4242 I ForzaBwsDump: 0/${body.slice(0, 10)}`, `${t}.101  4242  4242 I ForzaBwsDump: 1/${body.slice(10)}`, `${t}.102  4242  4242 I ForzaBwsDump: end`].join('\n')
  assert.deepEqual(helperLog(log(JSON.stringify([node])), 1765400000), [node])
  assert.equal(helperLog(log(JSON.stringify([node])), 1765400001), null, 'an older dump is not taken')
  assert.equal(helperLog(log('[] (the accessibility service is off)'), 0), 'off')
  assert.equal(helperLog('', 0), null)

  const calls = []
  let helperOn = true
  const d = new Device('adb', 'razr')
  d.run = async (args) => {
    calls.push(args.join(' '))
    if (args.includes('uiautomator')) return '' // timed out
    if (args[1] === 'date') return '1765400000\n'
    if (args[0] === 'logcat') return log(helperOn ? JSON.stringify([node]) : '[] (the accessibility service is off)')
    return ''
  }
  assert.deepEqual(await d.dump(), [node])
  assert.equal(calls.filter((c) => c.includes('uiautomator dump')).length, 2)
  assert.ok(calls.some((c) => c === 'shell pkill -f uiautomator'), 'a hanging reader is stopped')
  // The rest of the run goes straight to the helper.
  calls.length = 0
  assert.deepEqual(await d.dump(), [node])
  assert.equal(calls.some((c) => c.includes('uiautomator dump')), false)
  // Another app in front (the service only sees Build With Science): an empty screen, not an error.
  helperOn = false
  assert.deepEqual(await d.dump(), [])
})

test('measured energy: least-squares line through the weigh-ins, an uncertainty, used as it is when plausible', async () => {
  const { computeEnergy, explainTargets } = await import('../../shared/energy.mjs')
  const now = new Date('2026-12-12T09:00:00')
  const day = (n, h) => {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    d.setHours(h, 0, 0, 0)
    return d.toISOString()
  }
  const profile = { goal: 'fat_loss', goal_pace: 'normal', sex: 'male', birth_year: 1975, height_cm: 180, activity_level: 'light', start_weight_kg: 92 }
  // Eats 2,000 a day and loses exactly 0.7 kg a week: the body uses 2,000 + 0.1 × 7,700 = 2,770.
  const food = Array.from({ length: 26 }, (_, i) => ({ eaten_at: day(i + 1, 13), kcal: i % 2 ? 1800 : 2200 }))
  const weights = Array.from({ length: 14 }, (_, i) => ({ measured_at: day(i * 2, 7), weight_kg: 90 + (i * 2 * 0.7) / 7 }))
  const e = computeEnergy(profile, weights, [], [], food, [], now)
  const m = e.measured
  assert.equal(m.avgKcal, 2000)
  // 4 weeks of weigh-ins: under 10, so the straight line through them.
  assert.equal(m.weightMethod, 'line')
  assert.equal(m.kgPerWeek, -0.7)
  assert.ok(Math.abs(m.value - 2770) <= 2, String(m.value))
  // Uncertainty: √(intake² + weight² + logging²); a straight line still scatters 0.3 kg.
  assert.equal(m.parts.logging, 100)
  assert.ok(Math.abs(m.sd - Math.hypot(m.parts.intake, m.parts.weight, m.parts.logging)) <= 1)
  assert.equal(m.reliability, 'high')
  // Measured and plausible: used as it is, with no formula, steps or workouts mixed in.
  assert.equal(e.tdee.method, 'measured')
  assert.equal(e.tdee.tdee, Math.round(m.value))
  const b = explainTargets(profile, e)
  assert.equal(b.measured.detail.value, m.value)
  // Fewer than 8 weigh-in days: the starting estimate (at rest × the activity level), and the breakdown says what is needed.
  const few = computeEnergy(profile, weights.slice(0, 7), [], [], food, [], now)
  assert.equal(few.measured, null)
  assert.equal(few.tdee.method, 'activity_level')
  assert.equal(few.tdee.tdee, Math.round(few.tdee.bmr * 1.55))
  assert.deepEqual(explainTargets(profile, few).measured.need, { days: 21, weighIns: 8, spanDays: 21 })
  // Fewer than 21 complete days: not measured either.
  assert.equal(computeEnergy(profile, weights, [], [], food.slice(0, 20), [], now).measured, null)
  // Food from more than 10 weeks ago does not count.
  const old = Array.from({ length: 30 }, (_, i) => ({ eaten_at: day(i + 71, 13), kcal: 5000 }))
  assert.equal(computeEnergy(profile, weights, [], [], [...old, ...food], [], now).measured.avgKcal, 2000)
  // Below the energy at rest (days not all logged): not plausible, the starting estimate stays.
  const lowFood = food.map((f) => ({ ...f, kcal: 1000 }))
  const local = (iso) => new Date(iso).toLocaleDateString('sv')
  const allLogged = lowFood.map((f) => ({ day: local(f.eaten_at), status: 'complete' }))
  const low = computeEnergy(profile, weights.map((w) => ({ ...w, weight_kg: 90 })), [], [], lowFood, allLogged, now)
  assert.equal(low.measured.plausible, false)
  assert.equal(low.tdee.method, 'activity_level')
  assert.equal(low.tdee.tdee, low.tdee.formula)
  assert.equal(low.tdee.check, 'low')
  // Above the energy at rest but under 1.4 times it: an adult cannot live on that for weeks (Goldberg cut-off),
  // so food is missing from the log and the starting estimate (at rest × the activity factor) stays.
  const steady = weights.map((w) => ({ ...w, weight_kg: 90 }))
  const under = computeEnergy(profile, steady, [], [], food, allLogged, now)
  assert.ok(under.measured.value > under.tdee.bmr && under.measured.pal < 1.4, String(under.measured.pal))
  assert.equal(under.tdee.check, 'low')
  assert.equal(under.tdee.method, 'activity_level')
  assert.equal(under.tdee.pal, 1.55)
  // In the range: used, and its activity factor shown.
  assert.equal(e.tdee.check, 'ok')
  assert.equal(e.tdee.pal, Math.round((e.tdee.tdee / e.tdee.bmr) * 100) / 100)
  // Over 2.4 times the energy at rest: food counted twice, not used.
  const lots = food.map((f) => ({ ...f, kcal: 6000 }))
  assert.equal(computeEnergy(profile, steady, [], [], lots, [], now).tdee.check, 'high')
  // Protein never drops as the weight rises (above a BMI of 27 it stays at the weight of BMI 27).
  assert.ok(b.weight.perKg.protein >= 0)
})

test('energy used, measured in several ways to compare with Build With Science+: Forza!’s own way matches the app', async () => {
  const { computeEnergy, tdeeVariants } = await import('../../shared/energy.mjs')
  const now = new Date('2026-12-12T09:00:00')
  const day = (n, h) => {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    d.setHours(h, 0, 0, 0)
    return d.toISOString()
  }
  const profile = { goal: 'maintain', sex: 'male', birth_year: 1985, height_cm: 182, activity_level: 'active', start_weight_kg: 85 }
  // 12 weeks: 2,400 a day, losing 0.35 kg a week, so the body uses 2,400 + 0.05 × 7,700 = 2,785 every way.
  const food = Array.from({ length: 84 }, (_, i) => ({ eaten_at: day(i + 1, 13), kcal: 2400 }))
  const weights = Array.from({ length: 43 }, (_, i) => ({ measured_at: day(i * 2, 7), weight_kg: 80 + i * 2 * 0.05 }))
  const vs = tdeeVariants(profile, weights, food, [], now)
  assert.equal(vs.length, 32)
  const mine = vs.find((v) => v.forza)
  // 12 weeks of weigh-ins: 10 weeks, complete days, the smoothed trend.
  assert.equal(mine.window, 70)
  assert.equal(mine.weight, 'trend')
  const measured = computeEnergy(profile, weights, [], [], food, [], now).measured
  assert.equal(measured.weightMethod, 'trend')
  assert.equal(mine.kcal, measured.value)
  // Under 10 weeks of weigh-ins (the last 6 here): the straight line through them, in the app and in the panel.
  const short = weights.slice(0, 21)
  const shortMine = tdeeVariants(profile, short, food, [], now).find((v) => v.forza)
  const shortMeasured = computeEnergy(profile, short, [], [], food, [], now).measured
  assert.equal(shortMine.weight, 'line')
  assert.equal(shortMeasured.weightMethod, 'line')
  assert.equal(shortMine.kcal, shortMeasured.value)
  assert.ok(Math.abs(shortMeasured.value - 2785) <= 3, String(shortMeasured.value))
  for (const v of vs.filter((x) => x.weight === 'line')) assert.ok(Math.abs(v.kcal - 2785) <= 3, `${v.window} ${v.days}: ${v.kcal}`)
  // The smoothed trend lags behind a steady loss at first, then follows it.
  const trend84 = vs.find((v) => v.window === 84 && v.weight === 'trend' && v.days === 'all')
  assert.ok(Math.abs(trend84.kcal - 2785) <= 60, String(trend84.kcal))
  // Days not all logged: left out of "complete days", counted in "every logged day".
  const partial = [...food, { eaten_at: day(3, 20), kcal: -1600 }]
  const two = tdeeVariants(profile, weights, partial, [], now).filter((v) => v.window === 14 && v.weight === 'line')
  assert.ok(two.find((v) => v.days === 'all').kcal < two.find((v) => v.days === 'complete').kcal)
  // Too little data: no number.
  assert.equal(tdeeVariants(profile, weights.slice(0, 1), food, [], now)[0].kcal, null)
})

test('bottom tabs: found under the names and labels newer Build With Science versions use, or named in the error', async () => {
  const node = (label, y, click = true) => ({ x: 500, y, top: y - 30, bottom: y + 30, label, click })
  const taps = []
  const phone = (nodes) => ({ ...fakePhone([nodes]), tap: async (x, y) => taps.push(y), back: async () => {} })
  // react-navigation's label, with the button the box around it
  await new BwsExtractor(phone([node('Progress, tab, 4 of 5', 2300, false), node('', 2300)])).tab('Progress')
  // "Workouts" for "Workout"; a card title in capitals near the bottom is not a tab
  await new BwsExtractor(phone([node('WORKOUTS, \u{f0143}', 2100), node('Workouts', 2310)])).tab('Workout')
  assert.deepEqual(taps, [2300, 2310])
  await assert.rejects(
    new BwsExtractor(phone([node('Home', 2300), node('Train', 2300), node('Me', 2300)])).tab('Progress'),
    /At the bottom of the screen: "Home", "Train", "Me"\./,
  )
})

test('energy and weight week by week: what the food log and the scale say together', async () => {
  const { energyTrend } = await import('../../shared/energy.mjs')
  const now = new Date('2026-12-17T09:00:00')
  const day = (n, h) => {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    d.setHours(h, 0, 0, 0)
    return d.toISOString()
  }
  const profile = { goal: 'fat_loss', goal_pace: 'normal', sex: 'male', birth_year: 1980, height_cm: 180, activity_level: 'light', start_weight_kg: 90 }
  // Eats 2,000 a day for 8 weeks; loses 0.45 kg a week, the normal pace for 90 kg (0.5%).
  const food = Array.from({ length: 56 }, (_, i) => ({ eaten_at: day(i + 1, 13), kcal: 2000 }))
  const weights = Array.from({ length: 28 }, (_, i) => ({ measured_at: day(i * 2, 7), weight_kg: 88 + (i * 2 * 0.45) / 7 }))
  const tr = energyTrend(profile, weights, [], [], food, [], 8, now)
  assert.equal(tr.weeks.length, 8)
  assert.equal(tr.window.kcal, 2000)
  assert.ok(Math.abs(tr.window.kgPerWeek + 0.45) < 0.02, String(tr.window.kgPerWeek))
  assert.ok(Math.abs(tr.window.used - (2000 + (0.45 * 7700) / 7)) < 30, String(tr.window.used))
  assert.deepEqual(tr.insights.map((i) => i.key), ['balance', 'onTrack'])
  // The same food with a weight that does not move: not going down, and a log probably missing food.
  const flat = energyTrend(profile, weights.map((w) => ({ ...w, weight_kg: 88 })), [], [], food.map((f) => ({ ...f, kcal: 1500 })), food.map((f) => ({ day: new Date(f.eaten_at).toLocaleDateString('sv'), status: 'complete' })), 8, now)
  assert.ok(flat.insights.some((i) => i.key === 'notMoving'))
  // Too little data: only that.
  assert.deepEqual(energyTrend(profile, weights.slice(0, 2), [], [], food.slice(0, 3), [], 8, now).insights.map((i) => i.key), ['needData'])
})

test('home page: hidden sections by default, the person’s own choice, and new sections in their place', async () => {
  const { HOME_SECTIONS, homeHidden, homeOrder } = await import('../../shared/home-sections.mjs')
  assert.deepEqual(homeHidden(null), ['checkin', 'summary', 'tip', 'checklist', 'lesson', 'points', 'strength', 'week'])
  assert.deepEqual(homeHidden([]), [])
  // An order saved before the top cards were sections: they come first, as they always were.
  const order = homeOrder(['log', 'tip', 'checklist', 'workout', 'lesson', 'weight', 'food', 'family', 'points', 'strength', 'week'])
  assert.deepEqual(order.slice(0, 5), ['weighin', 'anomaly', 'checkin', 'summary', 'log'])
  assert.equal(order.length, HOME_SECTIONS.length)
})

test('the target weight sets the plan: Enzo recomposes from 65 to 63 kg', async () => {
  const { weightPlan, paceKcal, tuningOf } = await import('../../shared/energy.mjs')
  const enzo = { goal: 'recomp', goal_pace: 'normal', target_weight_kg: 63 }
  const now = new Date('2026-12-19T12:00:00Z')
  // Normal pace: 0.125% of 65 kg a week = 0.08 kg, so 2 kg take 25 weeks; 0.08125 × 7,700 ÷ 7 = 89 kcal a day.
  const plan = weightPlan(enzo, 65, now)
  assert.equal(plan.state, 'on_way')
  assert.equal(plan.kgPerWeek, -0.08)
  assert.equal(plan.weeks, 25)
  assert.equal(plan.by, '2027-06-12')
  assert.equal(paceKcal(enzo, 65), -90)
  // Gabriele, 75.3 kg, 2,645 kcal used: 100 kcal under it (it was 210 at the first, half-fat-loss pace).
  assert.equal(paceKcal({ goal: 'recomp', goal_pace: 'normal' }, 75.3), -100)
  assert.equal(paceKcal({ goal: 'recomp', goal_pace: 'fast' }, 75.3), -210)
  // Slow: maintenance; with a target the plan goes on, without a date.
  assert.equal(paceKcal({ ...enzo, goal_pace: 'slow' }, 65), 0)
  const slow = weightPlan({ ...enzo, goal_pace: 'slow' }, 65, now)
  assert.equal(slow.state, 'on_way')
  assert.equal(slow.weeks, null)
  assert.equal(tuningOf({ goal: 'recomp', birth_year: 1990 }).proteinPerKg, 2)
  // Within 0.3 kg of the target (by the trend): reached, maintenance.
  assert.equal(weightPlan(enzo, 63.2, now).state, 'reached')
  assert.equal(paceKcal(enzo, 63.2), 0)
  // Past the target in the goal's direction: maintenance too; a target on the other side never asks for a surplus.
  assert.equal(paceKcal({ goal: 'fat_loss', goal_pace: 'normal', target_weight_kg: 70 }, 65), 0)
  // No target: the goal's pace, as before.
  assert.equal(weightPlan({ goal: 'recomp', goal_pace: 'normal' }, 65).state, 'none')
  assert.equal(paceKcal({ goal: 'fat_loss', goal_pace: 'normal' }, 80), -440)
  // Gaining: 250 kcal a day is 0.23 kg a week, so 5 kg take 22 weeks.
  const gain = weightPlan({ goal: 'muscle_gain', goal_pace: 'normal', target_weight_kg: 70 }, 65, now)
  assert.equal(gain.kgPerWeek, 0.23)
  assert.equal(gain.weeks, 22)
  // Keeping the weight: a target is only drawn on the chart.
  assert.equal(weightPlan({ goal: 'maintain', target_weight_kg: 60 }, 65).state, 'none')
})

test('a new goal, pace or target weight starts the targets again from today', async () => {
  const { computeEnergy, planKey } = await import('../../shared/energy.mjs')
  const now = new Date('2026-12-19T12:00:00Z')
  const profile = { sex: 'male', birth_year: 1990, height_cm: 178, start_weight_kg: 75, goal: 'fat_loss', goal_pace: 'normal', activity_level: 'light', kcal_source: 'forza', kcal_adjust: -150 }
  const basis = { at: new Date(now.getTime() - 2 * 86_400_000).toISOString(), tdee: 2000, weight_kg: 75, plan: planKey(profile) }
  // The same plan: the check-in stands.
  const same = computeEnergy({ ...profile, target_basis: basis }, [], [], [], [], [], now)
  assert.ok(same.basis)
  assert.equal(same.planChanged, false)
  // Another goal: the check-in is not used, and the app is told to keep a new one.
  const recomp = computeEnergy({ ...profile, goal: 'recomp', target_basis: basis }, [], [], [], [], [], now)
  assert.equal(recomp.basis, null)
  assert.equal(recomp.planChanged, true)
  assert.equal(recomp.checkinDue, true)
  // A target weight set, or a pace changed, count the same; a check-in saved before the plan was kept is not used,
  // but the weekly corrections stay (planChanged false).
  assert.equal(computeEnergy({ ...profile, target_weight_kg: 70, target_basis: basis }, [], [], [], [], [], now).planChanged, true)
  assert.equal(computeEnergy({ ...profile, goal_pace: 'slow', target_basis: basis }, [], [], [], [], [], now).planChanged, true)
  const old = { ...basis, plan: undefined }
  const oldOne = computeEnergy({ ...profile, goal: 'recomp', target_basis: old }, [], [], [], [], [], now)
  assert.equal(oldOne.basis, null)
  assert.equal(oldOne.planChanged, false)
  // Numbers as the database returns them.
  assert.equal(planKey({ goal: 'recomp', goal_pace: 'normal', target_weight_kg: '63.00' }), planKey({ goal: 'recomp', goal_pace: 'normal', target_weight_kg: 63 }))
})

test('a person\'s app: only the app\'s files, from where it is published, at an address of its own', async () => {
  assert.deepEqual(appTarget('https://example.github.io/forza'), { origin: 'https://example.github.io', path: '/forza/' })
  const asked = []
  const fake = async (url) => {
    asked.push(url)
    if (url.endsWith('/forza')) return new Response(null, { status: 301, headers: { location: 'https://example.github.io/forza/' } })
    return new Response('<html>app</html>', { headers: { 'content-type': 'text/html', 'set-cookie': 'x=1' } })
  }
  const server = appProxy(() => 'https://example.github.io/forza/', fake)
  const port = await listenOnPort(server, undefined, new Set())
  try {
    assert.ok(port > 4600 && port < 4700)
    const base = `http://127.0.0.1:${port}`
    const page = await fetch(`${base}/forza/assets/x.js?v=1`)
    assert.equal(await page.text(), '<html>app</html>')
    assert.equal(page.headers.get('set-cookie'), null)
    assert.equal(asked.at(-1), 'https://example.github.io/forza/assets/x.js?v=1')
    // Outside the app's folder: sent to it, nothing fetched.
    const outside = await fetch(`${base}/api/users`, { redirect: 'manual' })
    assert.equal(outside.status, 302)
    assert.equal(outside.headers.get('location'), '/forza/')
    assert.equal(asked.length, 1)
    // The published app's own redirects stay on this address.
    const moved = await fetch(`${base}/forza`, { redirect: 'manual' })
    assert.equal(moved.headers.get('location'), '/forza/')
    // Nothing but reading; no other host name (DNS rebinding).
    assert.equal((await fetch(`${base}/forza/`, { method: 'POST' })).status, 405)
    const { request } = await import('node:http')
    const status = await new Promise((resolve) => request({ host: '127.0.0.1', port, path: '/forza/', headers: { host: 'evil.example' } }, (r) => resolve(r.statusCode)).end())
    assert.equal(status, 403)
    // The same port again is taken: the next free one, never one given to someone else.
    const other = appProxy(() => 'https://example.github.io/forza/', fake)
    const second = await listenOnPort(other, port, new Set([port + 1]))
    assert.notEqual(second, port)
    assert.notEqual(second, port + 1)
    other.close()
  } finally {
    server.close()
  }
})

test('what a person can use: switches and the message, as in the app', async () => {
  const { setNote, setSwitch } = await import('../lib/switches.mjs')
  const { closedAbove, HOME_FEATURE, SWITCHES } = await import('../../shared/coach-switches.mjs')
  const { HOME_SECTIONS } = await import('../../shared/home-sections.mjs')
  const people = { enzo: { food_logging_off: ['photo_ai'], coach_note: '' }, gab: { food_logging_off: [], coach_note: '' }, old: { display_name: 'x' } }
  const db = {
    from: (table) => {
      let id, patch
      const run = async () => {
        if (table === 'family') return { data: { coach_id: 'gab' }, error: null }
        if (patch) Object.assign(people[id], patch)
        return { data: people[id] ?? null, error: null }
      }
      const q = { select: () => q, update: (p) => ((patch = p), q), eq: (_k, v) => ((id = v), q), maybeSingle: run, single: run }
      return q
    },
  }
  assert.deepEqual((await setSwitch(db, 'enzo', { what: 'food', on: false })).food_logging_off, ['photo_ai', 'food'])
  assert.deepEqual((await setSwitch(db, 'enzo', { what: 'food', on: false })).food_logging_off, ['photo_ai', 'food'])
  assert.equal((await setNote(db, 'enzo', { note: '  Rest!  ' })).coach_note, 'Rest!')
  assert.deepEqual((await setSwitch(db, 'enzo', { what: 'food', on: true })).food_logging_off, ['photo_ai'])
  await assert.rejects(setSwitch(db, 'enzo', { what: 'nope', on: false }), /Unknown switch/)
  await assert.rejects(setSwitch(db, 'enzo', { what: 'food', on: 'false' }), /Unknown switch/)
  await assert.rejects(setSwitch(db, 'gab', { what: 'food', on: false }), /family coach/)
  await assert.rejects(setSwitch(db, 'nobody', { what: 'food', on: false }), /gone/)
  await assert.rejects(setSwitch(db, 'old', { what: 'food', on: false }), /Update the server/)
  await assert.rejects(setNote(db, 'enzo', { note: 'x'.repeat(501) }), /500/)
  await setSwitch(db, 'enzo', { what: 'photo_ai', on: true })
  await assert.rejects(setNote(db, 'enzo', { note: 'x' }), /Turn something off/)
  // A finer switch waits for the one above it; every value is one the database knows.
  assert.equal(closedAbove(['food'], 'own'), true)
  assert.equal(closedAbove(['food'], 'workouts'), false)
  assert.equal(closedAbove(['all'], 'all'), false)
  const sql = await readFile(new URL('../../supabase/migrations/20261227000002_coach_switches_sections.sql', import.meta.url), 'utf8')
  const known = [...sql.match(/check \(food_logging_off <@ array\[([^\]]+)\]/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1])
  assert.deepEqual(SWITCHES.map((s) => s.id).sort(), known.sort())
  for (const [section, id] of Object.entries(HOME_FEATURE)) assert.ok(HOME_SECTIONS.some((s) => s.id === section) && known.includes(id))
})

test('a running Coach from before an update is recognised and closed', async () => {
  const { codeOnDisk, findRunning, stopRunning } = await import('../lib/running.mjs')
  const { cp, mkdir, writeFile } = await import('node:fs/promises')
  const { spawn } = await import('node:child_process')
  const { once } = await import('node:events')
  const root = await mkdtemp(join(tmpdir(), 'forza-code-'))
  let child
  try {
    for (const d of ['coach/lib', 'coach/public', 'shared']) await mkdir(join(root, d), { recursive: true })
    await cp(new URL('../server.mjs', import.meta.url), join(root, 'coach/server.mjs'))
    const before = await codeOnDisk(root)
    assert.equal(await codeOnDisk(root), before)
    await writeFile(join(root, 'shared/new.mjs'), '// new')
    assert.notEqual(await codeOnDisk(root), before)
    // Nothing running, then an older one (its status has no version yet).
    const file = join(root, 'running.json')
    assert.equal(await findRunning(file), null)
    child = spawn(process.execPath, ['-e', "require('http').createServer((q,r)=>r.writeHead(q.headers.authorization==='Bearer t'?200:401).end('{}')).listen(0,'127.0.0.1',function(){console.log(this.address().port)})"])
    const port = Number(String((await once(child.stdout, 'data'))[0]))
    await writeFile(file, JSON.stringify({ pid: child.pid, port, token: 'wrong' }))
    assert.equal(await findRunning(file), null)
    await writeFile(file, JSON.stringify({ pid: child.pid, port, token: 't' }))
    assert.equal((await findRunning(file)).status.code, undefined)
    assert.equal(await stopRunning(child.pid), true)
    assert.equal(await findRunning(file), null)
  } finally {
    child?.kill()
    await rm(root, { recursive: true, force: true })
  }
})
