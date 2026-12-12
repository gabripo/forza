// Recalibrate everyone's daily targets to maintenance: what their body uses, measured from the food they log and
// their weight (with the formula from steps and workouts only where the log is short), with no goal, check-in or
// hand-set change on top. People who follow Build With Science's targets are left as they are.
import { computeEnergy } from '../../shared/energy.mjs'

const check = ({ data, error }) => {
  if (error) throw Object.assign(new Error(error.message), { status: 400 })
  return data
}

const iso = (days) => new Date(Date.now() - days * 86_400_000).toISOString()

/** The profile as it will be: maintenance, worked out by Forza!, nothing added or set by hand. */
// target_basis: null: the targets start again from today's energy and weight (the phone keeps them for a week).
export const MAINTENANCE = { goal: 'maintain', goal_pace: 'normal', kcal_source: 'forza', kcal_target: null, kcal_adjust: 0, kcal_manual: 0, target_basis: null }

const targetsOf = (t) => ({ kcal: t.kcal, protein_g: t.protein_g, carbs_g: t.carbs_g, fat_g: t.fat_g })

/** What the energy estimate reads, for one person (as on their phone: 120 days of weight, 28 of food). */
async function inputs(db, id) {
  const [weights, steps, sessions, food, notes] = await Promise.all([
    db.from('body_weights').select('measured_at, weight_kg, body_fat_pct').eq('user_id', id).gte('measured_at', iso(120)).order('measured_at').limit(5000),
    db.from('daily_steps').select('day, steps').eq('user_id', id).gte('day', iso(30).slice(0, 10)),
    db.from('workout_sessions').select('started_at, finished_at').eq('user_id', id).gte('started_at', iso(60)),
    db.from('food_logs').select('eaten_at, kcal').eq('user_id', id).gte('eaten_at', iso(29)).limit(5000),
    db.from('food_days').select('day, status').eq('user_id', id).gte('day', iso(60).slice(0, 10)),
  ])
  return { weights: check(weights), steps: check(steps), sessions: check(sessions), food: check(food), notes: notes.data ?? [] }
}

/** One person: their targets now, and at maintenance, with what each number comes from. */
export function proposal(profile, data) {
  const now = computeEnergy(profile, data.weights, data.steps, data.sessions, data.food, data.notes)
  const next = computeEnergy({ ...profile, ...MAINTENANCE }, data.weights, data.steps, data.sessions, data.food, data.notes)
  const bws = profile.kcal_source === 'bws'
  return {
    id: profile.id,
    name: profile.display_name || '(no name)',
    skip: bws ? 'bws' : null,
    before: { ...targetsOf(now.targets), goal: profile.goal, pace: profile.goal_pace, source: profile.kcal_source, adjust: profile.kcal_adjust ?? 0, manual: profile.kcal_manual ?? 0, target: profile.kcal_target ?? null },
    after: targetsOf(next.targets),
    why: {
      weightKg: Math.round(next.weightKg * 10) / 10,
      bmr: next.tdee.bmr,
      formula: next.tdee.formula,
      method: next.tdee.method,
      stepsKcal: next.tdee.stepsKcal,
      trainingKcal: next.tdee.trainingKcal,
      avgSteps: next.avgSteps,
      workoutsPerWeek: next.workoutsPerWeek,
      avgWorkoutMinutes: Math.round(next.avgWorkoutMinutes),
      activity: profile.activity_level,
      measured: next.measured,
      adaptive: next.tdee.adaptive,
      adaptiveWeight: next.tdee.adaptiveWeight,
      tdee: next.tdee.tdee,
      loggedFoodDays: next.loggedFoodDays,
      leftOutDays: next.leftOutDays,
      weighIns: next.weighIns,
    },
  }
}

/** Everyone set up, with their proposal. Reads only. */
export async function recalibration(db) {
  const profiles = check(await db.from('profiles').select('*').not('onboarded_at', 'is', null))
  const out = []
  for (const p of profiles) out.push(proposal(p, await inputs(db, p.id)))
  return out.sort((a, b) => a.name.localeCompare(b.name))
}

/**
 * Puts the chosen people on maintenance, and keeps today's new targets in their history (their phone keeps them
 * again when it opens). People following Build With Science are never changed here.
 */
export async function applyRecalibration(db, ids) {
  if (!Array.isArray(ids) || !ids.length) throw Object.assign(new Error('Choose at least one person'), { status: 400 })
  const done = []
  for (const id of ids) {
    const p = check(await db.from('profiles').select('*').eq('id', String(id)).maybeSingle())
    if (!p || p.kcal_source === 'bws') continue
    const data = await inputs(db, p.id)
    check(await db.from('profiles').update({ ...MAINTENANCE, kcal_checkin_at: new Date().toISOString() }).eq('id', p.id))
    const e = computeEnergy({ ...p, ...MAINTENANCE }, data.weights, data.steps, data.sessions, data.food, data.notes)
    const d = new Date()
    const day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    await db
      .from('target_history')
      .upsert({ user_id: p.id, day, ...targetsOf(e.targets), tdee: e.tdee.tdee, method: e.tdee.method, weight_kg: Math.round(e.weightKg * 100) / 100 }, { onConflict: 'user_id,day' })
      .then(() => {}, () => {})
    done.push({ id: p.id, name: p.display_name, ...targetsOf(e.targets) })
  }
  return { done }
}
