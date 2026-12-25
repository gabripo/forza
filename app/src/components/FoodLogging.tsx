import { Lock } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getFamilyFoodLogging, setFoodLogging, useAsync } from '../lib/data'
import { useI18n } from '../lib/i18n'
import { Button, Card, Segmented } from './ui'

/**
 * For the family coach, at the bottom of the Food page: who in the family logs their own food. Turned off, only
 * the coach adds that person's meals (from the family page); the person sees their food read-only.
 */
export function FamilyFoodLoggingCard() {
  const { t } = useI18n()
  const q = useAsync(getFamilyFoodLogging, [])
  const [busy, setBusy] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  if (!q.data?.length) return null

  async function change(id: string, on: boolean) {
    setBusy(id)
    setFailed(false)
    try {
      await setFoodLogging(id, on)
      await q.reload()
    } catch {
      setFailed(true)
    } finally {
      setBusy(null)
    }
  }

  return (
    <Card title={t('foodLogging.title')}>
      <p className="mb-3 text-sm text-ink-2">{t('foodLogging.intro')}</p>
      <ul className="grid gap-3">
        {q.data.map((p) => (
          <li key={p.id} className="grid gap-1">
            <span className="font-semibold">{p.name}</span>
            <div className={busy === p.id ? 'pointer-events-none opacity-60' : undefined} aria-busy={busy === p.id}>
              <Segmented<'on' | 'off'>
                value={p.off ? 'off' : 'on'}
                onChange={(v) => void change(p.id, v === 'on')}
                options={[
                  { value: 'on', label: t('foodLogging.on') },
                  { value: 'off', label: t('foodLogging.off') },
                ]}
              />
            </div>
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

/** For someone whose food logging is off: who logs their meals now. */
export function FoodLoggingOffCard() {
  const { t } = useI18n()
  return (
    <div className="flex items-start gap-3 rounded-3xl border border-line bg-card-2 p-3">
      <Lock className="mt-0.5 size-5 shrink-0 text-ink-3" aria-hidden />
      <p className="text-sm">
        <b className="block">{t('foodLogging.offTitle')}</b>
        <span className="text-ink-2">{t('foodLogging.offText')}</span>
      </p>
    </div>
  )
}

/** The pages that log food, opened anyway (an old link, a card): what to do instead. */
export function FoodLoggingOffPage() {
  const { t } = useI18n()
  const navigate = useNavigate()
  return (
    <div className="grid gap-4 pt-4">
      <FoodLoggingOffCard />
      <Button variant="secondary" onClick={() => navigate('/food', { replace: true })}>
        {t('foodLogging.back')}
      </Button>
    </div>
  )
}
