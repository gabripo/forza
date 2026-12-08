import { ChevronRight, Users } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { localDay } from '../lib/calc'
import { getFamilyOverview, getFamilyRecent, useAsync, type FamilyMember } from '../lib/data'
import { eatenOf, proteinRuns, useIsFamilyCoach } from '../lib/family'
import { useI18n } from '../lib/i18n'
import { Button, Card } from './ui'

/** From this many days in a row on the protein target, it shows (and the family coach is told to say so). */
export const RUN_SHOWN = 3

/** "💪 3 days of protein in a row", on a person's line or card. */
export function ProteinRunBadge({ days }: { days: number }) {
  const { t } = useI18n()
  if (days < RUN_SHOWN) return null
  return <span className="inline-block rounded-full bg-leaf-soft px-2 py-0.5 text-xs font-semibold text-leaf">{t('cheer.badge', { n: days })}</span>
}

/** Calories eaten against the target, as a thin bar: red past it by more than 5%. */
export function KcalBar({ eaten, target }: { eaten: number; target: number | null }) {
  const pct = target ? Math.min(100, (eaten / target) * 100) : 0
  const over = target ? eaten > target * 1.05 : false
  return (
    <div className="h-2 overflow-hidden rounded-full bg-card-2" aria-hidden>
      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: over ? 'var(--danger)' : 'var(--brand)' }} />
    </div>
  )
}

/** One line per person: name, calories eaten of the target, how many meals. */
export function FamilyLine({ person, me, run = 0 }: { person: FamilyMember; me: boolean; run?: number }) {
  const { t, num } = useI18n()
  const eaten = eatenOf(person.meals)
  return (
    <div className="grid gap-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-semibold">
          {person.name}
          {me ? <span className="font-normal text-ink-3"> · {t('family.you')}</span> : null}
        </span>
        <span className="shrink-0 text-sm text-ink-2 tabular">
          <b className="text-ink">{num(eaten.kcal)}</b>
          {person.target ? ` / ${num(person.target.kcal)}` : ''} kcal
        </span>
      </div>
      <KcalBar eaten={eaten.kcal} target={person.target?.kcal ?? null} />
      <span className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
        {person.meals.length ? t('family.meals', { n: person.meals.length }) : t('family.nothingYet')}
        <ProteinRunBadge days={run} />
      </span>
    </div>
  )
}

/** Home, for the family coach: everyone's day in a few lines, and the way to the whole overview. */
export function FamilyTodayCard({ me }: { me: string }) {
  const { t } = useI18n()
  const [today] = useState(() => localDay(new Date()))
  const { data } = useAsync(() => getFamilyOverview(today), [today])
  const recent = useAsync(() => getFamilyRecent().catch(() => []), [])
  const runs = recent.data ? proteinRuns(recent.data) : new Map<string, number>()
  if (!data?.length) return null
  return (
    <Card
      title={
        <span className="flex items-center gap-2">
          <Users className="size-5 text-brand" aria-hidden /> {t('family.homeTitle')}
        </span>
      }
      action={
        <Link to="/family" className="inline-flex items-center gap-1 text-sm font-semibold text-brand-ink">
          {t('family.open')} <ChevronRight className="size-4" aria-hidden />
        </Link>
      }
    >
      <Link to="/family" className="-m-1 grid gap-3 rounded-2xl p-1 active:bg-card-2" aria-label={t('family.open')}>
        {[...data.filter((p) => p.id === me), ...data.filter((p) => p.id !== me)].map((p) => (
          <FamilyLine key={p.id} person={p} me={p.id === me} run={runs.get(p.id) ?? 0} />
        ))}
      </Link>
      <Cheers me={me} people={data} runs={runs} />
    </Card>
  )
}

/**
 * For the family coach: who has been on the protein target 3 days in a row or more, to say so in person today.
 * Praise from someone close, for the effort just made, keeps people going more than any notification; misses
 * are never pointed out here. "Told them" puts it away until the run grows.
 */
function Cheers({ me, people, runs }: { me: string; people: FamilyMember[]; runs: Map<string, number> }) {
  const { t } = useI18n()
  const coach = useIsFamilyCoach()
  const [, setTick] = useState(0)
  const key = (id: string, n: number) => `forza.cheered.${id}.${n}`
  const told = (id: string, n: number) => {
    try {
      return localStorage.getItem(key(id, n)) === '1'
    } catch {
      return false
    }
  }
  if (!coach) return null
  const due = people.filter((p) => p.id !== me && (runs.get(p.id) ?? 0) >= RUN_SHOWN && !told(p.id, runs.get(p.id) ?? 0))
  if (!due.length) return null
  return (
    <div className="mt-3 grid gap-2">
      {due.map((p) => (
        <div key={p.id} className="rounded-2xl bg-leaf-soft p-3">
          <p className="font-semibold">{t('cheer.coach', { name: p.name, n: runs.get(p.id) ?? 0 })}</p>
          <p className="text-sm text-ink-2">{t('cheer.coachHint')}</p>
          <Button
            size="sm"
            variant="secondary"
            className="mt-2 bg-card"
            onClick={() => {
              try {
                localStorage.setItem(key(p.id, runs.get(p.id) ?? 0), '1')
              } catch {
                // Asked again next time: no harm.
              }
              setTick((n) => n + 1)
            }}
          >
            {t('cheer.told')}
          </Button>
        </div>
      ))}
    </div>
  )
}
