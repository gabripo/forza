import { ArrowUpDown, Barcode, BookOpen, Camera, Check, ChevronRight, Footprints, Lightbulb, ListChecks, Mic, Play, Plus, RefreshCw, Scale, Settings as SettingsIcon, TrendingUp, Trophy } from 'lucide-react'
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { CoachNote } from '../components/CoachNote'
import { BarChart, MacroBar, Ring } from '../components/charts'
import { AppHandoffCard } from '../components/AppHandoff'
import { ConsistencyLink } from '../components/Consistency'
import { CopyMealButton } from '../components/CopyMeal'
import { DayQuestionCard } from '../components/DayCards'
import { FamilyTodayCard } from '../components/FamilyCard'
import { PaybackCard, usePayback } from '../components/WeekFood'
import { ExperimentCard, ProteinTodayCard, UpgradeCard } from '../components/ProteinNudges'
import type { FoodLog } from '../lib/types'
import { MealAnomalyCards } from '../components/MealAnomalies'
import { WeekSummaryCard } from '../components/WeekSummary'
import { WeeklyCheckinCard } from '../components/WeeklyCheckin'
import { CatchUpCard } from '../components/CatchUp'
import { ProcessedCard } from '../components/Processed'
import { WeighInCard } from '../components/WeighInCard'
import { forgetLogFor } from '../components/LogFor'
import { LogWeightSheet } from '../components/LogWeightSheet'
import { PointsQuizCard } from '../components/PointsQuizCard'
import { StrengthChart } from '../components/StrengthChart'
import { Button, Card, Loading, Progress, cx } from '../components/ui'
import { WeightChart } from '../components/WeightChart'
import { tipOfTheDay } from '../data/tips'
import { useApp } from '../lib/auth'
import { dailyWeights, daysAgo, localDay, weekStart, weightTrend } from '../lib/calc'
import { copySuggestion } from '../lib/copyMeal'
import { getActivities, getFood, getFoodDays, getLessonProgress, getMoves, getQuizAnswers, getSessions, getSteps, getTemplates, getWeights, useAsync } from '../lib/data'
import { motivation } from '../lib/dayCheck'
import { computeEnergy, WINDOW_DAYS } from '../lib/energy'
import { featureOn, HOME_FEATURE, noTraining } from '../lib/features'
import { useI18n } from '../lib/i18n'
import { activityMinutes, nextTemplate } from '../lib/plan'
import { POINTS, weekPoints } from '../lib/rewards'
import { quizOf, useKnowledge } from '../lib/knowledge'
import { quizToday } from '../lib/pointsQuiz'
import { homeHidden, homeOrder } from '../../../shared/home-sections.mjs'
import { nextMeal } from '../lib/nextMeal'
import { useKeepTargets } from '../lib/useEnergy'
import { lastWeekSummary } from '../lib/weekSummary'

const NO_FOOD: FoodLog[] = []

export function Dashboard() {
  const { t, l, num, kg, date, locale } = useI18n()
  const { profile, session } = useApp()
  const navigate = useNavigate()
  const [logOpen, setLogOpen] = useState(false)
  const knowledge = useKnowledge()
  const { data, loading, reload } = useAsync(
    () => Promise.all([getWeights(180), getSessions(120), getSteps(60), getFood(WINDOW_DAYS + 8), getTemplates(), getActivities(3), getLessonProgress(), getQuizAnswers(), getMoves(), getFoodDays(WINDOW_DAYS + 7).catch(() => [])]),
    [],
  )

  const view = useMemo(() => {
    if (!data || !profile) return null
    const [weights, sessions, steps, food, templates, activities, lessons, quizAnswers, moves, notes] = data
    const readLessons = new Set(lessons.map((r) => r.lesson_id))
    const energy = computeEnergy(profile, weights, steps, sessions, food, notes)
    const trend = weightTrend(dailyWeights(weights))
    const today = localDay(new Date())
    const todayFood = food.filter((f) => localDay(new Date(f.eaten_at)) === today)
    const eaten = todayFood.reduce(
      (a, f) => ({ kcal: a.kcal + Number(f.kcal), protein: a.protein + Number(f.protein_g), satfat: a.satfat + Number(f.satfat_g ?? 0) }),
      { kcal: 0, protein: 0, satfat: 0 },
    )
    // Workouts per week, last 8 weeks
    const weeks = Array.from({ length: 8 }, (_, i) => {
      const start = weekStart(daysAgo(7 * (7 - i)))
      const end = new Date(start)
      end.setDate(end.getDate() + 7)
      const n = sessions.filter((s) => {
        const d = new Date(s.started_at)
        return d >= start && d < end
      }).length
      return { key: start.toISOString(), label: date(start, { day: 'numeric', month: 'numeric' }), value: n, highlight: i === 7 }
    })
    const thisWeek = weeks[7].value
    const lastSession = sessions[0]
    const daysSinceLast = lastSession ? Math.floor((Date.now() - new Date(lastSession.started_at).getTime()) / 86_400_000) : null
    const trainedToday = lastSession && localDay(new Date(lastSession.started_at)) === today
    const stepsToday = steps.find((s) => s.day === today)?.steps ?? null
    const next = nextTemplate(templates, sessions, new Date(), moves)
    const weighedToday = weights.some((w) => localDay(new Date(w.measured_at)) === today)
    // Weigh-ins arriving from a scale or a health app: no need to ask for them.
    const scaleSynced = weights.some((w) => (w.source === 'health_connect' || w.source === 'apple_health') && new Date(w.measured_at) >= daysAgo(30))
    // Steps or weigh-ins from Apple Health: the "Forza Sync" shortcut is set up on this person's iPhone.
    const iphoneSync = weights.some((w) => w.source === 'apple_health') || steps.some((s) => s.source === 'apple_health')
    const rewardInput = {
      lessons,
      quizAnswers,
      goal: profile.goal,
      food,
      weights,
      steps,
      workouts: sessions,
      targets: energy.targets,
      stepsGoal: profile.steps_goal,
      baseIds: knowledge.course.map((x) => x.id),
      expertIds: knowledge.expert.map((x) => x.id),
    }
    const activeMinutes = activities.filter((a) => localDay(new Date(a.started_at)) === today).reduce((m, a) => m + activityMinutes(a), 0)
    const nextLesson = knowledge.course.find((x) => !readLessons.has(x.id)) ?? null
    // Once the course is done, the daily points quiz takes the lesson's place.
    const quiz = nextLesson ? null : quizToday(knowledge.all, readLessons, quizAnswers, today, profile.id, POINTS.dailyQuiz)
    const startKg = Number(profile.start_weight_kg ?? trend[0]?.kg ?? 0)
    const nowKg = trend.at(-1)?.trend ?? null
    return {
      weights,
      sessions,
      energy,
      eaten,
      weeks,
      thisWeek,
      daysSinceLast,
      trainedToday,
      stepsToday,
      next,
      weighedToday,
      scaleSynced,
      iphoneSync,
      points: weekPoints(rewardInput),
      todayFoodCount: todayFood.length,
      // After the first meal of the day: an idea for the next one.
      nextMeal: todayFood.length ? nextMeal(food, energy.targets, locale, new Date(), 0, profile.skip_meals ?? []) : null,
      cheer: motivation(food, energy.targets),
      week: lastWeekSummary(profile, weights, steps, sessions, food, notes, energy),
      food,
      notes,
      activeMinutes,
      nextLesson,
      quiz,
      // Yesterday's meal of this time of day, to log again in one tap.
      copy: copySuggestion(food),
      lessonsRead: readLessons.size,
      startKg,
      nowKg,
      allSets: sessions.flatMap((s) => s.sets),
    }
  }, [data, profile, date, locale, knowledge])
  useKeepTargets(view?.energy ?? null)
  useEffect(forgetLogFor, [])
  // More than two days over the target: the lighter days that pay it back (on this phone only).
  const payback = usePayback(profile, view?.food ?? NO_FOOD, view?.energy.targets ?? null)
  // Back to the app (after the scale, or the "Forza Sync" shortcut): what arrived meanwhile shows at once.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void reload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [reload])

  if (loading && !data) return <Loading />
  if (!view || !profile) return null

  const goal = profile.workouts_per_week
  const message = !featureOn(profile, 'workouts')
    ? t('dash.msg.default')
    : view.trainedToday
    ? t('dash.msg.trainedToday')
    : view.thisWeek >= goal
      ? t('dash.msg.weekDone')
      : view.daysSinceLast !== null && view.daysSinceLast >= 4
        ? t('dash.msg.comeBack')
        : t('dash.msg.default')
  const tip = tipOfTheDay(new Date(), knowledge.tips)
  const tipTopic = knowledge.byId(tip.topic)
  const hour = new Date().getHours()
  const hello = hour < 12 ? t('dash.morning') : hour < 18 ? t('dash.afternoon') : t('dash.evening')
  const delta = view.nowKg !== null && view.startKg ? view.nowKg - view.startKg : null

  // Every section of the page, shown in the order the person (or their coach) chose.
  const hidden = homeHidden(profile.home_hidden)
  // Food logging turned off by the family coach: no ways to log, and no cards that lead to logging.
  const canLog = featureOn(profile, 'own')
  // Without the AI photos, the same page has the foods to tick.
  const photoAi = featureOn(profile, 'photo_ai')
  const noTrain = noTraining(profile)
  const steps = featureOn(profile, 'steps')
  // The challenge opens from Progress and Learn: with both off, its card on Home is the only way in.
  const noWayToPoints = !featureOn(profile, 'progress') && !featureOn(profile, 'learn')
  const sections: Record<string, ReactNode> = {
    // The weigh-in of the day: in the morning, and on an iPhone one tap to bring it from Apple Health.
    weighin: <WeighInCard weighedToday={view.weighedToday} iphoneSync={view.iphoneSync} scaleSynced={view.scaleSynced && steps} onLog={() => setLogOpen(true)} />,
    // A meal that looks logged by mistake: asked until it is corrected or said to be right.
    anomaly: canLog ? <MealAnomalyCards food={view.food} onChanged={() => void reload()} limit={1} moreTo="/food" /> : null,
    // Once a week: the targets follow the energy, worked out every day, and stay still until the next one (also in Food).
    checkin: <WeeklyCheckinCard energy={view.energy} weights={view.weights} />,
    // Once a week, for a week logged well enough: what happened, and how the target moved.
    summary: view.week ? <WeekSummaryCard summary={view.week} onChanged={() => void reload()} /> : null,
    // "Energy and weight in detail", for whoever turned it on.
    trend: profile.show_energy_trend ? (
      <Link to="/check/energy" className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sky-soft text-sky">
          <TrendingUp className="size-6" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">{t('trend.title')}</span>
          <span className="block text-sm text-ink-2">{t('trend.homeSub')}</span>
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
      </Link>
    ) : null,
    log: canLog ? (
      <>
        {/* Log food in one glance: the most frequent action, first and big. */}
        <div className="grid grid-cols-3 gap-2">
          <Button size="lg" className="h-auto min-h-24 flex-col px-2 py-3 leading-tight" onClick={() => navigate('/food/snap')}>
            {photoAi ? <Camera className="size-8" aria-hidden /> : <ListChecks className="size-8" aria-hidden />} {t(photoAi ? 'food.snap' : 'photoAi.tick')}
          </Button>
          <Button size="lg" variant="secondary" className="h-auto min-h-24 flex-col px-2 py-3 leading-tight" onClick={() => navigate('/food/voice')}>
            <Mic className="size-8 text-brand" aria-hidden /> {t('food.dictate')}
          </Button>
          <Button size="lg" variant="secondary" className="h-auto min-h-24 flex-col px-2 py-3 leading-tight" onClick={() => navigate('/food/add?scan=1')}>
            <Barcode className="size-8 text-brand" aria-hidden /> {t('food.barcode')}
          </Button>
        </div>
        <CopyMealButton suggestion={view.copy} onChanged={() => void reload()} />
      </>
    ) : null,
    tip: (
      <>
        {/* Tip of the day: highlighted, with a one-tap path to the lesson behind it. */}
        <section className="rounded-3xl bg-linear-to-br from-sun-soft to-brand-soft p-5 shadow-sm ring-1 ring-sun/30">
          <p className="flex items-center gap-2 text-sm font-extrabold tracking-wide text-sun uppercase">
            <Lightbulb className="size-5" aria-hidden /> {t('dash.tip')}
          </p>
          <p className="mt-2 text-xl leading-snug font-bold">{l(tip.text)}</p>
          {tipTopic ? (
            <Link to={`/learn/${tipTopic.id}`} className="mt-3 inline-flex items-center gap-2 rounded-2xl bg-card px-3 py-2 font-semibold text-brand-ink shadow-sm">
              <span aria-hidden>{tipTopic.emoji}</span> {t('dash.learnWhy')} <ChevronRight className="size-4" aria-hidden />
            </Link>
          ) : null}
        </section>
      </>
    ),
    checklist: (
      <>
        {/* Daily checklist */}
        <Checklist
          items={[
            ...(noTrain
              ? []
              : [
                  {
                    key: 'workout',
                    done: Boolean(view.trainedToday) || (view.next?.daysAway ?? 0) > 0,
                    label: view.trainedToday ? t('check.list.workoutDone') : (view.next?.daysAway ?? 0) > 0 ? t('check.list.restDay') : t('check.list.workout', { name: view.next?.template.name ?? '' }),
                    to: view.next && !view.trainedToday && (view.next.daysAway ?? 0) === 0 ? `/train?start=${view.next.template.id}` : '/train',
                  },
                ]),
            ...(!featureOn(profile, 'weight') ? [] : [view.scaleSynced
              ? { key: 'weight', done: view.weighedToday, label: view.weighedToday ? t('check.list.weighed') : t('check.list.weighScale'), to: '/weights' }
              : { key: 'weight', done: view.weighedToday, label: view.weighedToday ? t('check.list.weighed') : t('check.list.weigh'), onClick: () => setLogOpen(true) }]),
            ...(canLog ? [{ key: 'food', done: view.todayFoodCount > 0, label: view.todayFoodCount ? t('check.list.foodDone', { n: view.todayFoodCount }) : t('check.list.food'), to: '/food' }] : []),
            ...(steps ? [{
              key: 'steps',
              done: (view.stepsToday ?? 0) >= profile.steps_goal,
              label: t('check.list.steps', { n: num(view.stepsToday ?? 0), goal: num(profile.steps_goal) }),
              to: '/settings/health',
            }] : []),
          ]}
        />
      </>
    ),
    workout: (
      <>
        {/* Next workout */}
        {noTrain ? null : (
          <Card tone="brand">
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold uppercase tracking-wide text-brand-ink">
                  {!view.next ? t('dash.nextUp') : view.next.daysAway === 0 ? t('train.today') : view.next.daysAway ? t('train.onDay', { day: date(addDays(view.next.daysAway), { weekday: 'long' }) }) : t('dash.nextUp')}
                </p>
                <p className="text-xl leading-tight font-bold">{view.next ? view.next.template.name : t('dash.noPlan')}</p>
                {view.next ? <p className="text-sm text-ink-2">{t('train.nExercises', { n: view.next.template.exercises.length })}</p> : null}
                {view.activeMinutes ? (
                  <p className="mt-1 flex items-center gap-1 text-sm text-ink-2">
                    <Footprints className="size-4" aria-hidden /> {t('dash.activeToday', { n: view.activeMinutes })}
                  </p>
                ) : null}
              </div>
              {view.next ? (
                <Button size="lg" variant={view.next.daysAway ? 'secondary' : 'primary'} onClick={() => navigate(`/train?start=${view.next!.template.id}`)}>
                  <Play className="size-5" aria-hidden /> {t('train.start')}
                </Button>
              ) : (
                <Button size="lg" onClick={() => navigate('/train/new')}>
                  <Plus className="size-5" aria-hidden /> {t('train.create')}
                </Button>
              )}
            </div>
          </Card>
        )}
      </>
    ),
    lesson: (
      <>
        {/* Next lesson: a question to make it curious, and what it is worth. */}
        {view.nextLesson && featureOn(profile, 'learn') ? (
          <Link to={`/learn/${view.nextLesson.id}`} className="grid gap-2 rounded-3xl border-2 border-sky bg-card p-4">
            <span className="flex items-center gap-3">
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-sky-soft text-3xl" aria-hidden>
                {view.nextLesson.emoji}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1 text-sm font-semibold uppercase tracking-wide text-sky">
                  <BookOpen className="size-4" aria-hidden /> {t('learn.nextLesson')} · {view.lessonsRead + 1}/{knowledge.course.length}
                </span>
                <span className="block leading-tight font-bold">{l(view.nextLesson.title)}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
            </span>
            {quizOf(view.nextLesson).length ? (
              <span className="rounded-2xl bg-sky-soft px-3 py-2 text-sm">
                🤔 <b>{t('dash.doYouKnow')}</b> {l(quizOf(view.nextLesson)[0].q)}
              </span>
            ) : null}
            <span className="text-sm text-ink-2">{t('dash.lessonReward', { pts: POINTS.lesson + POINTS.quiz })}</span>
          </Link>
        ) : view.quiz?.unlocked && !view.quiz.done && featureOn(profile, 'challenge') ? (
          <PointsQuizCard quiz={view.quiz} teaser />
        ) : null}
      </>
    ),
    weight: (
      <>
        {/* Weighing by hand only when no scale sends the weight. */}
        {view.scaleSynced ? null : (
          <Button variant="secondary" size="lg" onClick={() => setLogOpen(true)}>
            <Scale className="size-6 text-brand" aria-hidden /> {t('weight.log')}
          </Button>
        )}
        {/* Weight */}
        <Card
          title={t('dash.weight')}
          action={
            <Link to="/weights" className="inline-flex items-center text-sm font-semibold text-brand-ink">
              {t('common.all')} <ChevronRight className="size-4" />
            </Link>
          }
        >
          {view.nowKg !== null ? (
            <p className="mb-2 text-ink-2">
              <b className="text-2xl text-ink">{kg(view.nowKg)} kg</b>{' '}
              {delta !== null && Math.abs(delta) >= 0.1 ? (
                <span>
                  {t('dash.sinceStart', { delta: `${delta > 0 ? '+' : '−'}${kg(Math.abs(delta))}` })}
                </span>
              ) : null}
            </p>
          ) : null}
          <WeightChart weights={view.weights} target={profile.target_weight_kg} />
          <p className="mt-2 text-sm text-ink-3">
            {view.scaleSynced ? (
              <>
                <RefreshCw className="mr-1 inline size-3.5" aria-hidden />
                {t('dash.weightSynced')}{' '}
              </>
            ) : null}
            {t('weight.trendExplain')}
          </p>
        </Card>
      </>
    ),
    food: (
      <>
        {/* Once a day is over: was everything logged, was a meal skipped? */}
        {payback ? <PaybackCard plan={payback} /> : null}
        {canLog ? (
          <>
            <DayQuestionCard food={view.food} notes={view.notes} targets={view.energy.targets} onAnswered={() => void reload()} />
            {/* After days short of protein (or of calories, when not losing fat): foods that bring it back today. */}
            {payback ? null : <CatchUpCard food={view.food} notes={view.notes} targets={view.energy.targets} />}
            {/* The usual meal upgraded, today's protein as food, and the 7-day experiment (protein and whole food). */}
            <UpgradeCard food={view.food} targets={view.energy.targets} onChanged={() => void reload()} />
            <ProteinTodayCard food={view.food} notes={view.notes} targets={view.energy.targets} />
            <ExperimentCard food={view.food} targets={view.energy.targets} />
            {/* Processed foods logged often: alternatives that fill up more ("Got it" puts it away for a week). */}
            <ProcessedCard food={view.food} />
          </>
        ) : null}
        {/* Food today */}
        <Card
          title={t('dash.foodToday')}
          action={
            <Link to="/food" className="inline-flex items-center text-sm font-semibold text-brand-ink">
              {t('common.open')} <ChevronRight className="size-4" />
            </Link>
          }
        >
          {/* One sentence from what was logged today: the best thing, then the one thing to add. */}
          <p className="mb-3 text-lg leading-snug font-bold">
            {t(`motivation.praise.${view.cheer.praise}`)}
            {view.cheer.nudge ? <span className="block text-base font-normal text-ink-2">{t(`motivation.nudge.${view.cheer.nudge}`)}</span> : null}
          </p>
          <div className="flex items-center gap-4">
            <Ring value={view.eaten.kcal} max={view.energy.targets.kcal} size={112}>
              <div>
                <div className="text-xl font-extrabold tabular">{num(view.eaten.kcal)}</div>
                <div className="text-xs text-ink-2 tabular">
                  / {num(view.energy.targets.ranges.kcal[0])}–{num(view.energy.targets.ranges.kcal[1])} kcal
                </div>
              </div>
            </Ring>
            <div className="flex-1">
              <MacroBar label={t('macro.protein')} value={view.eaten.protein} target={view.energy.targets.protein_g} range={view.energy.targets.ranges.protein_g} color="var(--macro-protein)" />
              <p className="mt-1 text-sm text-ink-2">{t('target.aim', { n: num(view.energy.targets.kcal), unit: 'kcal' })}</p>
              <p className="mt-2 text-sm text-ink-3">{t('dash.proteinWhy')}</p>
            </div>
          </div>
          <ConsistencyLink className="-ml-3 mt-1" />
          {view.eaten.satfat > view.energy.targets.satfat_g ? (
            <Link to="/food" className="mt-3 block rounded-2xl bg-danger-soft px-3 py-2 text-sm font-semibold" role="alert">
              ⚠️ {t('food.satfatOver', { g: num(view.eaten.satfat, 1), max: num(view.energy.targets.satfat_g) })}
            </Link>
          ) : null}
          {view.nextMeal ? (
            <Link to="/food" className="mt-3 flex items-center gap-2 rounded-2xl bg-leaf-soft px-3 py-2 text-sm">
              <span className="text-xl" aria-hidden>
                {view.nextMeal.idea.emoji}
              </span>
              <span className="flex-1">
                <b>{t('nextMeal.title', { meal: t(`meal.${view.nextMeal.meal}`) })}</b> · {l(view.nextMeal.idea.name)}
              </span>
              <ChevronRight className="size-4 text-ink-3" aria-hidden />
            </Link>
          ) : null}
        </Card>
      </>
    ),
    family: session ? <FamilyTodayCard me={session.user.id} /> : null,
    points: (
      <>
        {/* Points and the family challenge */}
        <Link to="/challenge" className="flex items-center gap-3 rounded-3xl border border-line bg-card p-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sun-soft text-sun">
            <Trophy className="size-6" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-bold">{t('dash.points', { n: view.points })}</span>
            <span className="block text-sm text-ink-2">{profile.challenge_opt_in ? t('dash.seeBoard') : t('dash.joinChallenge')}</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-ink-3" aria-hidden />
        </Link>
      </>
    ),
    strength: (
      <>
        {/* Strength */}
        {noTrain ? null : (
          <Card title={t('dash.strength')}>
            <StrengthChart sets={view.allSets} />
          </Card>
        )}
      </>
    ),
    week: noTrain && !steps ? null : (
      <>
        {/* Week */}
        <Card title={t('dash.thisWeek')}>
          {noTrain ? null : (
            <>
              <p className="mb-2 text-lg">
                <b>{t('dash.workoutsOf', { n: view.thisWeek, goal })}</b>
              </p>
              <BarChart bars={view.weeks} goal={{ v: goal, label: t('dash.goal') }} />
            </>
          )}
          {steps ? (
          <div className={cx('flex items-center gap-3', !noTrain && 'mt-4')}>
            <Footprints className="size-6 text-ink-2" aria-hidden />
            <div className="flex-1">
              <div className="mb-1 flex justify-between text-sm">
                <span className="font-semibold">{t('dash.stepsToday')}</span>
                <span className="tabular text-ink-2">
                  {view.stepsToday !== null ? num(view.stepsToday) : '—'} / {num(profile.steps_goal)}
                </span>
              </div>
              <Progress value={view.stepsToday ?? 0} max={profile.steps_goal} color="var(--leaf)" />
              {view.energy.avgSteps !== null ? (
                <p className="mt-1 text-sm text-ink-3">{t('dash.stepsAvg', { n: num(view.energy.avgSteps) })}</p>
              ) : (
                <Link to="/settings/health" className="mt-1 block text-sm font-semibold text-brand-ink">
                  {t('dash.connectSteps')}
                </Link>
              )}
            </div>
          </div>
          ) : null}
        </Card>
      </>
    ),
  }

  return (
    <div className="grid gap-4">
      <header className="pt-safe flex items-start justify-between gap-3 pt-4">
        <div>
          <p className="text-ink-2">{date(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
          <h1 className="text-3xl font-extrabold tracking-tight">
            {hello}, {profile.display_name}!
          </h1>
          <p className="mt-1 text-lg text-ink-2">{message}</p>
        </div>
        <Link to="/settings" className="grid size-12 shrink-0 place-items-center rounded-full bg-card-2" aria-label={t('settings.title')}>
          <SettingsIcon className="size-6" />
        </Link>
      </header>

      {/* In Safari on an iPhone: a code for the Forza! icon on the Home Screen, which keeps its own sign-in. */}
      <AppHandoffCard name={profile.display_name} />

      {/* Why something is missing from their app, in the coach's own words. */}
      <CoachNote dismissible />

      {/* The sections in the person's order, without the ones they hid. */}
      {homeOrder(profile.home_order)
        .filter((id) => (!hidden.includes(id) || (id === 'points' && noWayToPoints)) && (!HOME_FEATURE[id] || featureOn(profile, HOME_FEATURE[id])))
        .map((id) => (
          <Fragment key={id}>{sections[id]}</Fragment>
        ))}

      <Link to="/settings/home" className="flex items-center justify-center gap-2 py-2 text-sm font-semibold text-ink-3">
        <ArrowUpDown className="size-4" aria-hidden /> {t('home.arrange')}
      </Link>

      <LogWeightSheet open={logOpen} onClose={() => setLogOpen(false)} onSaved={reload} last={view.nowKg ? Math.round(view.nowKg * 10) / 10 : null} />
    </div>
  )
}

function addDays(n: number): Date {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d
}

interface ChecklistItem {
  key: string
  done: boolean
  label: string
  to?: string
  onClick?: () => void
}

function Checklist({ items }: { items: ChecklistItem[] }) {
  const { t } = useI18n()
  const done = items.filter((i) => i.done).length
  if (!items.length) return null
  return (
    <Card title={t('check.list.title')} action={<span className="text-sm font-bold text-ink-2">{t('check.list.count', { n: done, total: items.length })}</span>}>
      <ul className="grid gap-1">
        {items.map((i) => {
          const body = (
            <>
              <span
                className={cx(
                  'grid size-7 shrink-0 place-items-center rounded-full border-2',
                  i.done ? 'border-leaf bg-leaf text-white dark:text-black' : 'border-line text-transparent',
                )}
                aria-hidden
              >
                <Check className="size-4" strokeWidth={3} />
              </span>
              <span className={cx('flex-1 text-left', i.done && 'text-ink-2')}>{i.label}</span>
              {!i.done ? <ChevronRight className="size-4 text-ink-3" aria-hidden /> : null}
            </>
          )
          const cls = 'flex w-full items-center gap-3 rounded-2xl px-1 py-2 active:bg-card-2'
          return (
            <li key={i.key} aria-label={`${i.label}${i.done ? ' ✓' : ''}`}>
              {i.to ? (
                <Link to={i.to} className={cls}>
                  {body}
                </Link>
              ) : (
                <button onClick={i.onClick} className={cls}>
                  {body}
                </button>
              )}
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
