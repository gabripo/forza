import type { TargetTuning } from './calc'
import type { RecipeStep } from './recipeSteps'
export type Locale = 'en' | 'it'
/** recomp: body recomposition (lose fat and build muscle together: a small deficit, more protein, strength training). */
export type Goal = 'fat_loss' | 'recomp' | 'muscle_gain' | 'maintain'
/** How fast to go towards the goal. */
export type Pace = 'slow' | 'normal' | 'fast'
export type ActivityLevel = 'sedentary' | 'light' | 'moderate' | 'active' | 'very_active'
export type Sex = 'male' | 'female'
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export type ExerciseKind = 'reps' | 'bodyweight' | 'time' | 'cardio'

/** A text available in both languages. */
export type L10n = { en: string; it: string }

/**
 * What the family coach can turn off for a person: the whole app, a section of it, or a part of the food logging
 * (`own`: into their own log; `to_others`: from them into the others' logs; `from_others`: from the others into
 * theirs; `photo_ai`: the AI estimate from a photo of food). Listed with their order in lib/features.
 */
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

export interface Profile {
  id: string
  display_name: string
  locale: Locale
  sex: Sex | null
  birth_year: number | null
  height_cm: number | null
  goal: Goal | null
  activity_level: ActivityLevel | null
  experience: 'beginner' | 'intermediate'
  start_weight_kg: number | null
  target_weight_kg: number | null
  workouts_per_week: number
  steps_goal: number
  onboarded_at: string | null
  /** Weekly check-in correction on top of the estimated energy needs (kcal). */
  kcal_adjust: number
  goal_pace: Pace
  /** kcal a day added by the person or their coach, on top of the weekly check-ins. */
  kcal_manual: number
  /** 'forza': worked out by Forza!; 'bws': the target Build With Science shows (read on the phone). */
  kcal_source: 'forza' | 'bws' | 'manual'
  /** The daily calories, with kcal_source 'manual'. */
  kcal_target?: number | null
  /** The coach's fine-tuning of the macros and the calorie range (lib/calc.ts tuningOf); null = the defaults. */
  target_tuning?: TargetTuning | null
  /** Salt and sodium shown in the food log. */
  track_salt?: boolean
  /** Build With Science's daily targets, as ranges: { kcal: [2350, 2450], protein: [109, 184], … } */
  bws_targets: { kcal: [number, number]; protein?: [number, number]; carbs?: [number, number]; fat?: [number, number] } | null
  bws_targets_at: string | null
  kcal_checkin_at: string | null
  /** What the daily targets are worked out from until the next weekly check-in: the energy the body used and the
   * weight trend on the day of the check-in. The energy is still worked out every day; the targets move once a week. */
  target_basis?: TargetBasis | null
  /** The Train tab and training cards are hidden (people who never log training in the app). */
  hide_training: boolean
  /** Order of the Home page sections (ids in shared/home-sections.mjs); null = the default order. */
  home_order: string[] | null
  /** Home page sections hidden (ids in shared/home-sections.mjs); null = the default set. */
  home_hidden?: string[] | null
  /** "Energy and weight in detail": a page with the energy used and the weight trend week by week. */
  show_energy_trend?: boolean
  /** What the family coach turned off for this person: sections of the app, parts of the food logging. */
  food_logging_off?: CoachSwitch[]
  /** What the family coach wrote to this person about what is off (missing on a server not updated yet). */
  coach_note?: string
  /** Shown on the family challenge board. */
  challenge_opt_in: boolean
  /** Build With Science workouts are synced by Forza! Coach. */
  bws_auto_sync: boolean
  bws_synced_at: string | null
  bws_sync_requested_at: string | null
  /** Meals the person usually does not have (intermittent fasting): not asked about, not suggested. */
  skip_meals?: Meal[]
  /** What the person cares about most from eating well (asked once): the reasons the app gives speak to it. */
  food_driver?: FoodDriver | null
  /** The 7-day experiment chosen (one small "if…, then…" action), with each day checked off. */
  experiment?: Experiment | null
  /** The protein and whole-food nudges are turned off (Settings). */
  nudges_off?: boolean
}

export interface TargetBasis {
  /** When the check-in set it (ISO time). */
  at: string
  tdee: number
  weight_kg: number
  /** The goal, pace and target weight it was set for (energy.ts planKey); a change of any of them ends it. */
  plan?: string
}

export type FoodDriver = 'weight' | 'energy' | 'health' | 'strength'

export interface Experiment {
  /** An action of lib/experiment.ts, or none while only snoozed. */
  action?: string
  /** The first day (YYYY-MM-DD), and each day said done or not. */
  start?: string
  checks?: Record<string, boolean>
  /** No new experiment offered before this day (after "not now", or one just finished). */
  snoozed_until?: string
  /** Experiments done before, the last few. */
  past?: { action: string; start: string; done: number }[]
}

export interface BodyWeight {
  id?: number
  measured_at: string
  weight_kg: number
  body_fat_pct?: number | null
  source: string
}

export interface DailySteps {
  day: string
  steps: number
  source: string
}

export interface TemplateExercise {
  exercise_id: string
  sets: number
  rep_min: number
  rep_max: number
  rest_s: number
  target_kg?: number | null
  note?: string | null
  /** Exercises sharing a number are done as a superset (alternate sets, rest after the round). */
  superset?: number | null
  /** Suggest warm-up sets. Undefined = automatic for big lifts. */
  warmup?: boolean | null
}

export interface WorkoutTemplate {
  id: string
  user_id?: string
  name: string
  notes: string | null
  position: number
  /** 0 = Monday … 6 = Sunday; null = no fixed day. */
  weekday: number | null
  exercises: TemplateExercise[]
  managed_by_admin: boolean
  archived: boolean
  updated_at?: string
}

export interface WorkoutSession {
  id: string
  template_id: string | null
  name: string
  started_at: string
  finished_at: string | null
  effort: number | null
  notes: string | null
  source?: string
}

export interface SetLog {
  session_id: string
  exercise_id: string
  exercise_order: number
  set_index: number
  weight_kg: number | null
  reps: number | null
  duration_s: number | null
  rir: number | null
  is_warmup: boolean
  performed_at: string
}

export interface FoodItem {
  name: string
  grams: number
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  sugar_g: number
  /** Salt in grams (sodium × 2.5), when known. */
  salt_g?: number
  /** Saturated fat in grams, when known. */
  satfat_g?: number
}

export interface FoodLog {
  id: string
  eaten_at: string
  meal: Meal
  title: string
  items: FoodItem[]
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  sugar_g: number
  salt_g?: number | null
  satfat_g?: number | null
  score_fat_loss: number | null
  score_muscle_gain: number | null
  photo_path: string | null
  source: 'ai' | 'manual' | 'barcode' | 'voice' | 'import' | 'health_connect' | 'apple_health' | 'shared'
  ai_notes: string | null
  /** For meals synced from Health Connect: the app that logged them (e.g. Build With Science); for a shared meal, who shared it. */
  origin?: string | null
  /** How much of the meal as logged was eaten (1 = all of it): the foods and totals already follow it. */
  eaten_share?: number
  /** A shared copy: the person who shared it (who can change it) and the meal it was copied from. */
  shared_by?: string | null
  shared_from?: string | null
  /** When the person looked at this meal after it was found odd (corrected or confirmed): not asked again. */
  checked_at?: string | null
  /** Logged for this person by someone else in the family (whose name is then in `origin`); null when they logged it. */
  logged_by?: string | null
  /** Whose meal it is: set only when it is logged for someone else. */
  user_id?: string
}

/** A copy of one of this person's meals, shared with someone in the family. */
export interface SharedCopy {
  id: string
  user_id: string
  person: string
  items: FoodItem[]
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
}

/** What the person said about a day's food: all logged or not (an incomplete day is left out of every sum), and the meals skipped. */
export interface FoodDay {
  day: string
  status: 'complete' | 'incomplete' | null
  skipped: Meal[]
}

/** A dish of the family: its ingredients, how many portions it makes and its weight when ready. */
export interface Recipe {
  id: string
  food_id: string | null
  name: string
  servings: number
  total_g: number | null
  items: FoodItem[]
  /** The preparation, step by step (none for recipes saved before steps existed). */
  steps?: RecipeStep[]
  source: 'manual' | 'link' | 'text'
  source_url: string | null
  created_by: string | null
  updated_at: string
}

/** The daily targets of one day, as they were then. */
export interface TargetDay {
  day: string
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  tdee: number | null
  method: string | null
  weight_kg: number | null
}

export interface Checkin {
  id: string
  created_at: string
  waist_cm: number | null
  energy: number | null
  sleep: number | null
  mood: number | null
  notes: string | null
}

export interface Exercise {
  id: string
  name: L10n
  muscles: string[]
  equipment: string
  kind: ExerciseKind
  level: 1 | 2
  images: string[]
  steps: { en: string[]; it: string[] }
  tip?: L10n
  video_url?: string | null
  custom?: boolean
  /** Retired in Forza! Coach: kept for plans and history, not offered in the lists. */
  archived?: boolean
}

export interface Activity {
  id?: number
  started_at: string
  ended_at: string
  kind: string
  title: string | null
  source: string
}

export interface ProgressPhoto {
  id: string
  taken_at: string
  path: string
  weight_kg: number | null
  note: string | null
}
