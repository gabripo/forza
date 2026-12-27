import { useState } from 'react'
import { COACH_NOTE_MAX as MAX } from '../../../shared/coach-switches.mjs'
import { setCoachNote } from '../lib/data'
import { useI18n } from '../lib/i18n'
import { Button, Sheet } from './ui'

/** The family coach writes to one person why something is off for them. Mounted when opened, so it starts from `note`. */
export function CoachNoteSheet({ person, onClose, onSaved }: { person: { id: string; name: string; note: string }; onClose: () => void; onSaved: () => Promise<unknown> }) {
  const { t } = useI18n()
  const [text, setText] = useState(person.note)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  async function save(note: string) {
    setBusy(true)
    setFailed(false)
    try {
      await setCoachNote(person.id, note)
      await onSaved()
      onClose()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <Sheet open onClose={onClose} title={t('coachNote.ask', { name: person.name })}>
      <div className="grid gap-3">
        <p className="text-ink-2">{t('coachNote.hint', { name: person.name })}</p>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={MAX}
          aria-label={t('coachNote.label', { name: person.name })}
          placeholder={t('coachNote.placeholder')}
          className="w-full rounded-2xl border border-line bg-card p-3 text-lg outline-none focus:border-sky"
        />
        <p className="text-right text-xs text-ink-3 tabular">
          {text.length}/{MAX}
        </p>
        {failed ? (
          <p className="rounded-2xl bg-danger-soft p-3 text-sm" role="alert">
            {t('coachNote.failed')}
          </p>
        ) : null}
        <Button size="lg" block loading={busy} disabled={!text.trim() || text.trim() === person.note} onClick={() => void save(text.trim())}>
          {t('coachNote.send')}
        </Button>
        {person.note ? (
          <Button variant="ghost" block disabled={busy} onClick={() => void save('')}>
            {t('coachNote.remove')}
          </Button>
        ) : (
          <Button variant="ghost" block disabled={busy} onClick={onClose}>
            {t('coachNote.skip')}
          </Button>
        )}
      </div>
    </Sheet>
  )
}
