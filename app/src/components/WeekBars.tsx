import { ChevronLeft, ChevronRight } from 'lucide-react'
import { dayDate } from '../lib/logDay'
import { useI18n } from '../lib/i18n'
import type { WeekView } from '../lib/weekBars'
import { cx } from './ui'

const COLOR = { plain: 'var(--ink-3)', on: 'var(--leaf)', over: 'var(--danger)', today: 'var(--sky)', empty: 'var(--card-2)', future: 'transparent' } as const

/**
 * A week of food in bars, made to be read at a glance: one bar a day (green on target, red over it, blue today,
 * nothing on a day not logged), the target as a line across each day, then protein, carbs and fat on average
 * against their targets. No axes, no lines to follow: the numbers are written on the bars.
 */
export function WeekBars({ week, compact = false }: { week: WeekView; compact?: boolean }) {
  const { t, num, date } = useI18n()
  const top = Math.max(1, ...week.days.map((d) => Math.max(d.kcal, d.target?.kcal ?? 0))) * 1.08
  const h = compact ? 96 : 132
  return (
    <div className="grid gap-4">
      <div>
        <ul className="grid grid-cols-7 gap-1" aria-label={t('weekBars.days')}>
          {week.days.map((d) => {
            const bar = d.kcal > 0 ? Math.max(4, (d.kcal / top) * h) : 0
            const line = d.target ? (d.target.kcal / top) * h : null
            const label = d.status === 'future' ? t('weekBars.future') : d.kcal > 0 ? t('weekBars.dayLabel', { kcal: num(d.kcal), target: d.target ? num(d.target.kcal) : '–' }) : t('weekBars.nothing')
            return (
              <li key={d.day} className="grid justify-items-center gap-1" aria-label={`${date(dayDate(d.day), { weekday: 'long', day: 'numeric' })}: ${label}`}>
                <span className={cx('text-[11px] leading-none tabular', d.status === 'over' ? 'font-bold text-danger' : 'text-ink-2')}>{d.kcal > 0 ? num(d.kcal) : ' '}</span>
                <div className="relative w-full max-w-10" style={{ height: h }}>
                  {/* Nothing logged: a grey stub, so the day is not taken for zero calories. */}
                  {d.kcal > 0 ? (
                    <div className="absolute inset-x-0 bottom-0 rounded-t-lg" style={{ height: bar, background: COLOR[d.status] }} />
                  ) : d.status !== 'future' ? (
                    <div className="absolute inset-x-0 bottom-0 h-1.5 rounded-full bg-card-2" />
                  ) : null}
                  {line !== null ? <div className="absolute -inset-x-0.5 border-t-2 border-dashed border-ink/60" style={{ bottom: line }} /> : null}
                </div>
                <span className={cx('text-xs font-semibold first-letter:uppercase', d.status === 'today' ? 'text-brand-ink' : 'text-ink-2')}>{date(dayDate(d.day), { weekday: 'narrow' })}</span>
              </li>
            )
          })}
        </ul>
        <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-ink-2">
          <Legend color={COLOR.on} text={t('weekBars.legendOn')} />
          <Legend color={COLOR.over} text={t('weekBars.legendOver')} />
          <Legend color={COLOR.today} text={t('weekBars.legendToday')} />
          <span className="inline-flex items-center gap-1">
            <span className="inline-block w-4 border-t-2 border-dashed border-ink/60" aria-hidden /> {t('weekBars.legendTarget')}
          </span>
        </p>
      </div>
      {week.avg ? (
        <p className="text-sm">
          {week.avgTarget ? <b>{t('weekBars.summary', { on: week.onTarget, over: week.over, logged: week.logged })}</b> : null}
          <span className="block text-ink-2">
            {t('weekBars.average', { kcal: num(week.avg.kcal) })}
            {week.avgTarget ? ` ${t('weekBars.averageTarget', { kcal: num(week.avgTarget.kcal) })}` : ''}
          </span>
        </p>
      ) : (
        <p className="text-sm text-ink-2">{t('weekBars.empty')}</p>
      )}
      {week.avg && week.avgTarget ? (
        <div className="grid gap-2">
          <p className="text-sm font-semibold">{t('weekBars.macros')}</p>
          {(
            [
              ['protein_g', 'macro.protein', 'var(--macro-protein)'],
              ['carbs_g', 'macro.carbs', 'var(--macro-carbs)'],
              ['fat_g', 'macro.fat', 'var(--macro-fat)'],
            ] as const
          ).map(([k, label, color]) => (
            <MacroRow key={k} label={t(label)} value={week.avg![k]} target={week.avgTarget![k]} color={color} goal={k === 'protein_g'} />
          ))}
        </div>
      ) : null}
    </div>
  )
}

function Legend({ color, text }: { color: string; text: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-block size-3 rounded-sm" style={{ background: color }} aria-hidden /> {text}
    </span>
  )
}

/** A macro on average against its target, as one horizontal bar: past the target is marked (protein: good). */
function MacroRow({ label, value, target, color, goal }: { label: string; value: number; target: number; color: string; goal: boolean }) {
  const { num } = useI18n()
  const pct = target > 0 ? value / target : 0
  const past = pct > 1.1 && !goal
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="tabular text-ink-2">
          <b className={past ? 'text-danger' : 'text-ink'}>{num(value)}</b> / {num(target)} g
        </span>
      </div>
      <div className="relative mt-1 h-3 overflow-hidden rounded-full bg-card-2" aria-hidden>
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct * 100)}%`, background: past ? 'var(--danger)' : color }} />
      </div>
    </div>
  )
}

/** "Week of 1–7 Dec", with arrows to the week before and after (not past this one). */
export function WeekNav({ monday, onMove, canBack, canForward }: { monday: Date; onMove: (weeks: number) => void; canBack: boolean; canForward: boolean }) {
  const { t, date } = useI18n()
  const sunday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)
  return (
    <div className="flex items-center justify-between gap-2">
      <button onClick={() => onMove(-1)} disabled={!canBack} className="grid size-10 place-items-center rounded-full active:bg-card-2 disabled:opacity-30" aria-label={t('weekBars.prev')}>
        <ChevronLeft className="size-5" />
      </button>
      <p className="text-sm font-semibold">
        {t('weekBars.week', { from: date(monday, { day: 'numeric', month: 'short' }), to: date(sunday, { day: 'numeric', month: 'short' }) })}
      </p>
      <button onClick={() => onMove(1)} disabled={!canForward} className="grid size-10 place-items-center rounded-full active:bg-card-2 disabled:opacity-30" aria-label={t('weekBars.next')}>
        <ChevronRight className="size-5" />
      </button>
    </div>
  )
}
