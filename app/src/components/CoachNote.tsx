import { MessageCircle } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../lib/auth'
import { useI18n } from '../lib/i18n'
import { Button } from './ui'

const READ = 'forza.coachNoteRead'

function lastRead(): string | null {
  try {
    return localStorage.getItem(READ)
  } catch {
    return null
  }
}

/**
 * What the family coach wrote to this person about what is off for them; nothing when there is no message.
 * `dismissible` (Home): until "Got it", and again when the message changes. It stays in Settings and wherever
 * something is off.
 */
export function CoachNote({ dismissible = false }: { dismissible?: boolean }) {
  const { t } = useI18n()
  const { profile } = useApp()
  const [read, setRead] = useState(lastRead)
  const note = profile?.food_logging_off?.length ? profile.coach_note : ''
  if (!note || (dismissible && read === note)) return null

  function done(text: string) {
    try {
      localStorage.setItem(READ, text)
    } catch {
      // Shown again next time: no harm.
    }
    setRead(text)
  }

  return (
    <section className="w-full rounded-3xl bg-sun-soft p-4 text-left" aria-label={t('coachNote.from')}>
      <p className="flex items-center gap-2 text-sm font-bold">
        <MessageCircle className="size-5 shrink-0 text-brand" aria-hidden /> {t('coachNote.from')}
      </p>
      <p className="mt-2 text-lg break-words whitespace-pre-line">{note}</p>
      {dismissible ? (
        <Button variant="secondary" className="mt-3 bg-card" onClick={() => done(note)}>
          {t('coachNote.gotIt')}
        </Button>
      ) : null}
    </section>
  )
}
