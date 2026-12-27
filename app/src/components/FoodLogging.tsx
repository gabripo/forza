import { Lock, Users } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/auth'
import { getFamilyFoodLogging, setFoodLogging, useAsync } from '../lib/data'
import { useI18n } from '../lib/i18n'
import type { FoodLoggingSwitch } from '../lib/types'
import { LogForPicker, useLogFor } from './LogFor'
import { Button, Card, cx, Loading, PageHeader } from './ui'

const SWITCHES: FoodLoggingSwitch[] = ['all', 'own', 'to_others', 'from_others', 'photo_ai']

/**
 * For the family coach, at the bottom of the Food page: for each other person, whether they can use the whole app, log their own food, log
 * for the others, the others log for them, and the AI reads their photos of food. The coach can always do it all.
 */
export function FamilyFoodLoggingCard() {
  const { t } = useI18n()
  const q = useAsync(getFamilyFoodLogging, [])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!q.data?.length) return null

  async function change(id: string, direction: FoodLoggingSwitch, on: boolean) {
    setBusy(true)
    setFailed(false)
    try {
      await setFoodLogging(id, direction, on)
      await q.reload()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('foodLogging.title')}>
      <p className="mb-3 text-sm text-ink-2">{t('foodLogging.intro')}</p>
      <ul className="grid gap-4">
        {q.data.map((p) => (
          <li key={p.id}>
            <p className="mb-1 font-bold">{p.name}</p>
            <div className="grid gap-1 rounded-2xl bg-card-2 p-1">
              {SWITCHES.map((d) => {
                const closed = p.off.includes('all')
                // With everything off the others wait, as they were, for when it is on again.
                const on = !p.off.includes(d) && (d === 'all' || !closed)
                return (
                  <button
                    key={d}
                    type="button"
                    role="switch"
                    aria-checked={on}
                    aria-label={`${p.name}: ${t(`foodLogging.dir.${d}`, { name: p.name })}`}
                    disabled={busy || (closed && d !== 'all')}
                    onClick={() => void change(p.id, d, !on)}
                    className="flex min-h-11 items-center justify-between gap-3 rounded-xl px-3 py-1 text-left active:bg-card disabled:opacity-60"
                  >
                    <span className={cx('text-sm font-semibold', !on && 'text-ink-3')}>{t(`foodLogging.dir.${d}`, { name: p.name })}</span>
                    <span className={cx('flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition', on ? 'justify-end bg-leaf' : 'justify-start bg-ink-3')} aria-hidden>
                      <span className="size-5 rounded-full bg-white" />
                    </span>
                  </button>
                )
              })}
            </div>
            {p.off.includes('all') ? <p className="mt-1 px-1 text-sm text-ink-2">{t('foodLogging.allOff', { name: p.name })}</p> : null}
          </li>
        ))}
      </ul>
      {failed ? (
        <p className="mt-3 rounded-2xl bg-danger-soft p-3 text-sm" role="alert">
          {t('foodLogging.failed')}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-3">{t('foodLogging.note')}</p>
    </Card>
  )
}

/** For someone who does not log their own food: why, and the way to log for the others when they still can. */
export function FoodLoggingOffCard() {
  const { t } = useI18n()
  const navigate = useNavigate()
  const logFor = useLogFor()
  return (
    <div className="grid gap-3 rounded-3xl border border-line bg-card-2 p-3">
      <div className="flex items-start gap-3">
        <Lock className="mt-0.5 size-5 shrink-0 text-ink-3" aria-hidden />
        <p className="text-sm">
          <b className="block">{t('foodLogging.offTitle')}</b>
          <span className="text-ink-2">{t('foodLogging.offText')}</span>
        </p>
      </div>
      {logFor.people.length ? (
        <Button variant="secondary" className="border border-ink-3 bg-card" onClick={() => navigate('/family')}>
          <Users className="size-5" aria-hidden /> {t('foodLogging.forOthers')}
        </Button>
      ) : null}
    </div>
  )
}

/**
 * Around the pages that log a new meal. Someone who does not log their own food first chooses whose meal it is; when
 * they cannot log for anyone, the page says so instead.
 */
export function CanLog({ children }: { children: ReactNode }) {
  const { profile } = useApp()
  return profile?.food_logging_off?.includes('own') ? <LogForOthersOnly>{children}</LogForOthersOnly> : children
}

function LogForOthersOnly({ children }: { children: ReactNode }) {
  const { t } = useI18n()
  const logFor = useLogFor()
  if (!logFor.ready) return <Loading />
  if (logFor.person) return children
  return (
    <div className="grid gap-4">
      <PageHeader title={t('food.title')} back="/food" />
      {logFor.people.length ? <LogForPicker logFor={logFor} /> : <FoodLoggingOffCard />}
    </div>
  )
}
