import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { CanLog } from './components/FoodLogging'
import { Layout } from './components/Layout'
import { Loading } from './components/ui'
import { AppProvider, useApp } from './lib/auth'
import { featureOfPage, featureOn } from './lib/features'
import { I18nProvider } from './lib/i18n'
import { isConfigured } from './lib/supabase'
import { useUpdateOnSafePage } from './lib/updates'
import { Challenge } from './pages/Challenge'
import { Check } from './pages/Check'
import { CoachAway } from './pages/CoachAway'
import { Dashboard } from './pages/Dashboard'
import { FoodBuild } from './pages/food/FoodBuild'
import { FoodGroceries } from './pages/food/FoodGroceries'
import { FoodHome } from './pages/food/FoodHome'
import { Family } from './pages/Family'
import { FamilyAlerts } from './pages/FamilyAlerts'
import { FoodManual } from './pages/food/FoodManual'
import { MenuPick } from './pages/food/MenuPick'
import { RecipeEditor, Recipes } from './pages/food/Recipes'
import { FoodSnap } from './pages/food/FoodSnap'
import { FoodVoice } from './pages/food/FoodVoice'
import { HealthSync } from './pages/HealthSync'
import { HomeOrder } from './pages/HomeOrder'
import { Install } from './pages/Install'
import { Infographic } from './pages/learn/Infographic'
import { LearnHome } from './pages/learn/LearnHome'
import { LessonPreview } from './pages/learn/LessonPreview'
import { ProgressDashboard } from './pages/ProgressDashboard'
import { EnergyTrend } from './pages/EnergyTrend'
import { PointsQuiz } from './pages/learn/PointsQuiz'
import { PrintLessons } from './pages/learn/PrintLessons'
import { Login } from './pages/Login'
import { Onboarding } from './pages/Onboarding'
import { Photos } from './pages/Photos'
import { Settings } from './pages/Settings'
import { ActiveWorkout } from './pages/train/ActiveWorkout'
import { ExerciseDetail } from './pages/train/ExerciseDetail'
import { History } from './pages/train/History'
import { SessionDetail } from './pages/train/SessionDetail'
import { SessionEditor } from './pages/train/SessionEditor'
import { TrainHome } from './pages/train/TrainHome'
import { WorkoutEditor } from './pages/train/WorkoutEditor'
import { TurnedOff } from './pages/TurnedOff'
import { Weights } from './pages/Weights'
import { Welcome } from './pages/Welcome'

function Gate() {
  const { session, profile, loading } = useApp()
  const location = useLocation()
  // A setup code from Forza! Coach: handled before anything else, even when signed out.
  if (location.pathname === '/welcome') return <Welcome />
  // Lessons are general information: they print without signing in (e.g. by a coach on a computer).
  if (location.pathname.startsWith('/learn/print/')) {
    return (
      <Routes>
        <Route path="learn/print/:ids" element={<PrintLessons />} />
      </Routes>
    )
  }
  // Forza! Coach's preview of a lesson or tip it is writing.
  if (location.pathname === '/learn/preview') return <LessonPreview />
  if (!isConfigured) return <Login />
  if (loading) return <Loading />
  if (!session) return <Login />
  if (!profile?.onboarded_at) return <Onboarding />
  // The family coach turned everything off for this person: only the weigh-in is left.
  if (profile.food_logging_off?.includes('all')) return <CoachAway />
  // A section turned off: its pages, whichever link leads there. The rest of the app stays.
  const feature = featureOfPage(location.pathname)
  if (feature && !featureOn(profile, feature)) {
    return (
      <Routes>
        <Route element={<Layout />}>
          <Route path="*" element={<TurnedOff />} />
        </Route>
      </Routes>
    )
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="train" element={<TrainHome />} />
        <Route path="train/new" element={<WorkoutEditor />} />
        <Route path="train/edit/:id" element={<WorkoutEditor />} />
        <Route path="train/history" element={<History />} />
        <Route path="train/log" element={<SessionEditor />} />
        <Route path="train/session/:id/edit" element={<SessionEditor />} />
        <Route path="train/session/:id" element={<SessionDetail />} />
        <Route path="exercise/:id" element={<ExerciseDetail />} />
        <Route path="check" element={<Check />} />
        <Route path="check/photos" element={<Photos />} />
        <Route path="check/dashboard" element={<ProgressDashboard />} />
        <Route path="check/energy" element={<EnergyTrend />} />
        <Route path="food" element={<FoodHome />} />
        <Route path="food/snap" element={<CanLog><FoodSnap /></CanLog>} />
        <Route path="food/voice" element={<CanLog><FoodVoice /></CanLog>} />
        <Route path="food/add" element={<CanLog><FoodManual /></CanLog>} />
        <Route path="food/edit/:id" element={<FoodManual key="edit" />} />
        <Route path="food/recipes" element={<Recipes />} />
        <Route path="food/recipes/new" element={<RecipeEditor />} />
        <Route path="food/recipes/:id" element={<RecipeEditor />} />
        <Route path="food/menu" element={<CanLog><MenuPick /></CanLog>} />
        <Route path="food/build" element={<CanLog><FoodBuild /></CanLog>} />
        <Route path="food/groceries" element={<FoodGroceries />} />
        <Route path="learn" element={<LearnHome />} />
        <Route path="learn/points-quiz" element={<PointsQuiz />} />
        <Route path="learn/:id" element={<Infographic />} />
        <Route path="challenge" element={<Challenge />} />
        <Route path="weights" element={<Weights />} />
        <Route path="settings" element={<Settings />} />
        <Route path="settings/health" element={<HealthSync />} />
        <Route path="settings/home" element={<HomeOrder />} />
        <Route path="family" element={<Family />} />
        <Route path="family/alerts/:id" element={<FamilyAlerts />} />
        <Route path="settings/install" element={<Install />} />
      </Route>
      {/* The active workout is full screen: no tab bar to tap by mistake. */}
      <Route path="train/active" element={<ActiveWorkout />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}

/** A new version of the app, waiting, takes over on the next page where nothing is being typed. */
function Updates() {
  useUpdateOnSafePage()
  return null
}

export default function App() {
  return (
    <I18nProvider>
      <AppProvider>
        <HashRouter>
          <Gate />
          <Updates />
        </HashRouter>
      </AppProvider>
    </I18nProvider>
  )
}
