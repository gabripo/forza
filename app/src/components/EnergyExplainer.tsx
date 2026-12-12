import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ACTIVITY_FACTOR, ageFrom } from '../lib/calc'
import { CHECKIN_DAYS, type Energy } from '../lib/energy'
import { useI18n } from '../lib/i18n'
import { explainTargets } from '../lib/targetsExplain'
import type { Profile } from '../lib/types'

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="grid gap-2">
      <h3 className="flex items-center gap-2 font-bold">
        <span className="grid size-7 shrink-0 place-items-center rounded-full bg-brand text-sm text-white">{n}</span>
        {title}
      </h3>
      <div className="grid gap-2 pl-9">{children}</div>
    </section>
  )
}

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <li className={`flex justify-between gap-3 ${strong ? 'border-t border-line pt-2 font-bold' : ''}`}>
      <span>{label}</span>
      <b className="shrink-0 tabular">{value}</b>
    </li>
  )
}

function LessonLink({ to, emoji, label }: { to: string; emoji: string; label: string }) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-2xl border border-line bg-card px-3 py-2.5 font-semibold">
      <span className="text-xl" aria-hidden>
        {emoji}
      </span>
      <span className="flex-1">{label}</span>
      <ChevronRight className="size-5 text-ink-3" aria-hidden />
    </Link>
  )
}

/**
 * Explains the daily calorie target step by step, with the person's own numbers.
 * Every figure comes from lib/calc.ts, so what is shown here is exactly what the app uses.
 */
export function EnergyExplainer({ energy, profile }: { energy: Energy; profile: Profile }) {
  const { t, num, kg, date } = useI18n()
  // The steps work out today's numbers; the targets in use are the last weekly check-in's (said at the top).
  const { tdee } = energy
  const targets = energy.live ?? energy.targets
  const inUse = energy.targets
  const next = energy.basis ? new Date(new Date(energy.basis.at).getTime() + CHECKIN_DAYS * 86_400_000) : null
  const goal = profile.goal ?? 'maintain'
  const age = ageFrom(profile.birth_year)
  const height = profile.height_cm ?? 170
  const female = profile.sex === 'female'
  const level = profile.activity_level ?? 'light'
  const kcal = (n: number) => `${num(n)} kcal`
  const signed = (n: number) => `${n > 0 ? '+' : '−'}${num(Math.abs(n))} kcal`
  const signedNum = (n: number) => `${n >= 0 ? '+' : '−'}${num(Math.abs(n), 1)}`
  const pace = profile.goal_pace ?? 'normal'
  const x = explainTargets(profile, energy)
  const m = energy.measured
  const offset = x.goal.kcal
  const floor = x.floor.kcal
  const floored = x.floor.applied
  const bws = profile.kcal_source === 'bws' && profile.bws_targets?.kcal ? profile.bws_targets : null
  const range = (r?: [number, number]) => (r ? `${num(r[0])}–${num(r[1])}` : '')

  return (
    <div className="grid gap-5">
      <p>{t('food.explain.intro')}</p>
      {energy.basis && next ? (
        <p className="rounded-2xl bg-sky-soft p-3 text-sm">
          {t('food.explain.inUse', {
            date: date(energy.basis.at, { day: 'numeric', month: 'long' }),
            kcal: num(inUse.kcal),
            protein: num(inUse.protein_g),
            carbs: num(inUse.carbs_g),
            fat: num(inUse.fat_g),
            tdee: num(energy.basis.tdee),
            kg: kg(energy.basis.weightKg),
          })}{' '}
          {energy.checkinDue
            ? t('food.explain.inUseDue', { live: num(targets.kcal) })
            : targets.kcal !== inUse.kcal || targets.protein_g !== inUse.protein_g
            ? t('food.explain.inUseNext', { live: num(targets.kcal), next: date(next, { weekday: 'long', day: 'numeric', month: 'long' }) })
            : t('food.explain.inUseSame', { next: date(next, { weekday: 'long', day: 'numeric', month: 'long' }) })}
        </p>
      ) : null}

      <Step n={1} title={t('food.explain.s0')}>
        {x.weight.source === 'start' ? (
          <p className="text-ink-2">{t('food.explain.s0start')}</p>
        ) : (
          <>
            <p className="text-ink-2">{t('food.explain.s0text')}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              {x.weight.recent.map((r) => (
                <Row key={r.day} label={`${date(`${r.day}T12:00`)}: ${kg(r.kg)} kg`} value={t('food.explain.s0trend', { trend: kg(r.trend) })} />
              ))}
              <Row label={t('food.explain.s0used')} value={`${kg(x.weight.kg)} kg`} strong />
            </ul>
            <p className="font-mono text-xs text-ink-3">{t('food.explain.s0formula')}</p>
          </>
        )}
        <p className="text-ink-2">{t('food.explain.s0perKg')}</p>
        <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
          <Row label={t('food.explain.perTdee')} value={`${signedNum(x.weight.perKg.tdee)} kcal`} />
          {x.weight.perKg.kcal !== null ? <Row label={t('food.explain.perKcal')} value={`${signedNum(x.weight.perKg.kcal)} kcal`} /> : <Row label={t('food.explain.perKcalFixed')} value="" />}
          {x.weight.perKg.protein ? <Row label={t('food.explain.perProtein')} value={`${signedNum(x.weight.perKg.protein)} g`} /> : <Row label={t('food.explain.perProteinFlat')} value="" />}
        </ul>
        <p className="text-sm text-ink-3">{t('food.explain.s0note')}</p>
      </Step>

      <Step n={2} title={t('food.explain.s1')}>
        <p className="text-ink-2">{t('food.explain.s1text')}</p>
        <p className="rounded-2xl bg-card-2 p-3 text-sm tabular">
          10 × {kg(energy.weightKg)} kg + {num(6.25, 2)} × {num(height)} cm − 5 × {age} {t('food.explain.years')} {female ? '− 161' : '+ 5'} ={' '}
          <b>{kcal(x.rest.mifflin)}</b>
        </p>
        {x.rest.lean !== null && x.rest.fatPct !== null ? (
          <>
            <p className="text-ink-2">{t('food.explain.s1lean', { pct: num(x.rest.fatPct, 1) })}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm tabular">
              <Row label={`370 + 21.6 × ${kg(energy.weightKg * (1 - x.rest.fatPct / 100))} kg`} value={kcal(x.rest.lean)} />
              <Row label={t('food.explain.s1avg')} value={kcal(x.rest.used)} strong />
            </ul>
          </>
        ) : null}
        <p className="text-sm text-ink-3">{t('food.explain.s1note')}</p>
      </Step>

      <Step n={3} title={t('food.explain.s2')}>
        {tdee.method === 'activity_level' ? (
          <>
            <p className="text-ink-2">{t('food.explain.s2level', { level: t(`activity.${level}`) })}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={`${kcal(tdee.bmr)} × ${num(ACTIVITY_FACTOR[level], 3)}`} value={kcal(tdee.formula)} strong />
            </ul>
            <p className="text-sm text-ink-3">{t('food.explain.s2levelNote')}</p>
          </>
        ) : (
          <>
            <p className="text-ink-2">{t('food.explain.s2measured')}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={t('food.explain.bmr')} value={kcal(tdee.bmr)} />
              <Row label={t('food.explain.daily')} value={`+${kcal(Math.round(tdee.bmr * 0.2))}`} />
              <Row label={t('food.explain.steps', { n: num(energy.avgSteps ?? 0) })} value={`+${kcal(tdee.stepsKcal)}`} />
              <Row
                label={t('food.explain.training', { n: num(energy.workoutsPerWeek, 1), min: num(energy.avgWorkoutMinutes) })}
                value={`+${kcal(tdee.trainingKcal)}`}
              />
              <Row label={t('food.explain.formula')} value={kcal(tdee.formula)} strong />
            </ul>
            <p className="text-sm text-ink-3">{t('food.explain.s2note')}</p>
          </>
        )}
      </Step>

      <Step n={4} title={t('food.explain.s3')}>
        {m ? (
          <>
            <p className="text-ink-2">{t('food.explain.s3done', { days: m.days, weighIns: m.weighIns })}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={<>{t('food.explain.mEaten', { days: m.days })}<br /><span className="text-ink-3">{t('food.explain.mSpread', { sd: num(m.sdKcal) })}</span></>} value={kcal(m.avgKcal)} />
              <Row label={t('food.explain.mWeight', { n: m.weighIns })} value={t('food.explain.mWeightValue', { kg: `${m.kgPerWeek > 0 ? '+' : m.kgPerWeek < 0 ? '−' : ''}${num(Math.abs(m.kgPerWeek), 2)}` })} />
              {/* From the measured value itself, so the rows add up exactly (the kg a week above is rounded). */}
              <Row label={t(m.value >= m.avgKcal ? 'food.explain.mFromBody' : 'food.explain.mStored', { kg: num(Math.abs(m.value - m.avgKcal) / 7700, 3) })} value={signed(m.value - m.avgKcal)} />
              <Row label={<>{t('food.explain.mValue')}<br /><span className="text-ink-3">{t('food.explain.mRange', { lo: num(m.value - m.sd), hi: num(m.value + m.sd) })}</span></>} value={`${kcal(m.value)} ± ${num(m.sd)}`} strong />
            </ul>
            <div className="grid gap-2 rounded-2xl border border-line p-3 text-sm">
              <p className="font-semibold">{t('food.explain.relTitle', { level: t(`food.explain.rel.${m.reliability}`) })}</p>
              <p className="text-ink-2">{t('food.explain.relText', { sd: num(m.sd) })}</p>
              <ul className="grid gap-1">
                <Row label={t('food.explain.relIntake', { sd: num(m.sdKcal), days: m.days })} value={`± ${num(m.parts.intake)}`} />
                <Row label={t('food.explain.relWeight', { kg: num(m.scatterKg, 2) })} value={`± ${num(m.parts.weight)}`} />
                <Row label={t('food.explain.relLogging')} value={`± ${num(m.parts.logging)}`} />
              </ul>
              <p className="text-ink-3">{t('food.explain.relHow')}</p>
            </div>
            {tdee.adaptive ? (
              <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
                <Row label={<>{t('food.explain.formulaRow')}<br /><span className="text-ink-3">{t('food.explain.formulaSd', { sd: num(m.formulaSd) })}</span></>} value={kcal(tdee.formula)} />
                <Row label={t('food.explain.mValue')} value={kcal(tdee.adaptive)} />
                <Row label={t('food.explain.share', { p: Math.round(tdee.adaptiveWeight * 100) })} value="" />
                <Row label={t('food.explain.blend')} value={kcal(tdee.tdee)} strong />
              </ul>
            ) : (
              <p className="text-sm text-ink-3">{t('food.explain.implausible', { kcal: num(tdee.formula) })}</p>
            )}
          </>
        ) : (
          <p className="text-ink-2">{t('food.explain.s3todo', { min: x.measured.need.days, minW: x.measured.need.weighIns, span: x.measured.need.spanDays, days: energy.loggedFoodDays, weighIns: energy.weighIns })}</p>
        )}
        {/* The formulas, for whoever wants them. */}
        <details className="rounded-2xl bg-card-2 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">{t('food.explain.formulas')}</summary>
          <div className="mt-2 grid gap-2 font-mono text-xs leading-relaxed">
            <p>{t('food.explain.fMeasured')}</p>
            <p>{t('food.explain.fWeight')}</p>
            <p>{t('food.explain.fBlend')}</p>
          </div>
          <p className="mt-2 text-ink-2">{t('food.explain.fWhy')}</p>
        </details>
        {energy.leftOutDays ? <p className="text-sm text-ink-3">{t('food.explain.leftOut', { n: energy.leftOutDays })}</p> : null}
        <p className="text-sm text-ink-3">{t('food.explain.s3note')}</p>
        {/* The lessons behind this step: why it takes weeks, and why the formula cannot know everyone. */}
        <LessonLink to="/learn/tdee_weeks" emoji="📅" label={t('food.explain.whyWeeks')} />
        <LessonLink to="/learn/tdee_people" emoji="👥" label={t('food.explain.sameWeight')} />
      </Step>

      <Step n={5} title={t('food.explain.s4', { goal: t(`goal.${goal}`) })}>
        <p className="text-ink-2">{t(`food.explain.goal.${goal}`)}</p>
        {profile.kcal_source === 'manual' && profile.kcal_target ? (
          <>
            <p className="rounded-2xl bg-sky-soft p-3 text-sm">{t('food.explain.byHand')}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={t('food.explain.tdee')} value={kcal(tdee.tdee)} />
              <Row label={t('food.explain.byHandRow')} value={kcal(targets.kcal)} strong />
            </ul>
          </>
        ) : bws ? (
          <>
            <p className="rounded-2xl bg-sky-soft p-3 text-sm">{t('food.explain.bws', { range: range(bws.kcal) })}</p>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={t('food.explain.bwsRow', { range: range(bws.kcal) })} value={kcal(targets.kcal)} strong />
            </ul>
          </>
        ) : (
          <>
            <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
              <Row label={t('food.explain.tdee')} value={kcal(tdee.tdee)} />
              {goal !== 'maintain' ? <Row label={t('food.explain.paceRow', { goal: t(`goal.${goal}`), pace: t(`pace.${pace}`) })} value={signed(offset)} /> : null}
              {goal === 'fat_loss' ? (
                <li className="text-xs text-ink-3">
                  {t(x.goal.capped ? 'food.explain.lossCapped' : 'food.explain.lossCalc', { pct: num(x.goal.lossPctPerWeek ?? 0, 2), weight: kg(energy.weightKg), kg: num(Math.abs(x.goal.kgPerWeek), 2) })}
                </li>
              ) : null}
              {profile.kcal_adjust ? <Row label={t('food.explain.checkins')} value={signed(profile.kcal_adjust)} /> : null}
              {profile.kcal_manual ? <Row label={t('food.explain.manual')} value={signed(profile.kcal_manual)} /> : null}
              {floored ? <Row label={t('food.explain.floor', { kcal: num(floor) })} value={kcal(floor)} /> : null}
              <Row label={t('food.explain.target', { goal: t(`goal.${goal}`) })} value={kcal(targets.kcal)} strong />
              <Row label={t('food.explain.range')} value={`${range(targets.ranges.kcal)} kcal`} />
            </ul>
            <p className="text-sm text-ink-3">{t('food.explain.s4note')}</p>
          </>
        )}
      </Step>

      <Step n={6} title={t('food.explain.s5')}>
        {/* Every target is a range; the app shows its middle everywhere else. */}
        <ul className="grid gap-2 rounded-2xl bg-card-2 p-3 text-sm">
          <Row label={t('food.explain.rangeOf', { what: t('macro.kcal') })} value={`${range(targets.ranges.kcal)} kcal · ${num(targets.kcal)}`} />
          <Row label={t('food.explain.rangeOf', { what: t('macro.protein') })} value={`${range(targets.ranges.protein_g)} g · ${num(targets.protein_g)} g`} />
          <Row label={t('food.explain.rangeOf', { what: t('macro.fat') })} value={`${range(targets.ranges.fat_g)} g · ${num(targets.fat_g)} g`} />
          <Row label={t('food.explain.rangeOf', { what: t('macro.carbs') })} value={`${range(targets.ranges.carbs_g)} g · ${num(targets.carbs_g)} g`} />
          <Row label={t('food.explain.atLeast', { what: t('macro.fiber') })} value={`${num(targets.fiber_g)} g`} />
          <Row label={t('food.explain.atMost', { what: t('macro.satfat') })} value={`${num(targets.satfat_g)} g`} />
          {profile.track_salt ? <Row label={t('food.explain.atMost', { what: t('macro.salt') })} value={`${num(targets.salt_g)} g`} /> : null}
        </ul>
        <p className="text-sm text-ink-3">{t('food.explain.rangesNote')}</p>
        <p className="text-sm text-ink-3">
          {t('food.explain.s5calc', {
            perKg: num(x.protein.perKg, 1),
            refKg: kg(x.protein.refKg),
            fat: num(x.fat.pct),
            fatLow: num(x.fat.pct - 5),
            fatHigh: num(x.fat.pct + 5),
            band: num(x.kcal.band),
          })}
        </p>
        <p className="text-sm text-ink-3">{t(`food.explain.s5note.${goal}`)}</p>
        {x.tuned.length ? <p className="rounded-2xl bg-sky-soft p-3 text-sm">{t('food.explain.tuned')}</p> : null}
      </Step>

      <p className="text-sm text-ink-3">{t('onb.disclaimer')}</p>
    </div>
  )
}
