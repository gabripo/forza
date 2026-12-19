// The weight history, for any stretch of time: the weigh-ins and trend inside it, week by week, and what changed.
import { dailyWeights, DAY, localDay, weekStart, weightTrend } from './calc'
import type { BodyWeight } from './types'

export interface TrendPoint {
  day: string
  /** The first weigh-in of the day. */
  kg: number
  /** The smoothed trend after it (worked out over the whole history, so it is right at the start of any window). */
  trend: number
}

/** The whole history as days: first weigh-in of each day and the trend after it. */
export const trendDays = (weights: BodyWeight[]): TrendPoint[] => weightTrend(dailyWeights(weights))

/** Noon of a day, as ms: where a day sits on a time axis. */
export const noon = (day: string) => new Date(`${day}T12:00:00`).getTime()

export interface WeightWeek {
  /** Monday of the week (local day). */
  start: string
  /** Weigh-in days in it. */
  n: number
  avg: number
  min: number
  max: number
  /** The trend at the week's last weigh-in. */
  trend: number
  /** Trend change since the week before that had weigh-ins (null: the first). */
  change: number | null
}

/** Week by week (Monday to Sunday): the weeks with weigh-ins, oldest first. */
export function weightWeeks(days: TrendPoint[]): WeightWeek[] {
  const byWeek = new Map<string, TrendPoint[]>()
  for (const p of days) {
    const w = localDay(weekStart(new Date(`${p.day}T12:00:00`)))
    byWeek.set(w, [...(byWeek.get(w) ?? []), p])
  }
  const round = (n: number) => Math.round(n * 100) / 100
  let prev: number | null = null
  return [...byWeek]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([start, ps]) => {
      const kgs = ps.map((p) => p.kg)
      const trend = ps[ps.length - 1].trend
      const week: WeightWeek = {
        start,
        n: ps.length,
        avg: round(kgs.reduce((a, b) => a + b, 0) / kgs.length),
        min: Math.min(...kgs),
        max: Math.max(...kgs),
        trend,
        change: prev === null ? null : round(trend - prev),
      }
      prev = trend
      return week
    })
}

export interface WindowSummary {
  weighIns: number
  /** Trend at the first and last weigh-in of the window, and the change between them. */
  from: number
  to: number
  change: number
  /** The change a week, over the days between them (null: under a week apart). */
  perWeek: number | null
  min: number
  max: number
}

/** What happened in a window [t0, t1] (ms): null without weigh-ins in it. */
export function windowSummary(days: TrendPoint[], t0: number, t1: number): WindowSummary | null {
  const inside = days.filter((p) => noon(p.day) >= t0 && noon(p.day) <= t1)
  if (!inside.length) return null
  const a = inside[0]
  const b = inside[inside.length - 1]
  const span = (noon(b.day) - noon(a.day)) / DAY
  const change = Math.round((b.trend - a.trend) * 100) / 100
  return {
    weighIns: inside.length,
    from: a.trend,
    to: b.trend,
    change,
    perWeek: span >= 7 ? Math.round(((b.trend - a.trend) / span) * 7 * 100) / 100 : null,
    min: Math.min(...inside.map((p) => p.kg)),
    max: Math.max(...inside.map((p) => p.kg)),
  }
}

/** The ready-made ranges, in days (null: everything). */
export const RANGES = [14, 30, 90, 180, 365, null] as const
export type RangeDays = (typeof RANGES)[number]

/** A window of `days` ending today (or the whole history), ms. */
export function rangeWindow(days: RangeDays, first: number, now = Date.now()): [number, number] {
  const end = new Date(now)
  end.setHours(23, 59, 59, 999)
  if (days === null) return [Math.min(first, end.getTime() - 7 * DAY), end.getTime()]
  return [end.getTime() - days * DAY, end.getTime()]
}

/** Zoom in (factor < 1) or out (> 1) around the middle of a window, never past today nor before `first`. */
export function zoomWindow([t0, t1]: [number, number], factor: number, first: number, last: number): [number, number] {
  const mid = (t0 + t1) / 2
  const half = Math.max(((t1 - t0) * factor) / 2, 3.5 * DAY)
  return clampWindow([mid - half, mid + half], first, last)
}

/** Move a window by a share of its width (negative: back in time). */
export function panWindow([t0, t1]: [number, number], share: number, first: number, last: number): [number, number] {
  const d = (t1 - t0) * share
  return clampWindow([t0 + d, t1 + d], first, last)
}

/** Keep a window within [first − a week, last]: its width stays when it can. */
export function clampWindow([t0, t1]: [number, number], first: number, last: number): [number, number] {
  const lo = first - 7 * DAY
  const w = Math.min(t1 - t0, last - lo)
  if (t1 > last) return [last - w, last]
  if (t0 < lo) return [lo, lo + w]
  return [t0, t1]
}
