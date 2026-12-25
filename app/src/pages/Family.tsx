import { Bell, ChevronLeft, ChevronRight, ClipboardPaste, Copy, Languages, Pencil, Plus, Undo2, X } from 'lucide-react'
import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { KcalBar, ProteinRunBadge } from '../components/FamilyCard'
import { FamilyWeight } from '../components/FamilyWeight'
import { useLogFor } from '../components/LogFor'
import { Button, Card, Loading, PageHeader, Segmented, Sheet } from '../components/ui'
import { useApp } from '../lib/auth'
import { daysAgo, localDay, weekStart } from '../lib/calc'
import { WeekBars, WeekNav } from '../components/WeekBars'
import { WEEKS_BACK } from '../components/WeekFood'
import { weekView } from '../lib/weekBars'
import { deleteFoods, getFamilyMeal, getFamilyOverview, getFamilyRecent, getFamilyWeek, pasteMeals, useAsync, type FamilyMember } from '../lib/data'
import { eatenOf, proteinRuns, useIsFamilyCoach } from '../lib/family'
import { useFoodNames } from '../lib/foodNames'
import { useI18n } from '../lib/i18n'
import { dayDate, LOG_DAYS_BACK, startMeal, type LogStart } from '../lib/logDay'
import { isSynced } from '../lib/mealAnomaly'
import { pastable, pastedKcal, pasteRows, useMealClipboard, type CopiedMeal } from '../lib/mealClipboard'
import type { FoodLog, Meal } from '../lib/types'

const MEALS: Meal[] = ['breakfast', 'lunch', 'snack', 'dinner']
type FamilyMeal = FamilyMember['meals'][number]
// A portion of the copied meal, for someone who ate less or more of it.
const PORTIONS = [0.5, 0.75, 1, 1.25, 1.5]

/**
 * The family at a glance, for everyone in it: day by day, each person's daily targets and what they logged,
 * meal by meal, with each meal's macros. Kept short for a phone; Forza! Coach on the computer has everything else. A
 * meal opens to show its foods and to change them; a meal can be logged for anyone, on the day shown. A whole meal can
 * be copied and pasted into anyone's log (their own, the coach's, on any day shown), then its amounts changed.
 * Everyone in the family can log a meal for anyone, copy and paste meals, and correct those they logged or pasted;
 * changing the meals others logged themselves is the family coach's. The week
 * shows everyone's calories day by day and macros on average, in bars.
 */
export function Family() {
  const { t, date, num } = useI18n()
  const { session, profile } = useApp()
  const me = session?.user.id
  const coach = useIsFamilyCoach()
  const navigate = useNavigate()
  const logFor = useLogFor()
  // Back from changing a meal: on the day it was eaten.
  const back = useLocation().state as { offset?: number } | null
  const [offset, setOffset] = useState(() => Math.min(LOG_DAYS_BACK, Math.max(0, Number(back?.offset) || 0)))
  // A meal opened (whose, which): its foods, and the ways to change and copy them. Read from the day's data, so it
  // shows a meal just pasted too.
  const [opened, setOpened] = useState<{ person: string; meal: Meal } | null>(null)
  const day = localDay(daysAgo(offset))
  const { data, loading, error, reload } = useAsync(() => getFamilyOverview(day), [day])
  // The day, or the whole week in bars (back up to twelve weeks).
  const [mode, setMode] = useState<'day' | 'week' | 'weight'>('day')
  const [weekBack, setWeekBack] = useState(0)
  const thisMonday = weekStart(new Date())
  const monday = new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - 7 * weekBack)
  const weekQ = useAsync(() => (mode === 'week' ? getFamilyWeek(monday) : Promise.resolve(null)), [mode, weekBack])
  const clipboard = useMealClipboard()
  // Days in a row on the protein target, for everyone to see (and cheer).
  const recent = useAsync(() => getFamilyRecent().catch(() => []), [])
  const runs = recent.data ? proteinRuns(recent.data) : new Map<string, number>()
  const [copying, setCopying] = useState(false)
  const [copyError, setCopyError] = useState(false)
  // Whose log the copied meal is being pasted into; then what was pasted, to change its amounts or undo it.
  const [pasteTo, setPasteTo] = useState<FamilyMember | null>(null)
  const [pasted, setPasted] = useState<{ person: string; name: string; meal: Meal; ids: string[]; kcal: number; day: string } | null>(null)
  const [undoing, setUndoing] = useState(false)

  // Logging, copying and pasting are for everyone (only for the coach, on a server not updated yet).
  const canLog = coach || logFor.allowed
  /** Into whose log this person can put a meal: the family coach can turn directions off for everyone else. */
  const canLogTo = (id: string) => Boolean(coach) || (canLog && (id === me ? logFor.own : logFor.people.some((p) => p.id === id)))

  if (coach === null) return <Loading />

  // The coach first, then everyone else by name.
  const people = data ? [...data.filter((p) => p.id === me), ...data.filter((p) => p.id !== me)] : []
  const openedPerson = opened ? people.find((p) => p.id === opened.person) : undefined
  const openedLogs = openedPerson && opened ? openedPerson.meals.filter((m) => m.meal === opened.meal) : []

  /** The opened meal, all its parts in full (their values, salt, fibre…), kept to paste. */
  async function copyOpened() {
    if (!openedPerson || !opened || !openedLogs.length) return
    setCopying(true)
    setCopyError(false)
    try {
      const full = await Promise.all(openedLogs.map((l) => getFamilyMeal(l.id)))
      // Without the name the family function adds: each part as it is kept.
      const logs = full.filter((l): l is FoodLog & { person: string } => Boolean(l)).map((l) => {
        const row: Partial<FoodLog & { person: string }> = { ...l }
        delete row.person
        return row as FoodLog
      })
      if (!logs.length) throw new Error('gone')
      clipboard.copy({ from: openedPerson.id, fromName: openedPerson.name, meal: opened.meal, day, logs })
      setOpened(null)
    } catch {
      setCopyError(true)
    } finally {
      setCopying(false)
    }
  }

  async function undoPaste() {
    if (!pasted) return
    setUndoing(true)
    try {
      await deleteFoods(pasted.ids)
      setPasted(null)
      await reload()
    } finally {
      setUndoing(false)
    }
  }

  /** Change the amounts of what was just pasted: one part opens straight to its foods, more open the meal. */
  function changePasted() {
    if (!pasted) return
    if (pasted.ids.length === 1) navigate(`/food/edit/${pasted.ids[0]}`, { state: { back: '/family' } })
    else setOpened({ person: pasted.person, meal: pasted.meal })
  }

  /** A meal for this person on the day shown, starting on the first main meal they have not logged. */
  function addFor(p: FamilyMember) {
    logFor.choose(p.id === me ? null : p.id)
    navigate('/food/add', { state: { day, meal: startMeal(day, p.meals) } satisfies LogStart })
  }

  return (
    <div className="grid gap-4">
      <PageHeader title={t('family.title')} subtitle={t('family.subtitle')} back="/" />
      <Segmented
        options={[
          { value: 'day' as const, label: t('family.modeDay') },
          { value: 'week' as const, label: t('family.modeWeek') },
          { value: 'weight' as const, label: t('family.modeWeight') },
        ]}
        value={mode}
        onChange={setMode}
      />
      {mode === 'weight' ? (
        <FamilyWeight me={me} />
      ) : mode === 'week' ? (
        <>
          <div className="rounded-3xl border border-line bg-card p-1">
            <WeekNav monday={monday} onMove={(n) => setWeekBack(Math.min(WEEKS_BACK, Math.max(0, weekBack - n)))} canBack={weekBack < WEEKS_BACK} canForward={weekBack > 0} />
          </div>
          {weekQ.error ? <p className="rounded-2xl bg-danger-soft p-3">{t('family.failed')}</p> : null}
          {!weekQ.data ? <Loading /> : null}
          {(weekQ.data ? [...weekQ.data.filter((p) => p.id === me), ...weekQ.data.filter((p) => p.id !== me)] : []).map((p) => (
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
              <WeekBars week={weekView(monday, p.meals, p.targets)} compact />
            </Card>
          ))}
          <p className="text-center text-xs text-ink-3">{t('family.everyoneSees')}</p>
        </>
      ) : (
      <>
      <div className="flex items-center justify-between rounded-3xl border border-line bg-card p-1">
        <button onClick={() => setOffset(Math.min(LOG_DAYS_BACK, offset + 1))} disabled={offset >= LOG_DAYS_BACK} className="grid size-11 place-items-center rounded-full active:bg-card-2 disabled:opacity-30" aria-label={t('food.prevDay')}>
          <ChevronLeft className="size-6" />
        </button>
        <p className="font-bold first-letter:uppercase">{offset === 0 ? t('food.today') : date(dayDate(day), { weekday: 'long', day: 'numeric', month: 'short' })}</p>
        <button onClick={() => setOffset(Math.max(0, offset - 1))} disabled={offset === 0} className="grid size-11 place-items-center rounded-full active:bg-card-2 disabled:opacity-30" aria-label={t('food.nextDay')}>
          <ChevronRight className="size-6" />
        </button>
      </div>
      {error ? <p className="rounded-2xl bg-danger-soft p-3">{t('family.failed')}</p> : null}
      {!canLog ? null : pasted ? (
        <Card tone="leaf">
          <p className="font-semibold">{t('mealPaste.done', { meal: t(`meal.${pasted.meal}`), name: pasted.name, kcal: num(pasted.kcal) })}</p>
          <p className="mt-1 text-sm text-ink-2">{t('mealPaste.doneHint')}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button onClick={changePasted}>
              <Pencil className="size-4" aria-hidden /> {t('mealPaste.change')}
            </Button>
            <Button variant="secondary" onClick={() => void undoPaste()} loading={undoing}>
              <Undo2 className="size-4" aria-hidden /> {t('mealPaste.undo')}
            </Button>
          </div>
        </Card>
      ) : clipboard.copied ? (
        <Card tone="sky">
          <div className="flex items-start gap-2">
            <Copy className="mt-0.5 size-5 shrink-0" aria-hidden />
            <p className="min-w-0 flex-1">
              <b>{t('mealPaste.copied', { meal: t(`meal.${clipboard.copied.meal}`), name: clipboard.copied.fromName, kcal: num(pastedKcal(clipboard.copied.logs)) })}</b>
              <span className="block text-sm text-ink-2">{t('mealPaste.copiedHint')}</span>
            </p>
            <button onClick={clipboard.clear} className="grid size-10 shrink-0 place-items-center rounded-full active:bg-card" aria-label={t('mealPaste.clear')}>
              <X className="size-5" />
            </button>
          </div>
        </Card>
      ) : null}
      {loading && !data ? <Loading /> : null}
      {people.map((p) => (
        <PersonCard
          key={p.id}
          person={p}
          me={p.id === me}
          day={day}
          run={runs.get(p.id) ?? 0}
          onAlerts={coach ? () => navigate(`/family/alerts/${p.id}`) : undefined}
          onAdd={canLogTo(p.id) ? () => addFor(p) : undefined}
          onOpen={(meal) => setOpened({ person: p.id, meal })}
          copied={canLogTo(p.id) && clipboard.copied && pastable(clipboard.copied, p.id).length ? clipboard.copied : null}
          onPaste={() => {
            setPasted(null)
            setPasteTo(p)
          }}
        />
      ))}
      <p className="text-center text-xs text-ink-3">{t(coach || logFor.people.length ? 'family.everyoneLogs' : 'family.everyoneSees')}</p>
      </>
      )}
      <Sheet open={Boolean(opened && openedPerson)} onClose={() => setOpened(null)} title={opened && openedPerson ? t('family.mealOf', { meal: t(`meal.${opened.meal}`), name: openedPerson.name }) : ''}>
        {opened && openedPerson ? (
          <div className="grid gap-3">
            {/* Everyone copies; changing is the family coach's, but for the meals this person had or logged. */}
            <MealFoods
              logs={openedLogs}
              translate={openedPerson.id !== me}
              canChange={(l) => coach || (openedPerson.id === me ? logFor.own : l.logged_by === me && canLogTo(openedPerson.id))}
              onChange={(id) => navigate(`/food/edit/${id}`, { state: { back: '/family' } })}
            />
            {canLog && openedLogs.length ? (
              <Button variant="secondary" onClick={() => void copyOpened()} loading={copying}>
                <Copy className="size-5" aria-hidden /> {t('mealPaste.copy')}
              </Button>
            ) : null}
            {copyError ? <p className="rounded-xl bg-danger-soft p-2 text-sm">{t('mealPaste.copyError')}</p> : null}
          </div>
        ) : null}
      </Sheet>
      <Sheet open={Boolean(pasteTo && clipboard.copied)} onClose={() => setPasteTo(null)} title={pasteTo ? t('mealPaste.title', { name: pasteTo.name }) : ''}>
        {pasteTo && clipboard.copied && me ? (
          <PasteMeal
            copied={clipboard.copied}
            to={pasteTo}
            day={day}
            onPaste={async (meal, factor) => {
              const logs = pastable(clipboard.copied!, pasteTo.id)
              const ids = await pasteMeals(pasteRows(logs, { to: pasteTo.id, me, myName: profile?.display_name || null, day, meal, factor }))
              setPasteTo(null)
              setPasted({ person: pasteTo.id, name: pasteTo.name, meal, ids, kcal: pastedKcal(logs, factor), day })
              // Up to what was pasted, with the way to change its amounts.
              window.scrollTo({ top: 0, behavior: 'smooth' })
              await reload()
            }}
          />
        ) : null}
      </Sheet>
    </div>
  )
}

/** One person on one day: the targets, what was eaten of them, and the meals logged. */
function PersonCard({
  person,
  me,
  day,
  run,
  onAlerts,
  onAdd,
  onOpen,
  copied,
  onPaste,
}: {
  person: FamilyMember
  me: boolean
  day: string
  onAdd?: () => void
  /** The family coach: this person's alerts of the last 8 weeks. */
  onAlerts?: () => void
  run: number
  onOpen: (meal: Meal) => void
  copied: CopiedMeal | null
  onPaste: () => void
}) {
  const { t, num, date } = useI18n()
  const eaten = eatenOf(person.meals)
  const tg = person.target
  const meals = MEALS.map((m) => ({ meal: m, logs: person.meals.filter((x) => x.meal === m) })).filter((g) => g.logs.length)
  // What others logged, in the language of this app.
  const food = useFoodNames(person.meals.map((l) => l.title), !me)
  return (
    <Card
      title={
        <span>
          {person.name}
          {me ? <span className="font-normal text-ink-3"> · {t('family.you')}</span> : null}
          {person.goal ? <span className="block text-sm font-normal text-ink-3">{t(`goal.${person.goal}`)}</span> : null}
          {run >= 3 ? (
            <span className="mt-1 block">
              <ProteinRunBadge days={run} />
            </span>
          ) : null}
          {onAlerts ? (
            <button onClick={onAlerts} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-ink" aria-label={t('alerts.openFor', { name: person.name })}>
              <Bell className="size-4" aria-hidden /> {t('alerts.open')}
            </button>
          ) : null}
        </span>
      }
      action={
        onAdd ? (
          <Button size="sm" variant="secondary" onClick={onAdd} aria-label={t('family.addFor', { name: person.name })}>
            <Plus className="size-4" aria-hidden /> {t('family.add')}
          </Button>
        ) : undefined
      }
    >
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="tabular">
          <b className="text-xl">{num(eaten.kcal)}</b>
          <span className="text-ink-2">{tg ? ` / ${num(tg.kcal)}` : ''} kcal</span>
        </span>
        {tg ? <span className="text-sm text-ink-2">{eaten.kcal <= tg.kcal ? t('family.left', { kcal: num(tg.kcal - eaten.kcal) }) : t('family.over', { kcal: num(eaten.kcal - tg.kcal) })}</span> : null}
      </div>
      <KcalBar eaten={eaten.kcal} target={tg?.kcal ?? null} />
      {tg ? (
        <dl className="mt-3 grid grid-cols-3 gap-2 text-sm">
          {(
            [
              ['protein_g', 'macro.protein'],
              ['carbs_g', 'macro.carbs'],
              ['fat_g', 'macro.fat'],
            ] as const
          ).map(([k, label]) => (
            <div key={k}>
              <dt className="text-ink-3">{t(label)}</dt>
              <dd className="tabular">
                <b>{num(eaten[k])}</b> / {num(tg[k])} g
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {/* Targets are kept each day the person's app opens: an older one stands for a day without it. */}
      {!tg ? <p className="mt-2 text-sm text-ink-3">{t('family.noTarget')}</p> : tg.day !== day ? <p className="mt-2 text-xs text-ink-3">{t('family.targetFrom', { date: date(dayDate(tg.day), { day: 'numeric', month: 'short' }) })}</p> : null}
      {meals.length ? (
        <ul className="mt-3 grid gap-2 border-t border-line pt-3">
          {meals.map((g) => {
            const m = eatenOf(g.logs)
            return (
              <li key={g.meal}>
                {/* Each meal opens: its foods, and a way to change them. */}
                <button onClick={() => onOpen(g.meal)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-2 rounded-2xl px-2 py-1 text-left active:bg-card-2" aria-label={t('family.openMeal', { meal: t(`meal.${g.meal}`), name: person.name })}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <b>{t(`meal.${g.meal}`)}</b>
                      <span className="text-sm text-ink-2 tabular">{num(m.kcal)} kcal</span>
                    </span>
                    <MacroLine values={m} />
                    <span className="block text-sm text-ink-2">{g.logs.map((l) => food.name(l.title)).join(', ')}</span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="mt-3 border-t border-line pt-3 text-ink-3">{t('family.nothingYet')}</p>
      )}
      {/* A meal copied: pasted here, into this person's log on the day shown. */}
      {copied ? (
        <Button variant="secondary" block className="mt-3" onClick={onPaste} aria-label={t('mealPaste.pasteFor', { meal: t(`meal.${copied.meal}`), name: person.name })}>
          <ClipboardPaste className="size-5 text-brand" aria-hidden /> {t('mealPaste.paste', { meal: t(`meal.${copied.meal}`) })}
        </Button>
      ) : null}
    </Card>
  )
}

/** Protein, carbs and fat of a meal or a food, on one small line. */
function MacroLine({ values }: { values: { protein_g: number; carbs_g: number; fat_g: number } }) {
  const { t, num } = useI18n()
  return (
    <span className="block text-xs text-ink-3 tabular">
      {t('macro.protein')} {num(Number(values.protein_g))} g · {t('macro.carbs')} {num(Number(values.carbs_g))} g · {t('macro.fat')} {num(Number(values.fat_g))} g
    </span>
  )
}

/**
 * One meal of someone, opened: each part logged (a plate, a recipe portion…) with its foods, calories and macros, and
 * the way to change its foods and amounts. Meals from another app are changed there.
 */
function MealFoods({ logs, translate, canChange, onChange }: { logs: FamilyMeal[]; translate: boolean; canChange: (log: FamilyMeal) => boolean; onChange: (id: string) => void }) {
  const { t, num } = useI18n()
  const [original, setOriginal] = useState(false)
  const food = useFoodNames(
    logs.flatMap((l) => [l.title, ...(l.items ?? []).map((it) => it.name)]),
    translate && !original,
  )
  const offer = translate && (original || food.translated)
  return (
    <div className="grid gap-2">
    {/* Names translated into this app's language: the ones logged are one tap away. */}
    {offer ? (
      <button onClick={() => setOriginal(!original)} className="justify-self-start text-sm font-semibold text-brand-ink">
        <Languages className="mr-1 inline size-4" aria-hidden />
        {t(original ? 'family.namesTranslated' : 'family.namesOriginal')}
      </button>
    ) : null}
    <ul className="grid gap-3">
      {logs.map((log) => (
        <li key={log.id} className="rounded-2xl bg-card-2 p-3">
          <p className="flex items-baseline justify-between gap-2">
            <b className="min-w-0">{food.name(log.title)}</b>
            <span className="shrink-0 text-sm text-ink-2 tabular">{num(Number(log.kcal))} kcal</span>
          </p>
          <MacroLine values={log} />
          {log.items?.length ? (
            <ul className="mt-2 grid gap-1 border-t border-line pt-2 text-sm">
              {log.items.map((it, i) => (
                <li key={i} className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0">
                    {food.name(it.name)}
                    {it.grams > 0 ? <span className="text-ink-3"> · {num(it.grams)} g</span> : null}
                  </span>
                  <span className="shrink-0 text-ink-2 tabular">{num(Number(it.kcal))} kcal</span>
                </li>
              ))}
            </ul>
          ) : null}
          {isSynced(log) ? (
            <p className="mt-2 text-sm text-ink-3">{t('food.syncedFrom', { app: log.origin || 'Health Connect' })}</p>
          ) : canChange(log) ? (
            <Button size="sm" className="mt-2" onClick={() => onChange(log.id)}>
              <Pencil className="size-4" aria-hidden /> {t('family.change')}
            </Button>
          ) : null}
        </li>
      ))}
    </ul>
    </div>
  )
}

/**
 * Pasting a copied meal into someone's log: which meal of the day it goes to (the same, unless changed) and how much
 * of it they had; then each food's amount can still be changed.
 */
function PasteMeal({ copied, to, day, onPaste }: { copied: CopiedMeal; to: FamilyMember; day: string; onPaste: (meal: Meal, factor: number) => Promise<void> }) {
  const { t, num, date } = useI18n()
  const [meal, setMeal] = useState<Meal>(copied.meal)
  const [factor, setFactor] = useState(1)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const logs = pastable(copied, to.id)
  // Parts synced from another app stay out of their own person's log: that app brings them back already.
  const left = copied.logs.length - logs.length
  const myId = useApp().session?.user.id
  const food = useFoodNames(logs.map((l) => l.title), copied.from !== myId)
  const already = to.meals.filter((m) => m.meal === meal)
  async function paste() {
    setBusy(true)
    setFailed(false)
    try {
      await onPaste(meal, factor)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="grid gap-4">
      <div className="rounded-2xl bg-card-2 p-3">
        <p className="font-semibold">{t('family.mealOf', { meal: t(`meal.${copied.meal}`), name: copied.fromName })}</p>
        <p className="text-sm text-ink-2">{logs.map((l) => food.name(l.title)).join(', ')}</p>
      </div>
      <div>
        <p className="mb-1 font-semibold">{t('when.meal')}</p>
        <Segmented options={MEALS.map((m) => ({ value: m, label: t(`meal.${m}`) }))} value={meal} onChange={setMeal} />
      </div>
      <div>
        <p className="mb-1 font-semibold">{t('mealPaste.portion', { name: to.name })}</p>
        <Segmented options={PORTIONS.map((p) => ({ value: p, label: `${num(p * 100)}%` }))} value={factor} onChange={setFactor} />
      </div>
      <p className="text-ink-2">
        {t('mealPaste.into', { name: to.name, day: date(dayDate(day), { weekday: 'long', day: 'numeric', month: 'short' }), kcal: num(pastedKcal(logs, factor)) })}
      </p>
      {already.length ? <p className="rounded-xl bg-sun-soft p-2 text-sm">{t('mealPaste.already', { name: to.name, meal: t(`meal.${meal}`), kcal: num(eatenOf(already).kcal) })}</p> : null}
      {left ? <p className="text-sm text-ink-3">{t('mealPaste.syncedLeft', { n: left })}</p> : null}
      {failed ? <p className="rounded-xl bg-danger-soft p-2 text-sm">{t('common.saveError')}</p> : null}
      <Button size="lg" block onClick={() => void paste()} loading={busy}>
        <ClipboardPaste className="size-5" aria-hidden /> {t('mealPaste.confirm', { name: to.name })}
      </Button>
    </div>
  )
}
