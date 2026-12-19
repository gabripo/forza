import { Card, Loading } from './ui'
import { getFamilyWeightTrends, useAsync, type FamilyWeightMember } from '../lib/data'
import { weightDirection } from '../lib/family'
import { useI18n } from '../lib/i18n'

export const FAMILY_WEIGHT_WEEKS = 12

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
 * The family's weight trends over the last 12 weeks, as on the food overview: everyone sees everyone's, but only the
 * shape of the line and a few words, never a weight (the server sends no kilograms either).
 */
export function FamilyWeight({ me }: { me?: string }) {
  const { t } = useI18n()
  const q = useAsync(() => getFamilyWeightTrends(FAMILY_WEIGHT_WEEKS), [])
  const people = q.data ? [...q.data.filter((p) => p.id === me), ...q.data.filter((p) => p.id !== me)] : []
  return (
    <>
      <p className="text-ink-2">{t('family.weightIntro', { n: FAMILY_WEIGHT_WEEKS })}</p>
      {q.error ? <p className="rounded-2xl bg-danger-soft p-3">{t('family.failed')}</p> : null}
      {!q.data && !q.error ? <Loading /> : null}
      {people.map((p) => {
        const dir = weightDirection(p.weeks)
        const goal = p.goal ?? 'maintain'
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
              </>
            ) : (
              <p className="text-ink-3">{t('family.weightNone')}</p>
            )}
          </Card>
        )
      })}
      <p className="text-center text-xs text-ink-3">{t('family.weightEveryone')}</p>
    </>
  )
}
