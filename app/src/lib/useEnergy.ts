import { useEffect, useMemo } from 'react'
import { useApp } from './auth'
import { localDay } from './calc'
import { getFood, getFoodDays, getSessions, getSteps, getWeights, saveTargetDay, useAsync } from './data'
import { asksCheckin, basisNow, computeEnergy, WINDOW_DAYS, type Energy } from './energy'

/**
 * Loads what's needed for the daily energy estimate (plus the food of the measuring window, and what the person said about past
 * days: a day not all logged is left out).
 */
export function useEnergy() {
  const { profile } = useApp()
  const q = useAsync(() => Promise.all([getWeights(WINDOW_DAYS + 60), getSteps(30), getSessions(60), getFood(WINDOW_DAYS + 1), getFoodDays(WINDOW_DAYS + 7).catch(() => [])]), [])
  const energy = useMemo(() => {
    if (!q.data || !profile) return null
    const [weights, steps, sessions, food, notes] = q.data
    return computeEnergy(profile, weights, steps, sessions, food, notes)
  }, [q.data, profile])
  useKeepTargets(energy)
  return { energy, food: q.data?.[3] ?? [], weights: q.data?.[0] ?? [], notes: q.data?.[4] ?? [], loading: q.loading, reload: q.reload }
}

const KEPT = 'forza.targetsKept'

/** A check-in basis being saved: once, whichever page asks first. */
let renewing = false

/**
 * Keeps today's targets for their history (once a day, or again when they change during the day), and the basis of
 * the weekly targets: set without asking when there is none yet (the targets stay as they are today), the goal, pace
 * or target weight changed (the old weekly corrections go too), or the last check-in is two weeks old, and every week for Build With Science's targets. Otherwise the weekly check-in asks.
 */
export function useKeepTargets(energy: Energy | null) {
  const { profile, saveProfile } = useApp()
  useEffect(() => {
    if (!energy || !profile || renewing) return
    if (energy.basis && !(energy.checkinDue && !asksCheckin(profile))) return
    renewing = true
    // A new goal, pace or target weight: the weekly corrections made for the old one go too.
    void saveProfile({ target_basis: basisNow(energy), ...(energy.planChanged ? { kcal_adjust: 0 } : {}) })
      .catch(() => {})
      .finally(() => {
        renewing = false
      })
  }, [energy, profile, saveProfile])
  useEffect(() => {
    if (!energy) return
    const tg = energy.targets
    const row = { day: localDay(new Date()), kcal: tg.kcal, protein_g: tg.protein_g, carbs_g: tg.carbs_g, fat_g: tg.fat_g, tdee: energy.tdee.tdee, method: energy.tdee.method, weight_kg: Math.round(energy.weightKg * 100) / 100 }
    const key = JSON.stringify(row)
    try {
      if (localStorage.getItem(KEPT) === key) return
    } catch {
      // kept again: no harm
    }
    void saveTargetDay(row).then(
      () => {
        try {
          localStorage.setItem(KEPT, key)
        } catch {
          // kept again next time
        }
      },
      () => {},
    )
  }, [energy])
}
