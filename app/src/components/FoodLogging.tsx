import { Lock, Users } from 'lucide-react'
import { type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { useApp } from '../lib/auth'
import { featureOn } from '../lib/features'
import { useI18n } from '../lib/i18n'
import { CoachNote } from './CoachNote'
import { LogForPicker, useLogFor } from './LogFor'
import { Button, Loading, PageHeader } from './ui'

/** For someone who does not log their own food: why, and the way to log for the others when they still can. */
export function FoodLoggingOffCard() {
  const { t } = useI18n()
  const { profile } = useApp()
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
      <CoachNote />
      {logFor.people.length ? (
        <Button variant="secondary" className="border border-ink-3 bg-card" onClick={() => navigate(featureOn(profile, 'family') ? '/family' : '/food/add')}>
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
  return featureOn(profile, 'own') ? children : <LogForOthersOnly>{children}</LogForOthersOnly>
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
