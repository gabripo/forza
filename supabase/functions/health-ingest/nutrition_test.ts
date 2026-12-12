import { appleMeals, localDayOf, mealOfHour, readable, zonedTime } from './nutrition.ts'

function eq(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)
}

Deno.test('foods of the same minute add up, and are grouped into meals by hour', () => {
  const meals = appleMeals(
    {
      kcal: '2026-12-09T08:30+0100 300\n2026-12-09T08:30+0100 112,5\n2026-12-09T13:05+0100 650 kcal\n2026-12-09T20:40+0100 0',
      protein_g: '2026-12-09T08:30+0100 31,5\n2026-12-09T13:05+0100 40',
      carbs_g: '2026-12-09T13:05+0100 70',
      fat_g: '2026-12-09T08:30+0100 10',
    },
    'BWS+',
  )
  eq(meals.map((m) => [m.day, m.meal, m.at, m.items.length]), [
    ['2026-12-09', 'breakfast', '2026-12-09T07:30:00.000Z', 1],
    ['2026-12-09', 'lunch', '2026-12-09T12:05:00.000Z', 1],
  ])
  eq(meals[0].items[0], { name: 'BWS+ · 08:30', kcal: 412.5, protein_g: 31.5, carbs_g: 0, fat_g: 10 })
})

Deno.test('a time without its zone is read as Italian time, summer and winter', () => {
  const [winter] = appleMeals({ kcal: '2026-12-09 19:00 500' }, 'BWS+')
  eq([winter.meal, winter.at], ['dinner', '2026-12-09T18:00:00.000Z'])
  const [summer] = appleMeals({ kcal: '2026-07-09T07:15 300' }, 'BWS+')
  eq([summer.meal, summer.at], ['breakfast', '2026-07-09T05:15:00.000Z'])
})

Deno.test('the day is the phone\'s, even when UTC is already the next day', () => {
  const [late] = appleMeals({ kcal: '2026-12-09T23:30+0100 200' }, 'BWS+')
  eq([late.day, late.at], ['2026-12-09', '2026-12-09T22:30:00.000Z'])
  eq(localDayOf('2026-12-09T23:30:00Z'), '2026-12-10')
})

Deno.test('hours and unreadable lines', () => {
  eq([10, 11, 14, 15, 17, 18].map(mealOfHour), ['breakfast', 'lunch', 'lunch', 'snack', 'snack', 'dinner'])
  eq(readable('09/12/2026 300'), false)
  eq(readable('2026-12-09T08:30+0100 300'), true)
  eq(appleMeals({ kcal: 'nonsense' }, 'BWS+'), [])
})

Deno.test('a time without its zone is Italian time, summer and winter', () => {
  eq(zonedTime('2026-12-12', '07:30').toISOString(), '2026-12-12T06:30:00.000Z')
  eq(zonedTime('2026-07-12', '07:30').toISOString(), '2026-07-12T05:30:00.000Z')
  eq(zonedTime('2026-12-12', '23:30').toISOString(), '2026-12-12T22:30:00.000Z')
  eq(localDayOf(zonedTime('2026-12-12', '23:30').toISOString()), '2026-12-12')
})
