import { closedAbove, HOME_FEATURE, SWITCHES } from '../../../shared/coach-switches.mjs'
import type { CoachSwitch, Profile } from './types'

export { closedAbove, HOME_FEATURE, SWITCHES }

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
