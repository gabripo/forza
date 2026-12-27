// What the family coach can turn off for a person (`profiles.food_logging_off`), in the order shown. Shared by the
// app (Food → What each person can use) and Forza! Coach (Profile → What they can use).

// `parent`: goes off with it. `en`: the name in Forza! Coach; the app has its own, in both languages.
export const SWITCHES = [
  { id: 'all', en: 'The whole app' },
  { id: 'workouts', en: 'Workouts' },
  { id: 'food', en: 'Food' },
  { id: 'own', parent: 'food', en: 'Logging their own food' },
  { id: 'photo_ai', parent: 'food', en: 'AI estimates from food photos' },
  { id: 'recipes', parent: 'food', en: 'Recipes, menus and shopping list' },
  { id: 'to_others', parent: 'food', en: 'Logging for the others' },
  { id: 'from_others', parent: 'food', en: 'The others logging for them' },
  { id: 'weight', en: 'Weight' },
  { id: 'steps', en: 'Steps and health apps' },
  { id: 'progress', en: 'Progress' },
  { id: 'photos', parent: 'progress', en: 'Progress photos' },
  { id: 'learn', en: 'Lessons and tips' },
  { id: 'challenge', en: 'Points and family challenge' },
  { id: 'family', en: 'Family page' },
]

/** The longest message from the coach (`profiles.coach_note`). */
export const COACH_NOTE_MAX = 500

/** Whether a switch waits because something above it is off: it keeps its place for when that is on again. */
export function closedAbove(off, id) {
  const parent = SWITCHES.find((s) => s.id === id)?.parent
  return id !== 'all' && (off.includes('all') || (parent !== undefined && off.includes(parent)))
}

/** The sections of Home that go with a section of the app (the ids of home-sections; training has its own mark). */
export const HOME_FEATURE = {
  weighin: 'weight',
  anomaly: 'own',
  checkin: 'food',
  summary: 'food',
  log: 'own',
  tip: 'learn',
  weight: 'weight',
  trend: 'progress',
  food: 'food',
  family: 'family',
  points: 'challenge',
}
