import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import { getFamilyFoodLogging, setFoodLogging, useAsync } from '../lib/data'
import { closedAbove, SWITCHES } from '../lib/features'
import { useI18n } from '../lib/i18n'
import type { CoachSwitch } from '../lib/types'
import { Card, cx } from './ui'

/**
 * For the family coach, at the bottom of the Food page: what each other person can use, section by section. One person
 * is open at a time. For the coach everything is always on.
 */
export function CoachSwitchesCard() {
  const { t } = useI18n()
  const q = useAsync(getFamilyFoodLogging, [])
  const [open, setOpen] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!q.data?.length) return null

  async function change(id: string, what: CoachSwitch, on: boolean) {
    setBusy(true)
    setFailed(false)
    try {
      await setFoodLogging(id, what, on)
      await q.reload()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title={t('coachSwitch.title')}>
      <p className="mb-3 text-sm text-ink-2">{t('coachSwitch.intro')}</p>
      <ul className="grid gap-3">
        {q.data.map((p) => {
          const shown = open === p.id
          return (
            <li key={p.id} className="rounded-2xl bg-card-2 p-1">
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => setOpen(shown ? null : p.id)}
                className="flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-1 text-left active:bg-card"
              >
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{p.name}</span>
                  <span className="block text-sm text-ink-2">
                    {p.off.includes('all') ? t('away.title') : p.off.length ? t('coachSwitch.offList', { list: SWITCHES.filter((s) => p.off.includes(s.id)).map((s) => t(`coachSwitch.is.${s.id}`, { name: p.name })).join(', ') }) : t('coachSwitch.allOn')}
                  </span>
                </span>
                <ChevronDown className={cx('size-5 shrink-0 text-ink-3 transition', shown && 'rotate-180')} aria-hidden />
              </button>
              {shown ? (
                <div className="grid gap-1 pt-1">
                  {SWITCHES.map(({ id, parent }) => {
                    const closed = closedAbove(p.off, id)
                    const on = !p.off.includes(id) && !closed
                    const label = t(`coachSwitch.is.${id}`, { name: p.name })
                    return (
                      <button
                        key={id}
                        type="button"
                        role="switch"
                        aria-checked={on}
                        aria-label={`${p.name}: ${label}`}
                        disabled={busy || closed}
                        onClick={() => void change(p.id, id, !on)}
                        className={cx('flex min-h-11 items-center justify-between gap-3 rounded-xl py-1 pr-3 text-left active:bg-card disabled:opacity-60', parent ? 'pl-8' : 'pl-3')}
                      >
                        <span className={cx('text-sm', !parent && 'font-semibold', !on && 'text-ink-3')}>{label}</span>
                        <span className={cx('flex h-7 w-12 shrink-0 items-center rounded-full p-1 transition', on ? 'justify-end bg-leaf' : 'justify-start bg-ink-3')} aria-hidden>
                          <span className="size-5 rounded-full bg-white" />
                        </span>
                      </button>
                    )
                  })}
                  {p.off.includes('all') ? <p className="px-3 pb-2 text-sm text-ink-2">{t('coachSwitch.away', { name: p.name })}</p> : null}
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {failed ? (
        <p className="mt-3 rounded-2xl bg-danger-soft p-3 text-sm" role="alert">
          {t('coachSwitch.failed')}
        </p>
      ) : null}
      <p className="mt-3 text-xs text-ink-3">{t('coachSwitch.note')}</p>
    </Card>
  )
}
