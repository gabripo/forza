import { ChevronRight } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { LineChart } from '../components/charts'
import { Card, Loading, PageHeader } from '../components/ui'
import { useApp } from '../lib/auth'
import { getFoodDays, getFoodTotals, getSteps, getWeights, useAsync } from '../lib/data'
import { WINDOW_DAYS } from '../lib/energy'
import { energyTrend, insightKey, type Insight } from '../lib/energyTrend'
import { useI18n } from '../lib/i18n'

const noon = (day: string) => new Date(`${day}T12:00:00`).getTime()
const WEEKS = 12

/**
 * "Energy and weight in detail" (Settings, off by default): the energy the body used and the weight trend, week by
 * week over the last 12 weeks, and what the food log and the scale say together. The same numbers Forza! Coach shows
 * the family coach (lib/energyTrend.ts).
 */
export function EnergyTrend() {
  const { t, num, kg, date } = useI18n()
  const { profile } = useApp()
  const q = useAsync(() => Promise.all([getWeights(WEEKS * 7 + WINDOW_DAYS + 60), getSteps(30), getFoodTotals(WEEKS * 7 + WINDOW_DAYS + 7), getFoodDays(WEEKS * 7 + WINDOW_DAYS + 7).catch(() => [])]), [])
  const trend = useMemo(() => {
    if (!profile || !q.data) return null
    const [weights, steps, food, notes] = q.data
    return energyTrend(profile, weights, steps, [], food, notes, WEEKS)
  }, [profile, q.data])

  if (!profile) return null
  const signedKg = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${kg(Math.abs(n))}`
  const p = (i: Insight) => {
    const out: Record<string, string | number> = {}
    for (const [k, v] of Object.entries(i.params)) out[k] = typeof v !== 'number' ? v : ['kg', 'plan'].includes(k) ? signedKg(v) : num(v)
    return out
  }
  const tone = { good: 'bg-leaf-soft', info: 'bg-sky-soft', warn: 'bg-sun-soft' } as const

  return (
    <div className="grid gap-4">
      <PageHeader title={t('trend.title')} subtitle={t('trend.subtitle')} back="/check" />
      {q.error ? <p className="rounded-2xl bg-danger-soft p-3">{t('trend.failed')}</p> : null}
      {!trend ? (
        <Loading />
      ) : (
        <>
          {/* The measuring window in three numbers. */}
          <Card title={t('trend.window')}>
            <ul className="grid gap-2">
              <li className="flex justify-between gap-3">
                <span>{t('trend.eaten', { days: trend.window.days })}</span>
                <b className="tabular">{trend.window.kcal !== null ? `${num(trend.window.kcal)} kcal` : '—'}</b>
              </li>
              <li className="flex justify-between gap-3">
                <span>{t('trend.weightWeek', { n: trend.window.weighIns })}</span>
                <b className="tabular">{trend.window.kgPerWeek !== null ? `${signedKg(trend.window.kgPerWeek)} kg` : '—'}</b>
              </li>
              <li className="flex justify-between gap-3">
                <span>{t(trend.energy.tdee.method === 'measured' ? 'trend.usedMeasured' : 'trend.usedStart')}</span>
                <b className="tabular">{num(trend.energy.tdee.tdee)} kcal</b>
              </li>
              <li className="flex justify-between gap-3 border-t border-line pt-2">
                <span>{t(`trend.plan.${profile.goal ?? 'maintain'}`)}</span>
                <b className="tabular">{`${signedKg(trend.window.plannedKgPerWeek)} kg`}</b>
              </li>
            </ul>
          </Card>

          {/* What the food log and the scale say together. */}
          <Card title={t('trend.together')}>
            <ul className="grid gap-2">
              {trend.insights.map((i) => (
                <li key={i.key} className={`rounded-2xl p-3 text-sm ${tone[i.tone]}`}>
                  {t(insightKey(i), p(i))}
                </li>
              ))}
            </ul>
          </Card>

          <Card title={t('trend.energyChart')}>
            <LineChart
              series={[
                { id: 'eaten', label: t('trend.seriesEaten'), color: 'var(--series-1)', style: 'both', points: trend.weeks.filter((w) => w.kcal !== null).map((w) => ({ t: noon(w.start), v: w.kcal! })) },
                { id: 'used', label: t('trend.seriesUsed'), color: 'var(--series-2)', style: 'line', points: trend.weeks.map((w) => ({ t: noon(w.start), v: w.tdee })) },
                { id: 'target', label: t('trend.seriesTarget'), color: 'var(--leaf)', style: 'line', points: trend.weeks.map((w) => ({ t: noon(w.start), v: w.target })) },
              ]}
              formatY={(v) => num(v)}
              formatValue={(v) => `${num(v)} kcal`}
              formatX={(x) => date(new Date(x), { day: 'numeric', month: 'short' })}
              emptyText={t('trend.empty')}
            />
          </Card>

          <Card title={t('trend.weightChart')}>
            <LineChart
              series={[{ id: 'trend', label: t('trend.seriesTrend'), color: 'var(--series-1)', style: 'both', points: trend.weeks.filter((w) => w.trendKg !== null).map((w) => ({ t: noon(w.start), v: w.trendKg! })) }]}
              formatY={(v) => num(v, 1)}
              formatValue={(v) => `${kg(v)} kg`}
              formatX={(x) => date(new Date(x), { day: 'numeric', month: 'short' })}
              emptyText={t('trend.empty')}
            />
          </Card>

          {/* Week by week, as a table: every number of the charts. */}
          <Card title={t('trend.byWeek')}>
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full text-sm tabular">
                <thead className="text-left text-xs text-ink-3">
                  <tr>
                    <th className="px-1 py-1">{t('trend.colWeek')}</th>
                    <th className="px-1 py-1 text-right">{t('trend.colEaten')}</th>
                    <th className="px-1 py-1 text-right">{t('trend.colUsed')}</th>
                    <th className="px-1 py-1 text-right">{t('trend.colWeight')}</th>
                  </tr>
                </thead>
                <tbody>
                  {[...trend.weeks].reverse().map((w) => (
                    <tr key={w.start} className="border-t border-line">
                      <td className="px-1 py-1.5">
                        {date(`${w.start}T12:00`, { day: 'numeric', month: 'short' })}
                        <span className="block text-xs text-ink-3">{t('trend.colDays', { n: w.days, w: w.weighIns })}</span>
                      </td>
                      <td className="px-1 py-1.5 text-right">{w.kcal !== null ? num(w.kcal) : '—'}</td>
                      <td className="px-1 py-1.5 text-right">
                        {num(w.tdee)}
                        {w.method === 'measured' ? null : <span className="block text-xs text-ink-3">{t('trend.estimate')}</span>}
                      </td>
                      <td className="px-1 py-1.5 text-right">
                        {w.trendKg !== null ? kg(w.trendKg) : '—'}
                        {w.changeKg !== null ? <span className="block text-xs text-ink-3">{signedKg(w.changeKg)}</span> : null}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <p className="text-sm text-ink-3">{t('trend.note')}</p>
          <Link to="/learn/tdee_weeks" className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2.5 font-semibold">
            <span className="text-xl" aria-hidden>
              📅
            </span>
            <span className="flex-1">{t('food.explain.whyWeeks')}</span>
            <ChevronRight className="size-5 text-ink-3" aria-hidden />
          </Link>
        </>
      )}
    </div>
  )
}
