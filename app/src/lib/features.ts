import type { CoachSwitch, Profile } from './types'

/** Every switch of the family coach, in the order shown; a switch with a `parent` goes off with it. */
export const SWITCHES: { id: CoachSwitch; parent?: CoachSwitch }[] = [
  { id: 'all' },
  { id: 'workouts' },
  { id: 'food' },
  { id: 'own', parent: 'food' },
  { id: 'photo_ai', parent: 'food' },
  { id: 'recipes', parent: 'food' },
  { id: 'to_others', parent: 'food' },
  { id: 'from_others', parent: 'food' },
  { id: 'weight' },
  { id: 'steps' },
  { id: 'progress' },
  { id: 'photos', parent: 'progress' },
  { id: 'learn' },
  { id: 'challenge' },
  { id: 'family' },
]

/** Whether a switch waits because something above it is off: it keeps its place for when that is on again. */
export function closedAbove(off: CoachSwitch[], id: CoachSwitch): boolean {
  const parent = SWITCHES.find((s) => s.id === id)?.parent
  return id !== 'all' && (off.includes('all') || (parent !== undefined && off.includes(parent)))
}

/** Whether this person can use something: on, unless the family coach turned it off, or what it belongs to. */
export function featureOn(profile: Pick<Profile, 'food_logging_off'> | null | undefined, id: CoachSwitch): boolean {
  const off = profile?.food_logging_off ?? []
  return !off.includes(id) && !closedAbove(off, id)
}

/** No training on this phone: the person hides it in Settings, or the family coach turned it off. */
export const noTraining = (profile: Pick<Profile, 'food_logging_off' | 'hide_training'> | null | undefined): boolean =>
  Boolean(profile?.hide_training) || !featureOn(profile, 'workouts')

// The first that fits: the more exact paths come first.
const PAGES: [RegExp, CoachSwitch][] = [
  [/^\/(train|exercise)(\/|$)/, 'workouts'],
  [/^\/food\/(recipes|menu|build|groceries)(\/|$)/, 'recipes'],
  [/^\/food(\/|$)/, 'food'],
  [/^\/weights(\/|$)/, 'weight'],
  [/^\/check\/photos(\/|$)/, 'photos'],
  [/^\/check(\/|$)/, 'progress'],
  [/^\/(challenge|learn\/points-quiz)(\/|$)/, 'challenge'],
  [/^\/learn(\/|$)/, 'learn'],
  [/^\/family(\/|$)/, 'family'],
  [/^\/settings\/health(\/|$)/, 'steps'],
]

/** What a page belongs to; null for Home and Settings, always open. */
export const featureOfPage = (pathname: string): CoachSwitch | null => PAGES.find(([p]) => p.test(pathname))?.[1] ?? null

/** The sections of Home that go with a section of the app (the ids of shared/home-sections; training has its own mark). */
export const HOME_FEATURE: Record<string, CoachSwitch> = {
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
