import { useMemo, type ReactNode } from 'react'
import { useParams } from 'react-router-dom'
import { Loading, PageHeader } from '../components/ui'
import { alertHistory, type AlertEpisode } from '../lib/alerts'
import { getFamilyAlerts, ALERT_DAYS, useAsync } from '../lib/data'
import { useIsFamilyCoach } from '../lib/family'
import { useApp } from '../lib/auth'
import { useFoodNames } from '../lib/foodNames'
import { useI18n } from '../lib/i18n'
import { dayDate } from '../lib/logDay'

const ICONS: Record<AlertEpisode['kind'], string> = { payback: '🔥', protein_short: '🥚', kcal_short: '🍽️', protein_run: '🏅', repeat_meal: '🔁', processed: '🏭', experiment: '🧪' }
const BORDER = { good: 'border-l-leaf', warn: 'border-l-danger', info: 'border-l-sky' } as const

/**
 * One person's alerts of the last 8 weeks, for the family coach on the phone: the same as Forza! Coach's Alerts tab
 * (lib/alerts.ts replays the app's cards from what they logged).
 */
export function FamilyAlerts() {
  const { id = '' } = useParams()
  const { t } = useI18n()
  const coach = useIsFamilyCoach()
  const q = useAsync(() => (coach ? getFamilyAlerts(id) : Promise.resolve(null)), [id, coach])
  const alerts = useMemo(() => (q.data ? alertHistory(q.data, q.data.meals, q.data.notes, q.data.targets, ALERT_DAYS) : null), [q.data])
  const name = q.data?.name ?? ''
  // The foods named in the alerts, in the language of this app.
  const me = useApp().session?.user.id
  const named = useMemo(() => (alerts ?? []).flatMap((a) => (a.detail.kind === 'repeat_meal' ? [a.detail.title] : a.detail.kind === 'processed' ? a.detail.names : [])), [alerts])
  const food = useFoodNames(named, Boolean(id) && id !== me).name
  return (
    <div className="grid gap-4">
      <PageHeader title={name ? t('alerts.title', { name }) : t('alerts.open')} subtitle={t('alerts.subtitle')} back="/family" />
      {!coach ? (
        <p className="text-ink-2">{t('alerts.onlyCoach')}</p>
      ) : q.loading && !q.data ? (
        <Loading />
      ) : q.error || !q.data || !alerts ? (
        <p className="rounded-2xl bg-danger-soft p-3">{t('family.failed')}</p>
      ) : (
        <>
          <Summary alerts={alerts} />
          <p className="text-sm text-ink-2">
            {t('alerts.intro')}
            {q.data.nudges_off ? <b className="mt-1 block">{t('alerts.nudgesOff')}</b> : null}
          </p>
          {alerts.length ? (
            <ul className="grid gap-3">
              {alerts.map((a) => (
                <AlertItem key={`${a.key}|${a.from}`} a={a} food={food} />
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">{t('alerts.none')}</p>
          )}
        </>
      )}
    </div>
  )
}

function Summary({ alerts }: { alerts: AlertEpisode[] }) {
  const { t, num } = useI18n()
  const of = (k: AlertEpisode['kind']) => alerts.filter((a) => a.kind === k)
  const plan = of('payback').flatMap((a) => (a.detail.kind === 'payback' ? a.detail.plan : []))
  const kept = plan.filter((p) => p.state === 'done').length
  const due = plan.filter((p) => p.state === 'done' || p.state === 'missed').length
  const short = of('protein_short').reduce((s, a) => s + a.days, 0)
  const best = Math.max(0, ...of('protein_run').map((a) => (a.detail.kind === 'protein_run' ? a.detail.best : 0)))
  const tiles: [string, string, string | null][] = [
    [t('alerts.tileOver'), of('payback').length ? t('alerts.times', { n: of('payback').length }) : t('alerts.noneShort'), due ? t('alerts.tileOverHint', { kept, of: due }) : null],
    [t('alerts.tileShort'), short ? (short === 1 ? t('alerts.day1') : t('alerts.days', { n: num(short) })) : t('alerts.never'), null],
    [t('alerts.tileRun'), best ? t('alerts.days', { n: best }) : '—', null],
    [t('alerts.tileRepeat'), of('repeat_meal').length ? t('alerts.times', { n: of('repeat_meal').length }) : t('alerts.noneShort'), null],
  ]
  return (
    <div className="grid grid-cols-2 gap-2">
      {tiles.map(([label, value, hint]) => (
        <div key={label} className="rounded-2xl bg-card-2 p-3">
          <p className="text-sm text-ink-2">{label}</p>
          <p className="text-lg font-extrabold">{value}</p>
          {hint ? <p className="text-xs text-ink-3">{hint}</p> : null}
        </div>
      ))}
    </div>
  )
}

function AlertItem({ a, food }: { a: AlertEpisode; food: (name: string) => string }) {
  const { t, num, date } = useI18n()
  const short = (day: string) => date(dayDate(day), { day: 'numeric', month: 'short' })
  const range = a.from === a.to ? short(a.from) : `${short(a.from)} – ${short(a.to)}`
  const x = a.detail
  let title: string
  let body: ReactNode
  let tone: keyof typeof BORDER = 'info'
  if (x.kind === 'payback') {
    const done = x.plan.filter((p) => p.state === 'done').length
    const past = x.plan.filter((p) => p.state === 'done' || p.state === 'missed').length
    tone = !past ? 'info' : done === past ? 'good' : done ? 'info' : 'warn'
    title = t('alerts.overTitle', { n: x.streak.length, kcal: num(x.surplus) })
    body = (
      <>
        {t('alerts.overPlan', { kcal: num(x.paidBack) })}
        <ul className="my-1 grid gap-0.5">
          {x.plan.map((p) => (
            <li key={p.day} className="tabular">
              {t('alerts.planDay', { date: short(p.day), kcal: num(p.kcal), usual: num(p.usual) })} →{' '}
              {p.state === 'next' ? t('alerts.toCome') : p.state === 'missed' && !p.eaten ? t('alerts.nothing') : t(p.state === 'today' ? 'alerts.ateSoFar' : 'alerts.ate', { kcal: num(p.eaten) })} {p.state === 'done' ? '✓' : p.state === 'missed' ? '✗' : ''}
            </li>
          ))}
        </ul>
        {past ? <b>{t('alerts.kept', { kept: done, of: past })}</b> : null}
      </>
    )
  } else if (x.kind === 'protein_short' || x.kind === 'kcal_short') {
    tone = 'warn'
    const unit = x.kind === 'protein_short' ? 'g' : 'kcal'
    title = t(x.kind === 'protein_short' ? 'alerts.proteinShort' : 'alerts.kcalShort')
    body = t('alerts.shortText', { eaten: num(x.eaten), target: num(x.target), unit, n: x.worstShort })
  } else if (x.kind === 'protein_run') {
    tone = 'good'
    title = t('alerts.run', { n: x.best })
    body = t('alerts.runText')
  } else if (x.kind === 'repeat_meal') {
    title = t('alerts.repeat', { title: food(x.title), meal: t(`meal.${x.meal}`).toLowerCase(), n: x.times })
    body = x.processed && x.protein >= x.aim * 0.8 ? t('alerts.repeatProcessed') : t('alerts.repeatProtein', { g: num(x.protein), aim: num(x.aim) })
  } else if (x.kind === 'processed') {
    title = t('alerts.processed', { meals: x.meals, days: x.days })
    body = t('alerts.processedText', { names: x.names.map(food).join(', ') })
  } else if (x.kind === 'experiment') {
    const done = x.done ?? 0
    tone = a.ongoing ? 'info' : done >= 5 ? 'good' : 'warn'
    title = t('alerts.experiment', { action: t(`experiment.action.${x.action}`) })
    body = a.ongoing ? t('alerts.experimentNow', { n: a.days, done, checked: x.checked }) : t('alerts.experimentDone', { done })
  } else {
    title = ''
    body = null
  }
  return (
    <li className={`grid grid-cols-[2rem_1fr] gap-2 rounded-2xl border-l-4 bg-card p-3 ${BORDER[tone]}`}>
      <span className="text-2xl leading-tight" aria-hidden>
        {ICONS[a.kind]}
      </span>
      <div>
        <p className="text-xs text-ink-3">
          {range} · {a.days === 1 ? t('alerts.day1') : t('alerts.days', { n: a.days })}
          {a.ongoing ? <span className="ml-1 rounded-full bg-sky-soft px-2 py-0.5 font-semibold text-sky">{t('alerts.showingNow')}</span> : null}
        </p>
        <p className="font-bold">{title}</p>
        <div className="text-sm text-ink-2">{body}</div>
      </div>
    </li>
  )
}

