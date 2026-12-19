import { Beaker, Check, Plus, Sparkles, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/auth'
import { localDay, losesWeight, scorePlate, sumItems, type Targets } from '../lib/calc'
import { catchUp } from '../lib/catchUp'
import { changeFood } from '../lib/data'
import { checkDay, endExperiment, experimentResult, experimentState, seenDone, snoozeOffer, startExperiment, EXPERIMENT_DAYS } from '../lib/experiment'
import { useI18n } from '../lib/i18n'
import { gapAsFood, proteinByDay, proteinStreak, proteinWeek, repeatedMeals, upgradeFor } from '../lib/protein'
import type { FoodDay, FoodDriver, FoodLog } from '../lib/types'
import { Button, cx } from './ui'

// The tone, as chosen for the family: a cheeky push, never an insult, in words that fit anyone.
const DRIVERS: FoodDriver[] = ['weight', 'energy', 'health', 'strength']

const dismissed = (key: string) => {
  try {
    return localStorage.getItem(key) === localDay(new Date())
  } catch {
    return false
  }
}
const dismiss = (key: string) => {
  try {
    localStorage.setItem(key, localDay(new Date()))
  } catch {
    // Shown again next time: no harm.
  }
}

/** Whether the nudges are on for this person (they can be turned off in Settings). */
export function useNudges() {
  const { profile } = useApp()
  return Boolean(profile && !profile.nudges_off)
}

/** Once: what the person cares about most, so the reasons given speak to it. */
function DriverQuestion() {
  const { t } = useI18n()
  const { saveProfile } = useApp()
  return (
    <div className="mt-3 rounded-2xl bg-card p-3">
      <p className="font-semibold">{t('nudge.driverAsk')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {DRIVERS.map((d) => (
          <Button key={d} size="sm" variant="secondary" onClick={() => void saveProfile({ food_driver: d }).catch(() => {})}>
            {t(`nudge.driver.${d}`)}
          </Button>
        ))}
      </div>
    </div>
  )
}

/** The reason protein matters, said for what the person cares about. */
function Why() {
  const { t } = useI18n()
  const { profile } = useApp()
  if (!profile?.food_driver) return <DriverQuestion />
  return <p className="mt-2 text-sm text-ink-2">{t(`nudge.why.${profile.food_driver}`)}</p>
}

/**
 * Today's protein, said as food: what is still missing is one pot of yogurt and a can of tuna, not "32 g". It fills
 * up visibly (the closer the goal, the harder people push), counts the days in a row on target (a run is not
 * given up lightly), and says why it matters, for what the person cares about. Not while the catch-up card already
 * asks for protein.
 */
/** "1 pot of Greek yogurt"; "1 egg" when the portion already names the food. */
function useAmountOf() {
  const { t } = useI18n()
  return (amount: string, name: string) => {
    const first = name.toLowerCase().split(/[\s(]/)[0]
    return amount.toLowerCase().includes(first) ? amount : t('nudge.amountOf', { amount, name: name.toLowerCase() })
  }
}

export function ProteinTodayCard({ food, notes, targets }: { food: FoodLog[]; notes: FoodDay[]; targets: Targets }) {
  const { t, num, locale } = useI18n()
  const amountOf = useAmountOf()
  const { profile } = useApp()
  const navigate = useNavigate()
  const on = useNudges()
  const [hidden, setHidden] = useState(() => dismissed('forza.proteinToday'))
  const view = useMemo(() => {
    const byDay = proteinByDay(food)
    const today = localDay(new Date())
    const eaten = Math.round(byDay.get(today) ?? 0)
    const low = targets.ranges.protein_g[0]
    const streak = proteinStreak(byDay, () => low)
    const asked = catchUp(food, notes, targets, profile?.goal ?? 'maintain').protein
    return { eaten, low, streak, asked, loggedToday: food.some((f) => localDay(new Date(f.eaten_at)) === today) }
  }, [food, notes, targets, profile?.goal])
  if (!on || hidden || !view.loggedToday || view.asked) return null
  const gap = Math.max(0, view.low - view.eaten)
  const pct = Math.min(100, (view.eaten / view.low) * 100)
  if (gap <= 0) {
    // Reached: the run, and what is at stake tomorrow.
    return (
      <section className="rounded-3xl bg-leaf-soft p-4">
        <p className="flex items-center gap-2 text-lg font-extrabold">
          <Check className="size-5 text-leaf" aria-hidden /> {t('nudge.proteinDone', { g: num(view.eaten) })}
        </p>
        <p className="mt-1">{view.streak.days >= 2 ? t('nudge.streakKeep', { n: view.streak.days, next: view.streak.days + 1 }) : t('nudge.streakStart')}</p>
      </section>
    )
  }
  const foods = gapAsFood(gap, locale, losesWeight(profile?.goal))
  const close = pct >= 75
  // A different push each day.
  const line = close ? 'nudge.almost' : (['nudge.push1', 'nudge.push2', 'nudge.push3'] as const)[new Date().getDate() % 3]
  return (
    <section className="rounded-3xl bg-sun-soft p-4">
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-lg leading-snug font-extrabold">{t('nudge.gap', { g: num(gap), foods: foods.map((f) => amountOf(f.amount, f.name)).join(' + ') })}</p>
        <button
          onClick={() => {
            dismiss('forza.proteinToday')
            setHidden(true)
          }}
          className="grid size-9 shrink-0 place-items-center rounded-full active:bg-card"
          aria-label={t('nudge.hideToday')}
        >
          <X className="size-5" />
        </button>
      </div>
      <p className="mt-1 font-semibold">{t(line, { g: num(gap) })}</p>
      <div className="mt-3">
        <div className="flex justify-between text-sm">
          <span>{t('macro.protein')}</span>
          <span className="tabular">
            <b>{num(view.eaten)}</b> / {num(view.low)} g
          </span>
        </div>
        <div className="mt-1 h-3 overflow-hidden rounded-full bg-card" aria-hidden>
          <div className="h-full rounded-full" style={{ width: `${pct}%`, background: close ? 'var(--leaf)' : 'var(--macro-protein)' }} />
        </div>
        {view.streak.days >= 1 ? <p className="mt-1 text-sm text-ink-2">{t('nudge.streakAtStake', { n: view.streak.days })}</p> : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {foods.map((f) => (
          <Button key={f.item.foodId} size="sm" variant="secondary" className="bg-card" onClick={() => navigate('/food/add', { state: { items: [f.item] } })}>
            <Plus className="size-4" aria-hidden /> {amountOf(f.amount, f.name)} · {num(f.protein)} g
          </Button>
        ))}
      </div>
      <Why />
    </section>
  )
}

/**
 * The usual meal, upgraded instead of forbidden: logged 3 times or more this week with too little protein (or
 * processed food in it), the same meal plus one whole food, one tap away. Forbidding a habit gets pushback (or
 * meals no longer logged); changing one thing in it is the smallest step that changes the result. When today's is
 * already logged, it asks whether the add-on was really eaten: the step happens in the kitchen, not in the diary.
 */
export function UpgradeCard({ food, targets, onChanged }: { food: FoodLog[]; targets: Targets; onChanged: () => void }) {
  const { t, num, locale } = useI18n()
  const amountOf = useAmountOf()
  const navigate = useNavigate()
  const on = useNudges()
  const [busy, setBusy] = useState(false)
  // Bumped by "Tomorrow": the meal put away is looked up again.
  const [tick, setTick] = useState(0)
  const found = useMemo(() => {
    const today = localDay(new Date())
    for (const r of repeatedMeals(food, targets)) {
      if (dismissed(`forza.upgrade.${r.key}`)) continue
      const up = upgradeFor(r, locale)
      if (!up) continue
      const todayLog = food.find((f) => f.meal === r.meal && localDay(new Date(f.eaten_at)) === today && `${f.meal}|${f.title.trim().toLowerCase().replace(/\s+/g, ' ')}` === r.key)
      // Already upgraded today (here or on another phone): nothing left to ask.
      if (todayLog && !r.processed && Number(todayLog.protein_g) >= r.aim * 0.8) continue
      return { r, up, todayLog }
    }
    return null
    // eslint-disable-next-line react-hooks/exhaustive-deps -- tick: looked up again after "Tomorrow"
  }, [food, targets, locale, tick])
  if (!on || !found) return null
  const { r, up, todayLog } = found
  const later = () => {
    dismiss(`forza.upgrade.${r.key}`)
    setTick((n) => n + 1)
  }

  /** The add-on, eaten for real: into today's meal, the totals and score following. */
  async function addToToday(log: FoodLog) {
    setBusy(true)
    try {
      const items = [...(log.items ?? []), up.item]
      const tot = sumItems(items)
      const s = scorePlate(tot, log.meal, targets.kcal, false, new Date(log.eaten_at))
      await changeFood(log.id, { items, ...tot, meal: log.meal, title: log.title, score_fat_loss: s.fatLoss, score_muscle_gain: s.muscleGain })
      // Done for today: put away, so a second tap can't add it twice.
      dismiss(`forza.upgrade.${r.key}`)
      setTick((n) => n + 1)
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-3xl bg-brand-soft p-4">
      <p className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-brand-ink uppercase">
        <Sparkles className="size-4" aria-hidden /> {t('nudge.upgradeLabel')}
      </p>
      <p className="mt-1 text-lg leading-snug font-extrabold">{t(r.times >= 5 ? 'nudge.repeatMany' : 'nudge.repeat', { title: r.title, n: r.times })}</p>
      <p className="mt-1">{r.processed && r.protein >= r.aim * 0.8 ? t('nudge.sameProcessed') : t('nudge.sameProtein', { g: num(r.protein), aim: num(r.aim) })}</p>
      <div className="mt-3 rounded-2xl bg-card p-3">
        <p className="font-semibold">
          {t('nudge.upgradeWith', { food: amountOf(up.unit ?? `${num(up.item.grams)} g`, up.item.name) })}
        </p>
        <p className="text-sm text-ink-2">{t('nudge.upgradeGives', { from: num(r.protein), to: num(up.proteinAfter) })}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {todayLog ? (
          <Button onClick={() => void addToToday(todayLog)} loading={busy}>
            <Check className="size-4" aria-hidden /> {t('nudge.upgradeDone')}
          </Button>
        ) : (
          <Button onClick={() => navigate('/food/add', { state: { items: [...(r.latest.items ?? []), up.item], meal: r.meal } })}>
            <Plus className="size-4" aria-hidden /> {t('nudge.upgradeLog')}
          </Button>
        )}
        <Button variant="ghost" onClick={later} disabled={busy}>
          {t('nudge.tomorrow')}
        </Button>
      </div>
    </section>
  )
}

/**
 * The 7-day experiment: offered to whoever logs but rarely reaches the protein target, or keeps repeating a meal
 * worth upgrading. One small "if…, then…" action of their choosing, checked off each evening (with what the diary
 * seems to say), then their own week with it against the week before.
 */
export function ExperimentCard({ food, targets }: { food: FoodLog[]; targets: Targets }) {
  const { t } = useI18n()
  const { profile, saveProfile } = useApp()
  const on = useNudges()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const state = useMemo(() => (profile ? experimentState(profile.experiment, proteinWeek(food, targets), repeatedMeals(food, targets)) : { kind: 'none' as const }), [profile, food, targets])
  if (!on || !profile || state.kind === 'none') return null

  async function save(exp: Parameters<typeof saveProfile>[0]['experiment']) {
    setBusy(true)
    setFailed(false)
    try {
      await saveProfile({ experiment: exp })
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  const exp = profile.experiment

  return (
    <section className="rounded-3xl border-2 border-sky bg-sky-soft p-4">
      <p className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-sky uppercase">
        <Beaker className="size-4" aria-hidden /> {t('experiment.label')}
      </p>
      {state.kind === 'offer' ? (
        <>
          <p className="mt-1 text-lg leading-snug font-extrabold">{t('experiment.offerTitle')}</p>
          <p className="mt-1">{t('experiment.offerText')}</p>
          <ul className="mt-3 grid gap-2">
            {state.order.map((a) => (
              <li key={a}>
                <button disabled={busy} onClick={() => void save(startExperiment(exp, a))} className="w-full rounded-2xl bg-card p-3 text-left font-semibold active:brightness-95 disabled:opacity-50">
                  {t(`experiment.action.${a}`)}
                </button>
              </li>
            ))}
          </ul>
          <Button variant="ghost" className="mt-2 -ml-2" onClick={() => void save(snoozeOffer(exp))} disabled={busy}>
            {t('experiment.notNow')}
          </Button>
        </>
      ) : state.kind === 'active' ? (
        <>
          <p className="mt-1 font-semibold text-ink-2">{t('experiment.day', { n: Math.min(state.dayNo, EXPERIMENT_DAYS), of: EXPERIMENT_DAYS })}</p>
          <p className="text-lg leading-snug font-extrabold">{t(`experiment.action.${state.action}`)}</p>
          <Dots start={state.start} checks={exp?.checks ?? {}} />
          {state.ask ? (
            <div className="mt-3 rounded-2xl bg-card p-3">
              <p className="font-semibold">{t(state.ask === localDay(new Date()) ? 'experiment.askToday' : 'experiment.askYesterday')}</p>
              {(() => {
                const seen = seenDone(state.action, food, state.ask)
                return seen === null ? null : <p className="text-sm text-ink-2">{t(seen ? 'experiment.seenYes' : 'experiment.seenNo')}</p>
              })()}
              <div className="mt-2 flex gap-2">
                <Button size="sm" onClick={() => exp && void save(checkDay(exp, state.ask!, true))} disabled={busy}>
                  {t('experiment.yes')}
                </Button>
                <Button size="sm" variant="secondary" onClick={() => exp && void save(checkDay(exp, state.ask!, false))} disabled={busy}>
                  {t('experiment.no')}
                </Button>
              </div>
            </div>
          ) : (
            <p className="mt-2 text-sm text-ink-2">{t('experiment.tonight')}</p>
          )}
        </>
      ) : (
        <Result action={state.action} start={state.start} done={state.done} food={food} targets={targets} busy={busy} onNext={(n) => exp && void save(endExperiment(exp, n))} />
      )}
      {failed ? <p className="mt-2 rounded-xl bg-danger-soft p-2 text-sm">{t('common.saveError')}</p> : null}
    </section>
  )

}


/** The week with the experiment against the week before, from the person's own logs; then what next. */
function Result({ action, start, done, food, targets, busy, onNext }: { action: string; start: string; done: number; food: FoodLog[]; targets: Targets; busy: boolean; onNext: (n: 'again' | 'other' | 'stop') => void }) {
  const { t, num } = useI18n()
  const { before, during } = experimentResult(food, start, targets)
  const diff = during.proteinAvg - before.proteinAvg
  const rows: [string, number, number, boolean][] = [
    ['experiment.rowProtein', before.proteinAvg, during.proteinAvg, true],
    ['experiment.rowProteinDays', before.proteinDays, during.proteinDays, true],
    ['experiment.rowProcessed', before.processedMeals, during.processedMeals, false],
    ['experiment.rowKcal', before.kcalAvg, during.kcalAvg, false],
  ]
  return (
    <>
      <p className="mt-1 text-lg leading-snug font-extrabold">{t('experiment.resultTitle', { done, of: EXPERIMENT_DAYS })}</p>
      <p className="text-sm text-ink-2">{t(`experiment.action.${action}`)}</p>
      <table className="mt-3 w-full text-sm tabular">
        <thead>
          <tr className="text-ink-2">
            <th className="text-left font-normal" />
            <th className="text-right font-normal">{t('experiment.before')}</th>
            <th className="text-right font-normal">{t('experiment.during')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, a, b, up]) => (
            <tr key={label}>
              <td className="py-1">{t(label)}</td>
              <td className="py-1 text-right">{num(a)}</td>
              <td className={cx('py-1 text-right font-bold', b === a ? '' : (b > a) === up ? 'text-leaf' : 'text-danger')}>{num(b)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 font-semibold">{diff >= 5 ? t('experiment.worked', { g: num(diff) }) : t('experiment.didnt')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={() => onNext('again')} disabled={busy}>
          {t('experiment.again')}
        </Button>
        <Button size="sm" variant="secondary" onClick={() => onNext('other')} disabled={busy}>
          {t('experiment.other')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => onNext('stop')} disabled={busy}>
          {t('experiment.stop')}
        </Button>
      </div>
    </>
  )
}

/** The seven days of the experiment: done, not done, or still to come. */
function Dots({ start, checks }: { start: string; checks: Record<string, boolean> }) {
  const { num } = useI18n()
  const [y, m, d] = start.split('-').map(Number)
  const days = Array.from({ length: EXPERIMENT_DAYS }, (_, i) => localDay(new Date(y, m - 1, d + i)))
  return (
    <ul className="mt-2 flex gap-1" aria-hidden>
      {days.map((day, i) => (
        <li key={day} className={cx('grid size-8 place-items-center rounded-full text-xs font-bold', checks[day] === true ? 'bg-leaf text-white dark:text-black' : checks[day] === false ? 'bg-danger-soft text-danger' : 'bg-card text-ink-3')}>
          {checks[day] === true ? '✓' : checks[day] === false ? '✗' : num(i + 1)}
        </li>
      ))}
    </ul>
  )
}
