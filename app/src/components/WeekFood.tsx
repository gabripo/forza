import { Flame } from 'lucide-react'
import { useMemo, useState } from 'react'
import { kcalFloor, weekStart } from '../lib/calc'
import { getMyWeek, getRecentTargets, useAsync } from '../lib/data'
import { useI18n } from '../lib/i18n'
import { dayDate } from '../lib/logDay'
import type { Targets } from '../lib/calc'
import type { FoodLog, Profile } from '../lib/types'
import { paybackPlan, weekView, type DayTarget, type Payback } from '../lib/weekBars'
import { Card, cx } from './ui'
import { WeekBars, WeekNav } from './WeekBars'

/** How many weeks back the bars go. */
export const WEEKS_BACK = 12

const shift = (monday: Date, weeks: number) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + weeks * 7)

export const asTarget = (tg: Pick<Targets, 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g'>, day = ''): DayTarget => ({ day, kcal: tg.kcal, protein_g: tg.protein_g, carbs_g: tg.carbs_g, fat_g: tg.fat_g })

/** The person's own week in bars, on the Food page: this week first, and back week by week. */
export function MyWeekCard({ targets }: { targets: Targets }) {
  const { t } = useI18n()
  const [back, setBack] = useState(0)
  const thisMonday = useMemo(() => weekStart(new Date()), [])
  const monday = shift(thisMonday, -back)
  const { data } = useAsync(() => getMyWeek(monday), [back])
  const week = data ? weekView(monday, data.meals, data.targets, asTarget(targets)) : null
  return (
    <Card title={t(back === 0 ? 'weekBars.thisWeek' : 'weekBars.title')}>
      <div className="grid gap-3">
        <WeekNav monday={monday} onMove={(n) => setBack(Math.min(WEEKS_BACK, Math.max(0, back - n)))} canBack={back < WEEKS_BACK} canForward={back > 0} />
        {week ? <WeekBars week={week} /> : <div className="h-40" />}
      </div>
    </Card>
  )
}

// The tone: a friendly provocation, never an insult, and words that fit anyone (Italian included).
const OPENERS = ['payback.open1', 'payback.open2', 'payback.open3', 'payback.open4'] as const

/** The lighter days after more than two days over the target, if today is one of them. */
export function usePayback(profile: Profile | null, food: FoodLog[], targets: Targets | null): Payback | null {
  const { data: history } = useAsync(() => getRecentTargets(14).catch(() => []), [])
  return useMemo(() => {
    if (!profile || !targets || !history) return null
    return paybackPlan(food, history, asTarget(targets), kcalFloor(profile))
  }, [profile, food, targets, history])
}

/**
 * More than two days over the target: a cheeky line to wake things up, and the way back, three lighter days that
 * spread the calories over. Only on this person's own phone: the family sees the numbers, not this.
 */
export function PaybackCard({ plan }: { plan: Payback }) {
  const { t, num, date } = useI18n()
  const n = plan.streak.length
  // A different opener each day of the payback, a harder one for a longer run.
  const opener = n >= 5 ? 'payback.openLong' : OPENERS[(plan.days.indexOf(plan.today) + n) % OPENERS.length]
  const cut = plan.today.usual - plan.today.kcal
  return (
    <Card tone="sun">
      <p className="flex items-start gap-2 text-lg leading-snug font-extrabold">
        <Flame className="mt-1 size-5 shrink-0 text-danger" aria-hidden /> {t(opener, { n, kcal: num(plan.surplus) })}
      </p>
      <p className="mt-2">{t('payback.facts', { n, kcal: num(plan.surplus) })}</p>
      <p className="mt-2 font-semibold">{t('payback.plan', { kcal: num(plan.today.kcal), usual: num(plan.today.usual), cut: num(cut) })}</p>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {plan.days.map((d) => (
          <li key={d.day} className={cx('rounded-2xl p-2 text-center', d.state === 'today' ? 'bg-card ring-2 ring-brand' : 'bg-card/70')}>
            <span className="block text-xs font-semibold text-ink-2 first-letter:uppercase">{d.state === 'today' ? t('food.today') : date(dayDate(d.day), { weekday: 'short' })}</span>
            <b className="block tabular">{num(d.kcal)}</b>
            <span className={cx('block text-xs', d.state === 'done' ? 'text-leaf' : d.state === 'missed' ? 'text-danger' : 'text-ink-3')}>
              {d.state === 'done' ? t('payback.done') : d.state === 'missed' ? t('payback.missed') : d.state === 'today' ? t('payback.sofar', { kcal: num(d.eaten) }) : t('payback.next')}
            </span>
          </li>
        ))}
      </ul>
      {plan.paidBack < plan.surplus - 100 ? <p className="mt-2 text-xs text-ink-2">{t('payback.capped', { kcal: num(plan.surplus - plan.paidBack) })}</p> : null}
    </Card>
  )
}
