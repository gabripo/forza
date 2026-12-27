// Receives steps and body weight from the Apple Shortcut (iPhone) or the
// Forza! Health Connect helper (Android). Authenticated with the person's sync key.
//
// Body (JSON), every field optional except the key:
//   token        sync key (or send it as the `x-forza-token` header)
//   source       "apple_health" | "health_connect"
//   unit         "kg" (default) | "lb"
//   steps        [{ date: "2026-10-27", steps: 8432 }]
//   weights      [{ at: "2026-10-27T07:12:00Z", kg: 72.4, fat_pct: 21.5 }]
//   steps_text   one "yyyy-MM-dd<sep>value" per line (easy to build in Shortcuts)
//   weights_text one "yyyy-MM-dd[THH:mm]<sep>value" per line
//   activities   [{ start: ISO, end: ISO, kind: "walking", title?: "Morning walk" }]
//   activities_text one "start ISO<sep>end ISO<sep>type[<sep>source]" per line (from the Shortcut): strength training
//                becomes a workout (workouts.ts), the rest activities. Workouts of the last 7 days synced before
//                and no longer sent were deleted in Health, and are deleted here too
//   meals        [{ day, meal, origin, at, items: [{ name, kcal, protein_g, carbs_g, fat_g, fiber_g, sugar_g }] }]
//   meals_since  ISO start of the window the meals cover: synced meals in it that are no longer sent
//                were deleted in the food app, and are deleted here too
//   kcal_text, protein_text, carbs_text, fat_text
//                food from Apple Health (iPhone Shortcut): one "yyyy-MM-dd'T'HH:mmZ value" line per sample,
//                grouped into meals here (nutrition.ts). Synced meals of the last 7 days that are no longer
//                sent were deleted in the food app, and are deleted here too
//   food_origin  the app that logged that food (default "Build With Science")
//   report       what the phone found, per kind of data (Android helper): kept for the family coach
//
// The answer has a `message` in the person's language ("Forza! ✓ 7 giorni di passi, 2 pesate"), which
// the iPhone Shortcut shows as its notification; errors explain what to fix.
import { adminClient, corsHeaders, json, sha256Hex } from '../_shared/util.ts'
import { appleMeals, localDayOf, readable, zonedTime } from './nutrition.ts'
import { appleWorkouts, newWorkouts } from './workouts.ts'

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']
const NUTRIENTS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g'] as const
const APP_NAMES: Record<string, string> = { 'com.bws.appv2': 'Build With Science', 'com.myfitnesspal.android': 'MyFitnessPal', 'com.fatsecret.android': 'FatSecret' }

/** A stable UUID from a text: the same meal always gets the same row. */
async function stableId(text: string): Promise<string> {
  const h = (await sha256Hex(text)).slice(0, 32).split('')
  h[12] = '5'
  h[16] = ((parseInt(h[16], 16) & 0x3) | 0x8).toString(16)
  const s = h.join('')
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`
}

const nutrient = (v: unknown, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(max, Math.max(0, Math.round(n * 10) / 10)) : 0
}

const MAX_ROWS = 400
const SOURCES = new Set(['apple_health', 'health_connect'])
const KINDS = ['walking', 'running', 'cycling', 'swimming', 'hiking', 'other']

/** Maps free-form workout names from Apple Health / Health Connect to our activity kinds. */
function activityKind(raw: unknown): string {
  const k = String(raw ?? '').toLowerCase()
  if (/walk|camminat/.test(k)) return 'walking'
  if (/run|jog|corsa/.test(k)) return 'running'
  if (/cycl|bik|ciclis|bici/.test(k)) return 'cycling'
  if (/swim|nuot/.test(k)) return 'swimming'
  if (/hik|escurs/.test(k)) return 'hiking'
  return KINDS.includes(k) ? k : 'other'
}

type StepRow = { day: string; steps: number }
type WeightRow = { measured_at: string; weight_kg: number; body_fat_pct: number | null }

/**
 * Body fat as stored (1–80 %, one decimal), or none. A scale that could not measure it may still write a value
 * (EufyLife writes 0 % when it shows "--"): the weigh-in is kept without it instead of failing the whole sync.
 */
function fatPct(v: unknown): number | null {
  const n = Number(v)
  return v != null && Number.isFinite(n) && n >= 1 && n <= 80 ? Math.round(n * 10) / 10 : null
}

const DATE_RE = /(\d{4}-\d{2}-\d{2})(?:[ T](\d{1,2}):(\d{2}))?/

/** Day-first dates as an iPhone set to Italian (or most of Europe) writes them: 29/10/2026, 29.10.26, 29-10-2026. */
const DMY_RE = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b(?:[ ,T]+(\d{1,2}):(\d{2}))?/

function parseLines(text: string): { date: string; time: string | null; value: string }[] {
  return text
    .split(/[\n;]+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .flatMap((line) => {
      let m = line.match(DATE_RE)
      let date: string
      let time: string | null
      if (m) {
        date = m[1]
        time = m[2] ? `${m[2].padStart(2, '0')}:${m[3]}` : null
      } else {
        // The Shortcut's date format was left on the phone's default: day first.
        m = line.match(DMY_RE)
        if (!m) return []
        const year = m[3].length === 2 ? `20${m[3]}` : m[3]
        date = `${year}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
        time = m[4] ? `${m[4].padStart(2, '0')}:${m[5]}` : null
      }
      const rest = line.slice((m.index ?? 0) + m[0].length).replace(/^[\s,|=:\t]+/, '')
      return [{ date, time, value: rest }]
    })
}

/** A field the Shortcut may send as text or as a list of lines. */
const textOf = (v: unknown): string | null => (typeof v === 'string' ? v : Array.isArray(v) ? v.map(String).join('\n') : null)

/** Integers may arrive with locale grouping ("8.432" or "8,432"). */
function parseInteger(value: string): number {
  return Number(value.replace(/[^\d]/g, ''))
}

/** Decimals may arrive with a decimal comma ("72,5"). */
function parseDecimal(value: string): number {
  return Number(value.replace(/\s/g, '').replace(/[^\d.,-]/g, '').replace(',', '.'))
}

/** Why a request has no usable key, in both languages: the Shortcut shows it as a notification. */
const KEY_PROBLEMS = {
  missing:
    'Forza!: il comando rapido non invia la chiave. In "Ottieni contenuti dell\'URL", il valore di x-forza-token deve essere la variabile blu Key, non la parola. / ' +
    'Forza!: the shortcut sends no sync key. In "Get Contents of URL", the value of x-forza-token must be the blue Key variable, not the word.',
  incomplete:
    'Forza!: la chiave è incompleta (copiata a metà?). In Forza! → Impostazioni → Collega Salute e bilancia tocca "Copia" e incollala di nuovo. / ' +
    'Forza!: the sync key is cut short. In Forza! → Settings → Connect Health & scale, tap "Copy" and paste it again.',
  unknown:
    'Forza!: questa chiave non è più valida (ne è stata creata una nuova?). Copiala di nuovo da Forza! → Impostazioni → Collega Salute e bilancia. / ' +
    'Forza!: this sync key is no longer valid (was a new one created?). Copy it again from Forza! → Settings → Connect Health & scale.',
}

/**
 * The sync key wherever it arrives (x-forza-token, "Authorization: Bearer", or the body) and however it
 * was pasted: quotes, spaces or words around it do not matter.
 */
function syncKey(req: Request, body: Record<string, unknown>): { key: string } | { problem: keyof typeof KEY_PROBLEMS } {
  const raw = [req.headers.get('x-forza-token'), req.headers.get('authorization'), body.token, body.key].map((v) => String(v ?? '')).join(' ')
  const key = /fz_[0-9a-f]{48}/i.exec(raw)?.[0]
  if (key) return { key: key.toLowerCase() }
  return { problem: /fz_/i.test(raw) ? 'incomplete' : 'missing' }
}

/** "Forza! ✓ 7 giorni di passi, 2 pesate", with a hint when nothing arrived. */
function summary(locale: string, source: string, n: { steps: number; weights: number; activities: number; workouts: number; meals: number }, garbled = false, noFood = false): string {
  const it = locale === 'it'
  const parts = [
    it ? `${n.steps} giorni di passi` : `${n.steps} days of steps`,
    it ? `${n.weights} pesate` : `${n.weights} weigh-ins`,
    ...(n.workouts ? [it ? `${n.workouts} allenamenti` : `${n.workouts} workouts`] : []),
    ...(n.activities ? [it ? `${n.activities} attività` : `${n.activities} activities`] : []),
    ...(n.meals ? [it ? `${n.meals} pasti` : `${n.meals} meals`] : []),
  ]
  let text = `Forza! ✓ ${parts.join(', ')}`
  if (garbled) {
    text += it
      ? '. Ho ricevuto righe senza una data leggibile: nel comando rapido, "Formatta data" deve usare il formato personalizzato yyyy-MM-dd.'
      : '. Lines arrived without a readable date: in the shortcut, "Format Date" must use the custom format yyyy-MM-dd.'
  } else if (!n.steps && !n.weights && !n.meals && source === 'apple_health') {
    text += it
      ? '. Nessun dato da Salute: apri Salute → profilo → App (Condivisione) → Comandi e attiva Passi e Peso.'
      : '. No data from Health: open Health → profile → Apps (Sharing) → Shortcuts and turn on Steps and Weight.'
  } else if (noFood) {
    text += it
      ? '. Nessun pasto da Salute negli ultimi 7 giorni: in BWS+ attiva Profile Settings → Integrations → Share Nutrition to Apple Health, e in Salute → profilo → App → Comandi attiva Energia alimentare, Proteine, Carboidrati e Grassi totali.'
      : '. No meals from Health in the last 7 days: in BWS+ turn on Profile → Integrations → Share Nutrition to Apple Health, and in Health → profile → Apps → Shortcuts turn on Dietary Energy, Protein, Carbohydrates and Total Fat.'
  }
  return text
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return json({ error: 'bad_request' }, 400)
  }

  const found = syncKey(req, body)
  if ('problem' in found) return json({ error: 'unauthorized', reason: found.problem, message: KEY_PROBLEMS[found.problem] }, 401)

  const admin = adminClient()
  const hash = await sha256Hex(found.key)
  const { data: owner } = await admin.from('sync_tokens').select('user_id').eq('token_hash', hash).maybeSingle()
  if (!owner) return json({ error: 'unauthorized', reason: 'unknown', message: KEY_PROBLEMS.unknown }, 401)
  const userId: string = owner.user_id

  const source = SOURCES.has(String(body.source)) ? String(body.source) : 'apple_health'
  const toKg = String(body.unit ?? 'kg').toLowerCase().startsWith('lb') ? 0.45359237 : 1

  const steps: StepRow[] = []
  if (Array.isArray(body.steps)) {
    for (const s of body.steps as { date?: string; steps?: number }[]) {
      if (typeof s?.date === 'string' && DATE_RE.test(s.date)) steps.push({ day: s.date.slice(0, 10), steps: Math.round(Number(s.steps)) })
    }
  }
  const stepsText = textOf(body.steps_text)
  if (stepsText !== null) {
    for (const l of parseLines(stepsText)) steps.push({ day: l.date, steps: parseInteger(l.value) })
  }

  const weights: WeightRow[] = []
  if (Array.isArray(body.weights)) {
    for (const w of body.weights as { at?: string; kg?: number; fat_pct?: number }[]) {
      const at = new Date(String(w?.at))
      if (!Number.isNaN(at.getTime())) {
        weights.push({ measured_at: at.toISOString(), weight_kg: Number(w.kg) * toKg, body_fat_pct: fatPct(w.fat_pct) })
      }
    }
  }
  const weightsText = textOf(body.weights_text)
  // Weigh-ins stored before their time was read as Italian time (it was read as UTC: an hour or two late, after
  // 23:00 on the next day): the same weigh-ins sent again replace them.
  const misread: string[] = []
  if (weightsText !== null) {
    for (const l of parseLines(weightsText)) {
      // The Shortcut sends the phone's own clock time, without its zone: Italian time. Without a time, noon.
      const at = zonedTime(l.date, l.time ?? '12:00')
      const old = new Date(`${l.date}T${l.time ?? '12:00'}:00Z`)
      if (!Number.isNaN(old.getTime()) && old.getTime() !== at.getTime()) misread.push(old.toISOString())
      weights.push({ measured_at: at.toISOString(), weight_kg: parseDecimal(l.value) * toKg, body_fat_pct: null })
    }
  }

  const validSteps = steps.filter((s) => Number.isFinite(s.steps) && s.steps >= 0 && s.steps <= 200000).slice(-MAX_ROWS)
  const validWeights = weights
    .filter((w) => Number.isFinite(w.weight_kg) && w.weight_kg >= 20 && w.weight_kg <= 400)
    .map((w) => ({ ...w, weight_kg: Math.round(w.weight_kg * 100) / 100 }))
    .slice(-MAX_ROWS)

  // Keep the highest count per day (a phone can report a day more than once while it is still going).
  const perDay = new Map<string, number>()
  for (const s of validSteps) perDay.set(s.day, Math.max(perDay.get(s.day) ?? 0, s.steps))

  if (perDay.size) {
    const rows = [...perDay].map(([day, n]) => ({ user_id: userId, day, steps: n, source, updated_at: new Date().toISOString() }))
    const { error } = await admin.from('daily_steps').upsert(rows, { onConflict: 'user_id,day' })
    if (error) return json({ error: 'steps_failed', detail: error.message }, 500)
  }
  if (validWeights.length) {
    const rows = validWeights.map((w) => ({ ...w, user_id: userId, source }))
    const { error } = await admin.from('body_weights').upsert(rows, { onConflict: 'user_id,measured_at,source', ignoreDuplicates: true })
    if (error) return json({ error: 'weights_failed', detail: error.message }, 500)
    if (misread.length) await admin.from('body_weights').delete().eq('user_id', userId).eq('source', source).in('measured_at', misread.slice(-MAX_ROWS))
  }

  const activities: { started_at: string; ended_at: string; kind: string; title: string | null }[] = []
  const pushActivity = (start: unknown, end: unknown, kind: unknown, title: unknown) => {
    const a = new Date(String(start))
    const b = new Date(String(end))
    const minutes = (b.getTime() - a.getTime()) / 60_000
    if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || minutes < 3 || minutes > 24 * 60) return
    activities.push({ started_at: a.toISOString(), ended_at: b.toISOString(), kind: activityKind(kind), title: title ? String(title).slice(0, 80) : null })
  }
  if (Array.isArray(body.activities)) {
    for (const a of body.activities as Record<string, unknown>[]) pushActivity(a?.start, a?.end, a?.kind, a?.title)
  }
  const { data: person } = await admin.from('profiles').select('locale').eq('id', userId).maybeSingle()
  const locale = person?.locale ?? 'it'
  const activitiesText = textOf(body.activities_text)
  const fromHealth = activitiesText !== null ? appleWorkouts(activitiesText, activityKind, locale) : null
  for (const a of fromHealth?.activities ?? []) pushActivity(a.started_at, a.ended_at, a.kind, null)
  // The same walk can arrive twice (the phone's own tracking and Google Fit, a watch…): keep one per
  // start time, the longest. Duplicates in one upsert would make the whole sync fail.
  const byStart = new Map<string, (typeof activities)[number]>()
  for (const a of activities) {
    const prev = byStart.get(a.started_at)
    if (!prev || a.ended_at > prev.ended_at) byStart.set(a.started_at, a)
  }
  if (byStart.size) {
    const rows = [...byStart.values()].slice(-MAX_ROWS).map((a) => ({ ...a, user_id: userId, source }))
    const { error } = await admin.from('activities').upsert(rows, { onConflict: 'user_id,started_at,source' })
    if (error) return json({ error: 'activities_failed', detail: error.message }, 500)
  }

  // Strength workouts from Apple Health (Build With Science+ and others): Forza! workouts without sets.
  let workouts = 0
  if (fromHealth) {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString()
    const { data: stored } = await admin.from('workout_sessions').select('id, started_at, source').eq('user_id', userId).gte('started_at', since)
    const others = (stored ?? []).filter((s) => s.source !== 'apple_health')
    const fresh = newWorkouts(fromHealth.workouts, others)
    const rows = await Promise.all(
      fresh.map(async (w) => ({ id: await stableId(`ah-workout:${userId}:${w.started_at}`), user_id: userId, name: w.name, started_at: w.started_at, finished_at: w.finished_at, source: 'apple_health' })),
    )
    if (rows.length) {
      const { error } = await admin.from('workout_sessions').upsert(rows, { onConflict: 'id' })
      if (error) return json({ error: 'workouts_failed', detail: error.message }, 500)
      // Earlier syncs kept them as activities: not twice.
      await admin.from('activities').delete().eq('user_id', userId).eq('source', 'apple_health').in('started_at', rows.map((r) => r.started_at))
    }
    // Deleted in Health (or now also logged another way): gone here too, inside the week the phone just read.
    // Nothing goes when no workout arrived at all, so a lost Health permission does not empty the week.
    const keep = new Set(rows.map((r) => r.id))
    const anything = fromHealth.workouts.length + fromHealth.activities.length > 0
    const gone = anything ? (stored ?? []).filter((s) => s.source === 'apple_health' && !keep.has(s.id)).map((s) => s.id) : []
    if (gone.length) await admin.from('workout_sessions').delete().in('id', gone)
    workouts = rows.length
  }

  // Food from the iPhone: one text per nutrient, grouped into meals here (see nutrition.ts).
  const nutritionTexts = {
    kcal: textOf(body.kcal_text),
    protein_g: textOf(body.protein_text),
    carbs_g: textOf(body.carbs_text),
    fat_g: textOf(body.fat_text),
  }
  const foodOrigin = String(body.food_origin ?? '').trim().slice(0, 60) || 'Build With Science'
  const fromIphone = nutritionTexts.kcal !== null
  const iphoneMeals = fromIphone ? appleMeals(nutritionTexts, foodOrigin === 'Build With Science' ? 'BWS+' : foodOrigin) : []
  if (fromIphone) {
    body.meals = iphoneMeals.map((m) => ({ ...m, origin: foodOrigin }))
    // The Shortcut reads the last 7 days: only meals well inside them can have been deleted in the food app.
    // Nothing is deleted when nothing arrived (Health access turned off would otherwise empty the week).
    body.meals_since = iphoneMeals.length ? new Date(Date.now() - 6.5 * 86_400_000).toISOString() : null
  }
  const mealSource = fromIphone ? 'apple_health' : 'health_connect'

  let meals = 0
  const since = new Date(String(body.meals_since ?? ''))
  // Their own food logging turned off by the family coach: no meals come in from their other apps.
  const { data: noFood } = await admin.from('profiles').select('id').eq('id', userId).overlaps('food_logging_off', ['own', 'food', 'all']).maybeSingle()
  if (!noFood && Array.isArray(body.meals) && !Number.isNaN(since.getTime())) {
    const rows = []
    for (const m of (body.meals as Record<string, unknown>[]).slice(0, 2000)) {
      const at = new Date(String(m?.at))
      const meal = MEALS.includes(String(m?.meal)) ? String(m.meal) : 'snack'
      const origin = String(m?.origin ?? '').slice(0, 120)
      const items = (Array.isArray(m?.items) ? (m.items as Record<string, unknown>[]) : []).slice(0, 80).map((i) => ({
        name: String(i?.name ?? '').trim().slice(0, 120) || 'Food',
        grams: 0,
        kcal: nutrient(i?.kcal, 5000),
        protein_g: nutrient(i?.protein_g, 500),
        carbs_g: nutrient(i?.carbs_g, 500),
        fat_g: nutrient(i?.fat_g, 500),
        fiber_g: nutrient(i?.fiber_g, 500),
        sugar_g: nutrient(i?.sugar_g, 500),
      }))
      if (Number.isNaN(at.getTime()) || !items.length) continue
      const total = (k: (typeof NUTRIENTS)[number]) => Math.round(items.reduce((a, i) => a + i[k], 0) * 10) / 10
      rows.push({
        id: await stableId(`${fromIphone ? 'ah' : 'hc'}-meal:${userId}:${String(m.day)}:${meal}:${origin}`),
        user_id: userId,
        eaten_at: at.toISOString(),
        meal,
        title: items.map((i) => i.name).join(', ').slice(0, 200),
        items,
        kcal: total('kcal'),
        protein_g: total('protein_g'),
        carbs_g: total('carbs_g'),
        fat_g: total('fat_g'),
        fiber_g: total('fiber_g'),
        sugar_g: total('sugar_g'),
        source: mealSource,
        origin: APP_NAMES[origin] ?? origin,
        day: String(m.day),
      })
    }
    if (rows.length) {
      const { error } = await admin.from('food_logs').upsert(rows.map(({ day: _day, ...r }) => r), { onConflict: 'id' })
      if (error) return json({ error: 'meals_failed', detail: error.message }, 500)
    }
    // Mirror deletions made in the food app, only inside the window the phone just read.
    const { data: existing } = await admin.from('food_logs').select('id').eq('user_id', userId).eq('source', mealSource).gte('eaten_at', since.toISOString())
    const keep = new Set(rows.map((r) => r.id))
    const gone = (existing ?? []).map((r) => r.id).filter((id) => !keep.has(id))
    if (gone.length) await admin.from('food_logs').delete().in('id', gone)
    // Days whose Build With Science meals now come from Health Connect or Apple Health: the copies read from
    // the app's screens (bws-ingest) go, so nothing is counted twice.
    const offset = Number(body.utc_offset_min)
    const bws = rows.filter((r) => r.origin === 'Build With Science')
    if ((fromIphone || Number.isFinite(offset)) && bws.length) {
      const days = new Set(bws.map((r) => (fromIphone ? r.day : new Date(new Date(r.eaten_at).getTime() + offset * 60_000).toISOString().slice(0, 10))))
      const { data: copies } = await admin.from('food_logs').select('id, eaten_at').eq('user_id', userId).eq('source', 'import').eq('origin', 'Build With Science').gte('eaten_at', since.toISOString())
      const dayOf = (at: string) => (fromIphone ? localDayOf(at) : new Date(new Date(at).getTime() + offset * 60_000).toISOString().slice(0, 10))
      const dupes = (copies ?? []).filter((c) => days.has(dayOf(c.eaten_at))).map((c) => c.id)
      if (dupes.length) await admin.from('food_logs').delete().in('id', dupes)
    }
    meals = rows.length
  }

  const received = { steps: perDay.size, weights: validWeights.length, activities: byStart.size, workouts, meals }
  // What the phone found (Android helper) or at least what arrived (iPhone Shortcut), for the coach.
  const sent = JSON.stringify(body.report ?? {})
  // When text arrived but nothing could be read from it, keep its start: the coach can see what to fix.
  const sample = (text: string | null) => (text === null ? null : text.trim() ? text.trim().split('\n').slice(0, 2).join(' | ').slice(0, 80) : '(empty)')
  const unreadable = {
    ...(!received.steps && stepsText !== null ? { steps_text: sample(stepsText) } : {}),
    ...(!received.weights && weightsText !== null ? { weights_text: sample(weightsText) } : {}),
    ...(!received.meals && nutritionTexts.kcal !== null && nutritionTexts.kcal.trim() ? { kcal_text: sample(nutritionTexts.kcal) } : {}),
  }
  const report = {
    ...(sent.length < 4000 && body.report && typeof body.report === 'object' ? (body.report as Record<string, unknown>) : {}),
    source,
    client: (req.headers.get('user-agent') ?? '').slice(0, 120),
    received,
    ...(Object.keys(unreadable).length ? { sample: unreadable, fields: Object.keys(body).filter((k) => k !== 'token' && k !== 'key').slice(0, 12) } : {}),
  }
  const now = new Date().toISOString()
  await admin.from('sync_tokens').update({ last_used_at: now, last_report: report }).eq('user_id', userId)
  const garbled =
    [stepsText, weightsText].some((t) => t !== null && t.trim() && parseLines(t).length === 0) ||
    Object.values(nutritionTexts).some((t) => t !== null && t.trim() && !readable(t))
  return json({ ok: true, ...received, message: summary(locale, source, received, garbled, fromIphone && !received.meals) })
})
