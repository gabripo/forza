// Health maths used across the app. Kept simple and explainable on purpose:
// every number shown to the user can be traced back to one of these functions.
import type { ActivityLevel, BodyWeight, FoodItem, Goal, Meal, Pace, Profile, SetLog } from './types'

export const DAY = 86_400_000

// ---------------------------------------------------------------------------
// Energy (TDEE)
// ---------------------------------------------------------------------------

/**
 * The activity factor (physical activity level, PAL): the energy used in a day ÷ the energy at rest. FAO/WHO/UNU
 * (2004) puts adults who live ordinary lives between 1.40 and 2.40: 1.40–1.69 sedentary or lightly active,
 * 1.70–1.99 active, 2.00–2.40 vigorously active. Each activity level of the profile takes a value of that table.
 */
export const ACTIVITY_FACTOR: Record<ActivityLevel, number> = {
  sedentary: 1.4,
  light: 1.55,
  moderate: 1.7,
  active: 1.85,
  very_active: 2.1,
}

/**
 * The activity factors a measurement may give and still be used. Below 1.4 a food log is missing food: an adult
 * cannot live for weeks on less (the Goldberg cut-off, Goldberg et al. 1991; the lowest PAL in FAO/WHO/UNU 2004).
 * Above 2.4 nobody keeps it up for weeks outside elite sport: food is counted twice.
 */
export const PAL_MIN = 1.4
export const PAL_MAX = 2.4

/** The activity factor of a daily energy, rounded to 2 decimals. */
export const palOf = (tdee: number, rest: number) => (rest > 0 ? Math.round((tdee / rest) * 100) / 100 : 0)

export function ageFrom(birthYear: number | null): number {
  return birthYear ? new Date().getFullYear() - birthYear : 40
}

/** Basal metabolic rate, Mifflin-St Jeor equation (kcal/day). */
export function bmr(p: Pick<Profile, 'sex' | 'birth_year' | 'height_cm'>, weightKg: number): number {
  const base = 10 * weightKg + 6.25 * (p.height_cm ?? 170) - 5 * ageFrom(p.birth_year)
  return Math.round(base + (p.sex === 'female' ? -161 : 5))
}

/** Basal metabolic rate from lean mass, Katch-McArdle equation (kcal/day): 370 + 21.6 × fat-free mass. */
export function bmrLean(weightKg: number, fatPct: number): number {
  return Math.round(370 + 21.6 * weightKg * (1 - fatPct / 100))
}

/** Body fat readings this old or older are not used. */
const FAT_DAYS = 90

/**
 * The body fat % of the last 90 days (the median of the last 5 readings: scales scatter a lot), or none. A smart
 * scale's reading is rough, so it only ever counts for half of the resting energy (see estimateTdee).
 */
export function recentFatPct(weights: Pick<BodyWeight, 'measured_at' | 'body_fat_pct'>[], now = new Date()): number | null {
  const since = now.getTime() - FAT_DAYS * DAY
  const xs = weights
    .filter((w) => w.body_fat_pct != null && Number(w.body_fat_pct) >= 3 && Number(w.body_fat_pct) <= 60)
    .filter((w) => new Date(w.measured_at).getTime() >= since && new Date(w.measured_at).getTime() <= now.getTime())
    .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
    .slice(-5)
    .map((w) => Number(w.body_fat_pct))
    .sort((a, b) => a - b)
  return xs.length ? xs[Math.floor(xs.length / 2)] : null
}

export interface TdeeEstimate {
  /** At rest: Mifflin-St Jeor, or the average with Katch-McArdle when a body fat reading is known. */
  bmr: number
  /** Mifflin-St Jeor alone (from weight, height, age and sex). */
  bmrMifflin: number
  /** Katch-McArdle (from lean mass), when a body fat reading of the last 90 days is known. */
  bmrLean: number | null
  /** The body fat % used for it. */
  fatPct: number | null
  /** The starting estimate: at rest × the activity level of the profile. Used only until the food log and the scale
   * measure the real number. */
  formula: number
  /** Measured from the food logged and the weight trend (energy.ts), when there is enough data and its activity
   * factor is between PAL_MIN and PAL_MAX. */
  adaptive: number | null
  /** The activity factor in use: tdee ÷ bmr. */
  pal: number
  /** The activity factor the measurement gives (null: not measured), and where it falls: `low` under PAL_MIN (food
   * missing from the log), `high` over PAL_MAX (food counted twice), `ok` in between (used). */
  measuredPal: number | null
  check: 'ok' | 'low' | 'high' | null
  /** The number we use: the measured one when there is one, else the starting estimate. */
  tdee: number
  method: 'activity_level' | 'measured'
}

/**
 * The energy the body uses in a day, in one rule: energy at rest × activity factor.
 * - At rest: Mifflin-St Jeor (averaged with Katch-McArdle when the scale gives body fat).
 * - The activity factor: measured from the food log and the scale when there is enough of both (`adaptive`, worked
 *   out in energy.ts, ÷ the energy at rest), and used when it is between 1.4 and 2.4; otherwise (or until then) the
 *   factor of the activity level the person chose.
 * Steps and workouts are not added: the measurement already contains them.
 */
export function estimateTdee(args: {
  profile: Profile
  weightKg: number
  adaptive?: number | null
  /** A recent body fat %, from the scale. */
  fatPct?: number | null
}): TdeeEstimate {
  const { profile, weightKg } = args
  const mifflin = bmr(profile, weightKg)
  const fatPct = args.fatPct ?? null
  // Two formulas agree better than one: with the scale's body fat, the average of the formula from weight and
  // height and the one from lean mass (a muscular person burns more at rest than one of the same weight with more fat).
  const lean = fatPct !== null ? bmrLean(weightKg, fatPct) : null
  const base = lean !== null ? Math.round((mifflin + lean) / 2) : mifflin
  const formula = Math.round(base * ACTIVITY_FACTOR[profile.activity_level ?? 'light'])
  const adaptive = args.adaptive ?? null
  // Under 1.4 × the energy at rest the food log is missing food; over 2.4 × it, counting food twice: the starting
  // estimate stays.
  const measuredPal = adaptive !== null ? palOf(adaptive, base) : null
  const check = measuredPal === null ? null : measuredPal < PAL_MIN ? 'low' : measuredPal > PAL_MAX ? 'high' : 'ok'
  const ok = check === 'ok' && adaptive !== null
  const tdee = ok ? Math.round(adaptive) : formula
  return {
    bmr: base,
    bmrMifflin: mifflin,
    bmrLean: lean,
    fatPct,
    formula,
    adaptive: ok ? Math.round(adaptive) : null,
    pal: palOf(tdee, base),
    measuredPal,
    check,
    tdee,
    method: ok ? 'measured' : 'activity_level',
  }
}


/**
 * Least-squares line through daily weights: slope in kg a day, its standard error, and the scatter of the weigh-ins
 * around the line (kg). null with fewer than 3 days.
 */
export function weightLine(points: { day: string; kg: number }[]): { slopePerDay: number; se: number; scatter: number; spanDays: number } | null {
  if (points.length < 3) return null
  const t0 = new Date(points[0].day).getTime()
  const xs = points.map((p) => (new Date(p.day).getTime() - t0) / DAY)
  const ys = points.map((p) => p.kg)
  const n = xs.length
  const mx = xs.reduce((a, b) => a + b, 0) / n
  const my = ys.reduce((a, b) => a + b, 0) / n
  let sxy = 0
  let sxx = 0
  for (let i = 0; i < n; i++) {
    sxy += (xs[i] - mx) * (ys[i] - my)
    sxx += (xs[i] - mx) ** 2
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  const rss = xs.reduce((a, x, i) => a + (ys[i] - (my + slope * (x - mx))) ** 2, 0)
  // Weigh-ins scatter at least 0.3 kg (water, food): a perfectly straight line would claim a certainty it does not have.
  const scatter = Math.max(0.3, Math.sqrt(rss / Math.max(1, n - 2)))
  return { slopePerDay: slope, se: scatter / Math.sqrt(sxx), scatter, spanDays: xs.at(-1)! }
}

/**
 * Energy balance: what was eaten minus what the weight stored (or plus what it gave back), over `days`.
 * 1 kg of body weight is about 7,700 kcal (Hall 2008).
 */
export function adaptiveTdee(avgIntakeKcal: number, trendChangeKg: number, days: number): number {
  return avgIntakeKcal - (trendChangeKg * 7700) / days
}

export type Range = [number, number]

/**
 * The day's targets. Calories and macros are ranges, as Build With Science shows them: any day inside is on
 * target. The numbers on their own are the middle of each range, which is what the app shows everywhere; the
 * ranges are in the explanation of the target and in Forza! Coach.
 */
export interface Targets {
  kcal: number
  protein_g: number
  fat_g: number
  carbs_g: number
  fiber_g: number
  /** At most, a day (WHO: under 5 g of salt, 2 g of sodium). */
  salt_g: number
  /** At most, a day (WHO: under 10% of the calories). */
  satfat_g: number
  ranges: { kcal: Range; protein_g: Range; carbs_g: Range; fat_g: Range }
}

/** Calories either side of the target, as Build With Science shows them (2,350–2,450). */
export const KCAL_BAND = 50
/** Protein either side of the target, in g per kg of (reference) body weight. */
export const PROTEIN_BAND = 0.2
/** Fat: 25–35% of the calories (the middle, 30%, ± 5 points). */
export const FAT_PCT = 30
const FAT_PCT_BAND = 5

/** Protein a day, in g per kg of (reference) body weight, per goal. Recomposition: 2.0, as muscle is built in a
 * small deficit (Barakat et al. 2020; Longland et al. 2016; Morton et al. 2018). */
export const PROTEIN_PER_KG: Record<Goal, number> = { maintain: 1.4, fat_loss: 1.8, recomp: 2.0, muscle_gain: 1.6 }

/**
 * The coach's fine-tuning of the targets (Forza! Coach → Profile), each one optional: protein in g per kg, the
 * middle of the fat share in % of the calories, and how wide the calorie range is either side of the middle.
 */
export interface TargetTuning {
  protein_per_kg?: number | null
  fat_pct?: number | null
  kcal_band?: number | null
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** The tuning as used: every value inside safe limits, or the default. */
export function tuningOf(p: Pick<Profile, 'goal' | 'birth_year' | 'target_tuning'>): { proteinPerKg: number; fatPct: number; kcalBand: number; tuned: (keyof TargetTuning)[] } {
  const t = p.target_tuning ?? {}
  const goal: Goal = p.goal ?? 'maintain'
  const fallback = ageFrom(p.birth_year) >= 60 ? Math.max(PROTEIN_PER_KG[goal], 1.4) : PROTEIN_PER_KG[goal]
  const tuned = (['protein_per_kg', 'fat_pct', 'kcal_band'] as const).filter((k) => t[k] != null && Number.isFinite(Number(t[k])))
  return {
    proteinPerKg: t.protein_per_kg != null ? clamp(Number(t.protein_per_kg), 1.0, 2.6) : fallback,
    fatPct: t.fat_pct != null ? clamp(Number(t.fat_pct), 20, 40) : FAT_PCT,
    kcalBand: t.kcal_band != null ? clamp(Math.round(Number(t.kcal_band)), 25, 250) : KCAL_BAND,
    tuned,
  }
}
/** WHO: saturated fat under 10% of the calories (9 kcal a gram). */
export const satfatLimit = (kcal: number) => Math.round((kcal * 0.1) / 9)

const middle = (r: Range) => Math.round((r[0] + r[1]) / 2)

/** WHO's daily limit for salt; sodium is salt ÷ 2.5. */
export const SALT_LIMIT_G = 5

/** Milligrams of sodium in grams of salt. */
export const sodiumMg = (saltG: number) => Math.round(saltG * 400)

/** Reference weight for protein: avoids huge targets for people carrying a lot of fat. */
export function proteinWeight(p: Pick<Profile, 'height_cm'>, weightKg: number): number {
  const h = (p.height_cm ?? 170) / 100
  const bmi = weightKg / (h * h)
  // Above a BMI of 27 the weight at a BMI of 27: protein follows muscle, not fat, and never jumps with the weight.
  return bmi > 27 ? 27 * h * h : weightKg
}

/**
 * Muscle gain: kcal a day added to the energy the body uses, per pace (a lean gain is slow: a surplus beyond
 * this mostly adds fat).
 */
export const PACE_KCAL: Record<Goal, Record<Pace, number>> = {
  fat_loss: { slow: -250, normal: -500, fast: -750 },
  recomp: { slow: 0, normal: -100, fast: -200 },
  muscle_gain: { slow: 150, normal: 250, fast: 400 },
  maintain: { slow: 0, normal: 0, fast: 0 },
}

/**
 * Fat loss: the share of body weight lost a week, per pace (0.5–1% a week keeps muscle best; Helms et al. 2014).
 * A fixed 500 kcal is a lot for a light person and little for a heavy one: the share fits everyone.
 */
export const LOSS_PCT_PER_WEEK: Record<Pace, number> = { slow: 0.25, normal: 0.5, fast: 0.75 }

/**
 * Body recomposition: maintenance at a slow pace, then a quarter and half of the normal fat-loss pace (0.125% or
 * 0.25% of the weight a week: about 100 or 200 kcal a day at 75 kg). Muscle is built at the same time, which needs
 * the energy: recomposition is seen from maintenance to a small deficit, with high protein and strength training
 * (Barakat et al. 2020); a larger one takes muscle too.
 */
export const RECOMP_PCT_PER_WEEK: Record<Pace, number> = { slow: 0, normal: 0.125, fast: 0.25 }

/** The share of the weight lost a week for the goal and pace, in % (0 for the goals that do not lose). */
export const lossPctPerWeek = (goal: Goal, pace: Pace): number => (goal === 'fat_loss' ? LOSS_PCT_PER_WEEK[pace] : goal === 'recomp' ? RECOMP_PCT_PER_WEEK[pace] : 0)

/** The goals that go down on the scale. */
export const losesWeight = (goal: Goal | null | undefined): boolean => goal === 'fat_loss' || goal === 'recomp'

/** Within this many kilos of the target weight (by the trend), the target is reached. */
export const TARGET_MARGIN_KG = 0.3

export interface WeightPlan {
  /** The target weight, or null when none is set (or the goal is to keep the weight). */
  target: number | null
  /** none: no target; on_way: going towards it (at maintenance for a slow recomposition: no date); reached: there,
   * or past it in the goal's direction. */
  state: 'none' | 'on_way' | 'reached'
  /** kg still to lose (negative) or gain (positive); 0 when reached. */
  kgToGo: number
  /** The planned change a week, in kg (0 once the target is reached). */
  kgPerWeek: number
  /** Weeks to the target at that pace, and the day it would be reached (YYYY-MM-DD). */
  weeks: number | null
  by: string | null
}

/** The weight a plan starts from: the trend of the weigh-ins, or the starting weight (null without either). */
export function planWeight(p: Pick<Profile, 'start_weight_kg'>, weights: BodyWeight[]): number | null {
  const last = weightTrend(dailyWeights(weights)).at(-1)?.trend
  return last ?? (p.start_weight_kg != null ? Number(p.start_weight_kg) : null)
}

/** The change a week the goal and pace plan for, in kg, without a target (negative: losing). */
function paceKgPerWeek(goal: Goal, pace: Pace, weightKg: number): number {
  if (losesWeight(goal)) return -Math.round((lossPctPerWeek(goal, pace) / 100) * weightKg * 100) / 100
  if (goal === 'muscle_gain') return Math.round(((PACE_KCAL.muscle_gain[pace] * 7) / KCAL_PER_KG) * 100) / 100
  return 0
}

/**
 * The way to the target weight, from the trend weight: the pace of the goal until the trend is within 0.3 kg of
 * the target (or past it), then maintenance. Worked out again with every weigh-in, so the date moves with the scale.
 * A target on the other side of the goal (losing fat, target above the weight) counts as reached.
 */
export function weightPlan(p: Pick<Profile, 'goal' | 'goal_pace'> & Partial<Pick<Profile, 'target_weight_kg'>>, weightKg: number, now = new Date()): WeightPlan {
  const goal: Goal = p.goal ?? 'maintain'
  const pace: Pace = p.goal_pace ?? 'normal'
  const rate = paceKgPerWeek(goal, pace, weightKg)
  const target = p.target_weight_kg != null && Number(p.target_weight_kg) > 0 && goal !== 'maintain' ? Number(p.target_weight_kg) : null
  if (target === null) return { target: null, state: 'none', kgToGo: 0, kgPerWeek: rate, weeks: null, by: null }
  const toGo = target - weightKg
  // Distance left in the goal's direction (losing: how far above the target).
  const ahead = losesWeight(goal) ? -toGo : toGo
  if (ahead <= TARGET_MARGIN_KG) return { target, state: 'reached', kgToGo: 0, kgPerWeek: 0, weeks: 0, by: null }
  // Recomposition at a slow pace: maintenance, the scale barely moves, so there is no date.
  if (rate === 0) return { target, state: 'on_way', kgToGo: Math.round(toGo * 10) / 10, kgPerWeek: 0, weeks: null, by: null }
  const weeks = Math.ceil(Math.abs(toGo) / Math.abs(rate))
  const by = new Date(now.getTime() + weeks * 7 * DAY).toISOString().slice(0, 10)
  return { target, state: 'on_way', kgToGo: Math.round(toGo * 10) / 10, kgPerWeek: rate, weeks, by }
}

/** At most a quarter of the energy the body uses comes off, whatever the pace. */
export const MAX_DEFICIT_SHARE = 0.25

/** kcal in a kilo of body weight lost or gained. */
export const KCAL_PER_KG = 7700

/**
 * kcal a day added to (or taken from) the energy the body uses, for the goal and pace. Fat loss: the weekly
 * share of the body weight × 7,700 kcal ÷ 7 (normal, 80 kg: 0.4 kg a week, 440 kcal a day), at most 25% of the
 * energy used; recomposition the same with half the share. Without the weight, 70 kg. Once the target weight is
 * reached (weightPlan), 0: maintenance.
 */
export function paceKcal(p: Pick<Profile, 'goal' | 'goal_pace'> & Partial<Pick<Profile, 'target_weight_kg'>>, weightKg = 70, tdee?: number): number {
  const goal: Goal = p.goal ?? 'maintain'
  const pace: Pace = p.goal_pace ?? 'normal'
  if (weightPlan(p, weightKg).state === 'reached') return 0
  if (!losesWeight(goal)) return PACE_KCAL[goal]?.[pace] ?? 0
  const deficit = ((lossPctPerWeek(goal, pace) / 100) * weightKg * KCAL_PER_KG) / 7
  const capped = tdee ? Math.min(deficit, tdee * MAX_DEFICIT_SHARE) : deficit
  return -Math.round(capped / 10) * 10 || 0
}

/** The lowest daily target Forza! sets, whatever the goal. */
export const kcalFloor = (p: Pick<Profile, 'sex'>): number => (p.sex === 'female' ? 1200 : 1500)

export function dailyTargets(p: Profile, weightKg: number, tdee: number): Targets {
  const floor = kcalFloor(p)
  const base = tdee + paceKcal(p, weightKg, tdee)
  // Weekly check-ins nudge the target up or down based on what the scale really does; the person or
  // their coach can add their own adjustment on top, or set the number themselves (macros follow it).
  const manual = p.kcal_source === 'manual' && p.kcal_target ? p.kcal_target : null
  const kcal = manual ?? Math.round(Math.max(floor, base + (p.kcal_adjust ?? 0) + (p.kcal_manual ?? 0)) / 10) * 10
  const tune = tuningOf(p)
  const refKg = proteinWeight(p, weightKg)
  const band = tune.kcalBand
  // Ranges first; each target is the middle of its range.
  const protein: Range = [Math.round(refKg * (tune.proteinPerKg - PROTEIN_BAND)), Math.round(refKg * (tune.proteinPerKg + PROTEIN_BAND))]
  const fat: Range = [Math.round((kcal * (tune.fatPct - FAT_PCT_BAND)) / 100 / 9), Math.round((kcal * (tune.fatPct + FAT_PCT_BAND)) / 100 / 9)]
  const ranges = {
    kcal: [kcal - band, kcal + band] as Range,
    protein_g: protein,
    fat_g: fat,
    // Carbohydrates are the rest of the calories, from the lowest to the highest that still fits.
    carbs_g: [Math.max(0, Math.round((kcal - band - protein[1] * 4 - fat[1] * 9) / 4)), Math.max(0, Math.round((kcal + band - protein[0] * 4 - fat[0] * 9) / 4))] as Range,
  }
  const fiber = Math.max(25, Math.round((kcal / 1000) * 14))
  return {
    kcal,
    protein_g: middle(ranges.protein_g),
    fat_g: middle(ranges.fat_g),
    carbs_g: middle(ranges.carbs_g),
    fiber_g: fiber,
    salt_g: SALT_LIMIT_G,
    satfat_g: satfatLimit(kcal),
    ranges,
  }
}

/**
 * Build With Science's targets, for people who follow them: its own ranges, and the middle of each as the
 * target (2,350–2,450 kcal → 2,400). Fibre, salt and saturated fat, which it does not show, stay Forza!'s.
 */
export function bwsTargets(p: Profile, own: Targets): Targets | null {
  const t = p.bws_targets
  if (p.kcal_source !== 'bws' || !t?.kcal) return null
  const ranges = { kcal: t.kcal, protein_g: t.protein ?? own.ranges.protein_g, carbs_g: t.carbs ?? own.ranges.carbs_g, fat_g: t.fat ?? own.ranges.fat_g }
  const kcal = middle(ranges.kcal)
  return { kcal, protein_g: middle(ranges.protein_g), carbs_g: middle(ranges.carbs_g), fat_g: middle(ranges.fat_g), fiber_g: own.fiber_g, salt_g: own.salt_g, satfat_g: satfatLimit(kcal), ranges }
}

// ---------------------------------------------------------------------------
// Weight trend
// ---------------------------------------------------------------------------

export interface DailyWeight {
  day: string
  kg: number
}

/** One value per day (the first weigh-in of the day: closest to "morning, fasted"). */
export function dailyWeights(rows: BodyWeight[]): DailyWeight[] {
  const byDay = new Map<string, { t: number; kg: number }>()
  for (const r of rows) {
    const d = new Date(r.measured_at)
    const day = localDay(d)
    const prev = byDay.get(day)
    if (!prev || d.getTime() < prev.t) byDay.set(day, { t: d.getTime(), kg: Number(r.weight_kg) })
  }
  return [...byDay].map(([day, v]) => ({ day, kg: v.kg })).sort((a, b) => a.day.localeCompare(b.day))
}

/** Exponentially smoothed trend (like a 10-day moving average, but it handles missing days). */
export function weightTrend(points: DailyWeight[], alpha = 0.15): { day: string; kg: number; trend: number }[] {
  let trend: number | null = null
  let prevDay: number | null = null
  return points.map((p) => {
    const t = new Date(p.day).getTime()
    if (trend === null || prevDay === null) trend = p.kg
    else {
      const gap = Math.max(1, Math.round((t - prevDay) / DAY))
      const a = 1 - Math.pow(1 - alpha, gap)
      trend = trend + a * (p.kg - trend)
    }
    prevDay = t
    return { ...p, trend: Math.round(trend * 100) / 100 }
  })
}

/** Least-squares slope in kg per week over the given points. */
export function slopePerWeek(points: { day: string; kg: number }[]): number | null {
  if (points.length < 3) return null
  const t0 = new Date(points[0].day).getTime()
  const xs = points.map((p) => (new Date(p.day).getTime() - t0) / DAY)
  const ys = points.map((p) => p.kg)
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length
  const my = ys.reduce((a, b) => a + b, 0) / ys.length
  let num = 0
  let den = 0
  for (let i = 0; i < xs.length; i++) {
    num += (xs[i] - mx) * (ys[i] - my)
    den += (xs[i] - mx) ** 2
  }
  if (den === 0) return null
  return (num / den) * 7
}

// ---------------------------------------------------------------------------
// Strength
// ---------------------------------------------------------------------------

/** Estimated one-rep max (Epley). Reliable up to ~12 reps. */
export function e1rm(weightKg: number, reps: number): number {
  if (reps <= 0 || weightKg <= 0) return 0
  if (reps === 1) return weightKg
  return weightKg * (1 + Math.min(reps, 15) / 30)
}

export interface StrengthPoint {
  day: string
  sessionId: string
  best: number
  /** Total kg lifted (weight x reps) for the exercise in that session. */
  volume: number
  /** Best reps (for bodyweight exercises) or longest time in seconds. */
  bestReps: number
}

/** Per exercise, per session: best estimated 1RM. */
export function strengthHistory(sets: SetLog[]): Map<string, StrengthPoint[]> {
  const byExercise = new Map<string, Map<string, StrengthPoint>>()
  for (const s of sets) {
    if (s.is_warmup) continue
    const sessions = byExercise.get(s.exercise_id) ?? new Map<string, StrengthPoint>()
    byExercise.set(s.exercise_id, sessions)
    const p = sessions.get(s.session_id) ?? {
      day: localDay(new Date(s.performed_at)),
      sessionId: s.session_id,
      best: 0,
      volume: 0,
      bestReps: 0,
    }
    const w = Number(s.weight_kg ?? 0)
    const r = Number(s.reps ?? 0)
    p.best = Math.max(p.best, e1rm(w, r))
    p.volume += w * r
    p.bestReps = Math.max(p.bestReps, r || Number(s.duration_s ?? 0))
    sessions.set(s.session_id, p)
  }
  const out = new Map<string, StrengthPoint[]>()
  for (const [id, sessions] of byExercise) {
    out.set(id, [...sessions.values()].sort((a, b) => a.day.localeCompare(b.day)))
  }
  return out
}

/** Average % change of best e1RM between the first and last sessions, over exercises with 2+ sessions. */
export function strengthChangePct(history: Map<string, StrengthPoint[]>, sinceDay?: string): number | null {
  const changes: number[] = []
  for (const points of history.values()) {
    const pts = sinceDay ? points.filter((p) => p.day >= sinceDay) : points
    const usable = pts.filter((p) => p.best > 0)
    if (usable.length < 2) continue
    const first = usable[0].best
    const last = Math.max(...usable.slice(-2).map((p) => p.best))
    changes.push(((last - first) / first) * 100)
  }
  if (!changes.length) return null
  return changes.reduce((a, b) => a + b, 0) / changes.length
}

// ---------------------------------------------------------------------------
// Plate scores
// ---------------------------------------------------------------------------

export const MEAL_SHARE: Record<Meal, number> = { breakfast: 0.25, lunch: 0.35, dinner: 0.3, snack: 0.1 }

export interface PlateTotals {
  kcal: number
  protein_g: number
  carbs_g: number
  fat_g: number
  fiber_g: number
  sugar_g: number
  salt_g?: number
  satfat_g?: number
}

/** A food with its amount, and every value with it, times k. */
export function scaleItem(it: FoodItem, k: number): FoodItem {
  return {
    ...it,
    grams: Math.round(it.grams * k),
    kcal: Math.round(it.kcal * k),
    protein_g: round1(it.protein_g * k),
    carbs_g: round1(it.carbs_g * k),
    fat_g: round1(it.fat_g * k),
    fiber_g: round1(it.fiber_g * k),
    sugar_g: round1(it.sugar_g * k),
    ...(it.salt_g != null ? { salt_g: Math.round(it.salt_g * k * 100) / 100 } : {}),
    ...(it.satfat_g != null ? { satfat_g: round1(it.satfat_g * k) } : {}),
  }
}

export function sumItems(items: FoodItem[]): PlateTotals {
  const t = { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0 }
  let salt: number | null = null
  let satfat: number | null = null
  for (const i of items) {
    t.kcal += Number(i.kcal) || 0
    t.protein_g += Number(i.protein_g) || 0
    t.carbs_g += Number(i.carbs_g) || 0
    t.fat_g += Number(i.fat_g) || 0
    t.fiber_g += Number(i.fiber_g) || 0
    t.sugar_g += Number(i.sugar_g) || 0
    // Salt counts only when some food says how much it has.
    if (i.salt_g != null && Number.isFinite(Number(i.salt_g))) salt = (salt ?? 0) + Number(i.salt_g)
    if (i.satfat_g != null && Number.isFinite(Number(i.satfat_g))) satfat = (satfat ?? 0) + Number(i.satfat_g)
  }
  return {
    kcal: Math.round(t.kcal),
    protein_g: round1(t.protein_g),
    carbs_g: round1(t.carbs_g),
    fat_g: round1(t.fat_g),
    fiber_g: round1(t.fiber_g),
    sugar_g: round1(t.sugar_g),
    ...(salt !== null ? { salt_g: Math.round(salt * 100) / 100 } : {}),
    ...(satfat !== null ? { satfat_g: round1(satfat) } : {}),
  }
}

export type ReasonKey =
  | 'protein_high'
  | 'protein_low'
  | 'fiber_good'
  | 'fiber_low'
  | 'kcal_ok'
  | 'kcal_high'
  | 'kcal_low'
  | 'sugar_high'
  | 'processed'
  | 'carbs_fuel'
  | 'late_sugar'

export interface PlateScore {
  fatLoss: number
  muscleGain: number
  reasons: { key: ReasonKey; good: boolean }[]
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x))
const lerp = (x: number, from: number, to: number) => clamp01((x - from) / (to - from))

/**
 * Scores a plate 0-100 for fat loss and for muscle gain, against the meal's share of the daily target.
 * Each point comes from a named reason so the app can explain the score.
 */
export function scorePlate(t: PlateTotals, meal: Meal, dailyKcal: number, ultraProcessed: boolean, eatenAt: Date): PlateScore {
  const kcal = Math.max(t.kcal, 1)
  const budget = dailyKcal * MEAL_SHARE[meal]
  const ratio = t.kcal / budget
  const proteinPct = (t.protein_g * 4) / kcal
  const fiberPer1000 = (t.fiber_g / kcal) * 1000
  const sugarPct = (t.sugar_g * 4) / kcal
  const carbPct = (t.carbs_g * 4) / kcal

  const fatLoss =
    30 * lerp(proteinPct, 0.1, 0.3) +
    20 * lerp(fiberPer1000, 4, 14) +
    25 * (1 - lerp(ratio, 1, 1.5)) +
    15 * (1 - lerp(sugarPct, 0.1, 0.3)) +
    (ultraProcessed ? 0 : 10)

  const kcalFit = ratio < 0.9 ? lerp(ratio, 0.5, 0.9) : 1 - 0.6 * lerp(ratio, 1.3, 1.8)
  const muscleGain =
    35 * lerp(t.protein_g, 10, 30) +
    25 * kcalFit +
    15 * lerp(carbPct, 0.15, 0.35) +
    15 * lerp(fiberPer1000, 4, 10) +
    (ultraProcessed ? 0 : 10)

  const reasons: PlateScore['reasons'] = []
  if (t.protein_g >= 25 || proteinPct >= 0.25) reasons.push({ key: 'protein_high', good: true })
  else if (t.kcal > 150) reasons.push({ key: 'protein_low', good: false })
  if (fiberPer1000 >= 12 || t.fiber_g >= 8) reasons.push({ key: 'fiber_good', good: true })
  else if (t.kcal > 150) reasons.push({ key: 'fiber_low', good: false })
  if (ratio > 1.3) reasons.push({ key: 'kcal_high', good: false })
  else if (ratio < 0.5 && meal !== 'snack') reasons.push({ key: 'kcal_low', good: false })
  else reasons.push({ key: 'kcal_ok', good: true })
  if (sugarPct > 0.2) reasons.push({ key: 'sugar_high', good: false })
  if (ultraProcessed) reasons.push({ key: 'processed', good: false })
  if (carbPct >= 0.3 && t.kcal > 300) reasons.push({ key: 'carbs_fuel', good: true })
  const late = meal === 'dinner' || eatenAt.getHours() >= 19
  if (late && (sugarPct > 0.2 || ultraProcessed)) reasons.push({ key: 'late_sugar', good: false })

  return { fatLoss: Math.round(fatLoss), muscleGain: Math.round(muscleGain), reasons }
}

export function scoreBand(score: number): 'great' | 'good' | 'okay' | 'rethink' {
  return score >= 75 ? 'great' : score >= 50 ? 'good' : score >= 30 ? 'okay' : 'rethink'
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/** yyyy-MM-dd in the device's time zone. */
export function localDay(d: Date): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function daysAgo(n: number): Date {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - n)
  return d
}

export function weekStart(d: Date): Date {
  const x = new Date(d)
  x.setHours(0, 0, 0, 0)
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7)) // Monday = 0
  return x
}

// ---------------------------------------------------------------------------
// Streaks and records
// ---------------------------------------------------------------------------

/** Consecutive weeks (Monday-Sunday) with at least one workout. The current week counts once it has one. */
export function weekStreak(sessionStarts: string[], now = new Date()): number {
  const weeks = new Set(sessionStarts.map((s) => localDay(weekStart(new Date(s)))))
  const cursor = weekStart(now)
  if (!weeks.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 7)
  let n = 0
  while (weeks.has(localDay(cursor))) {
    n++
    cursor.setDate(cursor.getDate() - 7)
  }
  return n
}

export interface RecordEvent {
  exerciseId: string
  day: string
  value: number
  previous: number
}

/** Every time an exercise's best estimated max beat all earlier sessions, newest first. */
export function recordEvents(sets: SetLog[]): RecordEvent[] {
  const out: RecordEvent[] = []
  for (const [exerciseId, points] of strengthHistory(sets)) {
    let best = 0
    for (const p of points) {
      if (p.best > best && best > 0) out.push({ exerciseId, day: p.day, value: p.best, previous: best })
      best = Math.max(best, p.best)
    }
  }
  return out.sort((a, b) => b.day.localeCompare(a.day))
}

// ---------------------------------------------------------------------------
// Weekly calorie check-in
// ---------------------------------------------------------------------------

export interface CalorieCheckin {
  due: boolean
  confidence: 'low' | 'medium' | 'high'
  /** Weight change per week over the last 3 weeks (kg), from the smoothed trend. */
  actualKgPerWeek: number | null
  goalKgPerWeek: number
  /** Suggested change to the daily target (kcal). */
  change: number
  verdict: 'on_track' | 'too_slow' | 'too_fast' | 'wrong_way' | 'not_enough_data'
}

/**
 * Once a week, compare the weight trend with the goal pace and suggest a small calorie change
 * (about 100-150 kcal a day). Small, regular nudges work better than big jumps.
 */
export function calorieCheckin(p: Profile, weights: BodyWeight[], now = new Date()): CalorieCheckin {
  const last = p.kcal_checkin_at ? new Date(p.kcal_checkin_at) : p.onboarded_at ? new Date(p.onboarded_at) : now
  // Build With Science adapts its own target: no check-in when the person follows it.
  // A target set by hand or by Build With Science is not nudged by Forza!.
  const due = (p.kcal_source ?? 'forza') === 'forza' && now.getTime() - last.getTime() >= 7 * DAY
  const since = localDay(daysAgo(21))
  const trend = weightTrend(dailyWeights(weights)).filter((x) => x.day >= since)
  const recent = trend.filter((x) => x.day >= localDay(daysAgo(14)))
  const span = trend.length ? (new Date(trend.at(-1)!.day).getTime() - new Date(trend[0].day).getTime()) / DAY : 0
  const confidence = recent.length >= 8 && span >= 14 ? 'high' : recent.length >= 4 && span >= 7 ? 'medium' : 'low'
  const weight = trend.at(-1)?.trend ?? Number(p.start_weight_kg ?? 70)
  // The pace chosen for the goal, in kilos a week (7,700 kcal per kilo).
  const goalKgPerWeek = Math.round(((paceKcal(p, weight) * 7) / KCAL_PER_KG) * 100) / 100
  const slope = slopePerWeek(trend.map((x) => ({ day: x.day, kg: x.trend })))
  if (confidence === 'low' || slope === null) {
    return { due, confidence, actualKgPerWeek: slope, goalKgPerWeek, change: 0, verdict: 'not_enough_data' }
  }
  const tolerance = Math.max(0.1, weight * 0.0015)
  const diff = slope - goalKgPerWeek // positive = heavier than planned
  let verdict: CalorieCheckin['verdict'] = 'on_track'
  let change = 0
  if (Math.abs(diff) > tolerance) {
    const step = Math.abs(diff) > tolerance * 3 ? 150 : 100
    change = diff > 0 ? -step : step
    // By the plan, not the goal: once the target weight is reached the plan is to keep it.
    if (goalKgPerWeek < 0) verdict = slope > 0 ? 'wrong_way' : diff > 0 ? 'too_slow' : 'too_fast'
    else if (goalKgPerWeek > 0) verdict = slope < 0 ? 'wrong_way' : diff < 0 ? 'too_slow' : 'too_fast'
    else verdict = diff > 0 ? 'too_slow' : 'too_fast'
  }
  // Keep the total correction within ±600 kcal of the estimate.
  const current = p.kcal_adjust ?? 0
  change = Math.max(-600, Math.min(600, current + change)) - current
  return { due, confidence, actualKgPerWeek: slope, goalKgPerWeek, change, verdict }
}
