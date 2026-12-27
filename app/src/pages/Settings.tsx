import { ArrowUpDown, ChevronRight, HeartPulse, LogOut, Smartphone } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CoachNote } from '../components/CoachNote'
import { Button, Card, Field, Input, NumberInput, PageHeader, Segmented } from '../components/ui'
import { useApp } from '../lib/auth'
import { featureOn } from '../lib/features'
import { useI18n } from '../lib/i18n'
import { KCAL_PER_KG, paceKcal, planWeight } from '../lib/calc'
import { getWeights, useAsync } from '../lib/data'
import { WeightPlanCard } from '../components/WeightPlanCard'
import type { ActivityLevel, Goal, Locale, Pace, Profile, Sex } from '../lib/types'

export function Settings() {
  const { t, num, date } = useI18n()
  const { profile, saveProfile, signOut, session } = useApp()
  const [draft, setDraft] = useState<Profile | null>(profile)
  const weights = useAsync(() => getWeights(60), [])
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  if (!draft) return null
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => {
    setSaved(false)
    setDraft({ ...draft, [k]: v })
  }

  async function save() {
    if (!draft) return
    setBusy(true)
    try {
      const { display_name, locale, sex, birth_year, height_cm, goal, goal_pace, activity_level, target_weight_kg, workouts_per_week, steps_goal, experience, hide_training } = draft
      await saveProfile({ display_name, locale, sex, birth_year, height_cm, goal, goal_pace, activity_level, target_weight_kg, workouts_per_week, steps_goal, experience, hide_training })
      setSaved(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="grid gap-4">
      <PageHeader title={t('settings.title')} subtitle={session?.user.email} back="/" />
      <CoachNote />

      <div className="grid gap-2">
        {featureOn(profile, 'steps') ? (
      <Link to="/settings/health" className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
          <HeartPulse className="size-6 text-brand" aria-hidden />
          <span className="flex-1">
            <span className="block font-bold">{t('health.title')}</span>
            <span className="block text-sm text-ink-2">{t('settings.healthSub')}</span>
          </span>
          <ChevronRight className="size-5 text-ink-3" aria-hidden />
        </Link>
      ) : null}
        <Link to="/settings/home" className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
          <ArrowUpDown className="size-6 text-brand" aria-hidden />
          <span className="flex-1">
            <span className="block font-bold">{t('home.arrangeTitle')}</span>
            <span className="block text-sm text-ink-2">{t('home.arrangeSub')}</span>
          </span>
          <ChevronRight className="size-5 text-ink-3" aria-hidden />
        </Link>
        <Link to="/settings/install" className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
          <Smartphone className="size-6 text-brand" aria-hidden />
          <span className="flex-1">
            <span className="block font-bold">{t('install.title')}</span>
            <span className="block text-sm text-ink-2">{t('settings.installSub')}</span>
          </span>
          <ChevronRight className="size-5 text-ink-3" aria-hidden />
        </Link>
      </div>

      <Card title={t('settings.profile')}>
        <div className="grid gap-4">
          <Field label={t('onb.name')}>
            <Input value={draft.display_name} onChange={(e) => set('display_name', e.target.value)} />
          </Field>
          <Field label={t('settings.language')}>
            <Segmented<Locale>
              value={draft.locale}
              onChange={(v) => {
                // The language changes straight away, without pressing Save.
                setDraft({ ...draft, locale: v })
                void saveProfile({ locale: v })
              }}
              options={[
                { value: 'it', label: '🇮🇹 Italiano' },
                { value: 'en', label: '🇬🇧 English' },
              ]}
            />
          </Field>
          <Field label={t('settings.goal')}>
            <Segmented<Goal>
              value={draft.goal}
              onChange={(v) => set('goal', v)}
              columns={2}
              options={(['fat_loss', 'recomp', 'muscle_gain', 'maintain'] as const).map((g) => ({ value: g, label: t(`goal.${g}`) }))}
            />
          </Field>
          {draft.goal && draft.goal !== 'maintain' ? (
            <Field label={t('target.pace')} hint={t(`target.paceHint.${draft.goal}`, { kcal: num(Math.abs(paceKcal({ goal: draft.goal, goal_pace: draft.goal_pace }, planWeight(draft, weights.data ?? []) ?? 70))), kg: num(Math.abs((paceKcal({ goal: draft.goal, goal_pace: draft.goal_pace }, planWeight(draft, weights.data ?? []) ?? 70) * 7) / KCAL_PER_KG), 2) })}>
              <Segmented<Pace>
                value={draft.goal_pace ?? 'normal'}
                onChange={(v) => set('goal_pace', v)}
                options={(['slow', 'normal', 'fast'] as const).map((p) => ({ value: p, label: t(`paceName.${p}`) }))}
              />
            </Field>
          ) : null}
          <Field label={t('onb.activityTitle')}>
            <select
              value={draft.activity_level ?? 'light'}
              onChange={(e) => set('activity_level', e.target.value as ActivityLevel)}
              className="h-12 w-full rounded-2xl border border-line bg-card px-3"
            >
              {(['sedentary', 'light', 'moderate', 'active', 'very_active'] as const).map((a) => (
                <option key={a} value={a}>
                  {t(`activity.${a}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('onb.sex')}>
            <Segmented<Sex>
              value={draft.sex}
              onChange={(v) => set('sex', v)}
              options={[
                { value: 'female', label: t('onb.female') },
                { value: 'male', label: t('onb.male') },
              ]}
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t('onb.birthYear')}>
              <NumberInput decimals={false} value={draft.birth_year} onChange={(v) => set('birth_year', v)} />
            </Field>
            <Field label={t('onb.height')}>
              <NumberInput decimals={false} value={draft.height_cm} onChange={(v) => set('height_cm', v)} />
            </Field>
            <Field label={t('onb.weightTarget')}>
              <NumberInput value={draft.target_weight_kg} onChange={(v) => set('target_weight_kg', v)} />
            </Field>
            <Field label={t('settings.stepsGoal')}>
              <NumberInput decimals={false} value={draft.steps_goal} onChange={(v) => set('steps_goal', v ?? 7000)} />
            </Field>
          </div>
          <WeightPlanCard profile={draft} weightKg={planWeight(draft, weights.data ?? [])} />
          {featureOn(profile, 'workouts') ? (
      <Field label={t('settings.training')} hint={t('settings.trainingHint')}>
            <Segmented<'show' | 'hide'>
              value={draft.hide_training ? 'hide' : 'show'}
              onChange={(v) => {
                // Like the language, this applies straight away: the menu changes under the finger.
                set('hide_training', v === 'hide')
                void saveProfile({ hide_training: v === 'hide' })
              }}
              options={[
                { value: 'show', label: t('settings.trainingShow') },
                { value: 'hide', label: t('settings.trainingHide') },
              ]}
            />
          </Field>
      ) : null}
          {featureOn(profile, 'food') ? (
      <Field label={t('settings.nudges')} hint={t('settings.nudgesHint')}>
            <Segmented<'on' | 'off'>
              value={draft.nudges_off ? 'off' : 'on'}
              onChange={(v) => {
                set('nudges_off', v === 'off')
                void saveProfile({ nudges_off: v === 'off' })
              }}
              options={[
                { value: 'on', label: t('settings.nudgesOn') },
                { value: 'off', label: t('settings.nudgesOff') },
              ]}
            />
          </Field>
      ) : null}
          {featureOn(profile, 'food') ? (
      <Field label={t('settings.salt')} hint={t('settings.saltHint')}>
            <Segmented<'show' | 'hide'>
              value={draft.track_salt ? 'show' : 'hide'}
              onChange={(v) => {
                set('track_salt', v === 'show')
                void saveProfile({ track_salt: v === 'show' })
              }}
              options={[
                { value: 'hide', label: t('settings.saltHide') },
                { value: 'show', label: t('settings.saltShow') },
              ]}
            />
          </Field>
      ) : null}
          {/* A page for the curious: the energy used and the weight trend, week by week. Off unless turned on. */}
          {featureOn(profile, 'progress') ? (
      <Field label={t('trend.setting')} hint={t('trend.settingHint')}>
            <Segmented<'show' | 'hide'>
              value={draft.show_energy_trend ? 'show' : 'hide'}
              onChange={(v) => {
                set('show_energy_trend', v === 'show')
                void saveProfile({ show_energy_trend: v === 'show' })
              }}
              options={[
                { value: 'hide', label: t('settings.saltHide') },
                { value: 'show', label: t('settings.saltShow') },
              ]}
            />
          </Field>
      ) : null}
          {draft.show_energy_trend && featureOn(profile, 'progress') ? (
            <Link to="/check/energy" className="flex items-center gap-2 font-semibold text-brand-ink">
              {t('trend.open')} <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
          {/* Meals the person usually does not have (intermittent fasting): not asked about, not suggested. */}
          {featureOn(profile, 'food') ? (
      <Field label={t('settings.skipMeals')} hint={t('settings.skipMealsHint')}>
            <div className="flex flex-wrap gap-2">
              {(['breakfast', 'lunch', 'dinner'] as const).map((m) => {
                const on = (draft.skip_meals ?? []).includes(m)
                return (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={on}
                    onClick={() => {
                      const next = on ? (draft.skip_meals ?? []).filter((x) => x !== m) : [...(draft.skip_meals ?? []), m]
                      set('skip_meals', next)
                      void saveProfile({ skip_meals: next })
                    }}
                    className={`min-h-11 rounded-xl border-2 px-3 font-semibold ${on ? 'border-sky bg-sky-soft' : 'border-line bg-card text-ink-2'}`}
                  >
                    {t(`meal.${m}`)}
                  </button>
                )
              })}
            </div>
          </Field>
      ) : null}
          {featureOn(profile, 'workouts') ? (
      <Field label={t('onb.perWeek')}>
            <Segmented<number>
              value={draft.workouts_per_week}
              onChange={(v) => set('workouts_per_week', v)}
              options={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: String(n) }))}
            />
          </Field>
      ) : null}
          <Button size="lg" block onClick={save} loading={busy}>
            {saved ? t('settings.saved') : t('common.save')}
          </Button>
        </div>
      </Card>

      <Card title={t('settings.about')}>
        <p className="text-ink-2">{t('settings.aboutText')}</p>
        <a href="https://github.com/gabripo/forza" target="_blank" rel="noreferrer" className="mt-2 inline-block font-semibold text-brand-ink">
          github.com/gabripo/forza
        </a>
        {/* Which version this phone has: a new one comes when the app is opened again. */}
        <p className="mt-2 text-sm text-ink-3">{t('settings.version', { date: date(__APP_BUILD__, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) })}</p>
      </Card>

      <Button variant="danger" size="lg" onClick={() => window.confirm(t('settings.signOutConfirm')) && signOut()}>
        <LogOut className="size-5" aria-hidden /> {t('settings.signOut')}
      </Button>
    </div>
  )
}
