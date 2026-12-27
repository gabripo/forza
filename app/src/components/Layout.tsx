import { BookOpen, Dumbbell, Home, LineChart, Settings, Utensils } from 'lucide-react'
import { useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigationType } from 'react-router-dom'
import { useApp } from '../lib/auth'
import { featureOfPage, featureOn, noTraining } from '../lib/features'
import { useI18n } from '../lib/i18n'
import type { Profile } from '../lib/types'
import { loadActive } from '../lib/workout'
import { cx } from './ui'

// Home sits in the middle, within thumb's reach from both sides.
const TRAIN = { to: '/train', key: 'nav.train', Icon: Dumbbell }
const SETTINGS = { to: '/settings', key: 'nav.settings', Icon: Settings }
// Without training, Settings takes its place. A section the family coach turned off has no tab.
const tabs = (profile: Profile | null) => [
  noTraining(profile) ? SETTINGS : TRAIN,
  { to: '/check', key: 'nav.check', Icon: LineChart },
  { to: '/', key: 'nav.home', Icon: Home },
  { to: '/food', key: 'nav.food', Icon: Utensils },
  { to: '/learn', key: 'nav.learn', Icon: BookOpen },
].filter(({ to }) => {
  const feature = featureOfPage(to)
  return !feature || featureOn(profile, feature)
})

export function Layout() {
  const { t } = useI18n()
  const { profile } = useApp()
  const active = featureOn(profile, 'workouts') ? loadActive() : null
  const shown = tabs(profile)
  const { pathname } = useLocation()
  const navType = useNavigationType()
  // A new page starts at its top; "back" keeps where the browser left it.
  useEffect(() => {
    if (navType !== 'POP') window.scrollTo(0, 0)
  }, [pathname, navType])
  return (
    <div className="mx-auto min-h-dvh max-w-xl">
      <main className="px-4 pb-28">
        <Outlet />
      </main>
      {active ? (
        <NavLink
          to="/train/active"
          className="no-print fixed inset-x-0 bottom-[4.6rem] z-30 mx-auto flex max-w-xl items-center justify-center px-4"
        >
          <span className="flex w-full items-center justify-center gap-2 rounded-2xl bg-leaf px-4 py-3 font-bold text-white shadow-lg dark:text-black">
            <Dumbbell className="size-5" aria-hidden /> {t('train.resume', { name: active.name })}
          </span>
        </NavLink>
      ) : null}
      <nav className="no-print pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 backdrop-blur" aria-label="Main">
        <ul className="mx-auto grid max-w-xl" style={{ gridTemplateColumns: `repeat(${shown.length}, minmax(0, 1fr))` }}>
          {shown.map(({ to, key, Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cx('flex min-h-16 flex-col items-center justify-center gap-0.5 text-xs font-semibold', isActive ? 'text-brand-ink' : 'text-ink-3')
                }
              >
                {({ isActive }) =>
                  to === '/' ? (
                    <>
                      <span className={cx('-mt-5 grid size-14 place-items-center rounded-full border-4 border-bg shadow-md transition', isActive ? 'bg-brand text-white' : 'bg-brand-soft text-brand-ink')}>
                        <Icon className="size-7" aria-hidden strokeWidth={2.4} />
                      </span>
                      {t(key)}
                    </>
                  ) : (
                    <>
                      <span className={cx('grid h-8 w-14 place-items-center rounded-full transition', isActive && 'bg-brand-soft')}>
                        <Icon className="size-6" aria-hidden strokeWidth={isActive ? 2.4 : 2} />
                      </span>
                      {t(key)}
                    </>
                  )
                }
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
