import { Home, Lock } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { CoachNote } from '../components/CoachNote'
import { Button } from '../components/ui'
import { useI18n } from '../lib/i18n'

/** In place of a page the family coach turned off for this person (an old link, or a page open meanwhile). */
export function TurnedOff() {
  const { t } = useI18n()
  const navigate = useNavigate()
  return (
    <div className="grid min-h-[60vh] content-center justify-items-center gap-4 p-4 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-card-2 text-ink-3">
        <Lock className="size-8" aria-hidden />
      </span>
      <h1 className="text-2xl font-extrabold">{t('turnedOff.title')}</h1>
      <p className="text-ink-2">{t('turnedOff.text')}</p>
      <CoachNote />
      <Button onClick={() => navigate('/', { replace: true })}>
        <Home className="size-5" aria-hidden /> {t('nav.home')}
      </Button>
    </div>
  )
}
