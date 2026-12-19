import { Target } from 'lucide-react'
import { losesWeight, paceKcal, TARGET_MARGIN_KG, tuningOf, weightPlan } from '../lib/calc'
import { useI18n } from '../lib/i18n'
import type { Profile } from '../lib/types'

/**
 * The way to the target weight: how far, how fast, by when, and what that means for calories and protein. The same
 * numbers the targets use (calc.ts weightPlan), from the trend weight, so it moves with every weigh-in.
 */
export function WeightPlanCard({ profile, weightKg }: { profile: Profile; weightKg: number | null }) {
  const { t, num, kg, date } = useI18n()
  const goal = profile.goal ?? 'maintain'
  const weight = weightKg
  if (goal === 'maintain' || weight == null) return null
  const plan = weightPlan(profile, weight)
  const protein = num(tuningOf(profile).proteinPerKg, 1)
  const kcal = paceKcal(profile, weight)
  const goalName = t(`goal.${goal}`)
  let body: string
  if (plan.state === 'none') body = t('plan.none')
  else if (plan.state === 'reached') {
    const past = Math.abs(weight - (plan.target ?? weight)) > TARGET_MARGIN_KG
    body = past ? t('plan.past', { weight: kg(weight), target: kg(plan.target!), goal: goalName }) : t('plan.reached', { target: kg(plan.target!), protein })
  } else if (plan.weeks === null) body = t('plan.atMaintenance', { from: kg(weight), target: kg(plan.target!), protein })
  else
    body = t('plan.onWay', {
      from: kg(weight),
      target: kg(plan.target!),
      kg: num(Math.abs(plan.kgPerWeek), 2),
      weeks: plan.weeks ?? 0,
      date: date(`${plan.by}T12:00:00`, { day: 'numeric', month: 'long', year: 'numeric' }),
      kcal: num(Math.abs(kcal)),
      dir: losesWeight(goal) ? t('plan.below') : t('plan.above'),
      protein,
    })
  return (
    <div className="grid gap-2 rounded-2xl bg-sky-soft p-3 text-sm">
      <p className="flex items-center gap-2 font-semibold">
        <Target className="size-4" aria-hidden />
        {t('plan.title')}
      </p>
      <p>{body}</p>
      {goal === 'recomp' && plan.state !== 'reached' ? <p className="text-ink-2">{t('plan.recompNote')}</p> : null}
      {plan.state === 'on_way' && plan.weeks !== null ? <p className="text-xs text-ink-3">{t('plan.how')}</p> : null}
    </div>
  )
}
