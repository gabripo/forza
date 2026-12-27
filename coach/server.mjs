// Forza! Coach: sets up the family's Forza! server, creates the accounts and follows everyone's
// progress. A small local web app that only listens on this computer (macOS, Windows or Linux).
//
// The keys (full access to every account) never leave this computer: they are kept in the
// system password store (lib/secrets.mjs). The browser UI talks to this server with a random
// token generated at each launch, so other websites open in the browser cannot call it.
//
//   npm start          -> your Forza! server (set it up the first time from the browser)
//   npm run local      -> the local `supabase start` stack (development)
//   --background       -> no browser (started at login for automatic syncs)
import { spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { platform } from 'node:os'
import { dirname, extname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import QRCode from 'qrcode'
import { cleanTemplate, importHistory } from '../shared/history-import.mjs'
import { alertHistory, computeEnergy, energyTrend, explainTargets, incompleteDays, pastTargets, planKey, targetSeries, tdeeVariants, TUNING_DEFAULTS } from '../shared/energy.mjs'
import { HOME_FEATURE, SWITCHES } from '../shared/coach-switches.mjs'
import { setNote, setSwitch } from './lib/switches.mjs'
import { applyRecalibration, recalibration } from './lib/recalibrate.mjs'
import { HOME_SECTIONS, homeHidden, homeOrder } from '../shared/home-sections.mjs'
import { addCustom, deleteCustom, saveOverride, updateCustom, uploadMedia } from './lib/exercises.mjs'
import { addMeal, copyMeals, deleteMeal, foodPicks, updateMeal } from './lib/meals.mjs'
import { copyWorkouts } from './lib/plans.mjs'
import { deleteSession, moveWorkout, saveSession } from './lib/sessions.mjs'
import { importWeights, previewWeights } from './lib/weights.mjs'
import { Device, downloadAdb, findAdb } from './lib/adb.mjs'
import { appProxy, appTarget, listenOnPort } from './lib/app-view.mjs'
import { autoSyncSettings, autoSyncTick, saveAutoSync } from './lib/auto-sync.mjs'
import { autostartEnabled, setAutostart } from './lib/autostart.mjs'
import { codeOnDisk, findRunning, stopRunning } from './lib/running.mjs'
import { Stop } from './lib/bws-extract.mjs'
import { DEFAULT_APP_URL, loadConnection } from './lib/connection.mjs'
import { DEFAULT_ORDER, modelSuggestions, orderSecret, PROVIDERS } from './lib/food-ai.mjs'
import { historyFile, runBwsImport } from './lib/bws-job.mjs'
import { install, Management, regionForTimeZone } from './lib/project.mjs'
import { configDir, getConfig, getSecret, setConfig, setSecret, store } from './lib/secrets.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const PORT = Number(process.env.PORT ?? 4545)
const LOCAL = process.argv.includes('--local')
const BACKGROUND = process.argv.includes('--background')
// The local development stack keeps its own settings, so tests never touch the real ones.
if (LOCAL) process.env.FORZA_COACH_HOME ??= join(configDir(), 'local')
const TOKEN = randomBytes(24).toString('hex')
// The version this program started with: the files may be updated while it runs.
const CODE = await codeOnDisk()

// ---------------------------------------------------------------------------
// Connection to the Forza! server
// ---------------------------------------------------------------------------

/** { url, key, publishable, ref, appUrl, db } once set up, otherwise null (setup mode). */
let ctx = null

async function connect() {
  ctx = await loadConnection({ local: LOCAL })
  return ctx
}

const need = () => {
  if (!ctx) throw Object.assign(new Error('Forza! is not set up yet'), { status: 409 })
  return ctx.db
}

async function management() {
  const token = await getSecret('supabase-access-token')
  if (!token) throw Object.assign(new Error('Add your Supabase access token first (Setup)'), { status: 409 })
  return new Management(token)
}

// ---------------------------------------------------------------------------
// Background jobs (install, Build With Science import): the UI polls their log.
// ---------------------------------------------------------------------------

const jobs = new Map()

function startJob(kind, run, meta = {}) {
  const id = randomBytes(6).toString('hex')
  const job = { id, kind, ...meta, started_at: new Date().toISOString(), status: 'running', log: [], result: null, error: null, controller: new AbortController() }
  const log = (line) => {
    job.log.push(`${new Date().toLocaleTimeString('en-GB')}  ${line}`)
    console.log(`[${kind}] ${line}`)
  }
  jobs.set(id, job)
  run(log, job.controller.signal)
    .then((result) => Object.assign(job, { status: 'done', result }))
    .catch((e) => {
      log(`Stopped: ${e.message}`)
      Object.assign(job, { status: 'error', error: e.message })
    })
  return { id }
}

const jobView = ({ controller: _c, ...job }) => job

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

const check = ({ data, error }) => {
  if (error) throw Object.assign(new Error(error.message), { status: 400 })
  return data
}

/** Supabase returns at most 1000 rows per request: fetch every page. */
async function fetchAll(page) {
  const out = []
  for (let from = 0; ; from += 1000) {
    const rows = check(await page(from, from + 999))
    out.push(...rows)
    if (rows.length < 1000) return { data: out, error: null }
  }
}

async function listUsers() {
  const db = need()
  const { data, error } = await db.auth.admin.listUsers({ perPage: 1000 })
  if (error) throw error
  const ids = data.users.map((u) => u.id)
  const [profiles, sessions, weights] = await Promise.all([
    db.from('profiles').select('*').in('id', ids),
    db.from('workout_sessions').select('user_id, started_at').in('user_id', ids).order('started_at', { ascending: false }).limit(2000),
    db.from('body_weights').select('user_id, measured_at, weight_kg').in('user_id', ids).order('measured_at', { ascending: false }).limit(2000),
  ])
  const byId = (rows) => {
    const out = {}
    for (const r of rows ?? []) (out[r.user_id ?? r.id] ??= []).push(r)
    return out
  }
  const p = byId(profiles.data)
  const s = byId(sessions.data)
  const w = byId(weights.data)
  const since = Date.now() - 28 * 86_400_000
  return data.users.map((u) => ({
    id: u.id,
    email: u.email,
    no_email: u.email?.endsWith('.invalid') ?? false,
    created_at: u.created_at,
    last_sign_in_at: u.last_sign_in_at,
    profile: p[u.id]?.[0] ?? null,
    last_workout: s[u.id]?.[0]?.started_at ?? null,
    workouts_28d: (s[u.id] ?? []).filter((x) => new Date(x.started_at).getTime() > since).length,
    last_weight: w[u.id]?.[0] ?? null,
  }))
}

/** Who the family coach is (null: nobody); a database not updated yet has no family coach to choose. */
async function family() {
  const { data, error } = await need().from('family').select('coach_id').maybeSingle()
  if (error) return { supported: false, coach_id: null }
  return { supported: true, coach_id: data?.coach_id ?? null }
}

/** Makes someone the family coach (one at a time), or nobody. */
async function setFamilyCoach({ coach_id }) {
  const db = need()
  const id = coach_id || null
  if (id) {
    const { data } = await db.from('profiles').select('id').eq('id', id).maybeSingle()
    if (!data) throw Object.assign(new Error('That person is gone'), { status: 404 })
  }
  check(await db.from('family').upsert({ id: true, coach_id: id, updated_at: new Date().toISOString() }))
  return family()
}

/** Calories and protein per day, in this computer's time zone. */
function dailyFood(rows) {
  const days = new Map()
  for (const f of rows) {
    const d = new Date(f.eaten_at)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    const x = days.get(key) ?? { day: key, kcal: 0, protein_g: 0 }
    x.kcal += Number(f.kcal) || 0
    x.protein_g += Number(f.protein_g) || 0
    days.set(key, x)
  }
  return [...days.values()]
}

/**
 * Their measures between two days (both included), for the Progress chart when the period starts before the year that
 * the overview loads: only what the chart reads, so years stay light.
 */
async function progressData(id, query) {
  const db = need()
  const from = query.get('from') ?? ''
  const to = query.get('to') ?? ''
  const kcal = Number(query.get('kcal')) || 0
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) throw badRequest('Choose the first and the last day')
  const start = new Date(`${from}T00:00:00`).toISOString()
  const end = new Date(new Date(`${to}T00:00:00`).getTime() + 86_400_000).toISOString()
  const [weights, sessions, sets, steps, food] = await Promise.all([
    fetchAll((a, b) => db.from('body_weights').select('id, measured_at, weight_kg').eq('user_id', id).gte('measured_at', start).lt('measured_at', end).order('measured_at').order('id').range(a, b)),
    fetchAll((a, b) => db.from('workout_sessions').select('id, started_at').eq('user_id', id).gte('started_at', start).lt('started_at', end).order('started_at').order('id').range(a, b)),
    fetchAll((a, b) => db.from('set_logs').select('session_id, exercise_id, weight_kg, reps, is_warmup, performed_at').eq('user_id', id).gte('performed_at', start).lt('performed_at', end).order('performed_at').order('id').range(a, b)),
    fetchAll((a, b) => db.from('daily_steps').select('day, steps').eq('user_id', id).gte('day', from).lte('day', to).order('day').range(a, b)),
    fetchAll((a, b) => db.from('food_logs').select('eaten_at, kcal, protein_g').eq('user_id', id).gte('eaten_at', start).lt('eaten_at', end).order('eaten_at').order('id').range(a, b)),
  ])
  // Days not all logged stay out of the food charts, as in the app.
  const notes = (await db.from('food_days').select('day, status').eq('user_id', id).gte('day', from).lte('day', to)).data ?? []
  const partial = kcal ? incompleteDays(check(food), kcal, notes) : new Set()
  return { weights: check(weights), sessions: check(sessions), sets: check(sets), steps: check(steps), foodDays: dailyFood(check(food)).filter((d) => !partial.has(d.day)) }
}

function breakdownOf(profile, energy) {
  try {
    return explainTargets(profile, energy)
  } catch (e) {
    console.error('[breakdown]', e.message)
    return null
  }
}

function energyOf(profile, weights, steps, sessions, food, notes) {
  try {
    return computeEnergy(profile, weights, steps, sessions, food, notes)
  } catch (e) {
    console.error('[energy]', e.message)
    return null
  }
}

const localDayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/**
 * The daily targets over time: those kept day by day (by the app, and here), and the weeks before worked out again
 * from the logs. Today's are kept too, so the history grows for people who rarely open the app.
 */
function targetsOverTime(db, id, profile, energy, data) {
  if (!profile || !energy) return []
  const tg = energy.targets
  const today = { day: localDayOf(new Date()), kcal: tg.kcal, protein_g: tg.protein_g, carbs_g: tg.carbs_g, fat_g: tg.fat_g, tdee: energy.tdee.tdee, method: energy.tdee.method, weight_kg: Math.round(energy.weightKg * 100) / 100 }
  db.from('target_history').upsert({ user_id: id, ...today }, { onConflict: 'user_id,day' }).then(() => {}, () => {})
  try {
    const kept = [...data.kept.filter((r) => r.day !== today.day), today].sort((a, b) => a.day.localeCompare(b.day))
    return targetSeries(kept, pastTargets(profile, data.weights, data.steps, data.sessions, data.food, data.notes, 26))
  } catch (e) {
    console.error('[targets]', e.message)
    return []
  }
}

/** Weeks of "Energy and weight, week by week" worked out: the year of logs loaded. */
const TREND_WEEKS = 52

/** Days of alerts shown in the Alerts tab (8 weeks). */
const ALERT_DAYS = 56

/**
 * The messages and alarms their app showed over the last 8 weeks, replayed from their logs with the app's own rules
 * (shared/energy.mjs, from app/src/lib/alerts.ts). Reads only.
 */
async function alertsOf(id) {
  const db = need()
  // The checks look back a week (and the targets 10 weeks for the energy estimate, with the weigh-ins before them).
  const since = new Date(Date.now() - (ALERT_DAYS + 130) * 86_400_000)
  const [profile, weights, steps, sessions, food, notes, kept] = await Promise.all([
    db.from('profiles').select('*').eq('id', id).maybeSingle(),
    fetchAll((a, b) => db.from('body_weights').select('measured_at, weight_kg, body_fat_pct').eq('user_id', id).gte('measured_at', since.toISOString()).order('measured_at').order('id').range(a, b)),
    db.from('daily_steps').select('day, steps').eq('user_id', id).gte('day', localDayOf(since)),
    db.from('workout_sessions').select('started_at, finished_at').eq('user_id', id).gte('started_at', since.toISOString()),
    fetchAll((a, b) => db.from('food_logs').select('eaten_at, meal, title, items, kcal, protein_g, carbs_g, fat_g, source, origin').eq('user_id', id).gte('eaten_at', since.toISOString()).order('eaten_at').order('id').range(a, b)),
    db.from('food_days').select('day, status').eq('user_id', id).gte('day', localDayOf(since)),
    db.from('target_history').select('day, kcal, protein_g, carbs_g, fat_g').eq('user_id', id).gte('day', localDayOf(since)).order('day'),
  ])
  const p = check(profile)
  if (!p) throw Object.assign(new Error('That person is gone'), { status: 404 })
  // The targets of each day: kept by the app, and the weeks before worked out again (as the targets chart).
  const past = pastTargets(p, check(weights), steps.data ?? [], sessions.data ?? [], check(food), notes.data ?? [], 13)
  const targets = targetSeries(kept.data ?? [], past)
  const today = computeEnergy(p, check(weights), steps.data ?? [], sessions.data ?? [], check(food), notes.data ?? [])
  const d = new Date()
  targets.push({ day: localDayOf(d), kcal: today.targets.kcal, protein_g: today.targets.protein_g, carbs_g: today.targets.carbs_g, fat_g: today.targets.fat_g })
  const series = [...new Map(targets.map((t) => [t.day, t])).values()]
  return {
    days: ALERT_DAYS,
    nudgesOff: Boolean(p.nudges_off),
    driver: p.food_driver ?? null,
    alerts: alertHistory(p, check(food), notes.data ?? [], series, ALERT_DAYS),
  }
}

/** One day's meals (in this computer's time zone), for a day older than the month the overview loads. */
async function foodDay(id, query) {
  const day = query.get('day') ?? ''
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw badRequest('Choose a day')
  const start = new Date(`${day}T00:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 1)
  return { day, food: check(await need().from('food_logs').select('id, meal, title, eaten_at, kcal, protein_g, carbs_g, fat_g, fiber_g, satfat_g, salt_g').eq('user_id', id).gte('eaten_at', start.toISOString()).lt('eaten_at', end.toISOString()).order('eaten_at')) }
}

async function userData(id) {
  const db = need()
  const year = new Date(Date.now() - 365 * 86_400_000).toISOString()
  const month = new Date(Date.now() - 30 * 86_400_000).toISOString()
  const [profile, weights, sessions, sets, steps, food, checkins, templates, sync, activities, photos, lessons, quiz, moves, foodDays, notes, kept] = await Promise.all([
    db.from('profiles').select('*').eq('id', id).maybeSingle(),
    fetchAll((from, to) => db.from('body_weights').select('*').eq('user_id', id).gte('measured_at', year).order('measured_at').order('id').range(from, to)),
    db.from('workout_sessions').select('*').eq('user_id', id).gte('started_at', year).order('started_at', { ascending: false }),
    fetchAll((from, to) => db.from('set_logs').select('*').eq('user_id', id).gte('performed_at', year).order('performed_at').order('id').range(from, to)),
    db.from('daily_steps').select('*').eq('user_id', id).gte('day', year.slice(0, 10)).order('day'),
    db.from('food_logs').select('*').eq('user_id', id).gte('eaten_at', month).order('eaten_at', { ascending: false }),
    db.from('checkins').select('*').eq('user_id', id).order('created_at', { ascending: false }).limit(30),
    db.from('workout_templates').select('*').eq('user_id', id).eq('archived', false).order('position'),
    db.from('sync_tokens').select('last_used_at, created_at, last_report').eq('user_id', id).maybeSingle(),
    db.from('activities').select('*').eq('user_id', id).gte('started_at', month).order('started_at', { ascending: false }),
    db.from('progress_photos').select('*').eq('user_id', id).order('taken_at', { ascending: false }),
    db.from('lesson_progress').select('*').eq('user_id', id),
    db.from('quiz_answers').select('day, correct').eq('user_id', id).gte('day', month.slice(0, 10)),
    db.from('workout_moves').select('id, template_id, from_day, to_day').eq('user_id', id).gte('to_day', new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)),
    // A year of calories and protein, for the progress charts.
    fetchAll((from, to) => db.from('food_logs').select('eaten_at, kcal, protein_g').eq('user_id', id).gte('eaten_at', year).order('eaten_at').range(from, to)),
    // What they said about past days (all logged or not), and the targets kept day by day.
    db.from('food_days').select('day, status, skipped').eq('user_id', id).gte('day', year.slice(0, 10)),
    db.from('target_history').select('day, kcal, protein_g, carbs_g, fat_g, tdee, method, weight_kg').eq('user_id', id).gte('day', year.slice(0, 10)).order('day'),
  ])
  const energy = profile.data ? energyOf(profile.data, weights.data ?? [], steps.data ?? [], sessions.data ?? [], foodDays.data ?? [], notes.data ?? []) : null
  const partial = energy ? incompleteDays(foodDays.data ?? [], energy.targets.kcal, notes.data ?? []) : new Set()
  return {
    profile: check(profile),
    weights: check(weights),
    sessions: check(sessions),
    sets: check(sets),
    steps: check(steps),
    food: check(food),
    checkins: check(checkins),
    templates: check(templates),
    sync: sync.data ?? null,
    activities: check(activities),
    photos: check(photos),
    lessons: check(lessons),
    // The daily targets, worked out exactly as on their phone (the app's own code, shared/energy.mjs).
    energy,
    // The same targets taken apart step by step, with the formula of each step (app/src/lib/targetsExplain.ts).
    breakdown: energy ? breakdownOf(profile.data, energy) : null,
    tuningDefaults: TUNING_DEFAULTS,
    // A server not updated yet has no daily quiz (or moves).
    quiz: quiz.data ?? [],
    moves: moves.data ?? [],
    // Days not all logged stay out of the food charts, as in the app.
    foodDays: dailyFood(foodDays.data ?? []).filter((d) => !partial.has(d.day)),
    partialDays: [...partial],
    targetHistory: targetsOverTime(db, id, profile.data, energy, { kept: kept.data ?? [], weights: weights.data ?? [], steps: steps.data ?? [], sessions: sessions.data ?? [], food: foodDays.data ?? [], notes: notes.data ?? [] }),
    // The energy used and the weight trend week by week over the year loaded (weeks before the first log are left
    // out), and what they say together (lib/energyTrend.ts); the page shows the range the coach picks.
    energyTrend: profile.data ? energyTrend(profile.data, weights.data ?? [], steps.data ?? [], sessions.data ?? [], foodDays.data ?? [], notes.data ?? [], TREND_WEEKS) : null,
    // The energy used measured in several ordinary ways, to compare with what Build With Science+ shows (lib/tdeeVariants.ts).
    tdeeVariants: profile.data ? tdeeVariants(profile.data, weights.data ?? [], foodDays.data ?? [], notes.data ?? []) : null,
    switches: SWITCHES,
    homeFeature: HOME_FEATURE,
    homeSections: HOME_SECTIONS,
    homeOrder: homeOrder(profile.data?.home_order),
    homeHidden: homeHidden(profile.data?.home_hidden),
  }
}

// ---------------------------------------------------------------------------
// Knowledge base: lessons and tips as the coach shapes them (the app lays them over its own)
// ---------------------------------------------------------------------------

const BLOCK_TYPES = new Set(['intro', 'cards', 'steps', 'dodont', 'swaps', 'plate', 'hands', 'bars', 'timeline', 'foods', 'meals', 'callout'])
const KB_ID = /^[a-z0-9_-]{2,40}$/
// Addresses of the app's own pages under Learn.
const RESERVED_LESSON_IDS = new Set(['points-quiz', 'print'])
const isText = (v) => typeof v?.en === 'string' && typeof v?.it === 'string'
const isQuestion = (q) =>
  isText(q?.q) && isText(q.why) && Array.isArray(q.options) && q.options.length >= 2 && q.options.length <= 5 && q.options.every(isText) && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length

async function knowledge() {
  const db = need()
  const builtIn = JSON.parse(await readFile(join(here, '../shared/knowledge.json'), 'utf8'))
  const [lessons, tips] = await Promise.all([db.from('kb_lessons').select('*'), db.from('kb_tips').select('*')])
  return { builtIn, lessons: check(lessons), tips: check(tips) }
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 })
}

async function saveLesson(id, body) {
  if (!KB_ID.test(id)) throw badRequest('The lesson id may use lowercase letters, digits, - and _ (2 to 40).')
  if (RESERVED_LESSON_IDS.has(id)) throw badRequest(`"${id}" is the address of another page: choose another id.`)
  const c = body.content ?? {}
  if (c.blocks !== undefined && (!Array.isArray(c.blocks) || c.blocks.some((b) => !b || typeof b !== 'object' || !BLOCK_TYPES.has(b.type)))) {
    throw badRequest(`Each block needs a known "type": ${[...BLOCK_TYPES].join(', ')}.`)
  }
  if (c.quiz !== undefined && (!Array.isArray(c.quiz) || c.quiz.length > 10 || !c.quiz.every(isQuestion))) {
    throw badRequest('Each quiz question needs "q", 2 to 5 "options", the "answer" (0 for the first option) and "why", with English and Italian texts.')
  }
  for (const k of ['title', 'subtitle']) {
    if (c[k] !== undefined && (typeof c[k]?.en !== 'string' || typeof c[k]?.it !== 'string')) throw badRequest(`"${k}" needs an English and an Italian text.`)
  }
  if (JSON.stringify(c).length > 200_000) throw badRequest('This lesson is too long.')
  const row = {
    id,
    track: body.track === 'expert' ? 'expert' : 'course',
    position: body.position === '' || body.position == null ? null : Number(body.position),
    hidden: Boolean(body.hidden),
    content: c,
    updated_at: new Date().toISOString(),
  }
  return check(await need().from('kb_lessons').upsert(row).select().single())
}

async function saveTip(id, body) {
  if (!KB_ID.test(id)) throw badRequest('Bad tip id.')
  const row = { id, text_en: String(body.text_en ?? '').slice(0, 400), text_it: String(body.text_it ?? '').slice(0, 400), topic: body.topic || null, hidden: Boolean(body.hidden), updated_at: new Date().toISOString() }
  return check(await need().from('kb_tips').upsert(row).select().single())
}

async function catalogue() {
  const db = need()
  const builtIn = JSON.parse(await readFile(join(here, '../app/src/data/exercises.json'), 'utf8'))
  const [custom, overrides] = await Promise.all([db.from('custom_exercises').select('*'), db.from('exercise_overrides').select('*')])
  return { builtIn, custom: check(custom), overrides: check(overrides) }
}

const PROFILE_EDITABLE = ['display_name', 'locale', 'sex', 'birth_year', 'height_cm', 'goal', 'activity_level', 'experience', 'start_weight_kg', 'target_weight_kg', 'workouts_per_week', 'steps_goal', 'hide_training', 'home_order', 'home_hidden', 'show_energy_trend', 'goal_pace', 'kcal_manual', 'kcal_source', 'kcal_target', 'track_salt', 'target_tuning']

/** Fine-tuning limits: protein g per kg, fat % of the calories (the middle), calories either side of the middle. */
const TUNING_LIMITS = { protein_per_kg: [1, 2.6, 'Protein: between 1 and 2.6 g per kg'], fat_pct: [20, 40, 'Fat: between 20% and 40% of the calories'], kcal_band: [25, 250, 'Calorie range: between ±25 and ±250 kcal'] }

/** The fine-tuning as stored: only the values set, each checked; empty means the defaults (null). */
function targetTuning(raw) {
  const out = {}
  for (const [k, [lo, hi, message]] of Object.entries(TUNING_LIMITS)) {
    const v = raw?.[k]
    if (v == null || v === '') continue
    const n = Number(String(v).replace(',', '.'))
    if (!Number.isFinite(n) || n < lo || n > hi) throw badRequest(message)
    out[k] = k === 'protein_per_kg' ? Math.round(n * 10) / 10 : Math.round(n)
  }
  return Object.keys(out).length ? out : null
}

/** A coach can fill in the profile, so the person skips the questions on their phone. */
async function saveProfile(id, body) {
  const patch = {}
  for (const k of PROFILE_EDITABLE) if (k in body) patch[k] = body[k] === '' ? null : body[k]
  for (const k of ['birth_year', 'height_cm', 'start_weight_kg', 'target_weight_kg', 'workouts_per_week', 'steps_goal', 'kcal_manual']) if (patch[k] != null) patch[k] = Number(patch[k])
  if ('kcal_manual' in patch) patch.kcal_manual = Math.max(-1500, Math.min(1500, Math.round(patch.kcal_manual ?? 0)))
  if ('goal_pace' in patch) patch.goal_pace ??= 'normal'
  if ('kcal_source' in patch) patch.kcal_source ??= 'forza'
  if ('kcal_target' in patch) patch.kcal_target = patch.kcal_target == null ? null : Math.max(800, Math.min(6000, Math.round(Number(patch.kcal_target) || 0)))
  if (patch.kcal_source === 'manual' && !(patch.kcal_target ?? body.kcal_target)) throw Object.assign(new Error('Write the daily calories to set them by hand'), { status: 400 })
  if ('target_tuning' in patch) patch.target_tuning = targetTuning(patch.target_tuning)
  if ('track_salt' in patch) patch.track_salt = patch.track_salt === true || patch.track_salt === 'true'
  if ('hide_training' in patch) patch.hide_training = patch.hide_training === true || patch.hide_training === 'true'
  // The Home page order: complete and cleaned, or null for the default order.
  if ('home_order' in patch) patch.home_order = patch.home_order === null ? null : homeOrder(patch.home_order)
  // The sections hidden: known ids only, or null for the default set.
  if ('home_hidden' in patch) patch.home_hidden = Array.isArray(patch.home_hidden) ? [...new Set(patch.home_hidden)].filter((id) => HOME_SECTIONS.some((s) => s.id === id)) : null
  if ('show_energy_trend' in patch) patch.show_energy_trend = patch.show_energy_trend === true || patch.show_energy_trend === 'true'
  if (body.finish_setup) patch.onboarded_at = new Date().toISOString()
  // A new goal, pace or target weight: the targets start again from today's energy and weight, without the weekly
  // corrections made for the old one (as the app does: shared/energy.mjs planKey).
  if (['goal', 'goal_pace', 'target_weight_kg'].some((k) => k in patch)) {
    const now = check(await need().from('profiles').select('goal, goal_pace, target_weight_kg').eq('id', id).maybeSingle())
    if (now && planKey({ ...now, ...patch }) !== planKey(now)) Object.assign(patch, { target_basis: null, kcal_adjust: 0 })
  }
  return check(await need().from('profiles').update(patch).eq('id', id).select().single())
}

/** What a sign-in code carries: this server, its public key and a one-time sign-in token for the person. */
async function signInParams(id) {
  const db = need()
  if (!ctx.publishable) throw Object.assign(new Error('Open Setup and click "Update the server" once: Coach needs the public key for sign-in codes.'), { status: 409 })
  const { data: u, error } = await db.auth.admin.getUserById(id)
  if (error) throw Object.assign(new Error(error.message), { status: 400 })
  const link = await db.auth.admin.generateLink({ type: 'magiclink', email: u.user.email })
  if (link.error) throw Object.assign(new Error(link.error.message), { status: 400 })
  const profile = check(await db.from('profiles').select('display_name, locale').eq('id', id).maybeSingle())
  const params = new URLSearchParams({ u: ctx.url, k: ctx.publishable ?? '', t: link.data.properties.hashed_token })
  if (profile?.display_name) params.set('n', profile.display_name)
  return { params, profile }
}

/**
 * A one-time sign-in code for the person's phone (valid 24 hours, usable once). It opens the
 * Forza! app already connected to this server and signed in: no email or password to type.
 */
async function signInCode(id) {
  const { params, profile } = await signInParams(id)
  const url = `${ctx.appUrl}#/welcome?${params}`
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M' })
  return { url, svg, name: profile?.display_name ?? '', locale: profile?.locale ?? 'en', expires_at: new Date(Date.now() + 24 * 3600_000).toISOString() }
}

/** The servers of the people's apps opened in this run (person id → promise of { port, server }). */
const appViews = new Map()

/**
 * The person's Forza! app in the coach's browser, as they see and use it, at an address of its own (lib/app-view.mjs).
 * The first time (or with `signIn`) the address carries a one-time sign-in for them; then it stays signed in.
 */
async function appView(id, body) {
  const { data: u, error } = await need().auth.admin.getUserById(id)
  if (error || !u?.user) throw Object.assign(new Error('No such person'), { status: 404 })
  const views = { ...((await getConfig()).appViews ?? {}) }
  if (!appViews.has(id)) {
    // Kept as a promise at once: two quick clicks share one server.
    const others = [...appViews.values()]
    appViews.set(
      id,
      (async () => {
        const server = appProxy(() => ctx?.appUrl ?? DEFAULT_APP_URL)
        const taken = new Set(Object.entries(views).filter(([k]) => k !== id).map(([, v]) => v.port))
        for (const v of await Promise.allSettled(others)) if (v.status === 'fulfilled') taken.add(v.value.port)
        return { server, port: await listenOnPort(server, views[id]?.port, taken) }
      })(),
    )
  }
  const view = await appViews.get(id).catch((e) => {
    appViews.delete(id)
    throw e
  })
  // A new address is a new place, with no sign-in yet.
  const signIn = Boolean(body.signIn) || views[id]?.port !== view.port || !views[id]?.signedAt
  const plain = `http://127.0.0.1:${view.port}${appTarget(ctx.appUrl).path}`
  const url = signIn ? `${plain}#/welcome?${(await signInParams(id)).params}` : plain
  const latest = (await getConfig()).appViews ?? {}
  await setConfig({ appViews: { ...latest, [id]: { port: view.port, signedAt: signIn ? new Date().toISOString() : views[id].signedAt } } })
  return { url, plain, signIn }
}

async function createUser(body) {
  const db = need()
  const name = String(body.display_name ?? '').trim()
  // No email? A private placeholder address (".invalid" never exists): the person signs in with the QR code.
  const email =
    String(body.email ?? '').trim() ||
    `${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || 'person'}.${randomBytes(3).toString('hex')}@forza.invalid`
  const password = String(body.password ?? '') || randomBytes(18).toString('base64url')
  const { data, error } = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: name, locale: body.locale === 'it' ? 'it' : 'en' },
  })
  if (error) throw Object.assign(new Error(error.message), { status: 400 })
  return { id: data.user.id, email }
}

// ---------------------------------------------------------------------------
// Build With Science import (USB cable + ADB)
// ---------------------------------------------------------------------------

async function bwsDevices() {
  const adb = await findAdb()
  if (!adb) return { adb: null, devices: [] }
  return { adb, devices: await Device.list(adb) }
}

const importing = () => [...jobs.values()].some((j) => j.kind.startsWith('bws') && j.status === 'running')

function bwsImport(userId, options) {
  const db = need()
  if (importing()) throw Object.assign(new Error('An import is already running'), { status: 409 })
  return startJob('bws', (log, signal) => runBwsImport({ ...options, db, userId, log, signal }), { userId })
}

/** Automatic sync for one person: the phone (by its own serial number), how often, and the last runs. */
async function autoSyncView(userId) {
  const settings = (await autoSyncSettings())[userId] ?? null
  const job = [...jobs.values()].filter((j) => j.kind === 'bws-auto' && j.userId === userId).at(-1)
  return { settings, job: job ? jobView(job) : null, background: autostartEnabled() }
}

async function setAutoSync(userId, body) {
  if (!body.enabled) {
    await saveAutoSync(userId, { enabled: false })
    await need().from('profiles').update({ bws_auto_sync: false }).eq('id', userId)
    return autoSyncView(userId)
  }
  const adb = await findAdb()
  if (!adb) throw Object.assign(new Error('adb is not installed'), { status: 409 })
  const phone = (await Device.list(adb)).find((d) => d.serial === body.serial && d.state === 'device')
  if (!phone) throw Object.assign(new Error('Connect the phone first'), { status: 409 })
  const serial = await new Device(adb, phone.serial).hardwareSerial()
  await saveAutoSync(userId, { enabled: true, serial, model: phone.model, everyHours: Number(body.everyHours) || 3, plan: body.plan !== false, lastError: null })
  // The app then offers "Sync Build With Science now".
  await need().from('profiles').update({ bws_auto_sync: true }).eq('id', userId)
  return autoSyncView(userId)
}

// ---------------------------------------------------------------------------
// Set-up (Supabase project, AI key, app address)
// ---------------------------------------------------------------------------

async function status() {
  const config = await getConfig()
  return {
    configured: Boolean(ctx),
    local: LOCAL,
    url: ctx?.url ?? null,
    ref: ctx?.ref ?? config.ref ?? null,
    appUrl: ctx?.appUrl ?? config.appUrl ?? DEFAULT_APP_URL,
    publishable: Boolean(ctx?.publishable),
    accessToken: Boolean(await getSecret('supabase-access-token')),
    store,
    platform: platform(),
    region: regionForTimeZone(),
    code: CODE,
    outdated: (await codeOnDisk().catch(() => CODE)) !== CODE,
    busy: [...jobs.values()].some((j) => j.status === 'running'),
    folder: join(here, '..'),
  }
}

async function saveToken(token) {
  const m = new Management(String(token ?? '').trim())
  const [projects, organizations] = await Promise.all([m.projects(), m.organizations()])
  await setSecret('supabase-access-token', m.token)
  return { projects, organizations }
}

async function projects() {
  const m = await management()
  const [list, organizations] = await Promise.all([m.projects(), m.organizations()])
  return { projects: list, organizations }
}

function installJob({ ref, geminiKey, appUrl }) {
  return startJob('install', async (log) => {
    const m = await management()
    const url = String(appUrl || DEFAULT_APP_URL).replace(/\/?$/, '/')
    const r = await install(m, ref, { appUrl: url, geminiKey: geminiKey || null, onStep: log })
    await setSecret('supabase-url', r.url)
    await setSecret('service-role-key', r.secret)
    await setConfig({ ref, publishable: r.publishable, appUrl: url })
    await connect()
    log(r.applied.length ? `Database updated (${r.applied.length} changes)` : 'Database already up to date')
    log('Forza! is ready')
    return { ref, url: r.url }
  })
}

/** Sends a photo to the food AI with the project's secret key: checks the key and the model. */
// ---------------------------------------------------------------------------
// Food photo AI: keys per provider and the model use order
// ---------------------------------------------------------------------------

async function aiOverview() {
  const m = await management()
  const ref = ctx?.ref ?? (await getConfig()).ref
  const names = new Set(await m.secretNames(ref))
  const config = await getConfig()
  return {
    providers: PROVIDERS.map((p) => ({ ...p, set: names.has(p.secret) && (!p.base || names.has(p.base)) })),
    order: config.aiOrder ?? DEFAULT_ORDER,
    customOrder: Boolean(config.aiOrder),
  }
}

async function saveAiKey(body) {
  const p = PROVIDERS.find((x) => x.id === body.provider)
  if (!p) throw Object.assign(new Error('Unknown provider'), { status: 400 })
  const key = String(body.key ?? '').trim()
  if (key.length < 8) throw Object.assign(new Error('That does not look like a key'), { status: 400 })
  const values = { [p.secret]: key }
  if (p.base) {
    const base = String(body.base ?? '').trim()
    if (!/^https:\/\//.test(base)) throw Object.assign(new Error('The address must start with https://'), { status: 400 })
    values[p.base] = base
  }
  await (await management()).setSecrets(ctx?.ref ?? (await getConfig()).ref, values)
  return aiOverview()
}

async function removeAiKey(provider) {
  const p = PROVIDERS.find((x) => x.id === provider)
  if (!p) throw Object.assign(new Error('Unknown provider'), { status: 400 })
  await (await management()).deleteSecrets(ctx?.ref ?? (await getConfig()).ref, [p.secret, ...(p.base ? [p.base] : [])])
  return aiOverview()
}

async function saveAiOrder(body) {
  const order = (Array.isArray(body.order) ? body.order : [])
    .map((s) => ({ provider: String(s.provider), model: String(s.model ?? '').trim() }))
    .filter((s) => PROVIDERS.some((p) => p.id === s.provider) && s.model)
    .slice(0, 12)
  if (!order.length) throw Object.assign(new Error('Add at least one model'), { status: 400 })
  await (await management()).setSecrets(ctx?.ref ?? (await getConfig()).ref, { FOOD_AI_ORDER: orderSecret(order) })
  await setConfig({ aiOrder: order })
  return aiOverview()
}

/** Where the app lives, for the preview frame. */
function appOrigin() {
  try {
    return new URL(ctx?.appUrl ?? DEFAULT_APP_URL).origin
  } catch {
    return "'none'"
  }
}

/**
 * A draft lesson and tips of the day on a topic, written by the food AI (Gemini first) for the coach to check and
 * change: the lesson in the blocks the app draws, its quiz, and references only from the app's verified list.
 */
async function suggestLesson(body) {
  need()
  const topic = String(body.topic ?? '').trim().slice(0, 120)
  if (!topic) throw Object.assign(new Error('Write a topic, for example "sleep habits"'), { status: 400 })
  const builtIn = JSON.parse(await readFile(join(here, '../shared/knowledge.json'), 'utf8'))
  const res = await fetch(`${ctx.url}/functions/v1/food-estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.key}`, apikey: ctx.key },
    body: JSON.stringify({ mode: 'lesson', topic, sources: builtIn.sources.map((x) => ({ id: x.id, title: `${x.authors ?? ''} ${x.year ?? ''} ${x.title}`.trim() })) }),
  })
  const a = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(a.error === 'not_configured' ? 'The food AI is not set up (Setup → Food photo AI)' : (a.detail ?? a.error ?? `HTTP ${res.status}`)), { status: 502 })
  const text = (v) => ({ en: String(v?.en ?? '').trim(), it: String(v?.it ?? v?.en ?? '').trim() })
  const blocks = [
    { type: 'intro', text: text(a.intro) },
    { type: 'cards', cols: 2, items: (a.cards ?? []).slice(0, 4).map((c) => ({ emoji: String(c.emoji || '•'), title: text(c.title), text: text(c.text) })) },
    { type: 'steps', title: text(a.steps_title), items: (a.steps ?? []).slice(0, 6).map((x) => ({ title: text(x.title), text: text(x.text) })) },
    { type: 'dodont', dos: (a.dos ?? []).slice(0, 4).map(text), donts: (a.donts ?? []).slice(0, 4).map(text) },
    { type: 'callout', emoji: '💡', text: text(a.callout) },
  ].filter((b) => (b.items ?? b.dos ?? [b]).length)
  const quiz = (a.quiz ?? [])
    .map((q) => ({ q: text(q.q), options: (q.options ?? []).slice(0, 4).map(text), answer: Number(q.answer), why: text(q.why) }))
    .filter((q) => q.options.length >= 2 && Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length)
    .slice(0, 3)
  const tones = ['orange', 'green', 'blue', 'yellow', 'pink', 'purple']
  return {
    lesson: { emoji: String(a.emoji || '📘'), tone: tones.includes(a.tone) ? a.tone : 'blue', title: text(a.title), subtitle: text(a.subtitle), blocks, sources: a.sources ?? [], quiz },
    tips: (a.tips ?? []).slice(0, 5).map(text),
    model: a.model ?? null,
  }
}

/** Calls the food AI with the project's secret key (no daily limit), as Forza! Coach. */
async function foodAi(body) {
  need()
  const res = await fetch(`${ctx.url}/functions/v1/food-estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.key}`, apikey: ctx.key },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.error === 'not_configured' ? 'The food AI is not set up (Setup → Food photo AI)' : (data.detail ?? data.error ?? `HTTP ${res.status}`)), { status: 502 })
  return data
}

/** Exercises of the free exercise database matching a description in everyday words. */
async function librarySearch(body) {
  const query = String(body.query ?? '').trim()
  if (query.length < 3) throw badRequest('Describe the exercise, for example "I raise a knee and touch it with the opposite elbow"')
  return foodAi({ mode: 'exercise', query, locale: 'en' })
}

/** One exercise of the database added for the whole family, with its steps in both languages and its photos. */
async function libraryAdd(body) {
  const x = await foodAi({ mode: 'exercise_add', id: String(body.id ?? '') })
  return addCustom(need(), { name_en: x.name_en, name_it: x.name_it, muscles: x.muscles, equipment: x.equipment, kind: x.kind, steps_en: x.steps_en, steps_it: x.steps_it, image_urls: x.image_urls })
}

async function testFoodAi(body) {
  need()
  const res = await fetch(`${ctx.url}/functions/v1/food-estimate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${ctx.key}`, apikey: ctx.key },
    body: JSON.stringify({ image: body.image, mime: body.mime ?? 'image/jpeg', mode: body.mode ?? 'plate', locale: body.locale ?? 'en', goal: 'maintain', meal: 'a meal', note: body.note ?? '', ...(body.text ? { text: body.text } : {}), ...(Number.isInteger(body.only) ? { only: body.only } : {}) }),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(data.detail ?? data.error ?? `HTTP ${res.status}`), { status: 502 })
  return data
}

// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

const routes = [
  ['GET', /^\/api\/status$/, () => status()],
  ['POST', /^\/api\/setup\/token$/, (_m, body) => saveToken(body.token)],
  ['GET', /^\/api\/setup\/projects$/, () => projects()],
  [
    'POST',
    /^\/api\/setup\/create-project$/,
    async (_m, body) => (await management()).createProject({ name: body.name || 'forza', organization: body.organization, region: body.region || regionForTimeZone() }),
  ],
  ['POST', /^\/api\/setup\/install$/, (_m, body) => installJob(body)],
  ['GET', /^\/api\/setup\/ai$/, () => aiOverview()],
  ['POST', /^\/api\/setup\/ai-key$/, (_m, body) => saveAiKey(body)],
  ['DELETE', /^\/api\/setup\/ai-key\/(\w+)$/, (m) => removeAiKey(m[1])],
  ['POST', /^\/api\/setup\/ai-order$/, (_m, body) => saveAiOrder(body)],
  ['GET', /^\/api\/setup\/ai-models$/, (_m, _b, q) => modelSuggestions(q.get('provider') ?? '')],
  ['POST', /^\/api\/setup\/test-ai$/, (_m, body) => testFoodAi(body)],
  [
    'POST',
    /^\/api\/setup\/app-url$/,
    async (_m, body) => {
      const appUrl = String(body.appUrl).trim().replace(/\/?$/, '/')
      if (!/^https?:\/\//.test(appUrl)) throw Object.assign(new Error('The address must start with https://'), { status: 400 })
      await setConfig({ appUrl })
      if (ctx) ctx.appUrl = appUrl
      return { appUrl }
    },
  ],
  ['GET', /^\/api\/jobs\/(\w+)$/, (m) => jobView(jobs.get(m[1]) ?? { status: 'missing', log: [] })],
  [
    'POST',
    /^\/api\/jobs\/(\w+)\/stop$/,
    (m) => {
      jobs.get(m[1])?.controller.abort()
      return { ok: true }
    },
  ],

  ['GET', /^\/api\/users$/, () => listUsers()],
  ['POST', /^\/api\/users$/, (_m, body) => createUser(body)],
  // The family coach, who logs meals in the app for the others too.
  ['GET', /^\/api\/family$/, () => family()],
  ['PUT', /^\/api\/family$/, (_m, body) => setFamilyCoach(body)],
  // Everyone's targets back to maintenance, from their own food log: a preview first (reads only), then the chosen people.
  ['GET', /^\/api\/recalibrate$/, () => recalibration(need())],
  ['POST', /^\/api\/recalibrate$/, (_m, body) => applyRecalibration(need(), body.ids)],
  ['GET', /^\/api\/users\/([\w-]+)$/, (m) => userData(m[1])],
  ['GET', /^\/api\/users\/([\w-]+)\/progress$/, (m, _body, query) => progressData(m[1], query)],
  ['GET', /^\/api\/users\/([\w-]+)\/food-day$/, (m, _body, query) => foodDay(m[1], query)],
  ['GET', /^\/api\/users\/([\w-]+)\/alerts$/, (m) => alertsOf(m[1])],
  ['PUT', /^\/api\/users\/([\w-]+)\/profile$/, (m, body) => saveProfile(m[1], body)],
  // What they can use in the app, and the coach's message about it.
  ['PUT', /^\/api\/users\/([\w-]+)\/switch$/, (m, body) => setSwitch(need(), m[1], body)],
  ['PUT', /^\/api\/users\/([\w-]+)\/note$/, (m, body) => setNote(need(), m[1], body)],
  ['POST', /^\/api\/users\/([\w-]+)\/signin-code$/, (m) => signInCode(m[1])],
  ['POST', /^\/api\/users\/([\w-]+)\/app-view$/, (m, body) => appView(m[1], body)],
  [
    'POST',
    /^\/api\/users\/([\w-]+)\/password$/,
    async (m, body) => {
      const { error } = await need().auth.admin.updateUserById(m[1], { password: body.password })
      if (error) throw Object.assign(new Error(error.message), { status: 400 })
      return { ok: true }
    },
  ],
  [
    'DELETE',
    /^\/api\/users\/([\w-]+)$/,
    async (m) => {
      const { error } = await need().auth.admin.deleteUser(m[1])
      if (error) throw Object.assign(new Error(error.message), { status: 400 })
      return { ok: true }
    },
  ],
  ['POST', /^\/api\/users\/([\w-]+)\/templates$/, async (m, body) => check(await need().from('workout_templates').insert({ ...cleanTemplate(body), managed_by_admin: true, user_id: m[1] }).select().single())],
  ['PUT', /^\/api\/templates\/([\w-]+)$/, async (m, body) => check(await need().from('workout_templates').update({ ...cleanTemplate(body), managed_by_admin: true }).eq('id', m[1]).select().single())],
  ['DELETE', /^\/api\/templates\/([\w-]+)$/, async (m) => check(await need().from('workout_templates').update({ archived: true }).eq('id', m[1]).select().single())],
  // The whole plan of another person, into this person's plan.
  ['POST', /^\/api\/users\/([\w-]+)\/copy-plan$/, (m, body) => copyWorkouts(need(), { from: body.from, to: m[1] })],
  // Some workouts of this person, into another person's plan.
  ['POST', /^\/api\/users\/([\w-]+)\/copy-workouts$/, (m, body) => copyWorkouts(need(), { from: m[1], to: body.to, ids: body.ids })],
  // The food log: the built-in food table (values per 100 g), and meals added, changed or removed.
  ['GET', /^\/api\/foods$/, async () => JSON.parse(await readFile(join(here, '../shared/foods.json'), 'utf8'))],
  // The family's food database and the meals logged before, for "Add a meal".
  ['GET', /^\/api\/users\/([\w-]+)\/food-picks$/, (m) => foodPicks(need(), m[1])],
  ['POST', /^\/api\/users\/([\w-]+)\/food$/, (m, body) => addMeal(need(), m[1], body)],
  // Some meals of this person, into another person's food log.
  ['POST', /^\/api\/users\/([\w-]+)\/copy-meals$/, (m, body) => copyMeals(need(), m[1], body)],
  ['PUT', /^\/api\/food\/([\w-]+)$/, (m, body) => updateMeal(need(), m[1], body)],
  ['DELETE', /^\/api\/food\/([\w-]+)$/, (m) => deleteMeal(need(), m[1])],
  // Weigh-ins from a CSV file (EufyLife exports the whole family: each member goes to a person).
  [
    'POST',
    /^\/api\/weights-csv\/preview$/,
    async (_m, body) => {
      const people = check(await need().from('profiles').select('id, display_name')).map((p) => ({ id: p.id, name: p.display_name }))
      return previewWeights(body.text, people)
    },
  ],
  ['POST', /^\/api\/weights-csv\/import$/, (_m, body) => importWeights(need(), body.text, body.map)],
  // Workouts on any day, and planned workouts moved to another day.
  ['POST', /^\/api\/users\/([\w-]+)\/sessions$/, (m, body) => saveSession(need(), m[1], body)],
  ['PUT', /^\/api\/sessions\/([\w-]+)$/, (m, body) => saveSession(need(), null, body, m[1])],
  ['DELETE', /^\/api\/sessions\/([\w-]+)$/, (m) => deleteSession(need(), m[1])],
  ['POST', /^\/api\/users\/([\w-]+)\/moves$/, (m, body) => moveWorkout(need(), m[1], body)],
  ['POST', /^\/api\/users\/([\w-]+)\/import$/, (m, body) => importHistory(need(), m[1], body, { byCoach: true })],
  ['GET', /^\/api\/bws\/devices$/, () => bwsDevices()],
  ['GET', /^\/api\/users\/([\w-]+)\/auto-sync$/, (m) => autoSyncView(m[1])],
  ['POST', /^\/api\/users\/([\w-]+)\/auto-sync$/, (m, body) => setAutoSync(m[1], body)],
  [
    'POST',
    /^\/api\/users\/([\w-]+)\/sync-now$/,
    async (m) => {
      // Same path as the app's "Sync now": the next check (within a minute) runs it.
      check(await need().from('profiles').update({ bws_sync_requested_at: new Date().toISOString() }).eq('id', m[1]))
      return { ok: true }
    },
  ],
  ['GET', /^\/api\/setup\/autostart$/, () => ({ enabled: autostartEnabled() })],
  ['POST', /^\/api\/setup\/autostart$/, async (_m, body) => ({ enabled: await setAutostart(Boolean(body.enabled)) })],
  ['POST', /^\/api\/bws\/download-adb$/, () => startJob('adb', (log) => downloadAdb(log).then((adb) => ({ adb })))],
  ['POST', /^\/api\/users\/([\w-]+)\/bws$/, (m, body) => bwsImport(m[1], body)],
  [
    'GET',
    /^\/api\/users\/([\w-]+)\/bws-file$/,
    async (m) => JSON.parse(await readFile(historyFile(m[1]), 'utf8')),
  ],
  ['GET', /^\/api\/catalogue$/, () => catalogue()],
  ['GET', /^\/api\/kb$/, () => knowledge()],
  ['PUT', /^\/api\/kb\/lessons\/([\w-]+)$/, (m, body) => saveLesson(m[1], body)],
  // A changed built-in lesson goes back to the original; a new lesson is deleted.
  ['DELETE', /^\/api\/kb\/lessons\/([\w-]+)$/, async (m) => check(await need().from('kb_lessons').delete().eq('id', m[1]).select())],
  ['POST', /^\/api\/kb\/suggest$/, (_m, body) => suggestLesson(body)],
  ['PUT', /^\/api\/kb\/tips\/([\w-]+)$/, (m, body) => saveTip(m[1], body)],
  ['DELETE', /^\/api\/kb\/tips\/([\w-]+)$/, async (m) => check(await need().from('kb_tips').delete().eq('id', m[1]).select())],
  [
    'GET',
    /^\/api\/templates\/([\w-]+)\/versions$/,
    async (m) => check(await need().from('workout_template_versions').select('*').eq('template_id', m[1]).order('saved_at', { ascending: false }).limit(30)),
  ],
  [
    'POST',
    /^\/api\/templates\/([\w-]+)\/restore\/(\d+)$/,
    async (m) => {
      const db = need()
      const v = check(await db.from('workout_template_versions').select('*').eq('id', m[2]).eq('template_id', m[1]).single())
      // The update itself keeps the current version, so a restore can be undone.
      return check(await db.from('workout_templates').update({ name: v.name, notes: v.notes, weekday: v.weekday, exercises: v.exercises }).eq('id', m[1]).select().single())
    },
  ],
  [
    'GET',
    /^\/api\/progress-photo$/,
    async (_m, _b, q) => {
      const { data } = await need().storage.from('progress-photos').createSignedUrl(q.get('path') ?? '', 600)
      return { url: data?.signedUrl ?? null }
    },
  ],
  // Exercises: the coach's link, note and photos/GIFs/videos for a built-in one; the family's own exercises.
  ['PUT', /^\/api\/overrides\/([\w-]+)$/, (m, body) => saveOverride(need(), m[1], body)],
  ['POST', /^\/api\/exercise-media$/, (_m, body) => uploadMedia(need(), body)],
  ['POST', /^\/api\/custom-exercises$/, (_m, body) => addCustom(need(), body)],
  ['POST', /^\/api\/exercise-library\/search$/, (_m, body) => librarySearch(body)],
  ['POST', /^\/api\/exercise-library\/add$/, (_m, body) => libraryAdd(body)],
  ['PUT', /^\/api\/custom-exercises\/([\w-]+)$/, (m, body) => updateCustom(need(), m[1], body)],
  ['DELETE', /^\/api\/custom-exercises\/([\w-]+)$/, (m) => deleteCustom(need(), m[1])],
  [
    'GET',
    /^\/api\/photo$/,
    async (_m, _b, q) => {
      const { data } = await need().storage.from('food-photos').createSignedUrl(q.get('path') ?? '', 600)
      return { url: data?.signedUrl ?? null }
    },
  ],
]

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml' }

function authorised(req) {
  const given = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, ''))
  const expected = Buffer.from(TOKEN)
  return given.length === expected.length && timingSafeEqual(given, expected)
}

const server = createServer(async (req, res) => {
  // Refuse requests addressed to any other host name (DNS-rebinding protection).
  const host = (req.headers.host ?? '').split(':')[0]
  if (host !== '127.0.0.1' && host !== 'localhost') {
    res.writeHead(403).end()
    return
  }
  const u = new URL(req.url ?? '/', `http://${req.headers.host}`)
  try {
    if (u.pathname.startsWith('/api/')) {
      if (!authorised(req)) {
        res.writeHead(401, { 'content-type': 'application/json' }).end('{"error":"unauthorised"}')
        return
      }
      const route = routes.find(([method, re]) => method === req.method && re.test(u.pathname))
      if (!route) {
        res.writeHead(404).end()
        return
      }
      let body = {}
      if (req.method !== 'GET') {
        const chunks = []
        for await (const c of req) chunks.push(c)
        body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}
      }
      const result = await route[2](u.pathname.match(route[1]), body, u.searchParams)
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' }).end(JSON.stringify(result))
      return
    }
    // The app's own photos of the built-in exercises, for the previews.
    const builtIn = /^\/builtin-exercises\/([\w-]+)\/([01])\.jpg$/.exec(u.pathname)
    if (builtIn) {
      const content = await readFile(join(here, '../app/public/exercises', builtIn[1], `${builtIn[2]}.jpg`))
      res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=86400' }).end(content)
      return
    }
    const file = u.pathname === '/' ? 'index.html' : u.pathname.slice(1)
    if (!/^[\w.-]+$/.test(file)) {
      res.writeHead(404).end()
      return
    }
    const content = await readFile(join(here, 'public', file))
    res
      .writeHead(200, {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        // The app is framed for the lesson and tip previews, and each person's app (their own port) on its tab.
        'content-security-policy': `default-src 'self'; img-src 'self' data: blob: https: http://127.0.0.1:54321; media-src 'self' blob: https: http://127.0.0.1:54321; connect-src 'self'; style-src 'self' 'unsafe-inline'; frame-src ${appOrigin()} http://127.0.0.1:*`,
      })
      .end(content)
  } catch (e) {
    const status = e instanceof Stop ? 409 : (e.status ?? (e.code === 'ENOENT' ? 404 : 500))
    res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify({ error: e.message }))
  }
})

function openBrowser(link) {
  const [cmd, args] =
    platform() === 'darwin' ? ['open', [link]] : platform() === 'win32' ? ['cmd', ['/c', 'start', '""', link.replaceAll('&', '^&')]] : ['xdg-open', [link]]
  try {
    // A missing opener (e.g. no xdg-open) is reported as an 'error' event, not an exception.
    spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref()
  } catch {
    // no browser: the link is printed below
  }
}

// One Coach per computer: a second start (e.g. a double-click while it runs at login) opens the
// running one instead. Its address and token are in a file only this user can read. One from before an
// update gives way to this one, unless it is in the middle of something.
const RUNNING = join(configDir(), 'running.json')
const other = await findRunning(RUNNING)
if (other) {
  const outdated = !BACKGROUND && other.status.code !== CODE
  if (outdated && !other.status.busy && (await stopRunning(other.pid))) {
    console.log('\nAn older Forza! Coach was still running: it was closed, and this version takes its place.')
    // The next login starts this version too, also when the older one was in another folder.
    if (!LOCAL && autostartEnabled()) await setAutostart(true).catch((e) => console.error(`Could not update the start at login: ${e.message}`))
  } else {
    const link = `http://127.0.0.1:${other.port}/#token=${other.token}`
    console.log(`\nForza! Coach is already running → ${link}\n`)
    if (outdated) console.log(other.status.busy ? 'It is an older version, busy with an import or an update: start Coach again when it has finished.\n' : 'It is an older version and could not be closed: restart the computer, then start Coach again.\n')
    if (!BACKGROUND && !process.argv.includes('--no-open')) openBrowser(link)
    process.exit(0)
  }
}

await connect()
let port = PORT
// Another program on the port: use the next free one.
server.on('error', (e) => {
  if (e.code !== 'EADDRINUSE' || port >= PORT + 10) throw e
  server.listen(++port, '127.0.0.1')
})
server.listen(port, '127.0.0.1', async () => {
  const link = `http://127.0.0.1:${port}/#token=${TOKEN}`
  console.log(`\nForza! Coach (${LOCAL ? 'local stack' : (ctx?.url ?? 'not set up yet')})\n→ ${link}\n\nOnly this computer can reach it. Keep this window open; close it (or press Ctrl+C) to stop.\n`)
  if (!LOCAL) {
    await mkdir(configDir(), { recursive: true, mode: 0o700 }).catch(() => {})
    await writeFile(RUNNING, JSON.stringify({ pid: process.pid, port, token: TOKEN }), { mode: 0o600 }).catch(() => {})
  }
  if (!BACKGROUND && !process.argv.includes('--no-open')) openBrowser(link)
})

const stop = () => {
  if (!LOCAL) rm(RUNNING, { force: true }).finally(() => process.exit(0))
  else process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)

// Automatic Build With Science sync: a quick check every minute (nothing happens unless a person
// has it turned on and their phone is connected, unlocked and idle).
const tick = () =>
  autoSyncTick({ db: ctx?.db, busy: importing, startJob, runImport: runBwsImport }).catch((e) => console.error('[auto-sync]', e.message))
setTimeout(tick, 20_000)
setInterval(tick, 60_000)
