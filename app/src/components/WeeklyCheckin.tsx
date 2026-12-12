import { CalendarCheck } from 'lucide-react'
import { useState } from 'react'
import { useApp } from '../lib/auth'
import { basisNow, weeklyCheckin, type Energy } from '../lib/energy'
import { useI18n } from '../lib/i18n'
import type { BodyWeight } from '../lib/types'
import { Button, Card } from './ui'

/**
 * The weekly check-in: once a week the targets are looked at again. The energy the body uses is worked out every
 * day (steps, workouts, food log and weigh-ins); the calorie and macro targets follow it once a week, here, so they
 * stay still for a week and do not jump with each day's numbers. Shows what moved since the last check-in and the
 * new targets; "Keep" leaves them as they are for another week.
 */
export function WeeklyCheckinCard({ energy, weights, onDone }: { energy: Energy; weights: BodyWeight[]; onDone?: () => void }) {
  const { t, num, kg, date } = useI18n()
  const { profile, saveProfile } = useApp()
  const [busy, setBusy] = useState(false)
  if (!profile || !energy.checkinDue || !energy.basis) return null
  const c = weeklyCheckin(profile, energy, weights)
  const since = c.since!
  const signed = (n: number, d = 0) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${num(Math.abs(n), d)}`

  async function close(apply: boolean) {
    if (!profile) return
    setBusy(true)
    try {
      const at = new Date()
      await saveProfile(
        apply
          ? { target_basis: basisNow(energy, at), kcal_adjust: c.adjust, kcal_checkin_at: at.toISOString() }
          : // Kept: the same numbers for another week.
            { target_basis: { at: at.toISOString(), tdee: since.tdee, weight_kg: since.weightKg }, kcal_checkin_at: at.toISOString() },
      )
      onDone?.()
    } finally {
      setBusy(false)
    }
  }

  const rows: [string, string, string][] = [
    [t('checkin.kcal'), `${num(c.current.kcal)}`, `${num(c.proposed.kcal)} kcal`],
    [t('macro.protein'), `${num(c.current.protein_g)}`, `${num(c.proposed.protein_g)} g`],
    [t('macro.carbs'), `${num(c.current.carbs_g)}`, `${num(c.proposed.carbs_g)} g`],
    [t('macro.fat'), `${num(c.current.fat_g)}`, `${num(c.proposed.fat_g)} g`],
  ]
  const pace = c.nudge.actualKgPerWeek
  const oldAdjust = profile.kcal_adjust ?? 0

  return (
    <Card tone="sky">
      <p className="flex items-center gap-2 text-sm font-semibold tracking-wide text-sky uppercase">
        <CalendarCheck className="size-5" aria-hidden /> {t('checkin.title')}
      </p>
      <p className="mt-1 text-ink-2">{t('checkin.since', { date: date(since.at, { day: 'numeric', month: 'long' }) })}</p>
      <ul className="mt-2 grid gap-1">
        <li>
          🔥 {t('checkin.energy', { before: num(since.tdee), now: num(c.tdee), change: signed(c.tdee - since.tdee) })}
          <span className="block text-sm text-ink-3">{t(c.measured ? 'checkin.energyMeasured' : 'checkin.energyFormula')}</span>
        </li>
        <li>
          ⚖️ {t('checkin.weight', { before: kg(since.weightKg), now: kg(c.weightKg), change: signed(c.weightKg - since.weightKg, 1) })}
          {pace !== null ? <span className="block text-sm text-ink-3">{t('checkin.pace', { actual: signed(pace, 2), goal: signed(c.nudge.goalKgPerWeek, 2) })}</span> : null}
        </li>
      </ul>

      {c.same ? (
        <p className="mt-3 font-semibold">{t('checkin.same')}</p>
      ) : (
        <table className="mt-3 w-full text-left tabular">
          <thead>
            <tr className="text-sm text-ink-3">
              <th className="font-normal" />
              <th className="text-right font-normal">{t('checkin.now')}</th>
              <th className="text-right font-normal">{t('checkin.new')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, before, after]) => (
              <tr key={label}>
                <td>{label}</td>
                <td className="text-right text-ink-2">{before}</td>
                <td className="text-right font-bold">{after}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {/* Why the calories move beyond the energy: the weekly correction from the scale, or why it is gone. */}
      {c.measured ? (
        oldAdjust ? <p className="mt-2 text-sm text-ink-2">{t('checkin.adjustGone', { kcal: signed(oldAdjust) })}</p> : null
      ) : c.adjust !== oldAdjust ? (
        <p className="mt-2 text-sm text-ink-2">
          {t(`kcalCheckin.${c.nudge.verdict}`)} {t('checkin.adjust', { kcal: signed(c.adjust - oldAdjust) })}
        </p>
      ) : c.nudge.verdict === 'not_enough_data' ? (
        <p className="mt-2 text-sm text-ink-2">{t('kcalCheckin.notEnough')}</p>
      ) : null}
      <p className="mt-2 text-xs text-ink-3">{t('checkin.how')}</p>

      <div className="mt-3 flex flex-wrap gap-2">
        {c.same ? (
          <Button onClick={() => void close(true)} loading={busy}>
            {t('kcalCheckin.ok')}
          </Button>
        ) : (
          <>
            <Button onClick={() => void close(true)} loading={busy}>
              {t('checkin.apply')}
            </Button>
            <Button variant="secondary" onClick={() => void close(false)} disabled={busy}>
              {t('checkin.keep')}
            </Button>
          </>
        )}
      </div>
    </Card>
  )
}
