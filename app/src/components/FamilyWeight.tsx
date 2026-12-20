import { useState } from 'react'
import { Card, Loading } from './ui'
import { SOURCES } from '../data/sources'
import { getFamilyWeightTrends, useAsync, type FamilyWeightMember } from '../lib/data'
import { weightDirection, weightNote } from '../lib/family'
import { useI18n } from '../lib/i18n'

export const FAMILY_WEIGHT_WEEKS = 12

/** A colour for each person on the family chart, in the order of the cards. */
const COLORS = ['var(--macro-protein)', 'var(--macro-carbs)', 'var(--macro-fiber)', 'var(--meal-dinner)', 'var(--meal-lunch)', 'var(--macro-fat)']

/** The shape of the trend, with no axis and no numbers; at least ±2% tall, so a steady weight looks flat. */
function Shape({ weeks, total, label }: { weeks: FamilyWeightMember['weeks']; total: number; label: string }) {
  const w = 280
  const h = 64
  const pad = 6
  const ys = weeks.map((p) => p.pct)
  const mid = (Math.max(...ys) + Math.min(...ys)) / 2
  const half = Math.max(2, (Math.max(...ys) - Math.min(...ys)) / 2)
  const x = (week: number) => pad + (week / Math.max(1, total - 1)) * (w - 2 * pad)
  const y = (pct: number) => h / 2 - ((pct - mid) / half) * (h / 2 - pad)
  const points = weeks.map((p) => `${x(p.week).toFixed(1)},${y(p.pct).toFixed(1)}`).join(' ')
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-16 w-full" role="img" aria-label={label}>
      <line x1={pad} x2={w - pad} y1={h / 2} y2={h / 2} stroke="var(--line)" strokeDasharray="4 4" />
      <polyline points={points} fill="none" stroke="var(--brand)" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
      {weeks.map((p) => (
        <circle key={p.week} cx={x(p.week)} cy={y(p.pct)} r="3" fill="var(--brand)" />
      ))}
    </svg>
  )
}

/**
 * Everyone's trend on one chart: the change from each person's first week, in %, so a light and a heavy person
 * compare (and no weight shows). At least ±2% tall.
 */
function FamilyChart({ people, total }: { people: FamilyWeightMember[]; total: number }) {
  const { t, num } = useI18n()
  const shown = people.filter((p) => p.weeks.length >= 2)
  if (shown.length < 2) return null
  const w = 320
  const h = 150
  const left = 34
  const pad = 8
  const all = shown.flatMap((p) => p.weeks.map((x) => x.pct))
  const top = Math.max(2, Math.ceil(Math.max(...all, 0)))
  const bottom = Math.min(-2, Math.floor(Math.min(...all, 0)))
  const x = (week: number) => left + (week / Math.max(1, total - 1)) * (w - left - pad)
  const y = (pct: number) => pad + ((top - pct) / (top - bottom)) * (h - 2 * pad)
  const ticks = [top, 0, bottom]
  const sign = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${num(Math.abs(n))}%`
  return (
    <Card title={t('family.weightAll')}>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full" role="img" aria-label={t('family.weightAllLabel')}>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={left} x2={w - pad} y1={y(v)} y2={y(v)} stroke={v === 0 ? 'var(--axis)' : 'var(--grid)'} strokeDasharray={v === 0 ? undefined : '4 4'} />
            <text x={left - 4} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--axis)">
              {sign(v)}
            </text>
          </g>
        ))}
        {shown.map((p, i) => (
          <polyline
            key={p.id}
            points={p.weeks.map((q) => `${x(q.week).toFixed(1)},${y(q.pct).toFixed(1)}`).join(' ')}
            fill="none"
            stroke={COLORS[i % COLORS.length]}
            strokeWidth="2.5"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        ))}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {shown.map((p, i) => (
          <li key={p.id} className="flex items-center gap-1.5">
            <span className="inline-block h-1 w-4 rounded" style={{ background: COLORS[i % COLORS.length] }} aria-hidden />
            {p.name}
            <span className="text-ink-3">{sign(p.weeks.at(-1)!.pct)}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">{t('family.weightAllNote', { n: total })}</p>
    </Card>
  )
}

/** The kilograms behind a trend: for the family coach only (nobody else receives them). */
function Kilos({ weeks }: { weeks: FamilyWeightMember['weeks'] }) {
  const { t, num, kg } = useI18n()
  const [open, setOpen] = useState(false)
  const withKg = weeks.filter((w) => w.kg != null)
  if (withKg.length < 1) return null
  const first = withKg[0]
  const last = withKg.at(-1)!
  const change = last.kg! - first.kg!
  const span = last.week - first.week
  const signed = (n: number, d = 2) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${num(Math.abs(n), d)}`
  return (
    <div className="mt-2 rounded-2xl bg-card-2 p-3 text-sm">
      <p>
        {t('family.kgNow', { kg: kg(last.kg!) })}
        {span > 0 ? <> · {t('family.kgChange', { kg: signed(change), weeks: span, perWeek: signed(change / span) })}</> : null}
        {' · '}
        {t('family.kgWeighIns', { n: weeks.reduce((a, w) => a + w.n, 0) })}
      </p>
      <button className="mt-1 text-sm font-semibold underline" onClick={() => setOpen(!open)} aria-expanded={open}>
        {open ? t('family.kgHide') : t('family.kgShow')}
      </button>
      {open ? (
        <ul className="mt-1 grid gap-0.5">
          {[...withKg].reverse().map((w) => (
            <li key={w.week} className="flex justify-between tabular-nums">
              <span className="text-ink-3">{t('family.kgWeek', { n: w.week + 1 })}</span>
              <span>
                {kg(w.kg!)} kg <span className="text-ink-3">({t('family.kgWeighIns', { n: w.n })})</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

/**
 * The family's weight trends over the last 12 weeks, as on the food overview: everyone sees the whole family's trend
 * and each person's shape, with a few words on what it may mean, never a weight. The family coach also sees the
 * kilograms (the server sends them to the coach only).
 */
export function FamilyWeight({ me }: { me?: string }) {
  const { t } = useI18n()
  const q = useAsync(() => getFamilyWeightTrends(FAMILY_WEIGHT_WEEKS), [])
  const people = q.data ? [...q.data.filter((p) => p.id === me), ...q.data.filter((p) => p.id !== me)] : []
  const coach = people.some((p) => p.weeks.some((w) => w.kg != null))
  const source = SOURCES.weinheimer2010
  return (
    <>
      <p className="text-ink-2">{t(coach ? 'family.weightIntroCoach' : 'family.weightIntro', { n: FAMILY_WEIGHT_WEEKS })}</p>
      {q.error ? <p className="rounded-2xl bg-danger-soft p-3">{t('family.failed')}</p> : null}
      {!q.data && !q.error ? <Loading /> : null}
      <FamilyChart people={people} total={FAMILY_WEIGHT_WEEKS} />
      {people.map((p) => {
        const dir = weightDirection(p.weeks)
        const goal = p.goal ?? 'maintain'
        const note = weightNote(dir, p.training, p.goal)
        return (
          <Card
            key={p.id}
            title={
              <span>
                {p.name}
                {p.id === me ? <span className="font-normal text-ink-3"> · {t('family.you')}</span> : null}
                {p.goal ? <span className="block text-sm font-normal text-ink-3">{t(`goal.${p.goal}`)}</span> : null}
              </span>
            }
          >
            {dir && p.weeks.length >= 2 ? (
              <>
                <Shape weeks={p.weeks} total={FAMILY_WEIGHT_WEEKS} label={t('family.weightLine', { name: p.name })} />
                <p className="mt-1 font-semibold">{t(`family.wt.${goal}.${dir}`)}</p>
                {note ? <p className={`mt-1 rounded-xl p-2 text-sm ${note === 'down_none' || note === 'up_none' ? 'bg-sun-soft' : 'bg-sky-soft'}`}>{t(`family.wn.${note}`)}</p> : null}
              </>
            ) : (
              <p className="text-ink-3">{t('family.weightNone')}</p>
            )}
            {coach ? <Kilos weeks={p.weeks} /> : null}
          </Card>
        )
      })}
      {source ? (
        <p className="text-xs text-ink-3">
          {t('family.wnWhy')}{' '}
          <a href={source.url} target="_blank" rel="noreferrer" className="underline">
            {source.authors} ({source.year})
          </a>
        </p>
      ) : null}
      <p className="text-center text-xs text-ink-3">{t(coach ? 'family.weightCoach' : 'family.weightEveryone')}</p>
    </>
  )
}
