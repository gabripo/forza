// The daily targets taken apart, step by step, with the person's own numbers: what the app's explanation and
// Forza! Coach show, so every figure can be traced back to its formula in calc.ts.
import { ACTIVITY_FACTOR, FAT_PCT, KCAL_BAND, KCAL_PER_KG, kcalFloor, LOSS_PCT_PER_WEEK, paceKcal, PROTEIN_BAND, proteinWeight, tuningOf, type Range } from './calc'
import type { Energy } from './energy'
import type { Goal, Pace, Profile } from './types'

export interface TargetsBreakdown {
  source: 'forza' | 'manual' | 'bws'
  rest: { mifflin: number; lean: number | null; fatPct: number | null; used: number }
  moving: { method: Energy['tdee']['method']; factor: number | null; avgSteps: number | null; stepsKcal: number; trainingKcal: number; daily: number; formula: number }
  measured: { value: number | null; share: number; days: number; weighIns: number }
  tdee: number
  goal: { goal: Goal; pace: Pace; kcal: number; lossPctPerWeek: number | null; capped: boolean; kgPerWeek: number }
  checkins: number
  adjustment: number
  floor: { kcal: number; applied: boolean }
  kcal: { middle: number; range: Range; band: number }
  protein: { perKg: number; refKg: number; range: Range; middle: number }
  fat: { pct: number; range: Range; middle: number }
  carbs: { range: Range; middle: number }
  fiber: number
  satfat: number
  /** What the coach fine-tuned (calc.ts TargetTuning). */
  tuned: string[]
}

export function explainTargets(profile: Profile, energy: Energy): TargetsBreakdown {
  const { tdee, targets: t } = energy
  const goal: Goal = profile.goal ?? 'maintain'
  const pace: Pace = profile.goal_pace ?? 'normal'
  const tune = tuningOf(profile)
  const offset = paceKcal(profile, energy.weightKg, tdee.tdee)
  const uncapped = goal === 'fat_loss' ? -Math.round(((LOSS_PCT_PER_WEEK[pace] / 100) * energy.weightKg * KCAL_PER_KG) / 7 / 10) * 10 : offset
  const floor = kcalFloor(profile)
  const source = profile.kcal_source === 'manual' && profile.kcal_target ? 'manual' : profile.kcal_source === 'bws' && profile.bws_targets?.kcal ? 'bws' : 'forza'
  const middle = (r: Range) => Math.round((r[0] + r[1]) / 2)
  return {
    source,
    rest: { mifflin: tdee.bmrMifflin, lean: tdee.bmrLean, fatPct: tdee.fatPct, used: tdee.bmr },
    moving: {
      method: tdee.method === 'blended' ? (energy.avgSteps !== null ? 'steps_and_workouts' : 'activity_level') : tdee.method,
      factor: energy.avgSteps === null ? ACTIVITY_FACTOR[profile.activity_level ?? 'light'] : null,
      avgSteps: energy.avgSteps,
      stepsKcal: tdee.stepsKcal,
      trainingKcal: tdee.trainingKcal,
      daily: Math.round(tdee.bmr * 0.2),
      formula: tdee.formula,
    },
    measured: { value: tdee.adaptive, share: tdee.adaptiveWeight, days: energy.loggedFoodDays, weighIns: energy.weighIns },
    tdee: tdee.tdee,
    goal: {
      goal,
      pace,
      kcal: offset,
      lossPctPerWeek: goal === 'fat_loss' ? LOSS_PCT_PER_WEEK[pace] : null,
      capped: goal === 'fat_loss' && offset !== uncapped,
      kgPerWeek: Math.round(((offset * 7) / KCAL_PER_KG) * 100) / 100,
    },
    checkins: profile.kcal_adjust ?? 0,
    adjustment: profile.kcal_manual ?? 0,
    floor: { kcal: floor, applied: source === 'forza' && tdee.tdee + offset + (profile.kcal_adjust ?? 0) + (profile.kcal_manual ?? 0) < floor },
    kcal: { middle: t.kcal, range: t.ranges.kcal, band: Math.round((t.ranges.kcal[1] - t.ranges.kcal[0]) / 2) },
    protein: { perKg: tune.proteinPerKg, refKg: Math.round(proteinWeight(profile, energy.weightKg) * 10) / 10, range: t.ranges.protein_g, middle: middle(t.ranges.protein_g) },
    fat: { pct: tune.fatPct, range: t.ranges.fat_g, middle: middle(t.ranges.fat_g) },
    carbs: { range: t.ranges.carbs_g, middle: middle(t.ranges.carbs_g) },
    fiber: t.fiber_g,
    satfat: t.satfat_g,
    tuned: tune.tuned,
  }
}

/** The defaults the coach's fine-tuning starts from, for the form's placeholders. */
export const TUNING_DEFAULTS = { protein_band: PROTEIN_BAND, fat_pct: FAT_PCT, kcal_band: KCAL_BAND }
