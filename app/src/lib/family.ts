import { useEffect, useState } from 'react'
import { useApp } from './auth'
import { getFamilyCoach, type FamilyWeekMember } from './data'
import { proteinByDay, proteinStreak } from './protein'
import { targetOn } from './weekBars'

/**
 * Whether this person is the family coach (chosen in Forza! Coach): null while it is not known yet. Everyone sees
 * the family and can log meals for the others; only the family coach changes anyone's meals, and sees the
 * alerts.
 */
export function useIsFamilyCoach(): boolean | null {
  const { session } = useApp()
  const me = session?.user.id
  const [coach, setCoach] = useState<string | null | undefined>(undefined)
  useEffect(() => {
    if (!me) return
    let alive = true
    void getFamilyCoach().then((id) => alive && setCoach(id))
    return () => {
      alive = false
    }
  }, [me])
  return coach === undefined || !me ? null : coach === me
}

/** What a person ate on a day, from their meals: calories and the three macros. */
export function eatenOf(meals: { kcal: number; protein_g: number; carbs_g: number; fat_g: number }[]) {
  return meals.reduce(
    (a, m) => ({ kcal: a.kcal + Number(m.kcal), protein_g: a.protein_g + Number(m.protein_g), carbs_g: a.carbs_g + Number(m.carbs_g), fat_g: a.fat_g + Number(m.fat_g) }),
    { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 },
  )
}

/**
 * Each person's days in a row on the protein target (from the last 7 days): the bottom of the protein range is
 * about 88% of the target kept for the day (the middle of the range).
 */
export function proteinRuns(members: FamilyWeekMember[], now = new Date()): Map<string, number> {
  const out = new Map<string, number>()
  for (const m of members) {
    const byDay = proteinByDay(m.meals)
    const low = (day: string) => {
      const t = targetOn(day, m.targets)
      return t ? t.protein_g * 0.88 : null
    }
    out.set(m.id, proteinStreak(byDay, low, now).days)
  }
  return out
}

/** Down, steady or up: the least-squares slope of the last 6 weeks, in % of body weight a week. */
export function weightDirection(weeks: { week: number; pct: number }[]): 'down' | 'steady' | 'up' | null {
  const pts = weeks.slice(-6)
  if (pts.length < 3) return null
  const mx = pts.reduce((a, p) => a + p.week, 0) / pts.length
  const my = pts.reduce((a, p) => a + p.pct, 0) / pts.length
  let num = 0
  let den = 0
  for (const p of pts) {
    num += (p.week - mx) * (p.pct - my)
    den += (p.week - mx) ** 2
  }
  const slope = den ? num / den : 0
  return slope <= -0.1 ? 'down' : slope >= 0.1 ? 'up' : 'steady'
}

/**
 * What a weight trend may mean, given the goal and the workouts of the last 4 weeks: a falling weight without
 * strength training is partly muscle (Weinheimer et al. 2010), a steady one while training may be muscle taking the
 * place of fat. Null when there is nothing worth adding.
 */
export function weightNote(dir: 'down' | 'steady' | 'up' | null, training: 'none' | 'some' | 'regular' | undefined, goal: string | null): string | null {
  if (!dir || !training) return null
  if (dir === 'down') return `down_${training}`
  if (dir === 'steady' && training === 'regular' && (goal === 'fat_loss' || goal === 'recomp')) return 'steady_regular'
  if (dir === 'up' && training === 'none' && goal !== 'muscle_gain') return 'up_none'
  if (dir === 'up' && training === 'regular' && goal === 'muscle_gain') return 'up_regular'
  return null
}
