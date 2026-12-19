import { ChevronLeft, ChevronRight, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react'
import { useMemo, useState } from 'react'
import { DAY } from '../lib/calc'
import { useI18n } from '../lib/i18n'
import type { BodyWeight } from '../lib/types'
import { clampWindow, noon, panWindow, RANGES, rangeWindow, trendDays, weightWeeks, windowSummary, zoomWindow, type RangeDays } from '../lib/weightHistory'
import { LineChart } from './charts'
import { Segmented } from './ui'

type View = 'days' | 'weeks'

/**
 * The weight history over any stretch of time: a ready-made range (2 weeks to everything), moved back and forth
 * and zoomed in or out, or a stretch dragged across on the chart; by day (weigh-ins and trend) or by week (the
 * week's average and the trend at its end, with a table). In weeks, tapping a week opens its days.
 */
export function WeightHistory({ weights, target, onWindow }: { weights: BodyWeight[]; target?: number | null; onWindow?: (w: [number, number]) => void }) {
  const { t, num, kg, date } = useI18n()
  const days = useMemo(() => trendDays(weights), [weights])
  const weeks = useMemo(() => weightWeeks(days), [days])
  // When the page opened: the window never goes past the end of today.
  const [now] = useState(() => Date.now())
  const first = days.length ? noon(days[0].day) : now
  const last = rangeWindow(14, first, now)[1]
  const [range, setRange] = useState<RangeDays | 'custom'>(90)
  const [view, setView] = useState<View>('days')
  const [win, setWin] = useState<[number, number]>(() => rangeWindow(90, first, now))

  const show = (w: [number, number], r: RangeDays | 'custom' = 'custom') => {
    setWin(w)
    setRange(r)
    onWindow?.(w)
  }
  const pickRange = (r: RangeDays) => show(rangeWindow(r, first, now), r)
  const zoom = (f: number) => show(zoomWindow(win, f, first, last))
  const pan = (share: number) => show(panWindow(win, share, first, last))
  const atStart = win[0] <= first - 7 * DAY + 1
  const atEnd = win[1] >= last - 1

  const summary = windowSummary(days, win[0], win[1])
  const signed = (n: number, d = 2) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${num(Math.abs(n), d)}`
  const fmtDay = (ms: number) => date(new Date(ms), { day: 'numeric', month: 'short' })
  const long = (ms: number) => date(new Date(ms), { day: 'numeric', month: 'short', year: 'numeric' })
  // The middle of a week (Thursday noon): where a week sits on the time axis.
  const mid = (start: string) => noon(start) + 3 * DAY
  const shownWeeks = weeks.filter((w) => mid(w.start) >= win[0] && mid(w.start) <= win[1])
  const goal = target ? { v: target, label: t('weight.target', { kg: kg(target) }) } : undefined

  const series =
    view === 'days'
      ? [
          { id: 'raw', label: t('weight.weighIns'), color: 'var(--series-muted)', style: 'dots' as const, points: days.map((p) => ({ t: noon(p.day), v: p.kg })) },
          { id: 'trend', label: t('weight.trend'), color: 'var(--series-1)', style: 'line' as const, points: days.map((p) => ({ t: noon(p.day), v: p.trend })) },
        ]
      : [
          { id: 'avg', label: t('weights.history.weekAvg'), color: 'var(--series-muted)', style: 'both' as const, points: weeks.map((w) => ({ t: mid(w.start), v: w.avg })) },
          { id: 'trend', label: t('weights.history.weekTrend'), color: 'var(--series-1)', style: 'line' as const, points: weeks.map((w) => ({ t: mid(w.start), v: w.trend })) },
        ]

  // A week tapped in the weeks view: its seven days.
  const openWeek = (tm: number) => {
    const w = weeks.find((x) => mid(x.start) === tm)
    if (!w) return
    setView('days')
    show(clampWindow([noon(w.start) - 12 * 3_600_000, noon(w.start) + 6 * DAY + 11 * 3_600_000], first, last))
  }

  const iconBtn = 'grid size-11 place-items-center rounded-xl bg-card-2 text-ink disabled:opacity-40'
  return (
    <div className="grid gap-3">
      <Segmented<number | 'all' | 'custom'>
        value={range === null ? 'all' : range}
        onChange={(r) => (r === 'custom' ? undefined : pickRange(r === 'all' ? null : (r as RangeDays)))}
        options={RANGES.map((r) => ({ value: r ?? 'all', label: t(`weights.history.range.${r ?? 'all'}`) }))}
      />
      <Segmented<View> value={view} onChange={setView} options={[{ value: 'days', label: t('weights.history.days') }, { value: 'weeks', label: t('weights.history.weeks') }]} />
      <div className="flex items-center gap-2">
        <button type="button" className={iconBtn} onClick={() => pan(-0.5)} disabled={atStart} aria-label={t('weights.history.back')}>
          <ChevronLeft className="size-5" aria-hidden />
        </button>
        <p className="flex-1 text-center text-sm font-semibold tabular">
          {long(win[0])} – {long(Math.min(win[1], now))}
        </p>
        <button type="button" className={iconBtn} onClick={() => pan(0.5)} disabled={atEnd} aria-label={t('weights.history.forward')}>
          <ChevronRight className="size-5" aria-hidden />
        </button>
      </div>
      <LineChart
        height={240}
        domain={win}
        emptyText={days.length ? t('weights.history.none') : t('weight.empty')}
        formatY={(v) => num(v, 1)}
        formatValue={(v) => `${kg(v)} kg`}
        formatX={(ms) => (view === 'weeks' ? t('weights.history.weekOf', { date: fmtDay(ms - 3 * DAY) }) : fmtDay(ms))}
        goal={goal}
        series={series}
        onRange={(a, b) => show(clampWindow([a, b], first, last))}
        onPick={view === 'weeks' ? openWeek : undefined}
      />
      <div className="flex items-center gap-2">
        <button type="button" className={iconBtn} onClick={() => zoom(0.5)} disabled={win[1] - win[0] <= 7 * DAY + 1} aria-label={t('weights.history.zoomIn')}>
          <ZoomIn className="size-5" aria-hidden />
        </button>
        <button type="button" className={iconBtn} onClick={() => zoom(2)} disabled={atStart && atEnd} aria-label={t('weights.history.zoomOut')}>
          <ZoomOut className="size-5" aria-hidden />
        </button>
        <p className="flex-1 text-xs text-ink-3">{t(view === 'weeks' ? 'weights.history.hintWeeks' : 'weights.history.hint')}</p>
        {range === 'custom' ? (
          <button type="button" className={iconBtn} onClick={() => pickRange(90)} aria-label={t('weights.history.reset')}>
            <RotateCcw className="size-5" aria-hidden />
          </button>
        ) : null}
      </div>
      {summary ? (
        <dl className="grid grid-cols-2 gap-2 text-sm">
          <div className="rounded-2xl bg-card-2 p-3">
            <dt className="text-ink-3">{t('weights.history.change')}</dt>
            <dd className="font-semibold tabular">{signed(summary.change)} kg</dd>
            <dd className="text-xs text-ink-3 tabular">
              {kg(summary.from)} → {kg(summary.to)} kg
            </dd>
          </div>
          <div className="rounded-2xl bg-card-2 p-3">
            <dt className="text-ink-3">{t('weights.history.perWeek')}</dt>
            <dd className="font-semibold tabular">{summary.perWeek === null ? '—' : `${signed(summary.perWeek)} kg`}</dd>
          </div>
          <div className="rounded-2xl bg-card-2 p-3">
            <dt className="text-ink-3">{t('weights.history.weighIns')}</dt>
            <dd className="font-semibold tabular">{summary.weighIns}</dd>
          </div>
          <div className="rounded-2xl bg-card-2 p-3">
            <dt className="text-ink-3">{t('weights.history.lowHigh')}</dt>
            <dd className="font-semibold tabular">
              {kg(summary.min)}–{kg(summary.max)} kg
            </dd>
          </div>
        </dl>
      ) : null}
      {view === 'weeks' && shownWeeks.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm tabular">
            <thead className="text-left text-ink-3">
              <tr>
                <th className="py-1 font-semibold">{t('weights.history.week')}</th>
                <th className="py-1 text-right font-semibold">{t('weights.history.n')}</th>
                <th className="py-1 text-right font-semibold">{t('weights.history.avg')}</th>
                <th className="py-1 text-right font-semibold">{t('weight.trend')}</th>
                <th className="py-1 text-right font-semibold">{t('weights.history.weekChange')}</th>
              </tr>
            </thead>
            <tbody>
              {[...shownWeeks].reverse().map((w) => (
                <tr key={w.start} className="border-t border-line">
                  <td className="py-1.5">
                    <button type="button" className="font-semibold underline" onClick={() => openWeek(mid(w.start))}>
                      {fmtDay(noon(w.start))}
                    </button>
                    <span className="block text-xs text-ink-3">
                      {kg(w.min)}–{kg(w.max)}
                    </span>
                  </td>
                  <td className="py-1.5 text-right">{w.n}</td>
                  <td className="py-1.5 text-right">{kg(w.avg)}</td>
                  <td className="py-1.5 text-right">{kg(w.trend)}</td>
                  <td className="py-1.5 text-right">{w.change === null ? '' : signed(w.change)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  )
}
