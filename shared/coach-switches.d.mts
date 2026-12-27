export type CoachSwitch =
  | 'all'
  | 'workouts'
  | 'food'
  | 'own'
  | 'photo_ai'
  | 'recipes'
  | 'to_others'
  | 'from_others'
  | 'weight'
  | 'steps'
  | 'progress'
  | 'photos'
  | 'learn'
  | 'challenge'
  | 'family'
export declare const SWITCHES: { id: CoachSwitch; parent?: CoachSwitch; en: string }[]
export declare const COACH_NOTE_MAX: number
export declare function closedAbove(off: CoachSwitch[], id: CoachSwitch): boolean
export declare const HOME_FEATURE: Record<string, CoachSwitch>
