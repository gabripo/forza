// Workouts from Apple Health (iPhone Shortcut), one "start, end, type[, source]" line each, e.g.
//   2026-12-12T18:05:00+0100, 2026-12-12T19:02:00+0100, Traditional Strength Training, BWS+
// Strength training becomes a Forza! workout (date and duration: Apple Health passes no sets), so it counts
// in the workouts of the week and in the energy the body uses. Everything else (walks, runs, rides…) stays
// an activity on the weekly schedule.

export type Workout = { started_at: string; finished_at: string; name: string; from_bws: boolean }
export type Activity = { started_at: string; ended_at: string; kind: string; title: string | null }

// English and Italian names of Apple Health's strength workouts ("Traditional Strength Training",
// "Allenamento per la forza tradizionale", "Functional Strength Training"…), and German ones.
const STRENGTH = /strength|forza|kraft|pesi|weight ?training|core training/i
const BWS = /\bbws\b|built with science|build with science/i

/** The minutes between two dates, or null when either is unreadable or the length is implausible. */
function span(start: string, end: string): { a: Date; b: Date } | null {
  const a = new Date(start)
  const b = new Date(end)
  const minutes = (b.getTime() - a.getTime()) / 60_000
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || minutes < 3 || minutes > 24 * 60) return null
  return { a, b }
}

/**
 * Splits the Shortcut's workout lines into strength workouts and other activities. `kindOf` maps a type to an
 * activity kind; `locale` names strength workouts that did not come from Build With Science.
 */
export function appleWorkouts(text: string, kindOf: (type: string) => string, locale = 'it'): { workouts: Workout[]; activities: Activity[] } {
  const workouts: Workout[] = []
  const activities: Activity[] = []
  for (const line of text.split(/\n+/)) {
    const [start, end, type = '', source = ''] = line.split(/[,;|\t]/).map((x) => x.trim())
    if (!start || !end) continue
    const t = span(start, end)
    if (!t) continue
    const fromBws = BWS.test(source)
    if (STRENGTH.test(type)) {
      const name = fromBws ? 'Build With Science' : locale === 'it' ? 'Allenamento di forza' : 'Strength training'
      workouts.push({ started_at: t.a.toISOString(), finished_at: t.b.toISOString(), name, from_bws: fromBws })
    } else {
      activities.push({ started_at: t.a.toISOString(), ended_at: t.b.toISOString(), kind: kindOf(type), title: null })
    }
  }
  // The same workout can be in Health twice (phone and watch): one per start time, the longest.
  const byStart = new Map<string, Workout>()
  for (const w of workouts) {
    const prev = byStart.get(w.started_at)
    if (!prev || w.finished_at > prev.finished_at) byStart.set(w.started_at, w)
  }
  return { workouts: [...byStart.values()], activities }
}

/** Workouts that are not already in Forza! from another source (logged in the app, Coach, an import) at about the same time. */
export function newWorkouts(workouts: Workout[], others: { started_at: string }[], hours = 3): Workout[] {
  const near = (w: Workout) => others.some((o) => Math.abs(new Date(o.started_at).getTime() - new Date(w.started_at).getTime()) < hours * 3_600_000)
  return workouts.filter((w) => !near(w))
}
