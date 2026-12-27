import { ArrowDown, ArrowUp, Eye, EyeOff, RotateCcw } from 'lucide-react'
import { Button, Card, PageHeader } from '../components/ui'
import { useApp } from '../lib/auth'
import { useIsFamilyCoach } from '../lib/family'
import { featureOn, HOME_FEATURE, noTraining } from '../lib/features'
import { useI18n } from '../lib/i18n'
import { HOME_SECTIONS, homeHidden, homeOrder } from '../../../shared/home-sections.mjs'

/**
 * Arrange the Home page: show or hide each section, and move it up or down with big arrows (easier than dragging
 * for older hands). Every change is saved at once; the coach can do the same from Forza! Coach.
 */
export function HomeOrder() {
  const { t, locale } = useI18n()
  const { profile, saveProfile } = useApp()
  const familyCoach = useIsFamilyCoach()
  if (!profile) return null
  const order = homeOrder(profile.home_order)
  const hidden = homeHidden(profile.home_hidden)
  // Training sections are not listed for people who hide training, nor the family for anyone but the family coach:
  // they keep their place, unseen.
  const shown = order.filter((id) => {
    const s = HOME_SECTIONS.find((x) => x.id === id)
    return !(noTraining(profile) && s?.training) && !(HOME_FEATURE[id] && !featureOn(profile, HOME_FEATURE[id])) && !(s?.coach && !familyCoach) && !(s?.energy && !profile.show_energy_trend)
  })

  function toggle(id: string) {
    void saveProfile({ home_hidden: hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id] })
  }

  function move(id: string, by: -1 | 1) {
    const i = shown.indexOf(id)
    const other = shown[i + by]
    if (!other) return
    const next = [...order]
    const a = next.indexOf(id)
    const b = next.indexOf(other)
    ;[next[a], next[b]] = [next[b], next[a]]
    void saveProfile({ home_order: next })
  }

  return (
    <div className="grid gap-4">
      <PageHeader title={t('home.arrangeTitle')} subtitle={t('home.arrangeText')} back="/settings" />
      <Card>
        <ol className="grid gap-2">
          {shown.map((id, i) => {
            const section = HOME_SECTIONS.find((s) => s.id === id)!
            const off = hidden.includes(id)
            return (
              <li key={id} className="flex items-center gap-2 rounded-2xl bg-card-2 p-2 pl-3">
                <span className="w-6 text-center font-bold text-ink-3 tabular">{i + 1}</span>
                <span className={off ? 'flex-1 font-semibold text-ink-3 line-through' : 'flex-1 font-semibold'}>{section[locale]}</span>
                <button
                  onClick={() => toggle(id)}
                  className="grid size-12 place-items-center rounded-xl bg-card active:bg-line"
                  aria-pressed={!off}
                  aria-label={t(off ? 'home.show' : 'home.hide', { name: section[locale] })}
                >
                  {off ? <EyeOff className="size-5 text-ink-3" aria-hidden /> : <Eye className="size-5" aria-hidden />}
                </button>
                <button onClick={() => move(id, -1)} disabled={i === 0} className="grid size-12 place-items-center rounded-xl bg-card active:bg-line disabled:opacity-30" aria-label={t('home.up', { name: section[locale] })}>
                  <ArrowUp className="size-5" aria-hidden />
                </button>
                <button onClick={() => move(id, 1)} disabled={i === shown.length - 1} className="grid size-12 place-items-center rounded-xl bg-card active:bg-line disabled:opacity-30" aria-label={t('home.down', { name: section[locale] })}>
                  <ArrowDown className="size-5" aria-hidden />
                </button>
              </li>
            )
          })}
        </ol>
      </Card>
      {profile.home_order || profile.home_hidden ? (
        <Button variant="ghost" onClick={() => void saveProfile({ home_order: null, home_hidden: null })}>
          <RotateCcw className="size-4" aria-hidden /> {t('home.reset')}
        </Button>
      ) : null}
    </div>
  )
}
