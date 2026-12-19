// The daily targets taken apart, step by step, with the person's own numbers: what the app's explanation and
// Forza! Coach show, so every figure can be traced back to its formula in calc.ts.
import { ACTIVITY_FACTOR, PAL_MAX, PAL_MIN, dailyTargets, estimateTdee, FAT_PCT, KCAL_BAND, KCAL_PER_KG, kcalFloor, losesWeight, lossPctPerWeek, paceKcal, PROTEIN_BAND, proteinWeight, tuningOf, weightPlan, type Range, type WeightPlan } from './calc'
import { MIN_DAYS, MIN_SPAN, MIN_WEIGH_INS, WINDOW_DAYS, type Energy, type Measured } from './energy'
import type { Goal, Pace, Profile } from './types'

export interface TargetsBreakdown {
  source: 'forza' | 'manual' | 'bws'
  /** The weight every step uses, and what one kilogram more or less changes. */
  weight: {
    kg: number
    source: 'scale' | 'start'
    recent: { day: string; kg: number; trend: number }[]
    alpha: number
    /** Per kilogram of trend, worked out by running the same formulas 10 kg heavier: energy used, calorie target
     * (null when it is set by hand or by Build With Science) and protein, in g. */
    perKg: { tdee: number; kcal: number | null; protein: number }
  }
  rest: { mifflin: number; lean: number | null; fatPct: number | null; used: number }
  /** The starting estimate, used until the energy is measured: at rest × the activity level of the profile. */
  start: { factor: number; formula: number }
  /** The rule: energy used = at rest × activity factor. The factor in use, the one measured (null: not yet), where it
   * falls (`low`/`high`: outside `range`, not used) and the range a measurement must fall in. */
  pal: { used: number; measured: number | null; check: 'ok' | 'low' | 'high' | null; range: [number, number] }
  /** The energy measured from the food log and the scale over the last `windowDays`: `value` is what is used (null:
   * not enough data yet, or not plausible), `detail` how it was worked out and how reliable it is, `need` what it
   * takes to be used. */
  measured: { value: number | null; windowDays: number; days: number; weighIns: number; detail: Measured | null; need: { days: number; weighIns: number; spanDays: number } }
  method: Energy['tdee']['method']
  tdee: number
  goal: { goal: Goal; pace: Pace; kcal: number; lossPctPerWeek: number | null; capped: boolean; kgPerWeek: number; plan: WeightPlan }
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
  // Today's numbers, worked out step by step: what the next weekly check-in brings in (the targets in use stay the
  // last check-in's until then).
  const { tdee } = energy
  const t = energy.live ?? energy.targets
  const goal: Goal = profile.goal ?? 'maintain'
  const pace: Pace = profile.goal_pace ?? 'normal'
  const tune = tuningOf(profile)
  const offset = paceKcal(profile, energy.weightKg, tdee.tdee)
  const plan = weightPlan(profile, energy.weightKg)
  const losing = losesWeight(goal) && plan.state !== 'reached'
  const uncapped = losing ? -Math.round(((lossPctPerWeek(goal, pace) / 100) * energy.weightKg * KCAL_PER_KG) / 7 / 10) * 10 : offset
  const floor = kcalFloor(profile)
  const source = profile.kcal_source === 'manual' && profile.kcal_target ? 'manual' : profile.kcal_source === 'bws' && profile.bws_targets?.kcal ? 'bws' : 'forza'
  const middle = (r: Range) => Math.round((r[0] + r[1]) / 2)
  // What one kilogram of trend changes: the same formulas, 10 kg heavier, divided by 10 (rounding stays out).
  const heavier = energy.weightKg + 10
  const tdee10 = estimateTdee({ profile, weightKg: heavier, adaptive: tdee.adaptive, fatPct: tdee.fatPct })
  const t10 = dailyTargets(profile, heavier, tdee10.tdee)
  const t0 = dailyTargets(profile, energy.weightKg, tdee.tdee)
  const perKg = (a: number, b: number) => Math.round(((a - b) / 10) * 10) / 10
  return {
    source,
    weight: {
      kg: Math.round(energy.weightKg * 100) / 100,
      source: energy.weight?.source ?? 'scale',
      recent: energy.weight?.recent ?? [],
      alpha: 0.15,
      perKg: {
        tdee: perKg(tdee10.tdee, tdee.tdee),
        kcal: source === 'forza' ? perKg(t10.kcal, t0.kcal) : null,
        protein: perKg(t10.protein_g, t0.protein_g),
      },
    },
    rest: { mifflin: tdee.bmrMifflin, lean: tdee.bmrLean, fatPct: tdee.fatPct, used: tdee.bmr },
    start: { factor: ACTIVITY_FACTOR[profile.activity_level ?? 'light'], formula: tdee.formula },
    pal: { used: tdee.pal, measured: tdee.measuredPal, check: tdee.check, range: [PAL_MIN, PAL_MAX] },
    method: tdee.method,
    measured: {
      value: tdee.adaptive,
      windowDays: WINDOW_DAYS,
      days: energy.loggedFoodDays,
      weighIns: energy.weighIns,
      detail: energy.measured,
      need: { days: MIN_DAYS, weighIns: MIN_WEIGH_INS, spanDays: MIN_SPAN },
    },
    tdee: tdee.tdee,
    goal: {
      goal,
      pace,
      kcal: offset,
      lossPctPerWeek: losing && lossPctPerWeek(goal, pace) > 0 ? lossPctPerWeek(goal, pace) : null,
      capped: losing && offset !== uncapped,
      plan,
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
