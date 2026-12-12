import { appleWorkouts, newWorkouts } from './workouts.ts'

function assertEquals(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)
}

const kind = (t: string) => (/walk|camminat/i.test(t) ? 'walking' : 'other')

Deno.test('strength workouts become workouts, the rest activities', () => {
  const text = [
    '2026-12-12T18:05:00+0100, 2026-12-12T19:02:00+0100, Traditional Strength Training, BWS+',
    '2026-12-10T07:30:00+0100, 2026-12-10T08:10:00+0100, Camminata, iPhone di Gabriele',
    '2026-12-09T18:00:00+0100, 2026-12-09T18:50:00+0100, Allenamento per la forza tradizionale, Orologio',
    // the watch and the phone both wrote it: one, the longest
    '2026-12-12T18:05:00+0100, 2026-12-12T19:05:00+0100, Traditional Strength Training, Built With Science+',
    'garbage line',
    '2026-12-08T18:00:00+0100, 2026-12-08T18:01:00+0100, Traditional Strength Training, BWS+',
  ].join('\n')
  const { workouts, activities } = appleWorkouts(text, kind, 'it')
  assertEquals(workouts, [
    { started_at: '2026-12-12T17:05:00.000Z', finished_at: '2026-12-12T18:05:00.000Z', name: 'Build With Science', from_bws: true },
    { started_at: '2026-12-09T17:00:00.000Z', finished_at: '2026-12-09T17:50:00.000Z', name: 'Allenamento di forza', from_bws: false },
  ])
  assertEquals(activities, [{ started_at: '2026-12-10T06:30:00.000Z', ended_at: '2026-12-10T07:10:00.000Z', kind: 'walking', title: null }])
})

Deno.test('a workout already in Forza! at about the same time is not added again', () => {
  const { workouts } = appleWorkouts('2026-12-12T18:05:00+0100, 2026-12-12T19:02:00+0100, Functional Strength Training, BWS+', kind)
  assertEquals(newWorkouts(workouts, [{ started_at: '2026-12-12T16:30:00Z' }]).length, 0)
  assertEquals(newWorkouts(workouts, [{ started_at: '2026-12-11T17:00:00Z' }]).length, 1)
})
