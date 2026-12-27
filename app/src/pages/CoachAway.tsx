import { CheckCircle2, Palmtree, Scale, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { CoachNote } from '../components/CoachNote'
import { LogWeightSheet } from '../components/LogWeightSheet'
import { Button, Card, Loading } from '../components/ui'
import { WeightHistory } from '../components/WeightHistory'
import { useApp } from '../lib/auth'
import { localDay } from '../lib/calc'
import { deleteWeight, getWeights, useAsync } from '../lib/data'
import { useI18n } from '../lib/i18n'

/**
 * The whole app, for someone the family coach turned everything off for: the message, and the weigh-in of every
 * morning with its history. It looks again every minute (and when the app comes back on screen, see lib/auth), so the
 * app opens by itself once it is turned on.
 */
export function CoachAway() {
  const { t, kg } = useI18n()
  const { refreshProfile } = useApp()
  const { data, loading, error, reload } = useAsync(() => getWeights(3650), [])
  const [logOpen, setLogOpen] = useState(false)

  useEffect(() => {
    const look = () => {
      if (document.visibilityState !== 'visible') return
      void refreshProfile().catch(() => {})
    }
    // Back on screen the next morning: today's weigh-in is asked for, not yesterday's shown.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    const timer = window.setInterval(look, 60_000)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refreshProfile, reload])

  if (loading && !data) return <Loading />
  const weights = data ?? []
  const today = localDay(new Date())
  const todays = weights.filter((w) => localDay(new Date(w.measured_at)) === today)
  const last = weights.at(-1)

  async function remove(id: number) {
    if (!window.confirm(t('weights.confirmDelete'))) return
    await deleteWeight(id)
    void reload()
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-xl content-start gap-4 px-4 pt-8 pb-10">
      <header className="grid justify-items-center gap-3 text-center">
        <span className="grid size-20 place-items-center rounded-full bg-sun-soft">
          <Palmtree className="size-10 text-brand" aria-hidden />
        </span>
        <h1 className="text-3xl font-extrabold">{t('away.title')}</h1>
        <p className="text-lg text-ink-2">{t('away.text')}</p>
      </header>
      <CoachNote />

      <Card title={t(todays.length ? 'away.done' : 'away.weigh')}>
        {todays.length ? (
          <ul className="grid gap-1">
            {todays.map((w) => (
              <li key={w.id} className="flex items-center gap-3">
                <CheckCircle2 className="size-6 shrink-0 text-leaf" aria-hidden />
                <span className="flex-1 text-2xl font-extrabold tabular">{kg(Number(w.weight_kg))} kg</span>
                {/* Typed wrong: taken away, and logged again. */}
                {w.id && w.source === 'manual' ? (
                  <button onClick={() => void remove(w.id!)} className="grid size-11 place-items-center text-ink-3" aria-label={t('common.delete')}>
                    <Trash2 className="size-5" aria-hidden />
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <div className="grid gap-3">
            <p className="text-ink-2">{t('weight.conditions')}</p>
            <Button size="lg" block onClick={() => setLogOpen(true)}>
              <Scale className="size-5" aria-hidden /> {t('weight.log')}
            </Button>
          </div>
        )}
        {error ? (
          <p className="mt-3 rounded-2xl bg-sun-soft p-3 text-sm" role="alert">
            {t('away.offline')}
          </p>
        ) : null}
      </Card>

      {weights.length > 1 ? (
        <Card>
          <WeightHistory weights={weights} />
        </Card>
      ) : null}
      <LogWeightSheet open={logOpen} onClose={() => setLogOpen(false)} onSaved={() => void reload()} last={last ? Math.round(Number(last.weight_kg) * 10) / 10 : null} />
    </main>
  )
}
