// Forza! Coach UI (vanilla JS). Every value coming from the database is escaped with esc().

// The per-launch token arrives in the URL fragment; keep it for reloads, then hide it.
const fromHash = new URLSearchParams(location.hash.slice(1)).get('token')
if (fromHash) {
  sessionStorage.setItem('forza-coach-token', fromHash)
  history.replaceState(null, '', location.pathname)
}
const TOKEN = sessionStorage.getItem('forza-coach-token')

const app = document.getElementById('app')
const state = {
  status: null,
  setup: { projects: null, organizations: [], choice: null, job: null },
  bws: { devices: null, job: null },
  auto: null,
  autostart: null,
  ai: null,
  aiModels: {},
  aiPhoto: null,
  signin: null,
  view: 'people',
  recal: null,
  // The message being written to a person ({ id, text }), and who was asked about already.
  note: null,
  noteAsked: new Set(),
  users: [],
  selected: null,
  data: null,
  tab: 'overview',
  catalogue: null,
  plan: [],
}

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])
const fmtDate = (d, opts = { day: 'numeric', month: 'short', year: 'numeric' }) => (d ? new Date(d).toLocaleDateString('en-GB', opts) : '—')
const fmtNum = (n, digits = 0) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-GB', { maximumFractionDigits: digits }))
// Body weight: always two decimals, as smart scales measure it.
const fmtKg = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const e1rm = (w, r) => (w > 0 && r > 0 ? (r === 1 ? w : w * (1 + Math.min(r, 15) / 30)) : 0)

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: { authorization: `Bearer ${TOKEN}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || res.statusText)
  return data
}

function toast(msg) {
  const el = document.createElement('div')
  el.className = 'toast'
  el.textContent = msg
  document.body.append(el)
  setTimeout(() => el.remove(), 2600)
}

function exerciseName(id) {
  const c = state.catalogue
  if (!c) return id
  const b = c.builtIn.find((e) => e.id === id)
  if (b) return b.name.en
  const x = c.custom.find((e) => e.id === id)
  return x ? x.name_en : id
}

// ---------------------------------------------------------------------------
// Data loading
// ---------------------------------------------------------------------------

async function loadUsers() {
  ;[state.users, state.family] = await Promise.all([api('/api/users'), api('/api/family').catch(() => null)])
  state.users.sort((a, b) => (a.profile?.display_name || a.email).localeCompare(b.profile?.display_name || b.email))
}

async function selectUser(id) {
  state.selected = id
  state.data = null
  render()
  state.data = await api(`/api/users/${id}`)
  state.plan = structuredClone(state.data.templates)
  render()
  if (state.tab === 'alerts') {
    delete state.alerts?.[id]
    loadAlerts(id)
  }
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

function render() {
  document.querySelectorAll('.top nav button').forEach((b) => b.classList.toggle('active', b.dataset.view === state.view))
  if (!TOKEN) {
    app.innerHTML = '<p class="pad">Missing access token. Start Forza! Coach again with its start file (or <code>npm start</code> in the coach folder).</p>'
    return
  }
  if (!state.status) {
    app.innerHTML = '<p class="pad muted">Loading…</p>'
    return
  }
  // The page is read from the disk, the program is not: after an update the two may not match.
  if (state.status.outdated || !state.status.code) {
    app.innerHTML = `<div class="card" style="max-width:640px;margin:24px auto"><h2>Forza! Coach was updated</h2>
      <p>The older version is still running. Start Forza! Coach again with its start file (double-click it): the new version takes its place. Then close this page.</p>
      <p class="muted small">If this page comes back, restart the computer first: that closes the older version.</p></div>`
    return
  }
  if (!state.status.configured || state.view === 'setup') {
    app.innerHTML = setupView()
    return
  }
  app.innerHTML = state.view === 'exercises' ? exercisesView() : state.view === 'knowledge' ? knowledgeView() : peopleView()
}

function peopleView() {
  const list = state.users
    .map((u) => {
      const p = u.profile
      const active = u.workouts_28d >= 8 ? 'good' : u.workouts_28d >= 4 ? 'info' : 'warn'
      return `<li><button data-action="select" data-id="${esc(u.id)}" class="${u.id === state.selected ? 'active' : ''}">
        <div class="name">${esc(p?.display_name || '(no name yet)')}</div>
        <div class="muted small">${u.no_email ? 'signs in with a QR code' : esc(u.email)}</div>
        <div class="small">${u.id === state.family?.coach_id ? '<span class="pill good">family coach</span> ' : ''}${p?.onboarded_at ? `<span class="pill ${active}">${u.workouts_28d} workouts / 4 wk</span>` : '<span class="pill info">setup not done</span>'}
        ${u.last_weight ? `<span class="muted"> · ${fmtKg(u.last_weight.weight_kg)} kg</span>` : ''}</div>
      </button></li>`
    })
    .join('')
  return `<div class="layout">
    <aside class="no-print">
      <div class="card"><h2>People</h2><ul class="users">${list || '<li class="muted">No accounts yet.</li>'}</ul></div>
      ${familyCoachCard()}
      <div class="card"><h2>Daily targets</h2>
        <button class="btn secondary" data-action="recal-open">Recalibrate to maintenance…</button>
        <p class="muted small">Everyone's calories and macros worked out again from the food they log and their weight, for keeping their weight. You see each change before saving it.</p></div>
      <div class="card">
        <h2>Add a person</h2>
        <form class="stack" data-form="create-user">
          <label class="field">Name<input name="display_name" required placeholder="e.g. Maria"></label>
          <label class="field">Language<select name="locale"><option value="it">Italiano</option><option value="en">English</option></select></label>
          <label class="field">Email (optional)<input name="email" type="email" placeholder="not needed"></label>
          <button class="btn">Create account</button>
          <p class="muted small">Only you can create accounts. Next, you get a QR code: they scan it with their phone and are signed in, no email or password to remember.</p>
        </form>
      </div>
    </aside>
    <section>${state.recal ? recalView() : state.selected ? detailView() : '<div class="card muted">Select a person to see their progress and edit their plan.</div>'}</section>
  </div>`
}

const GOALS = { fat_loss: 'fat loss', recomp: 'body recomposition', muscle_gain: 'muscle gain', maintain: 'maintenance' }

/** The way to the target weight (shared/energy.mjs weightPlan, from the trend weight), in one line; '' without a target. */
function planText(plan, weightKg) {
  if (!plan || plan.state === 'none') return ''
  if (plan.state === 'reached')
    return Math.abs(weightKg - plan.target) > 0.3
      ? `Already past the target of ${fmtKg(plan.target)} kg for this goal: calories at maintenance until the target or the goal changes.`
      : `Target of ${fmtKg(plan.target)} kg reached: calories at maintenance, protein stays.`
  if (plan.weeks == null) return `From ${fmtKg(weightKg)} kg (trend) towards ${fmtKg(plan.target)} kg at the slow pace: calories at maintenance, so no date (the scale barely moves while muscle replaces fat).`
  const by = new Date(`${plan.by}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
  return `From ${fmtKg(weightKg)} kg (trend) to ${fmtKg(plan.target)} kg: ${plan.kgPerWeek > 0 ? '+' : '−'}${fmtNum(Math.abs(plan.kgPerWeek), 2)} kg a week, about ${plan.weeks} weeks, around ${by}. Worked out again with every weigh-in; at 0.3 kg from the target the calorie gap closes.`
}
const macrosText = (t) => `${fmtNum(t.protein_g)} g protein · ${fmtNum(t.carbs_g)} g carbs · ${fmtNum(t.fat_g)} g fat`

/** Where one person's maintenance comes from, in words. */
function recalWhy(r) {
  const w = r.why
  const lines = []
  if (w.measured) {
    const m = w.measured
    const ch = m.weightChangeKg
    lines.push(`Food log: ${fmtNum(m.avgKcal)} kcal a day on ${w.loggedFoodDays} complete days; weight ${ch > 0 ? '+' : ''}${fmtKg(ch)} kg in ${m.spanDays} days (${m.weightMethod === 'trend' ? 'smoothed trend' : 'line'} through ${m.weighIns ?? w.weighIns} weigh-ins) → the body uses about <b>${fmtNum(w.adaptive ?? m.value ?? 0)}</b>${m.sd != null ? ` ± ${fmtNum(m.sd)}` : ''} kcal${m.reliability ? `, reliability ${m.reliability}` : ''}${w.measuredPal != null ? `, activity factor × ${fmtNum(w.measuredPal, 2)}` : ''}${w.check === 'low' ? ' (under 1.4: food missing from the log, left out)' : w.check === 'high' ? ' (over 2.4: food counted twice, left out)' : ''}.`)
  } else {
    lines.push(`Food log: not enough yet (${w.loggedFoodDays} complete days of the 21 needed, ${w.weighIns} weigh-in days of the 8 needed, over at least 21 days, in the last 10 weeks).`)
  }
  lines.push(
    w.method === 'measured'
      ? `Used: the measurement, resting ${fmtNum(w.bmr)} × ${fmtNum(w.pal, 2)} = <b>${fmtNum(w.tdee)}</b> kcal a day (steps and workouts are already in it).`
      : `Used: the starting estimate, resting ${fmtNum(w.bmr)} × ${fmtNum(w.pal, 2)} for activity "${esc(w.activity ?? 'light')}" = <b>${fmtNum(w.formula)}</b> kcal, until the food log and the scale measure a factor between 1.4 and 2.4.`,
  )
  if (w.leftOutDays) lines.push(`${w.leftOutDays} day${w.leftOutDays === 1 ? '' : 's'} of the last 10 weeks left out: under 70% of the target and not marked "all logged".`)
  const b = r.before
  const gone = []
  if (b.source === 'manual') gone.push(`their hand-set ${fmtNum(b.target)} kcal`)
  if (b.goal && b.goal !== 'maintain') gone.push(`the ${GOALS[b.goal] ?? b.goal} goal (${esc(b.pace ?? 'normal')} pace)`)
  if (b.adjust) gone.push(`weekly check-ins ${b.adjust > 0 ? '+' : ''}${b.adjust}`)
  if (b.manual) gone.push(`your adjustment ${b.manual > 0 ? '+' : ''}${b.manual}`)
  if (gone.length) lines.push(`Removed: ${gone.join(', ')}.`)
  return lines.map((l) => `<div>${l}</div>`).join('')
}

/** Everyone's targets now and at maintenance; the coach ticks who to change. */
function recalView() {
  const rows = state.recal.rows
  if (!rows) return '<div class="card muted">Working out everyone\'s maintenance from their logs…</div>'
  const body = rows
    .map((r) => {
      if (r.skip === 'bws')
        return `<tr><td></td><td><b>${esc(r.name)}</b></td><td colspan="3" class="muted small">Follows Build With Science's targets (${fmtNum(r.before.kcal)} kcal): left as it is.</td></tr>`
      const diff = r.after.kcal - r.before.kcal
      const big = Math.abs(diff) >= Math.max(150, r.before.kcal * 0.1)
      return `<tr>
        <td><input type="checkbox" class="recal-pick" value="${esc(r.id)}" checked aria-label="Recalibrate ${esc(r.name)}"></td>
        <td><b>${esc(r.name)}</b><div class="small muted">${esc(GOALS[r.before.goal] ?? 'no goal')}${r.before.source === 'manual' ? ', set by hand' : ''}</div></td>
        <td class="num">${fmtNum(r.before.kcal)} kcal<div class="small muted">${macrosText(r.before)}</div></td>
        <td class="num"><b>${fmtNum(r.after.kcal)} kcal</b> <span class="pill ${big ? 'warn' : 'info'}">${diff > 0 ? '+' : ''}${fmtNum(diff)}</span><div class="small muted">${macrosText(r.after)}</div></td>
        <td class="small">${recalWhy(r)}</td>
      </tr>`
    })
    .join('')
  return `<div class="card">
    <div class="row"><h2 style="margin:0">Recalibrate to maintenance</h2><button class="btn secondary" data-action="recal-close">Close</button></div>
    <p class="muted">For each person: the calories their body uses, measured from the food they log against their weight (the formula from steps and workouts fills in where the log is short), with no goal, check-in or hand-set change on top. Protein becomes 1.4 g per kg (maintenance), fat 25–35% of the calories, carbohydrates the rest. Their phone keeps learning from what they log, and the weekly check-ins keep their weight steady from here.</p>
    <div class="scroll"><table><thead><tr><th></th><th>Person</th><th class="num">Now</th><th class="num">Maintenance</th><th>Why</th></tr></thead><tbody>${body}</tbody></table></div>
    <div class="row" style="margin-top:12px"><button class="btn" data-action="recal-apply">Put the ticked people on maintenance</button><span class="muted small">Their phones show the new targets the next time they open Forza!.</span></div>
  </div>`
}

/** The family coach: one person who, in the app, can change anyone's meals and sees everyone's alerts. */
function familyCoachCard() {
  const f = state.family
  if (!f || state.users.length < 2) return ''
  if (!f.supported) return '<div class="card"><h2>Family coach</h2><p class="muted small">Update the server first (Setup → Update the server) to choose one.</p></div>'
  const people = state.users.filter((u) => u.profile)
  return `<div class="card"><h2>Family coach</h2>
    <label class="field">Looks after everyone’s food in the app<select id="family-coach"><option value="">Nobody</option>${people.map((u) => `<option value="${esc(u.id)}"${u.id === f.coach_id ? ' selected' : ''}>${esc(u.profile.display_name || u.email)}</option>`).join('')}</select></label>
    <p class="muted small">On their phone they can correct anyone's meals, and see everyone's alerts and weight in kilograms. Logging a meal for someone else, or pasting one, needs no coach: everyone in the family can, and it shows there as "Logged by".</p></div>`
}

function detailView() {
  const d = state.data
  if (!d) return '<div class="card muted">Loading…</div>'
  const p = d.profile ?? {}
  const user = state.users.find((u) => u.id === state.selected)
  const tabs = ['overview', 'plan', 'workouts', 'food', 'alerts', 'checkins', 'app', 'phone', 'profile', 'import', 'account']
  const labels = { overview: 'Overview', plan: 'Workout plan', workouts: 'Workouts', food: 'Food', alerts: 'Alerts', checkins: 'Check-ins', app: 'Their app', phone: 'Sign in a phone', profile: 'Profile', import: 'Import', account: 'Account' }
  const age = p.birth_year ? new Date().getFullYear() - p.birth_year : '—'
  const body = { overview, plan: planView, workouts: workoutsView, food: foodView, alerts: alertsView, checkins: checkinsView, app: theirAppView, phone: phoneView, profile: profileView, import: importView, account: accountView }[state.tab](d)
  return `<div class="card no-print">
      <div class="row"><h2 style="margin:0">${esc(p.display_name || user?.email)}</h2>
      <span class="muted">${user?.no_email ? 'no email' : esc(user?.email)} · ${esc(p.goal?.replace('_', ' ') ?? 'no goal')} · ${age} y · ${fmtNum(p.height_cm)} cm · ${esc(p.activity_level ?? '')} · ${esc(p.locale ?? '')}</span></div>
      <div class="tabs">${tabs.map((t) => `<button data-action="tab" data-tab="${t}" class="${t === state.tab ? 'active' : ''}">${labels[t]}</button>`).join('')}</div>
    </div>${body}`
}

/**
 * The day the targets card reads: today, or the one the coach picked. The overview has their last 30 days of meals;
 * an older day is loaded when picked.
 */
function pickedDay(d) {
  const today = dayKey(new Date())
  const day = state.foodDay && state.foodDay < today ? state.foodDay : today
  if (day >= dayKey(new Date(Date.now() - 29 * 86_400_000))) return { day, today, eaten: d.food.filter((f) => dayKey(new Date(f.eaten_at)) === day) }
  const key = `${state.selected}:${day}`
  if (state.foodDayData?.key === key) return { day, today, eaten: state.foodDayData.food ?? [], waiting: state.foodDayData.error ?? '' }
  if (state.foodDayLoading !== key) {
    state.foodDayLoading = key
    api(`/api/users/${state.selected}/food-day?day=${day}`)
      .then((x) => (state.foodDayData = { key, food: x.food }))
      .catch((err) => (state.foodDayData = { key, error: err.message }))
      .finally(() => {
        state.foodDayLoading = null
        render()
      })
  }
  return { day, today, eaten: [], waiting: 'Loading…' }
}

/** The daily targets as their phone shows them, how they come about, and what they ate on a day. */
function targetsView(d) {
  const e = d.energy
  if (!e) return ''
  const t = e.targets
  const pr = p(d)
  const { day, today, eaten, waiting } = pickedDay(d)
  const sum = (k) => eaten.reduce((s, f) => s + Number(f[k] ?? 0), 0)
  const pct = (g, kcalPerG) => (t.kcal ? Math.round(((g * kcalPerG) / t.kcal) * 100) : 0)
  const span = (r, unit) => (r ? `${fmtNum(r[0])}–${fmtNum(r[1])} ${unit}` : '')
  const r = t.ranges ?? {}
  const satfat = sum('satfat_g')
  // A range to stay inside, and its middle to aim for; limits (at most / at least) are a single number.
  const rows = [
    ['Protein', t.protein_g, 'g', r.protein_g, `${pct(t.protein_g, 4)}% of calories`, sum('protein_g')],
    ['Carbohydrates', t.carbs_g, 'g', r.carbs_g, `${pct(t.carbs_g, 4)}%`, sum('carbs_g')],
    ['Fat', t.fat_g, 'g', r.fat_g, `${pct(t.fat_g, 9)}%`, sum('fat_g')],
    ['Saturated fat', t.satfat_g, 'g', 'at most', 'under 10% of calories', satfat, satfat > t.satfat_g],
    ['Fibre', t.fiber_g, 'g', 'at least', '', sum('fiber_g')],
    ...(pr.track_salt ? [['Salt', t.salt_g, 'g', 'at most', `sodium ${fmtNum(t.salt_g * 400)} mg`, sum('salt_g'), sum('salt_g') > t.salt_g]] : []),
  ]
  // Eaten against the range: under, inside (✓) or over.
  const mark = (v, range) => (!Array.isArray(range) || waiting ? '' : v < range[0] ? ' <span class="muted small">under</span>' : v > range[1] ? ' <span class="pill warn">over</span>' : ' <span class="pill good">✓ in range</span>')
  const source =
    pr.kcal_source === 'manual' && pr.kcal_target
      ? 'Set by hand'
      : pr.kcal_source === 'bws' && pr.bws_targets?.kcal
        ? `Build With Science's ranges`
        : `Forza!: ${fmtNum(e.tdee.tdee)} kcal used a day (${e.tdee.method === 'measured' ? 'measured from the food log and the scale' : 'starting estimate from the activity level'}), ${pr.goal === 'maintain' ? 'kept' : `${pr.goal_pace ?? 'normal'} pace`}${pr.kcal_adjust ? `, check-ins ${pr.kcal_adjust > 0 ? '+' : ''}${pr.kcal_adjust}` : ''}${pr.kcal_manual ? `, adjustment ${pr.kcal_manual > 0 ? '+' : ''}${pr.kcal_manual}` : ''}`
  // The targets move once a week (the check-in on their phone); the energy used is worked out every day.
  const weekly = e.basis
    ? ` Targets from the weekly check-in of ${fmtDate(e.basis.at)} (${fmtNum(e.basis.tdee)} kcal used a day at ${fmtNum(e.basis.weightKg, 1)} kg); with today's numbers they would be ${fmtNum(e.live?.kcal ?? t.kcal)} kcal${e.checkinDue ? ': the check-in is due on their phone' : ', at the next check-in'}.`
    : ''
  return `<div class="card"><h2>Daily targets</h2>
    <p class="muted small">${esc(source)}.${esc(weekly)} Each target is a range: any day inside it is fine, and the middle is where to aim. Their phone shows the same ranges with the middle marked. Fine-tune them in Profile; they can change the calories too in Food → Adjust.</p>
    <div class="row no-print" style="margin-bottom:8px">
      <button class="btn small secondary" data-action="food-day" data-step="-1">‹ Day before</button>
      <input type="date" id="food-day" value="${day}" max="${today}" aria-label="Day">
      <button class="btn small secondary" data-action="food-day" data-step="1"${day === today ? ' disabled' : ''}>Day after ›</button>
      ${day === today ? '' : '<button class="btn small secondary" data-action="food-day" data-step="0">Today</button>'}
    </div>
    <table><thead><tr><th></th><th class="num">Range (min–max)</th><th class="num">Aim for (middle)</th><th></th><th class="num">${day === today ? 'Eaten today' : `Eaten on ${fmtDate(`${day}T12:00:00`, { weekday: 'short', day: 'numeric', month: 'short' })}`}</th></tr></thead><tbody>
      <tr><td><b>Calories</b></td><td class="num"><b>${span(r.kcal, 'kcal')}</b></td><td class="num"><b>${fmtNum(t.kcal)} kcal</b></td><td class="small muted">${pr.kcal_source === 'manual' ? '' : `body uses about ${fmtNum(e.tdee.tdee)}`}</td><td class="num">${waiting ? '…' : fmtNum(sum('kcal'))}${mark(sum('kcal'), r.kcal)}</td></tr>
      ${rows
        .map(([label, v, unit, range, note, eatenThen, over]) => {
          const isRange = Array.isArray(range)
          return `<tr><td>${label}</td><td class="num">${isRange ? span(range, unit) : `<span class="small muted">${range}</span> ${fmtNum(v)} ${unit}`}</td><td class="num">${isRange ? `${fmtNum(v)} ${unit}` : ''}</td><td class="small muted">${note}</td><td class="num">${waiting ? '…' : `${over ? '<span class="pill warn">' : ''}${fmtNum(eatenThen, 1)} ${unit}${over ? '</span>' : ''}${isRange ? mark(eatenThen, range) : ''}`}</td></tr>`
        })
        .join('')}
    </tbody></table>
    ${howView(d)}
    ${waiting ? `<p class="muted">${esc(waiting)}</p>` : mealSplitView(eaten, t)}
  </div>`
}

/** What the food log and the scale say together: the sentence of each consideration (app: trend.insight.*). */
const INSIGHT = {
  needData: (x) => `Not enough yet to compare food and weight: ${x.days} complete days and ${x.weighIns} weigh-ins in the last 10 weeks (at least ${x.minDays} and ${x.minWeighIns} needed).`,
  balance: (x) => `Last 10 weeks: ate ${fmtNum(x.kcal)} kcal a day on ${x.days} complete days; the weight trend moved ${kgSigned(x.kg)} kg a week. So the body used about <b>${fmtNum(x.used)}</b> kcal a day: ${fmtNum(x.diff)} ${x.dir === 'less' ? 'less' : 'more'} eaten than used.`,
  onTrack: (x) => `On track: ${kgSigned(x.kg)} kg a week, close to the ${kgSigned(x.plan)} planned.`,
  fasterThanPlanned: (x) => `Faster than planned: ${kgSigned(x.kg)} kg a week against ${kgSigned(x.plan)}. Losing too fast costs muscle: a little more food is fine.`,
  slowerThanPlanned: (x) => `Slower than planned: ${kgSigned(x.kg)} kg a week against ${kgSigned(x.plan)}. Give it a couple of weeks; then check portions, oil and drinks are logged.`,
  notMoving: (x) => `The weight is not going down (${kgSigned(x.kg)} kg a week, ${kgSigned(x.plan)} planned). If the log says they eat less than they use, some food is probably not logged.`,
  gainingFast: (x) => `Gaining faster than planned: ${kgSigned(x.kg)} kg a week against ${kgSigned(x.plan)}: mostly fat past a slow pace.`,
  notGaining: (x) => `The weight is not going up (${kgSigned(x.kg)} kg a week, ${kgSigned(x.plan)} planned): to build muscle they need a little more food.`,
  steady: (x) => `Steady: ${kgSigned(x.kg)} kg a week, as planned to keep the weight.`,
  drifting: (x) => `The weight is slowly going ${x.dir} (${kgSigned(x.kg)} kg a week): intake a little ${x.dir === 'up' ? 'above' : 'below'} what the body uses.`,
  belowRest: (x) => `Logged ${fmtNum(x.kcal)} kcal a day, under the energy at rest (${fmtNum(x.bmr)}), yet the weight is not falling that fast: food is probably missing from the log.`,
  estimateOff: (x) => `The scale says the body uses about ${fmtNum(x.used)} kcal a day, ${x.dir} than the starting estimate (${fmtNum(x.estimate)}). After 3 weeks of complete days and weigh-ins the measurement replaces the estimate.`,
  water: (x) => `Last week the trend moved ${kgSigned(x.kg)} kg, against the 5-week direction: mostly water (salt, carbohydrates, the weekend).`,
}
const kgSigned = (n) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${fmtNum(Math.abs(n), 2)}`

/**
 * Several lines on one chart, week by week, read with the pointer or a finger like the other charts (`readChart`):
 * the week nearest to it, with every series' value. series: [{ key, label, color, dash, value: (week) => number|null }];
 * a series in `hidden` is left out (its legend button stays, to show it again).
 */
function multiLine(weeks, series, { fmt, tip, hidden = [] }) {
  const shown = series.filter((s) => !hidden.includes(s.key))
  const legend = `<div class="legend">${series
    .map(
      (s) =>
        `<button type="button" class="key ${hidden.includes(s.key) ? 'off' : ''}" data-action="trend-series" data-key="${s.key}" aria-pressed="${!hidden.includes(s.key)}"><span class="swatch ${s.dash ? 'dash' : ''}" style="--c:${s.color}"></span>${esc(s.label)}</button>`,
    )
    .join('')}</div>`
  const vs = weeks.flatMap((w) => shown.map((s) => s.value(w)).filter((v) => v != null))
  if (weeks.length < 2 || vs.length < 2) return `${legend}<p class="muted">${shown.length ? 'Not enough data yet.' : 'Every line is hidden: tap one above to show it.'}</p>`
  const W = 720
  const H = 220
  const pad = { l: 68, r: 14, t: 14, b: 26 }
  let lo = Math.min(...vs)
  let hi = Math.max(...vs)
  const m = Math.max((hi - lo) * 0.08, 1)
  lo -= m
  hi += m
  const x = (i) => pad.l + (i / (weeks.length - 1)) * (W - pad.l - pad.r)
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const ticks = [lo, (lo + hi) / 2, hi]
  const lines = shown
    .map((s) => {
      // A line through the weeks with a value; a week without one (nothing logged) breaks it.
      let d = ''
      let open = false
      weeks.forEach((w, i) => {
        const v = s.value(w)
        if (v == null) return (open = false)
        d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`
        open = true
      })
      const dots = weeks.map((w, i) => (s.value(w) == null ? '' : `<circle cx="${x(i).toFixed(1)}" cy="${y(s.value(w)).toFixed(1)}" r="3" fill="${s.color}"/>`)).join('')
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2" stroke-linejoin="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>${dots}`
    })
    .join('')
  // [x, y of the first shown value, the reading, the y of every shown series (null: none that week)]
  const points = weeks.map((w, i) => {
    const ys = shown.map((s) => (s.value(w) == null ? null : Math.round(y(s.value(w)))))
    return [Math.round(x(i)), ys.find((v) => v != null) ?? Math.round(y(lo)), tip(w), ys]
  })
  const label = (w) => fmtDate(`${w.start}T12:00:00`, { day: 'numeric', month: 'short' })
  return `${legend}<div class="ichart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(shown.map((s) => s.label).join(', '))}">
    ${ticks.map((v) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#898781">${fmt(v)}</text>`).join('')}
    ${lines}
    <text x="${pad.l}" y="${H - 6}" font-size="11" fill="#898781">${label(weeks[0])}</text>
    <text x="${W - pad.r}" y="${H - 6}" font-size="11" fill="#898781" text-anchor="end">${label(weeks.at(-1))}</text>
    <line class="cross" x1="0" x2="0" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--ink-3)" visibility="hidden"/>
    ${shown.map((s) => `<circle class="hot" r="5" fill="${s.color}" stroke="#fff" stroke-width="2" visibility="hidden"/>`).join('')}
  </svg><div class="tip" hidden></div><script type="application/json">${JSON.stringify(points).replace(/</g, '\\u003c')}</script></div>`
}

/** The ranges of "Energy and weight, week by week" (weeks; the server works out the year of logs it loads), and the one shown first. */
const TREND_RANGES = [
  [4, '4 weeks'],
  [8, '8 weeks'],
  [16, '16 weeks'],
  [26, '6 months'],
  [52, '1 year'],
]
const TREND_VIEW = { weeks: 16, from: null, to: null, hidden: [] }
/** The Monday of the week of a day (YYYY-MM-DD), as the weeks start. */
function weekOf(dayStr) {
  const d = new Date(`${dayStr}T12:00:00`)
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7))
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The energy used and the weight trend, week by week, and what they say together (as "Energy and weight in detail" in the app). */
function energyTrendView(d) {
  const tr = d.energyTrend
  if (!tr) return ''
  const w = tr.window
  const view = (state.trendView ??= { ...TREND_VIEW })
  const all = tr.weeks
  // A range of dates (each week by its Monday), or the last N weeks.
  const custom = view.from || view.to
  const weeks = custom ? all.filter((x) => (!view.from || x.start >= weekOf(view.from)) && (!view.to || x.start <= view.to)) : all.slice(-view.weeks)
  const tone = { good: 'good', info: 'info', warn: 'warn' }
  const day = (x) => fmtDate(`${x.start}T12:00:00`, { day: 'numeric', month: 'short' })
  const rows = [...weeks]
    .reverse()
    .map(
      (x) => `<tr><td>${day(x)}</td><td class="num">${x.days}</td><td class="num">${x.kcal == null ? '—' : fmtNum(x.kcal)}</td><td class="num">${fmtNum(x.tdee)}${x.method === 'measured' ? '' : ' <span class="muted small">est.</span>'}</td><td class="num">${fmtNum(x.target)}</td><td class="num">${x.weighIns}</td><td class="num">${x.trendKg == null ? '—' : fmtNum(x.trendKg, 1)}</td><td class="num">${x.changeKg == null ? '' : kgSigned(x.changeKg)}</td></tr>`,
    )
    .join('')
  const t = tr.energy.tdee
  const kcalTip = (x) =>
    [
      `Week from ${day(x)}`,
      `Eaten: ${x.kcal == null ? 'no complete day' : `${fmtNum(x.kcal)} kcal (${x.days} complete day${x.days === 1 ? '' : 's'})`}`,
      `Used: ${fmtNum(x.tdee)} kcal (${x.method === 'measured' ? 'measured' : 'starting estimate'})`,
      `Target: ${fmtNum(x.target)} kcal`,
      x.kcal == null ? null : `Balance: ${x.kcal - x.tdee > 0 ? '+' : '−'}${fmtNum(Math.abs(x.kcal - x.tdee))} kcal a day`,
    ]
      .filter(Boolean)
      .join('\n')
  const kgTip = (x) =>
    [`Week from ${day(x)}`, `Trend: ${x.trendKg == null ? '—' : `${fmtNum(x.trendKg, 1)} kg`}${x.changeKg == null ? '' : ` (${kgSigned(x.changeKg)} kg)`}`, `${x.weighIns} weigh-in${x.weighIns === 1 ? '' : 's'}`].join('\n')
  return `<div class="card"><h2>Energy and weight, week by week</h2>
    <p class="muted small">The average eaten on complete days, the energy the body used (measured from food and weight over the 10 weeks before, or the starting estimate), the calorie target, and the weight trend. Pick a range, or type the dates (up to a year back); point at a week (or tap it) to read it; tap a line in the legend to hide it. ${p(d).show_energy_trend ? 'They see the same in the app (Energy and weight in detail).' : 'They can see the same in the app if "Energy and weight in detail" is turned on in Profile.'}</p>
    <div class="row" style="margin-bottom:8px;flex-wrap:wrap;align-items:flex-end;gap:6px">
      ${TREND_RANGES.map(([n, label]) => `<button class="btn small ${!custom && view.weeks === n ? '' : 'secondary'}" data-action="trend-weeks" data-n="${n}">${label}</button>`).join('')}
      <label class="field small" style="margin:0">From<input type="date" data-bind="trendFrom" value="${esc(view.from ?? '')}" min="${all[0]?.start ?? ''}" max="${dayKey(new Date())}"></label>
      <label class="field small" style="margin:0">To<input type="date" data-bind="trendTo" value="${esc(view.to ?? '')}" min="${all[0]?.start ?? ''}" max="${dayKey(new Date())}"></label>
    </div>
    <p class="muted small">${weeks.length ? `Showing ${weeks.length} week${weeks.length === 1 ? '' : 's'}: from ${day(weeks[0])} to ${day(weeks.at(-1))}${all.length ? ` (logs from ${day(all[0])})` : ''}.` : 'No week with logs in this range.'}</p>
    <div class="tiles">
      <div class="tile"><div class="label">Eaten, last 10 weeks</div><div class="value">${w.kcal == null ? '—' : `${fmtNum(w.kcal)} kcal`}</div><div class="small muted">${w.days} complete days</div></div>
      <div class="tile"><div class="label">Weight trend</div><div class="value">${w.kgPerWeek == null ? '—' : `${kgSigned(w.kgPerWeek)} kg/wk`}</div><div class="small muted">${w.weighIns} weigh-ins · planned ${kgSigned(w.plannedKgPerWeek)}</div></div>
      <div class="tile"><div class="label">Energy used</div><div class="value">${fmtNum(t.tdee)} kcal</div><div class="small muted">${fmtNum(t.bmr)} at rest × ${fmtNum(t.pal, 2)} · ${t.method === 'measured' ? 'measured' : 'starting estimate'}${t.check === 'low' ? ` (measured × ${fmtNum(t.measuredPal, 2)}: under 1.4, food missing)` : t.check === 'high' ? ` (measured × ${fmtNum(t.measuredPal, 2)}: over 2.4)` : ''}</div></div>
    </div>
    <ul class="tight">${tr.insights.map((i) => `<li><span class="pill ${tone[i.tone]}">${i.tone === 'good' ? 'good' : i.tone === 'warn' ? 'look' : 'note'}</span> ${INSIGHT[i.key]?.(i.params) ?? esc(i.key)}</li>`).join('')}</ul>
    <h3>Calories a day</h3>
    ${multiLine(
      weeks,
      [
        { key: 'eaten', label: 'Eaten (complete days)', color: 'var(--series)', value: (x) => x.kcal },
        { key: 'used', label: 'Energy used', color: '#eb6834', value: (x) => x.tdee },
        { key: 'target', label: 'Target', color: '#3a9b5c', dash: true, value: (x) => x.target },
      ],
      { fmt: (v) => `${fmtNum(v)} kcal`, tip: kcalTip, hidden: view.hidden },
    )}
    <h3>Weight trend</h3>
    ${multiLine(weeks, [{ key: 'weight', label: 'Weight trend (end of week)', color: 'var(--series)', value: (x) => x.trendKg }], { fmt: (v) => `${fmtNum(v, 1)} kg`, tip: kgTip, hidden: view.hidden })}
    <details><summary>Week by week</summary>
      <table><thead><tr><th>Week from</th><th class="num">Complete days</th><th class="num">Eaten</th><th class="num">Used</th><th class="num">Target</th><th class="num">Weigh-ins</th><th class="num">Trend kg</th><th class="num">Change</th></tr></thead><tbody>${rows}</tbody></table>
    </details>
  </div>`
}

/**
 * The energy used measured in several ordinary ways, next to the number Build With Science+ shows: the closest
 * ways first, to find which one it uses. Nothing is saved; the number typed stays until the page is reloaded.
 */
function bwsCompareView(d) {
  const vs = d.tdeeVariants
  if (!vs) return ''
  const target = state.bwsTdee ?? null
  const ok = vs.filter((v) => v.kcal != null)
  const rows = [...ok].sort((a, b) => (target ? Math.abs(a.kcal - target) - Math.abs(b.kcal - target) : b.window - a.window || a.days.localeCompare(b.days)))
  const forza = vs.find((v) => v.forza)
  const cell = (v, i) => {
    const diff = target ? v.kcal - target : null
    const close = diff !== null && Math.abs(diff) <= 50
    return `<tr${close ? ' class="hit"' : ''}><td>${v.window / 7} weeks</td><td>${v.days === 'complete' ? 'complete days' : 'every logged day'}</td><td>${v.weight === 'line' ? 'straight line' : 'smoothed trend'}</td><td class="num">${fmtNum(v.avgKcal)} <span class="muted small">(${v.foodDays} d)</span></td><td class="num">${kgSigned(v.kgPerWeek)} <span class="muted small">(${v.weighIns})</span></td><td class="num"><b>${fmtNum(v.kcal)}</b></td><td class="num">× ${fmtNum(v.pal, 2)}</td><td class="num">${diff === null ? '' : `${diff > 0 ? '+' : diff < 0 ? '−' : '±'}${fmtNum(Math.abs(diff))}`}</td><td>${v.forza ? '<span class="pill info">Forza!</span>' : ''}${i === 0 && target ? ' <span class="pill good">closest</span>' : ''}</td></tr>`
  }
  return `<div class="card"><h2>Compare with Build With Science+</h2>
    <p class="muted small">Build With Science+ does not publish how it works out the energy used. Here it is measured from the same food log and weigh-ins in ${VARIANT_COUNT} ordinary ways (2 to 12 weeks; complete days only or every logged day; a straight line through the weigh-ins or the smoothed trend): type the number Build With Science+ shows today and the closest ways come first. Forza! uses 10 weeks, complete days and the smoothed trend (a straight line while there are under 10 weeks of weigh-ins)${forza?.kcal != null ? ` (${fmtNum(forza.kcal)} kcal before the 1.4–2.4 check; in use: ${fmtNum(d.energy?.tdee?.tdee)})` : ''}.</p>
    <label class="field" style="max-width:260px">Energy used in Build With Science+ (kcal)<input type="number" inputmode="numeric" min="800" max="6000" data-bind="bwsTdee" value="${target ?? ''}" placeholder="e.g. 2689"></label>
    ${ok.length ? `<div class="scroll"><table><thead><tr><th>Window</th><th>Food</th><th>Weight</th><th class="num">Eaten a day</th><th class="num">kg a week</th><th class="num">Energy used</th><th class="num">÷ rest</th><th class="num">vs BWS+</th><th></th></tr></thead><tbody>${rows.map(cell).join('')}</tbody></table></div>` : '<p class="muted">Not enough food days and weigh-ins yet.</p>'}
  </div>`
}
const VARIANT_COUNT = 32

/** How the targets are worked out, step by step, with this person's numbers and each formula. */
const signedNum = (n) => `${n >= 0 ? '+' : '−'}${fmtNum(Math.abs(n), 1)}`

/** How the logged weigh-ins become the weight of every step, and what one kilogram changes. */
function weightBody(b, w) {
  const wt = b.weight
  if (!wt) return `The trend of the logged weigh-ins (${fmtNum(w, 1)} kg).`
  if (wt.source === 'start') return `No weigh-in logged yet: the start weight in the profile. Every weigh-in from now on moves it.`
  const day = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
  const rows = wt.recent.map((r) => `${day(r.day)}: ${fmtNum(r.kg, 1)} kg → trend ${fmtNum(r.trend, 2)}`).join('; ')
  const per = [
    `energy used ${signedNum(wt.perKg.tdee)} kcal`,
    wt.perKg.kcal !== null ? `calorie target ${signedNum(wt.perKg.kcal)} kcal` : 'calorie target: set by hand, it does not follow the weight',
    wt.perKg.protein ? `protein ${signedNum(wt.perKg.protein)} g` : 'protein unchanged (above a BMI of 27 it uses the weight at BMI 27)',
  ]
  return (
    `The trend of the logged weigh-ins, not the last one alone: water and food move a single reading by 1–2 kg. ` +
    `The first weigh-in of each day counts, and each one moves the trend ${Math.round(wt.alpha * 100)}% of the way towards it ` +
    `(trend = previous trend + ${wt.alpha} × (weigh-in − previous trend), more for days skipped: about a 10-day average). ` +
    `Last weigh-ins: ${rows}. ` +
    `Each kilogram of trend more (less) changes, a day: ${per.join(', ')}; fat follows the calories and carbohydrates take the rest.`
  )
}

/** The rule in one line: energy used = at rest × activity factor (FAO/WHO/UNU 2004: 1.4–2.4 for adults). */
const rule = (b) =>
  b.pal
    ? `<b>The rule:</b> energy used = energy at rest × activity factor; now ${fmtNum(b.rest.used)} × ${fmtNum(b.pal.used, 2)} = ${fmtNum(b.tdee)} kcal. ` +
      `The factor is measured from the food log and the scale and used when it is between 1.4 and 2.4 (the range of adults living ordinary lives, FAO/WHO/UNU 2004); otherwise that of the activity level they chose (× ${fmtNum(b.start.factor, 2)}). `
    : ''

/** The energy measured from the food log and the scale, step by step, and how reliable it is. */
function measuredBody(b, kcal) {
  const m = b.measured.detail
  const need = b.measured.need
  const start = `the starting estimate, at rest × ${fmtNum(b.start.factor, 2)} for the activity level they chose = ${kcal(b.start.formula)}`
  if (!m) return rule(b) + `Not measured yet: it takes ${need.days} complete days and weigh-ins on ${need.weighIns} days over at least ${need.spanDays} days, in the last ${b.measured.windowDays / 7} weeks (now ${b.measured.days} days and ${b.measured.weighIns} weigh-ins). Until then, ${start}.`
  const sign = (n, d = 2) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${fmtNum(Math.abs(n), d)}`
  const measured =
    `<b>Measured</b> from the last ${b.measured.windowDays / 7} weeks: eaten ${kcal(m.avgKcal)} a day on average over ${m.days} complete days (± ${fmtNum(m.sdKcal)} from day to day); ` +
    (m.weightMethod === 'trend' ? `the smoothed weight trend went from ${fmtKg(m.trendFrom)} to ${fmtKg(m.trendTo)} kg over ${m.spanDays} days (${m.weighIns} weigh-ins), ${sign(m.kgPerWeek)} kg a week; ` : `the least-squares line through ${m.weighIns} weigh-ins over ${m.spanDays} days gives ${sign(m.kgPerWeek)} kg a week (under 10 weeks of weigh-ins: a line, not the trend); `) +
    `${kcal(m.avgKcal)} ${m.value >= m.avgKcal ? '+' : '−'} ${fmtNum(Math.abs(m.value - m.avgKcal) / 7700, 3)} kg a day ${m.value >= m.avgKcal ? 'taken from the body' : 'stored in the body'} × 7,700 = <b>${kcal(m.value)} ± ${fmtNum(m.sd)}</b>.`
  const rel =
    ` <b>Reliability: ${m.reliability}</b> (± ${fmtNum(m.sd)} kcal, one standard deviation): food varying ± ${fmtNum(m.parts.intake)} (${fmtNum(m.sdKcal)} ÷ √${m.days} days), ` +
    `weigh-ins scattering ± ${fmtNum(m.scatterKg, 2)} kg around the line ± ${fmtNum(m.parts.weight)}, what a food log misses or miscounts (5%) ± ${fmtNum(m.parts.logging)}; combined as √(a² + b² + c²).`
  const used =
    b.method === 'measured'
      ? ` Activity factor ${fmtNum(m.value)} ÷ ${fmtNum(b.rest.used)} at rest = × ${fmtNum(b.pal?.measured ?? 0, 2)}, between 1.4 and 2.4: used as it is (steps, workouts and everything else they did are already in it).`
      : b.pal?.check === 'high'
        ? ` Activity factor ${fmtNum(m.value)} ÷ ${fmtNum(b.rest.used)} at rest = × ${fmtNum(b.pal.measured, 2)}: over 2.4, more than almost anyone keeps up for weeks, so food was probably logged twice; ${start} is used.`
        : ` Activity factor ${fmtNum(m.value)} ÷ ${fmtNum(b.rest.used)} at rest = × ${fmtNum(b.pal?.measured ?? 0, 2)}: under 1.4, less than an adult can live on for weeks (Goldberg cut-off), so food is missing from the log (days not all logged, snacks, drinks, oil); ${start} is used.`
  return rule(b) + measured + rel + used
}

function howView(d) {
  const b = d.breakdown
  if (!b) return ''
  const kcal = (n) => `${fmtNum(n)} kcal`
  const signed = (n) => `${n > 0 ? '+' : '−'}${fmtNum(Math.abs(n))} kcal`
  const pr = p(d)
  const age = pr.birth_year ? new Date().getFullYear() - pr.birth_year : 40
  const w = d.energy.weightKg
  const step = (n, title, body) => `<li><b>${n}. ${title}</b><div class="small">${body}</div></li>`
  const tunedNote = b.tuned.length ? `<p class="small"><span class="pill">Fine-tuned</span> ${b.tuned.map((k) => ({ protein_per_kg: 'protein', fat_pct: 'fat share', kcal_band: 'calorie range' })[k]).join(', ')} (Profile → Fine-tune the targets).</p>` : ''
  const steps = [
    step(
      1,
      `Weight used: ${fmtNum(b.weight?.kg ?? w, 1)} kg`,
      weightBody(b, w),
    ),
    step(
      2,
      `At rest: ${kcal(b.rest.used)}`,
      `Mifflin-St Jeor: 10 × ${fmtNum(w, 1)} kg (trend weight) + 6.25 × ${fmtNum(pr.height_cm ?? 170)} cm − 5 × ${age} years ${pr.sex === 'female' ? '− 161' : '+ 5'} = ${kcal(b.rest.mifflin)}.` +
        (b.rest.lean !== null
          ? ` Katch-McArdle, from lean mass (body fat ${fmtNum(b.rest.fatPct, 1)}%, the median of the scale's last readings): 370 + 21.6 × ${fmtNum(w * (1 - b.rest.fatPct / 100), 1)} kg = ${kcal(b.rest.lean)}. The average of the two is used.`
          : ' With body fat from a smart scale (last 90 days), the Katch-McArdle formula from lean mass would be averaged in.'),
    ),
    step(
      3,
      `Energy used a day: ${kcal(b.tdee)}`,
      measuredBody(b, kcal),
    ),
    step(
      4,
      `Calorie target: ${kcal(b.kcal.middle)}`,
      b.source === 'manual'
        ? 'Set by hand (Profile → Calorie target from).'
        : b.source === 'bws'
          ? "Build With Science's own range, read on their phone; its middle is the target."
          : [
              `Energy used ${kcal(b.tdee)}`,
              b.goal.lossPctPerWeek != null
                ? `${b.goal.goal === 'recomp' ? 'recompose' : 'lose fat'}, ${b.goal.pace} pace: ${b.goal.lossPctPerWeek}% of ${fmtNum(w, 1)} kg a week × 7,700 ÷ 7 ${b.goal.capped ? '(capped at 25% of the energy used) ' : ''}${signed(b.goal.kcal)} (about ${fmtNum(Math.abs(b.goal.kgPerWeek), 2)} kg a week)`
                : b.goal.goal === 'muscle_gain'
                  ? `build muscle, ${b.goal.pace} pace ${signed(b.goal.kcal)}`
                  : b.goal.plan?.state === 'reached'
                    ? 'target weight reached: maintenance'
                    : b.goal.goal === 'recomp'
                      ? `recompose, ${b.goal.pace} pace: at maintenance`
                    : 'maintenance: no change',
              b.checkins ? `weekly check-ins ${signed(b.checkins)}` : '',
              b.adjustment ? `your adjustment ${signed(b.adjustment)}` : '',
              b.floor.applied ? `never below ${kcal(b.floor.kcal)}` : '',
            ]
              .filter(Boolean)
              .join('; ') + `, rounded to 10. Range: ± ${fmtNum(b.kcal.band)} kcal.` + (planText(b.goal.plan, w) ? ` ${planText(b.goal.plan, w)}` : ''),
    ),
    step(
      5,
      'Macros',
      `Protein ${fmtNum(b.protein.perKg, 1)} g (± 0.2) per kg of ${fmtNum(b.protein.refKg, 1)} kg${b.protein.refKg < w - 0.05 ? ' (the weight at a BMI of 27: protein does not grow with fat)' : ''} = ${fmtNum(b.protein.range[0])}–${fmtNum(b.protein.range[1])} g. ` +
        `Fat ${fmtNum(b.fat.pct - 5)}–${fmtNum(b.fat.pct + 5)}% of the calories ÷ 9 = ${fmtNum(b.fat.range[0])}–${fmtNum(b.fat.range[1])} g. ` +
        `Carbohydrates: the calories left ÷ 4 = ${fmtNum(b.carbs.range[0])}–${fmtNum(b.carbs.range[1])} g. Fibre: 14 g per 1,000 kcal, at least 25 g. Saturated fat: under 10% of the calories ÷ 9.`,
    ),
  ]
  return `<details class="how"><summary>How these targets are worked out</summary><ol class="tight">${steps.join('')}</ol>${tunedNote}</details>`
}

// In the order of the day: the arcs follow it clockwise from the top.
const DAY_MEALS = [
  ['breakfast', 'Breakfast'],
  ['lunch', 'Lunch'],
  ['snack', 'Snack'],
  ['dinner', 'Dinner'],
]
const SPLIT = [
  ['kcal', 'Calories', 'kcal'],
  ['protein_g', 'Protein', 'g'],
  ['carbs_g', 'Carbs', 'g'],
  ['fat_g', 'Fat', 'g'],
]

/**
 * What each meal of the day brings to the day's target, as on their phone: the whole ring is the target (or all that
 * was eaten, past it), one arc per meal, the rest of the target in grey. The table has every meal's numbers.
 */
function mealSplitView(eaten, t) {
  const meals = DAY_MEALS.filter(([m]) => eaten.some((f) => f.meal === m))
  if (!meals.length) return '<p class="muted">Nothing logged on this day.</p>'
  const n = state.mealSplit ?? 'kcal'
  const [, name, unit] = SPLIT.find(([k]) => k === n)
  const of = (m, k) => eaten.filter((f) => f.meal === m).reduce((s, f) => s + (Number(f[k]) || 0), 0)
  const pct = (v, k) => (t[k] > 0 ? Math.round((v / t[k]) * 100) : 0)
  const target = t[n]
  const parts = meals.map(([m, label]) => ({ m, label, v: of(m, n) }))
  const total = parts.reduce((s, x) => s + x.v, 0)
  const whole = Math.max(target, total, 1)
  const S = 200
  const W = 28
  const R = (S - W) / 2
  const C = 2 * Math.PI * R
  const c = S / 2
  // A line across the ring at fraction f of the way round, clockwise from the top.
  const across = (f, out, stroke, width) => {
    const [a, b] = [R - W / 2 - out, R + W / 2 + out].map((r) => [c + r * Math.sin(2 * Math.PI * f), c - r * Math.cos(2 * Math.PI * f)].map((v) => v.toFixed(2)))
    return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round"/>`
  }
  const arcs = parts.map((x, i) => ({ ...x, start: parts.slice(0, i).reduce((s, y) => s + y.v, 0) / whole, len: x.v / whole })).filter((a) => a.len > 0)
  const rest = Math.max(0, target - total)
  // A 2px gap of the card's colour between neighbours: between meals, and between the meals and the grey rest.
  const gaps = arcs.length > 1 || (arcs.length && rest > 0) ? [...arcs.map((a) => a.start), ...(rest > 0 ? [total / whole] : [])] : []
  const said = (x) => `${x.label}: ${fmtNum(x.v)} ${unit}, ${pct(x.v, n)}% of the target`
  const ring = `<svg viewBox="0 0 ${S} ${S}" width="${S}" height="${S}" role="img" aria-label="${esc(`${name} by meal. ${parts.map(said).join('; ')}`)}">
    <circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="var(--card-2)" stroke-width="${W}"/>
    ${arcs.map((a) => `<circle cx="${c}" cy="${c}" r="${R}" fill="none" stroke="var(--meal-${a.m})" stroke-width="${W}" stroke-dasharray="${(a.len * C).toFixed(2)} ${C.toFixed(2)}" stroke-dashoffset="${(-a.start * C).toFixed(2)}" transform="rotate(-90 ${c} ${c})"><title>${esc(said(a))}</title></circle>`).join('')}
    ${gaps.map((f) => across(f, 1, 'var(--card)', 2)).join('')}
    ${total > target && target > 0 ? across(target / whole, 4, 'var(--card)', 6) + across(target / whole, 4, 'var(--ink)', 2) : ''}
    <text x="${c}" y="${c + 6}" text-anchor="middle" font-size="30" font-weight="800" fill="var(--ink)">${pct(total, n)}%</text>
    <text x="${c}" y="${c + 26}" text-anchor="middle" font-size="12" fill="var(--ink-2)">of the target</text>
  </svg>`
  const cell = (v, k, u) => `<td class="num${k === n ? ' on' : ''}">${fmtNum(v)} ${u} <span class="muted small">${pct(v, k)}%</span></td>`
  const left = (k, u) => {
    const v = meals.reduce((s, [m]) => s + of(m, k), 0) - t[k]
    return `<td class="num${k === n ? ' on' : ''}">${v > 0 ? `<span class="pill warn">+${fmtNum(v)} ${u}</span>` : `${fmtNum(-v)} ${u}`}</td>`
  }
  return `<h3 style="margin-top:16px">Meal by meal</h3>
    <p class="muted small">${total > target ? 'Each colour is a meal. Past the target, the whole ring is all that was eaten, and the line across it marks the target.' : "The whole ring is the day's target: each colour is a meal, grey is the rest of the target."} Point at a colour to read it.</p>
    <div class="row no-print" style="margin-bottom:8px">${SPLIT.map(([k, label]) => `<button class="btn small ${k === n ? '' : 'secondary'}" data-action="split-nutrient" data-k="${k}">${label}</button>`).join('')}</div>
    <div class="meal-split">${ring}
      <table><thead><tr><th>Meal</th>${SPLIT.map(([k, label]) => `<th class="num${k === n ? ' on' : ''}">${label}</th>`).join('')}</tr></thead><tbody>
        ${meals.map(([m, label]) => `<tr><td><span class="swatch" style="background:var(--meal-${m})"></span>${label}</td>${SPLIT.map(([k, , u]) => cell(of(m, k), k, u)).join('')}</tr>`).join('')}
        <tr class="sum"><td>Whole day</td>${SPLIT.map(([k, , u]) => cell(meals.reduce((s, [m]) => s + of(m, k), 0), k, u)).join('')}</tr>
        <tr><td class="muted"><span class="swatch rest"></span>Rest of the target</td>${SPLIT.map(([k, , u]) => left(k, u)).join('')}</tr>
      </tbody></table>
    </div>`
}

function overview(d) {
  const weights = d.weights.map((w) => ({ t: new Date(w.measured_at).getTime(), v: Number(w.weight_kg) }))
  const first = weights[0]?.v
  const last = weights.at(-1)?.v
  const since28 = Date.now() - 28 * 86_400_000
  const recentSessions = d.sessions.filter((s) => new Date(s.started_at).getTime() > since28)
  const steps14 = d.steps.slice(-14)
  const avgSteps = steps14.length ? steps14.reduce((a, s) => a + s.steps, 0) / steps14.length : null

  // Strength: first vs latest best estimated 1RM per exercise.
  const per = new Map()
  for (const s of d.sets) {
    if (s.is_warmup) continue
    const v = e1rm(Number(s.weight_kg ?? 0), Number(s.reps ?? 0))
    if (!v) continue
    const m = per.get(s.exercise_id) ?? new Map()
    m.set(s.session_id, Math.max(m.get(s.session_id) ?? 0, v))
    per.set(s.exercise_id, m)
  }
  const strengthRows = [...per]
    .map(([id, m]) => {
      const vals = [...m.values()]
      return { id, n: vals.length, first: vals[0], last: vals.at(-1), pct: ((vals.at(-1) - vals[0]) / vals[0]) * 100 }
    })
    .filter((r) => r.n >= 2)
    .sort((a, b) => b.n - a.n)
  const avgPct = strengthRows.length ? strengthRows.reduce((a, r) => a + r.pct, 0) / strengthRows.length : null

  return `<div class="card"><div class="tiles">
      <div class="tile"><div class="label">Weight now</div><div class="value">${fmtKg(last)} kg</div><div class="small muted">${first != null ? `${last - first >= 0 ? '+' : ''}${fmtKg(last - first)} kg in 12 months` : ''}</div></div>
      <div class="tile"><div class="label">Target</div><div class="value">${fmtKg(p(d).target_weight_kg)} kg</div><div class="small muted">${esc(planText(d.breakdown?.goal?.plan, d.energy?.weightKg))}</div></div>
      <div class="tile"><div class="label">Workouts, last 4 weeks</div><div class="value">${recentSessions.length}</div><div class="small muted">goal ${p(d).workouts_per_week * 4}</div></div>
      <div class="tile"><div class="label">Avg steps (14 d)</div><div class="value">${fmtNum(avgSteps)}</div><div class="small muted">goal ${fmtNum(p(d).steps_goal)}</div></div>
      <div class="tile"><div class="label">Strength change</div><div class="value">${avgPct == null ? '—' : `${avgPct >= 0 ? '+' : ''}${fmtNum(avgPct)}%`}</div></div>
      <div class="tile"><div class="label">Walks & activities (30 d)</div><div class="value">${fmtNum(d.activities.reduce((m, a) => m + (new Date(a.ended_at) - new Date(a.started_at)) / 60000, 0) / 60, 1)} h</div><div class="small muted">${d.activities.length} sessions</div></div>
      <div class="tile"><div class="label">Lessons read</div><div class="value">${d.lessons.length}</div><div class="small muted">${d.lessons.filter((l) => l.quiz_passed_at).length} quizzes passed</div></div>
      <div class="tile"><div class="label">Daily points quiz (30 d)</div><div class="value">${(d.quiz ?? []).filter((a) => a.correct).length} right</div><div class="small muted">of ${(d.quiz ?? []).length} answers, on ${quizDays(d)}</div></div>
      <div class="tile"><div class="label">Calorie check-ins</div><div class="value" style="font-size:18px">${p(d).kcal_adjust ? `${p(d).kcal_adjust > 0 ? '+' : ''}${p(d).kcal_adjust} kcal` : 'no change'}</div><div class="small muted">${p(d).kcal_checkin_at ? 'last ' + fmtDate(p(d).kcal_checkin_at) : ''}</div></div>
      <div class="tile"><div class="label">Health sync</div><div class="value" style="font-size:15px">${d.sync?.last_used_at ? fmtDate(d.sync.last_used_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'not connected'}</div></div>
    </div></div>
    ${targetsView(d)}
    ${energyTrendView(d)}
    ${bwsCompareView(d)}
    ${syncReportView(d)}
    ${dashboardCard(d)}
    ${targetHistoryCard(d)}
    ${d.photos.length ? `<div class="card"><h2>Progress photos (${d.photos.length})</h2><p class="muted small">Private photos: open them only if the person is happy to share them with you.</p><button class="btn secondary" data-action="show-photos">Show photos</button><div id="photo-grid" class="row" style="margin-top:10px"></div></div>` : ''}
    <div class="card"><h2>Strength by exercise</h2>
      <table><thead><tr><th>Exercise</th><th class="num">Sessions</th><th class="num">First est. max</th><th class="num">Latest</th><th class="num">Change</th></tr></thead>
      <tbody>${strengthRows.map((r) => `<tr><td>${esc(exerciseName(r.id))}</td><td class="num">${r.n}</td><td class="num">${fmtNum(r.first, 1)} kg</td><td class="num">${fmtNum(r.last, 1)} kg</td><td class="num"><span class="pill ${r.pct >= 0 ? 'good' : 'warn'}">${r.pct >= 0 ? '+' : ''}${fmtNum(r.pct)}%</span></td></tr>`).join('') || '<tr><td colspan="5" class="muted">Not enough workouts yet.</td></tr>'}</tbody></table>
    </div>`
}
const p = (d) => d.profile ?? {}

function lineChart(points, fmt) {
  if (points.length < 2) return '<p class="muted">Not enough data yet.</p>'
  const W = 640
  const H = 200
  const pad = { l: 40, r: 10, t: 10, b: 22 }
  const t0 = points[0].t
  const t1 = points.at(-1).t
  const vs = points.map((x) => x.v)
  const lo = Math.floor(Math.min(...vs) - 0.5)
  const hi = Math.ceil(Math.max(...vs) + 0.5)
  const x = (t) => pad.l + ((t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r)
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b)
  // 7-point moving average as the trend line
  const trend = points.map((_, i) => {
    const win = points.slice(Math.max(0, i - 6), i + 1)
    return { t: points[i].t, v: win.reduce((a, q) => a + q.v, 0) / win.length }
  })
  const ticks = [lo, (lo + hi) / 2, hi]
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Weight over time">
    ${ticks.map((v) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#898781">${fmt(v)}</text>`).join('')}
    ${points.map((q) => `<circle cx="${x(q.t)}" cy="${y(q.v)}" r="3" fill="var(--muted-series)"/>`).join('')}
    <path d="${trend.map((q, i) => `${i ? 'L' : 'M'}${x(q.t).toFixed(1)},${y(q.v).toFixed(1)}`).join('')}" fill="none" stroke="var(--series)" stroke-width="2"/>
    <text x="${pad.l}" y="${H - 4}" font-size="11" fill="#898781">${fmtDate(t0, { day: 'numeric', month: 'short' })}</text>
    <text x="${W - pad.r}" y="${H - 4}" font-size="11" fill="#898781" text-anchor="end">${fmtDate(t1, { day: 'numeric', month: 'short' })}</text>
  </svg>`
}

/**
 * An interactive chart: a line (with dots when few) or weekly bars, an optional goal line, and a reading of the
 * nearest day or week under the pointer (or finger). series: [{ t, v, label }] oldest first.
 */
function ichart(series, { bars = false, goal = null, fmt = (v) => fmtNum(v), dots = null } = {}) {
  if (!series.length || (!bars && series.length < 2)) return '<p class="muted">Not enough data in this time.</p>'
  const W = 720
  const H = 240
  // Room on the left for labels like "1,880 kcal".
  const pad = { l: 68, r: 14, t: 14, b: 26 }
  const values = [...series.map((p) => p.v), ...(dots ?? []).map((p) => p.v), ...(goal ? [goal.v] : [])]
  let lo = bars ? 0 : Math.min(...values)
  let hi = Math.max(...values)
  if (hi === lo) hi = lo + 1
  if (!bars) {
    const m = (hi - lo) * 0.08
    lo -= m
    hi += m
  }
  const t0 = series[0].t
  const t1 = series.at(-1).t
  const band = (W - pad.l - pad.r) / series.length
  const x = (p, i) => (bars ? pad.l + band * (i + 0.5) : pad.l + ((p.t - t0) / (t1 - t0 || 1)) * (W - pad.l - pad.r))
  const y = (v) => pad.t + (1 - (v - lo) / (hi - lo)) * (H - pad.t - pad.b)
  const ticks = [lo, (lo + hi) / 2, hi]
  const marks = bars
    ? series.map((p, i) => `<rect x="${(x(p, i) - Math.min(18, band * 0.6) / 2).toFixed(1)}" y="${y(p.v).toFixed(1)}" width="${Math.min(18, band * 0.6).toFixed(1)}" height="${Math.max(0, y(lo) - y(p.v)).toFixed(1)}" rx="3" fill="var(--series)"/>`).join('')
    : `${(dots ?? []).map((p) => `<circle cx="${x(p).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.5" fill="var(--muted-series)"/>`).join('')}
       <path d="${series.map((p, i) => `${i ? 'L' : 'M'}${x(p, i).toFixed(1)},${y(p.v).toFixed(1)}`).join('')}" fill="none" stroke="var(--series)" stroke-width="2" stroke-linejoin="round"/>
       ${series.length <= 60 && !dots ? series.map((p, i) => `<circle cx="${x(p, i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="3.5" fill="var(--series)" stroke="#fff" stroke-width="1.5"/>`).join('') : ''}`
  const points = series.map((p, i) => [Math.round(x(p, i)), Math.round(y(p.v)), `${p.label}: ${fmt(p.v)}`])
  return `<div class="ichart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(points.map((p) => p[2]).join(', '))}">
    ${ticks.map((v) => `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--grid)"/><text x="${pad.l - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#898781">${fmt(v)}</text>`).join('')}
    ${goal ? `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(goal.v)}" y2="${y(goal.v)}" stroke="var(--ink-3)" stroke-dasharray="4 4"/><text x="${W - pad.r}" y="${y(goal.v) - 5}" text-anchor="end" font-size="11" fill="#57534e">${esc(goal.label)} ${fmt(goal.v)}</text>` : ''}
    ${marks}
    <text x="${pad.l}" y="${H - 6}" font-size="11" fill="#898781">${esc(series[0].label)}</text>
    <text x="${W - pad.r}" y="${H - 6}" font-size="11" fill="#898781" text-anchor="end">${esc(series.at(-1).label)}</text>
    <line class="cross" x1="0" x2="0" y1="${pad.t}" y2="${H - pad.b}" stroke="var(--ink-3)" visibility="hidden"/>
    <circle class="hot" r="5" fill="var(--series)" stroke="#fff" stroke-width="2" visibility="hidden"/>
  </svg><div class="tip" hidden></div><script type="application/json">${JSON.stringify(points).replace(/</g, '\\u003c')}</script></div>`
}

/** Shows the value nearest to the pointer or finger. */
function readChart(e) {
  const box = e.target.closest?.('.ichart')
  if (!box) return
  const svg = box.querySelector('svg')
  const points = JSON.parse(box.querySelector('script').textContent)
  const rect = svg.getBoundingClientRect()
  const px = (((e.touches?.[0] ?? e).clientX - rect.left) / rect.width) * 720
  const p = points.reduce((best, q) => (Math.abs(q[0] - px) < Math.abs(best[0] - px) ? q : best), points[0])
  const cross = svg.querySelector('.cross')
  cross.setAttribute('x1', p[0])
  cross.setAttribute('x2', p[0])
  cross.setAttribute('visibility', 'visible')
  // One dot, or one on each line (p[3]: the y of every line that week, null where it has none).
  const ys = p[3] ?? [p[1]]
  svg.querySelectorAll('.hot').forEach((hot, i) => {
    hot.setAttribute('cx', p[0])
    hot.setAttribute('cy', ys[i] ?? 0)
    hot.setAttribute('visibility', ys[i] == null ? 'hidden' : 'visible')
  })
  const tip = box.querySelector('.tip')
  tip.textContent = p[2]
  tip.hidden = false
  const tw = tip.offsetWidth || 160
  tip.style.left = `${Math.max(0, Math.min(rect.width - tw, (p[0] / 720) * rect.width - tw / 2))}px`
}

const DASH_METRICS = [
  ['weight', 'Weight'],
  ['strength', 'Strength'],
  ['workouts', 'Workouts a week'],
  ['volume', 'Volume a week'],
  ['steps', 'Steps'],
  ['kcal', 'Calories'],
  ['protein', 'Protein'],
]

/**
 * Their progress over time, one measure at a time, with the period (a ready-made one, or any two days) and (for
 * strength) the exercise to show.
 */
function dashboardCard(d) {
  const dash = (state.dash ??= { metric: 'weight', range: 90, exercise: null, from: null, to: null })
  const today = dayKey(new Date())
  const from = dash.range ? dayKey(new Date(Date.now() - dash.range * 86_400_000)) : dash.from
  const to = dash.range ? today : dash.to
  const since = new Date(`${from}T00:00:00`).getTime()
  const until = new Date(`${to}T00:00:00`).getTime() + 86_400_000
  const inPeriod = (when) => {
    const t = new Date(when).getTime()
    return t >= since && t < until
  }
  // The overview has their last year; a period that starts earlier is loaded for the chart.
  let src = d
  let waiting = ''
  if (since < Date.now() - 364 * 86_400_000) {
    const key = `${state.selected}:${from}:${to}`
    if (state.dashData?.key === key) {
      src = state.dashData
      if (src.error) waiting = `<p class="muted">${esc(src.error)}</p>`
    } else {
      waiting = '<p class="muted">Loading…</p>'
      if (state.dashLoading !== key) {
        state.dashLoading = key
        api(`/api/users/${state.selected}/progress?from=${from}&to=${to}&kcal=${d.energy?.targets?.kcal ?? 0}`)
          .then((x) => (state.dashData = { ...x, key }))
          .catch((e) => (state.dashData = { key, error: e.message }))
          .finally(() => {
            state.dashLoading = null
            render()
          })
      }
    }
  }
  const short = (t) => fmtDate(t, { day: 'numeric', month: 'short' })
  const pr = p(d)
  let chart = ''
  let headline = ''
  if (waiting) {
    chart = waiting
  } else if (dash.metric === 'weight') {
    const raw = src.weights.filter((w) => inPeriod(w.measured_at)).map((w) => ({ t: new Date(w.measured_at).getTime(), v: Number(w.weight_kg), label: short(w.measured_at) }))
    const trend = raw.map((q, i) => ({ ...q, v: raw.slice(Math.max(0, i - 6), i + 1).reduce((a, x) => a + x.v, 0) / Math.min(i + 1, 7) }))
    chart = ichart(trend, { dots: raw, goal: pr.target_weight_kg ? { v: Number(pr.target_weight_kg), label: 'target' } : null, fmt: (v) => `${fmtNum(v, 1)} kg` })
    headline = raw.length >= 2 ? `${fmtKg(raw.at(-1).v)} kg · ${raw.at(-1).v - raw[0].v >= 0 ? '+' : ''}${fmtKg(raw.at(-1).v - raw[0].v)} kg in this time` : ''
  }
  const weekly = (fn) => {
    const out = []
    const start = new Date(since)
    start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
    start.setHours(0, 0, 0, 0)
    for (let w = new Date(start); w.getTime() < Math.min(until, Date.now()); w.setDate(w.getDate() + 7)) {
      const end = new Date(w)
      end.setDate(end.getDate() + 7)
      const inWeek = src.sessions.filter((s) => inPeriod(s.started_at) && new Date(s.started_at) >= w && new Date(s.started_at) < end)
      out.push({ t: w.getTime(), v: fn(inWeek), label: `week of ${short(w)}` })
    }
    return out
  }
  if (!waiting && dash.metric === 'workouts') {
    const bars = weekly((xs) => xs.length)
    chart = ichart(bars, { bars: true, goal: { v: pr.workouts_per_week ?? 3, label: 'goal' }, fmt: (v) => fmtNum(v, 1) })
    headline = `${fmtNum(bars.reduce((a, b) => a + b.v, 0) / Math.max(1, bars.length), 1)} a week on average`
  }
  if (!waiting && dash.metric === 'volume') {
    const bars = weekly((xs) =>
      Math.round(src.sets.filter((x) => xs.some((s) => s.id === x.session_id) && !x.is_warmup).reduce((v, x) => v + Number(x.weight_kg ?? 0) * Number(x.reps ?? 0), 0)),
    )
    chart = ichart(bars, { bars: true, fmt: (v) => `${fmtNum(v)} kg` })
    headline = `${fmtNum(bars.reduce((a, b) => a + b.v, 0) / Math.max(1, bars.length))} kg a week on average`
  }
  let exercises = []
  if (!waiting && dash.metric === 'strength') {
    const byEx = new Map()
    for (const x of src.sets.filter((y) => !y.is_warmup && y.weight_kg && y.reps && inPeriod(y.performed_at))) {
      const day = dayKey(new Date(x.performed_at))
      const e1rm = Number(x.weight_kg) * (1 + Math.min(x.reps, 15) / 30)
      const m = byEx.get(x.exercise_id) ?? new Map()
      m.set(day, Math.max(m.get(day) ?? 0, e1rm))
      byEx.set(x.exercise_id, m)
    }
    exercises = [...byEx].filter(([, m]) => m.size >= 2).sort((a, b) => b[1].size - a[1].size).map(([id]) => id)
    const ex = exercises.includes(dash.exercise) ? dash.exercise : exercises[0]
    if (ex) {
      const pts = [...byEx.get(ex)].sort((a, b) => a[0].localeCompare(b[0])).map(([day, v]) => ({ t: new Date(`${day}T12:00:00`).getTime(), v, label: short(`${day}T12:00:00`) }))
      chart = ichart(pts, { fmt: (v) => `${fmtNum(v, 1)} kg` })
      headline = `${esc(exerciseName(ex))}: estimated max ${fmtNum(pts.at(-1).v, 1)} kg · ${pts.at(-1).v >= pts[0].v ? '+' : ''}${fmtNum(((pts.at(-1).v - pts[0].v) / pts[0].v) * 100)}%`
    } else chart = '<p class="muted">Not enough workouts in this time.</p>'
  }
  const daily = (rows, key, value) => rows.filter((r) => inPeriod(`${r[key]}T12:00:00`)).sort((a, b) => a[key].localeCompare(b[key])).map((r) => ({ t: new Date(`${r[key]}T12:00:00`).getTime(), v: Math.round(value(r)), label: short(`${r[key]}T12:00:00`) }))
  const average = (pts, unit = '') => (pts.length ? `${fmtNum(pts.reduce((a, b) => a + b.v, 0) / pts.length)}${unit} a day on average` : '')
  if (!waiting && dash.metric === 'steps') {
    const pts = daily(src.steps.filter((x) => x.steps > 0), 'day', (x) => x.steps)
    chart = ichart(pts, { goal: { v: pr.steps_goal ?? 7000, label: 'goal' } })
    headline = average(pts)
  }
  if (!waiting && (dash.metric === 'kcal' || dash.metric === 'protein')) {
    const pts = daily(src.foodDays ?? [], 'day', (x) => (dash.metric === 'kcal' ? x.kcal : x.protein_g))
    const target = d.energy?.targets?.[dash.metric === 'kcal' ? 'kcal' : 'protein_g']
    chart = ichart(pts, { goal: target ? { v: target, label: 'target' } : null, fmt: (v) => `${fmtNum(v)}${dash.metric === 'kcal' ? ' kcal' : ' g'}` })
    headline = average(pts, dash.metric === 'kcal' ? ' kcal' : ' g')
  }
  return `<div class="card"><h2>Progress</h2>
    <div class="row" style="margin-bottom:8px">${DASH_METRICS.map(([k, label]) => `<button class="btn small ${dash.metric === k ? '' : 'secondary'}" data-action="dash-metric" data-k="${k}">${label}</button>`).join('')}</div>
    <div class="row" style="margin-bottom:8px">${[[30, '1 month'], [90, '3 months'], [180, '6 months'], [365, '1 year']].map(([r, label]) => `<button class="btn small ${dash.range === r ? '' : 'secondary'}" data-action="dash-range" data-r="${r}">${label}</button>`).join('')}
      <label class="small">From <input type="date" id="dash-from" value="${from}" max="${to}"></label>
      <label class="small">to <input type="date" id="dash-to" value="${to}" min="${from}" max="${today}"></label>
      ${dash.metric === 'strength' && exercises.length ? `<select id="dash-exercise">${exercises.map((id) => `<option value="${esc(id)}" ${id === (exercises.includes(dash.exercise) ? dash.exercise : exercises[0]) ? 'selected' : ''}>${esc(exerciseName(id))}</option>`).join('')}</select>` : ''}</div>
    ${headline ? `<p><b>${headline}</b></p>` : ''}
    <div class="chart">${chart}</div>
    <p class="muted small">Point at the chart (or touch it) to read a day or a week.</p>
  </div>`
}

/**
 * Their daily targets over time (kept day by day; the weeks before worked out again from their logs): the calories
 * to eat as a line, the energy their body uses as dots. Told as a path, never as a judgement.
 */
function targetHistoryCard(d) {
  const h = d.targetHistory ?? []
  if (h.length < 2) return ''
  const short = (day) => fmtDate(`${day}T12:00:00`, { day: 'numeric', month: 'short' })
  const at = (day) => new Date(`${day}T12:00:00`).getTime()
  const first = h[0]
  const last = h.at(-1)
  const weeks = Math.max(1, Math.round((at(last.day) - at(first.day)) / (7 * 86_400_000)))
  const up = first.tdee && last.tdee ? last.tdee - first.tdee : 0
  const estimated = h.filter((p) => p.estimated).at(-1)
  return `<div class="card"><h2>Daily targets over time</h2>
    <p><b>${weeks} weeks on this path, since ${short(first.day)}.</b> Now: ${fmtNum(last.kcal)} kcal · protein ${fmtNum(last.protein_g)} g · carbs ${fmtNum(last.carbs_g)} g · fat ${fmtNum(last.fat_g)} g.</p>
    <div class="chart">${ichart(
      h.map((p) => ({ t: at(p.day), v: p.kcal, label: short(p.day) })),
      { dots: h.filter((p) => p.tdee).map((p) => ({ t: at(p.day), v: p.tdee })), fmt: (v) => `${fmtNum(v)} kcal` },
    )}</div>
    <p class="small muted">Line: the calories to eat. Dots: the energy their body uses (TDEE). ${up >= 50 ? `Their body now uses about ${fmtNum(up)} kcal a day more than at the start: moving more counts.` : 'The targets follow their body as it changes.'}${estimated ? ` Weeks up to ${short(estimated.day)} are worked out again from their logs, with today's settings.` : ''}</p>
    <p class="good-note"><b>They are great being on this path to health. Forza!</b></p>
  </div>`
}

function barChart(bars, goal) {
  if (!bars.length) return '<p class="muted">No steps synced yet.</p>'
  const W = 640
  const H = 140
  const max = Math.max(goal ?? 0, ...bars.map((b) => b.v)) * 1.1
  const band = (W - 20) / bars.length
  const bw = Math.min(14, band * 0.7)
  const y = (v) => 10 + (1 - v / max) * (H - 30)
  return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Daily steps">
    ${goal ? `<line x1="10" x2="${W - 10}" y1="${y(goal)}" y2="${y(goal)}" stroke="#8a847d" stroke-dasharray="4 4"/>` : ''}
    ${bars.map((b, i) => `<rect x="${10 + band * i + (band - bw) / 2}" y="${y(b.v)}" width="${bw}" height="${H - 20 - y(b.v)}" rx="2" fill="${b.v >= (goal ?? Infinity) ? 'var(--series)' : 'var(--muted-series)'}"><title>${esc(b.label)}: ${fmtNum(b.v)}</title></rect>`).join('')}
  </svg>`
}

function exerciseOptions(selected) {
  const c = state.catalogue
  if (!c) return `<option value="${esc(selected)}">${esc(selected)}</option>`
  const builtIn = [...c.builtIn].sort((a, b) => a.name.en.localeCompare(b.name.en))
  return `<optgroup label="Catalogue">${builtIn.map((e) => `<option value="${esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${esc(e.name.en)} · ${esc(e.name.it)}</option>`).join('')}</optgroup>
    <optgroup label="Custom">${c.custom.filter((e) => !e.archived || e.id === selected).map((e) => `<option value="${esc(e.id)}" ${e.id === selected ? 'selected' : ''}>${esc(e.name_en)}</option>`).join('')}</optgroup>`
}

function planView() {
  const others = state.users.filter((u) => u.id !== state.selected)
  const templates = state.plan
    .map(
      (t, ti) => `<div class="card">
      <div class="row"><input data-plan="${ti}" data-field="name" value="${esc(t.name)}" style="font-weight:700;flex:1;min-width:200px">
        <select data-plan="${ti}" data-field="weekday" title="Fixed day (optional)">${['', 0, 1, 2, 3, 4, 5, 6].map((d) => `<option value="${d}" ${String(t.weekday ?? '') === String(d) ? 'selected' : ''}>${d === '' ? 'any day (rotate)' : ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][d]}</option>`).join('')}</select>
        <span class="pill ${t.managed_by_admin ? 'good' : 'info'}">${t.managed_by_admin ? 'by you' : 'made by them'}</span></div>
      <label class="field" style="margin-top:8px">Notes<input data-plan="${ti}" data-field="notes" value="${esc(t.notes ?? '')}"></label>
      <table style="margin-top:8px"><thead><tr><th>Exercise</th><th class="num">Sets</th><th class="num">Reps min</th><th class="num">Reps max</th><th class="num">Rest s</th><th class="num">Start kg</th><th class="num" title="Same number = superset">SS</th><th title="Warm-up sets">Warm-up</th><th>Note</th><th></th></tr></thead><tbody>
      ${t.exercises
        .map(
          (e, ei) => `<tr>
          <td><select data-plan="${ti}" data-ex="${ei}" data-field="exercise_id" style="max-width:260px">${exerciseOptions(e.exercise_id)}</select></td>
          <td class="num"><input class="n" data-plan="${ti}" data-ex="${ei}" data-field="sets" value="${esc(e.sets)}"></td>
          <td class="num"><input class="n" data-plan="${ti}" data-ex="${ei}" data-field="rep_min" value="${esc(e.rep_min)}"></td>
          <td class="num"><input class="n" data-plan="${ti}" data-ex="${ei}" data-field="rep_max" value="${esc(e.rep_max)}"></td>
          <td class="num"><input class="n" data-plan="${ti}" data-ex="${ei}" data-field="rest_s" value="${esc(e.rest_s)}"></td>
          <td class="num"><input class="n" data-plan="${ti}" data-ex="${ei}" data-field="target_kg" value="${esc(e.target_kg ?? '')}"></td>
          <td class="num"><input class="n" style="width:44px" data-plan="${ti}" data-ex="${ei}" data-field="superset" value="${esc(e.superset ?? '')}"></td>
          <td><select data-plan="${ti}" data-ex="${ei}" data-field="warmup">${[['', 'auto'], ['true', 'yes'], ['false', 'no']].map(([v, l]) => `<option value="${v}" ${String(e.warmup ?? '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
          <td><input data-plan="${ti}" data-ex="${ei}" data-field="note" value="${esc(e.note ?? '')}" placeholder="cue for them"></td>
          <td class="row" style="flex-wrap:nowrap"><button class="btn secondary small" data-action="ex-up" data-plan="${ti}" data-ex="${ei}">↑</button><button class="btn secondary small" data-action="ex-down" data-plan="${ti}" data-ex="${ei}">↓</button><button class="btn danger small" data-action="ex-del" data-plan="${ti}" data-ex="${ei}">✕</button></td>
        </tr>`,
        )
        .join('')}
      </tbody></table>
      <div class="row" style="margin-top:10px">
        <button class="btn secondary" data-action="ex-add" data-plan="${ti}">+ Exercise</button>
        <span style="flex:1"></span>
        ${t.id && others.length ? `<select id="copy-to-${ti}" title="Copy this workout to">${others.map((u) => `<option value="${esc(u.id)}">${esc(u.profile?.display_name || u.email)}</option>`).join('')}</select><button class="btn secondary" data-action="tpl-copy" data-plan="${ti}">Copy to</button>` : ''}
        ${t.id ? `<button class="btn secondary" data-action="tpl-versions" data-plan="${ti}">Versions</button><button class="btn danger" data-action="tpl-del" data-plan="${ti}">Remove workout</button>` : ''}
        <button class="btn" data-action="tpl-save" data-plan="${ti}">Save</button>
      </div>
      ${state.versions?.[t.id] ? versionsList(t, ti) : ''}</div>`,
    )
    .join('')
  return `${weekCard(state.data)}${templates || '<div class="card muted">No workouts in the plan yet.</div>'}
    <div class="card row">
      <button class="btn" data-action="tpl-new">+ New workout</button>
      ${others.length ? `<span class="muted">or copy the whole plan from</span><select id="copy-from">${others.map((u) => `<option value="${esc(u.id)}">${esc(u.profile?.display_name || u.email)}</option>`).join('')}</select><button class="btn secondary" data-action="plan-copy">Copy</button>` : ''}
      <p class="muted small" style="flex-basis:100%;margin:0">Changes appear on their phone the next time they open the app. The app suggests weights automatically from their history; "Start kg" is only used the first time.</p>
    </div>`
}

function versionsList(t, ti) {
  const list = state.versions[t.id]
  if (!list.length) return '<p class="muted small" style="margin-top:10px">No earlier versions yet: every save keeps the previous one here.</p>'
  return `<h3 style="margin-top:14px">Earlier versions</h3><table><tbody>${list
    .map(
      (v) => `<tr><td>${fmtDate(v.saved_at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</td><td>${esc(v.name)}</td>
      <td class="muted small">${v.exercises.map((e) => esc(exerciseName(e.exercise_id))).join(', ')}</td>
      <td><button class="btn secondary small" data-action="tpl-restore" data-plan="${ti}" data-version="${v.id}">Restore</button></td></tr>`,
    )
    .join('')}</tbody></table>`
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']
/** yyyy-MM-dd in this computer's time zone. */
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const addDays = (d, n) => {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}

/** What is planned on a day: the plan's workouts for that weekday, less those moved away, plus those moved there (as in the app). */
function plannedOn(d, date) {
  const day = dayKey(date)
  const weekday = (date.getDay() + 6) % 7
  const own = d.templates.filter((t) => t.weekday === weekday && !d.moves.some((m) => m.template_id === t.id && m.from_day === day)).map((t) => ({ t, from: null }))
  const moved = d.moves.filter((m) => m.to_day === day).flatMap((m) => {
    const t = d.templates.find((x) => x.id === m.template_id)
    return t ? [{ t, from: m.from_day }] : []
  })
  return [...own, ...moved]
}

/** This week as on their phone, with a "Move to" for each workout still to do. */
function weekCard(d) {
  if (!d.templates.some((t) => t.weekday != null) && !d.moves.length) return ''
  const now = new Date()
  const monday = addDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), -((now.getDay() + 6) % 7))
  const today = dayKey(now)
  const rows = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i)
    const day = dayKey(date)
    const done = d.sessions.filter((s) => dayKey(new Date(s.started_at)) === day)
    const planned = plannedOn(d, date)
    const cell = done.length
      ? `<span class="ok">✓ ${done.map((s) => esc(s.name)).join(' + ')}</span>`
      : planned.length
        ? planned
            .map(({ t, from }) => {
              const own = from ?? day
              const options = Array.from({ length: 10 }, (_, k) => addDays(new Date(), k))
                .map(dayKey)
                .filter((k) => k !== day && k <= dayKey(addDays(new Date(`${own}T12:00:00`), 7)))
              return `<div class="row"><b>${esc(t.name)}</b>${from ? `<span class="muted small">moved from ${fmtDate(`${from}T12:00:00`, { weekday: 'long' })}</span>` : ''}
                ${day >= today ? `<select data-move="${esc(t.id)}" data-from="${own}"><option value="">Move to…</option>${options.map((k) => `<option value="${k}">${fmtDate(`${k}T12:00:00`, { weekday: 'long', day: 'numeric', month: 'short' })}${k === own ? ' (its usual day)' : ''}</option>`).join('')}</select>` : `<button class="btn small secondary" data-action="ses-new" data-template="${esc(t.id)}" data-day="${day}">Log it</button>`}</div>`
            })
            .join('')
        : '<span class="muted">rest</span>'
    return `<tr${day === today ? ' style="background:var(--brand-soft)"' : ''}><td><b>${WEEKDAYS[i].slice(0, 3)}</b> <span class="muted small">${fmtDate(date, { day: 'numeric', month: 'short' })}</span></td><td>${cell}</td></tr>`
  }).join('')
  return `<div class="card"><h2>This week</h2><p class="muted small">Moving a workout changes this week only: the plan keeps its days. They can do the same in the app (Train → This week → Move).</p><table><tbody>${rows}</tbody></table></div>`
}

function workoutsView(d) {
  const add = `<div class="row no-print" style="margin-bottom:12px"><button class="btn" data-action="ses-new">Log a workout</button></div>`
  if (state.sesEdit) return sessionEditor(d)
  if (!d.sessions.length) return `${add}<div class="card muted">No workouts yet.</div>`
  return `${add}<div class="card"><table><thead><tr><th>Date</th><th>Workout</th><th class="num">Minutes</th><th class="num">Sets</th><th class="num">Effort</th><th></th></tr></thead><tbody>
    ${d.sessions
      .map((s) => {
        const sets = d.sets.filter((x) => x.session_id === s.id)
        const mins = s.finished_at ? Math.round((new Date(s.finished_at) - new Date(s.started_at)) / 60000) : null
        const byEx = new Map()
        for (const x of sets) byEx.set(x.exercise_id, [...(byEx.get(x.exercise_id) ?? []), x])
        const detail = [...byEx]
          .map(([id, xs]) => `<div><b>${esc(exerciseName(id))}</b>: ${xs.map((x) => (x.weight_kg ? `${fmtNum(x.weight_kg, 2)}×` : '') + (x.reps ?? `${x.duration_s ?? 0}s`)).join(', ')}</div>`)
          .join('')
        return `<tr><td>${fmtDate(s.started_at)}</td><td><details><summary>${esc(s.name)}</summary><div class="small" style="margin-top:6px">${detail}${s.notes ? `<p class="muted">“${esc(s.notes)}”</p>` : ''}</div></details></td><td class="num">${mins ?? '—'}</td><td class="num">${sets.length}</td><td class="num">${s.effort ?? '—'}/10</td>
          <td class="no-print"><div class="row"><button class="btn small secondary" data-action="ses-edit" data-id="${s.id}">Change</button><button class="btn small danger" data-action="ses-del" data-id="${s.id}">Delete</button></div></td></tr>`
      })
      .join('')}
  </tbody></table></div>`
}

const exerciseKind = (id) => state.catalogue?.builtIn.find((x) => x.id === id)?.kind ?? state.catalogue?.custom.find((x) => x.id === id)?.kind ?? 'reps'

function sessionEditor(d) {
  const e = state.sesEdit
  const cell = (ei, si, k, step) => `<td class="num"><input class="n" type="number" min="0" step="${step}" data-ses-ex="${ei}" data-ses-set="${si}" data-field="${k}" value="${e.exercises[ei].sets[si][k] ?? ''}"></td>`
  return `<div class="card" id="ses-editor"><h2>${e.id ? 'Change the workout' : 'Log a workout'}</h2>
    ${e.source && !['app', 'coach'].includes(e.source) ? '<p class="small pill info">This workout came from another app: a new sync may replace your changes.</p>' : ''}
    <div class="grid2">
      <label class="field">When <input type="datetime-local" data-ses-field="at" value="${esc(e.at)}"></label>
      <label class="field">Minutes <input type="number" min="1" data-ses-field="minutes" value="${esc(e.minutes)}"></label>
      <label class="field">Name <input data-ses-field="name" value="${esc(e.name)}"></label>
      <label class="field">From their plan <select data-ses-field="template_id"><option value="">—</option>${d.templates.map((t) => `<option value="${t.id}" ${e.template_id === t.id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label>
    </div>
    ${e.exercises
      .map(
        (x, ei) => `<div style="margin-top:12px"><div class="row"><select data-ses-ex="${ei}" data-field="exercise_id" style="flex:1">${exerciseOptions(x.exercise_id)}</select><button class="btn small danger" data-action="ses-ex-del" data-i="${ei}">Remove exercise</button></div>
        <table><thead><tr><th>Set</th><th class="num">kg</th><th class="num">${exerciseKind(x.exercise_id) === 'time' || exerciseKind(x.exercise_id) === 'cardio' ? 'Seconds' : 'Reps'}</th><th></th></tr></thead><tbody>
          ${x.sets
            .map(
              (st, si) => `<tr><td>${st.is_warmup ? '<span class="warn">W</span>' : si + 1 - x.sets.slice(0, si).filter((y) => y.is_warmup).length}</td>${cell(ei, si, 'weight_kg', 0.25)}${
                exerciseKind(x.exercise_id) === 'time' || exerciseKind(x.exercise_id) === 'cardio' ? cell(ei, si, 'duration_s', 1) : cell(ei, si, 'reps', 1)
              }<td><button class="btn small secondary" data-action="ses-set-del" data-i="${ei}" data-j="${si}" ${x.sets.length > 1 ? '' : 'disabled'}>✕</button></td></tr>`,
            )
            .join('')}
        </tbody></table><button class="btn small secondary" data-action="ses-set-add" data-i="${ei}">+ Set</button></div>`,
      )
      .join('')}
    <div class="row" style="margin-top:12px"><button class="btn small secondary" data-action="ses-ex-add">+ Exercise</button></div>
    <div class="grid2" style="margin-top:12px">
      <label class="field">Effort (1–10)<input type="number" min="1" max="10" data-ses-field="effort" value="${esc(e.effort ?? '')}"></label>
      <label class="field">Notes<input data-ses-field="notes" value="${esc(e.notes ?? '')}"></label>
    </div>
    <div class="row" style="margin-top:12px"><button class="btn" data-action="ses-save">Save</button><button class="btn secondary" data-action="ses-cancel">Cancel</button></div>
  </div>`
}

/** A plan's workout with the sets they did last time (or the plan's numbers), ready to change. */
function setsFromTemplate(d, t) {
  return t.exercises.map((te) => {
    const lastSession = d.sessions.find((s) => d.sets.some((x) => x.session_id === s.id && x.exercise_id === te.exercise_id))
    const last = lastSession ? d.sets.filter((x) => x.session_id === lastSession.id && x.exercise_id === te.exercise_id && !x.is_warmup) : []
    return {
      exercise_id: te.exercise_id,
      sets: Array.from({ length: Math.max(1, te.sets) }, (_, i) => ({ weight_kg: last[i]?.weight_kg ?? te.target_kg ?? null, reps: last[i]?.reps ?? te.rep_min, duration_s: last[i]?.duration_s ?? null, is_warmup: false })),
    }
  })
}

async function sessionAction(action, btn) {
  const d = state.data
  const e = state.sesEdit
  if (action === 'ses-new') {
    const t = d.templates.find((x) => x.id === btn.dataset.template) ?? null
    const day = btn.dataset.day
    state.tab = 'workouts'
    state.sesEdit = { id: null, source: null, at: day ? `${day}T18:00` : localInput(new Date()), minutes: 45, name: t?.name ?? 'Workout', template_id: t?.id ?? '', effort: '', notes: '', exercises: t ? setsFromTemplate(d, t) : [] }
  }
  if (action === 'ses-edit') {
    const s = d.sessions.find((x) => x.id === btn.dataset.id)
    const byOrder = new Map()
    for (const x of d.sets.filter((y) => y.session_id === s.id).sort((a, b) => a.exercise_order - b.exercise_order || a.set_index - b.set_index)) {
      const ex = byOrder.get(x.exercise_order) ?? { exercise_id: x.exercise_id, sets: [] }
      ex.sets.push({ weight_kg: x.weight_kg, reps: x.reps, duration_s: x.duration_s, is_warmup: x.is_warmup })
      byOrder.set(x.exercise_order, ex)
    }
    const minutes = s.finished_at ? Math.max(1, Math.round((new Date(s.finished_at) - new Date(s.started_at)) / 60000)) : 45
    state.sesEdit = { id: s.id, source: s.source, at: localInput(s.started_at), minutes, name: s.name, template_id: s.template_id ?? '', effort: s.effort ?? '', notes: s.notes ?? '', exercises: [...byOrder.values()] }
  }
  if (action === 'ses-cancel') state.sesEdit = null
  if (action === 'ses-ex-add') e.exercises.push({ exercise_id: state.catalogue?.builtIn[0]?.id ?? 'goblet_squat', sets: [{ weight_kg: null, reps: null, duration_s: null, is_warmup: false }] })
  if (action === 'ses-ex-del') e.exercises.splice(Number(btn.dataset.i), 1)
  if (action === 'ses-set-add') {
    const sets = e.exercises[Number(btn.dataset.i)].sets
    sets.push({ ...(sets.at(-1) ?? {}), is_warmup: false })
  }
  if (action === 'ses-set-del') e.exercises[Number(btn.dataset.i)].sets.splice(Number(btn.dataset.j), 1)
  if (action === 'ses-del') {
    const s = d.sessions.find((x) => x.id === btn.dataset.id)
    if (!confirm(`Delete “${s?.name ?? 'this workout'}” of ${fmtDate(s?.started_at)}? It disappears from their phone too.`)) return
    await api(`/api/sessions/${btn.dataset.id}`, { method: 'DELETE' })
    toast('Workout deleted')
    return selectUser(state.selected)
  }
  if (action === 'ses-save') {
    const body = { ...e, started_at: new Date(e.at).toISOString() }
    if (e.id) await api(`/api/sessions/${e.id}`, { method: 'PUT', body })
    else await api(`/api/users/${state.selected}/sessions`, { method: 'POST', body })
    state.sesEdit = null
    toast(e.id ? 'Workout changed' : 'Workout logged')
    return selectUser(state.selected)
  }
  render()
}

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack']
const NUTRIENTS = ['kcal', 'protein_g', 'carbs_g', 'fat_g', 'fiber_g', 'sugar_g']
// Known for some foods only: blank means not known.
const OPTIONAL_NUTRIENTS = ['satfat_g', 'salt_g']
// Meals logged by another app come back from there at the next sync: they are changed in that app.
const syncedMeal = (f) => f.source === 'health_connect' || f.source === 'apple_health' || (f.source === 'import' && Boolean(f.origin))

function foodView(d) {
  // Meals ticked here go to another person's food log ("Copy to"), synced ones included.
  const others = state.users.filter((u) => u.id !== state.selected)
  const copy = others.length
    ? `<span style="flex:1"></span><span class="muted small">Ticked meals:</span><select id="meal-copy-to" title="Copy the ticked meals to">${others.map((u) => `<option value="${esc(u.id)}">${esc(u.profile?.display_name || u.email)}</option>`).join('')}</select><button class="btn secondary" data-action="meal-copy">Copy to</button>`
    : ''
  // Foods copied from a meal (anyone's) go into a new meal, or into any meal with Change.
  const clip = state.mealClip
  const paste = clip ? `<button class="btn secondary" data-action="meal-paste-new">Paste as a new meal</button>` : ''
  const copied = clip
    ? `<div class="note small row no-print" style="margin-bottom:12px"><span style="flex:1">📋 Copied ${clipText(clip)}: ${esc(clip.items.map((i) => (Number(i.grams) > 0 ? `${i.name} ${fmtNum(i.grams)} g` : i.name)).join(', '))}. Paste ${clip.items.length === 1 ? 'it' : 'them'} as a new meal, or with Change into a meal.</span><button class="btn small secondary" data-action="meal-clip-clear">Clear</button></div>`
    : ''
  const add = `<div class="row no-print" style="margin-bottom:12px"><button class="btn" data-action="meal-new">Add a meal</button>${paste}${d.food.length ? copy : ''}</div>${copied}`
  const editor = state.mealEdit ? mealEditor(d) : ''
  if (!d.food.length) return `${editor}${state.mealEdit ? '' : add}<div class="card muted">No meals logged in the last 30 days.</div>`
  return `${editor}${state.mealEdit ? '' : add}<div class="card"><table><thead><tr><th class="no-print"></th><th></th><th>When</th><th>Meal</th><th class="num">kcal</th><th class="num">P / C / F</th><th class="num">Score (fat loss · muscle)</th><th></th></tr></thead><tbody>
    ${d.food
      .map(
        (f) => `<tr><td class="no-print"><input type="checkbox" data-meal-pick="${f.id}" aria-label="Tick to copy"></td><td>${f.photo_path ? `<img class="thumb" data-photo="${esc(f.photo_path)}" alt="">` : ''}</td>
        <td style="white-space:nowrap">${fmtDate(f.eaten_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}<div class="muted small">${esc(f.meal)}</div></td>
        <td>${esc(f.title)}${Number(f.eaten_share ?? 1) !== 1 ? ` <span class="muted small">· ${Math.round(Number(f.eaten_share) * 100)}% eaten</span>` : ''}${f.ai_notes ? `<div class="muted small">${esc(f.ai_notes)}</div>` : ''}</td>
        <td class="num">${fmtNum(f.kcal)}</td><td class="num">${fmtNum(f.protein_g)} / ${fmtNum(f.carbs_g)} / ${fmtNum(f.fat_g)}</td>
        <td class="num">${f.score_fat_loss ?? '—'} · ${f.score_muscle_gain ?? '—'}</td>
        <td class="no-print"><div class="row" style="flex-wrap:nowrap"><button class="btn small secondary" style="white-space:nowrap" data-action="meal-copy-foods" data-id="${f.id}" title="Copy this meal's foods, to paste into another meal">Copy foods</button>${
          syncedMeal(f)
            ? `<span class="muted small">From ${esc(f.origin || 'Health Connect')}: change it there</span>`
            : `<button class="btn small secondary" data-action="meal-edit" data-id="${f.id}">Change</button><button class="btn small danger" data-action="meal-del" data-id="${f.id}">Delete</button>`
        }</div></td></tr>`,
      )
      .join('')}
  </tbody></table></div>`
}

/** yyyy-MM-ddTHH:mm in this computer's time zone, for a datetime-local field. */
function localInput(d) {
  const t = new Date(d)
  return new Date(t.getTime() - t.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
}

/** Nutrients per gram, so a new amount scales the food (none for a food without grams; salt only when known). */
function withPer(item) {
  const grams = Number(item.grams) || 0
  const per = grams > 0 ? Object.fromEntries(NUTRIENTS.map((k) => [k, (Number(item[k]) || 0) / grams])) : null
  if (per) for (const k of OPTIONAL_NUTRIENTS) per[k] = item[k] == null || item[k] === '' ? null : Number(item[k]) / grams
  return { ...item, per }
}

const nutrientValue = (k, v) => (k === 'kcal' ? Math.round(v) : Math.round(v * 10) / 10)

function mealTotalsText() {
  const t = Object.fromEntries(NUTRIENTS.map((k) => [k, state.mealEdit.items.reduce((s, i) => s + (Number(i[k]) || 0), 0)]))
  const salted = state.mealEdit.items.filter((i) => i.salt_g != null && i.salt_g !== '')
  const salt = salted.length ? ` · salt ${fmtNum(salted.reduce((s, i) => s + Number(i.salt_g), 0), 2)} g` : ''
  const sat = state.mealEdit.items.filter((i) => i.satfat_g != null && i.satfat_g !== '')
  const satfat = sat.length ? ` · saturated fat ${fmtNum(sat.reduce((s, i) => s + Number(i.satfat_g), 0), 1)} g` : ''
  return `Total: ${fmtNum(t.kcal)} kcal · protein ${fmtNum(t.protein_g, 1)} g · carbs ${fmtNum(t.carbs_g, 1)} g · fat ${fmtNum(t.fat_g, 1)} g · fibre ${fmtNum(t.fiber_g, 1)} g${satfat}${salt}`
}

function mealEditor(d) {
  const m = state.mealEdit
  const lang = d.profile?.locale === 'it' ? 'it' : 'en'
  const cell = (i, k, step) => `<td class="num"><input class="n" type="number" min="0" step="${step}" data-meal-item="${i}" data-field="${k}" value="${m.items[i][k] ?? (OPTIONAL_NUTRIENTS.includes(k) ? '' : 0)}"${OPTIONAL_NUTRIENTS.includes(k) ? ' placeholder="—"' : ''}></td>`
  return `<div class="card" id="meal-editor"><h2>${m.id ? 'Change the meal' : 'Add a meal'}</h2>
    <div class="grid2">
      <label class="field">Meal <select data-meal-field="meal">${MEALS.map((x) => `<option value="${x}"${m.meal === x ? ' selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="field">When <input type="datetime-local" data-meal-field="at" value="${esc(m.at)}"></label>
      <label class="field">Name <input data-meal-field="title" value="${esc(m.title)}" placeholder="The foods' names if empty"></label>
    </div>
    <table style="margin-top:10px"><thead><tr><th></th><th>Food</th><th class="num">Grams</th><th class="num">kcal</th><th class="num">Protein</th><th class="num">Carbs</th><th class="num">Fat</th><th class="num">Fibre</th><th class="num">Sat. fat</th><th class="num">Salt</th><th></th></tr></thead><tbody>
      ${m.items
        .map(
          (it, i) => `<tr><td><input type="checkbox" data-meal-copy="${i}"${it.pick ? ' checked' : ''} aria-label="Tick to copy ${esc(it.name)}"></td><td><input data-meal-item="${i}" data-field="name" value="${esc(it.name)}" style="width:100%;min-width:180px"></td>
          ${cell(i, 'grams', 1)}${cell(i, 'kcal', 1)}${cell(i, 'protein_g', 0.1)}${cell(i, 'carbs_g', 0.1)}${cell(i, 'fat_g', 0.1)}${cell(i, 'fiber_g', 0.1)}${cell(i, 'satfat_g', 0.1)}${cell(i, 'salt_g', 0.01)}
          <td><button class="btn small danger" data-action="meal-item-del" data-i="${i}" aria-label="Remove">✕</button></td></tr>`,
        )
        .join('')}
    </tbody></table>
    <p class="small" id="meal-totals">${mealTotalsText()}</p>
    <p class="small muted">Changing the grams changes the food's calories and nutrients with them.</p>
    <div class="row small">Whole meal: ${[0.5, 0.75, 1.25, 1.5, 2].map((f) => `<button class="btn small secondary" data-action="meal-scale" data-f="${f}">× ${fmtNum(f, 2)}</button>`).join('')}</div>
    <div class="row small" style="margin-top:6px">Foods: <button class="btn small secondary" data-action="meal-copy-picked">Copy</button>${
      state.mealClip ? `<button class="btn small secondary" data-action="meal-paste">Paste ${foodsText(state.mealClip.items.length)}</button>` : ''
    }<span class="muted">Copy takes the ticked foods, or all of them, to paste into any meal of anyone.${state.mealClip ? ` Copied: ${clipText(state.mealClip)}.` : ''}</span></div>
    <div class="row" style="margin-top:10px">
      <input list="food-table" id="meal-food" placeholder="Add a food or a meal logged before (English or Italian)" style="flex:1;min-width:220px">
      <input class="n" type="number" min="1" id="meal-food-g" placeholder="g">
      <button class="btn small" data-action="meal-add-food">Add</button>
      <button class="btn small secondary" data-action="meal-add-other">Add another food</button>
    </div>
    <datalist id="food-table">${[...foodChoices(lang)].map(([value, c]) => `<option value="${esc(value)}">${esc(c.label)}</option>`).join('')}</datalist>
    <p class="small muted">The list has the app's food table, the family's foods and the meals the family logged before: a meal adds all of its foods.</p>
    <p class="small muted">The app works out the meal's score again, from the new amounts and the person's own calorie target.</p>
    <div class="row"><button class="btn" data-action="meal-save">Save</button><button class="btn secondary" data-action="meal-cancel">Cancel</button></div>
  </div>`
}

/**
 * What the food field offers, by the text it puts in the field: the app's table, the family's food database,
 * then the meals the family logged before ("Caffè con zucchero"). A name already taken gets what it is after it.
 */
function foodChoices(lang) {
  const out = new Map()
  const add = (value, choice) => {
    const v = out.has(value) ? `${value} · ${choice.kind === 'meal' ? 'meal' : 'family'}` : value
    if (!out.has(v)) out.set(v, choice)
  }
  for (const f of state.foods ?? []) add(f.name[lang], { kind: 'table', food: f, label: `${f.name[lang === 'it' ? 'en' : 'it']} · ${f.kcal} kcal/100 g` })
  for (const f of state.picks?.foods ?? []) {
    const name = f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? `${f.name} (${f.brand})` : f.name
    add(name, { kind: 'family', food: f, label: `${f.source === 'recipe' ? 'family recipe' : 'family food'} · ${Math.round(f.kcal)} kcal/100 g` })
  }
  for (const meal of state.picks?.meals ?? []) {
    const foods = meal.items.map((i) => i.name).filter((n) => n !== meal.title)
    add(meal.title, { kind: 'meal', meal, label: `meal logged ${meal.uses} ${meal.uses === 1 ? 'time' : 'times'} · ${Math.round(meal.kcal)} kcal${foods.length ? ` · ${foods.join(', ')}` : ''}` })
  }
  return out
}

/** A meal's foods; a meal logged with its totals only is one food with those totals. */
function mealFoods(f) {
  if (f.items?.length) return f.items
  return [{ name: f.title, grams: 0, ...Object.fromEntries(NUTRIENTS.map((k) => [k, Number(f[k]) || 0])), ...Object.fromEntries(OPTIONAL_NUTRIENTS.map((k) => [k, f[k] == null ? null : Number(f[k])])) }]
}

const foodsText = (n) => `${n} ${n === 1 ? 'food' : 'foods'}`

/** What was copied: "3 foods from Gabriele's lunch on 5 Nov (“Pasta al pomodoro”)". */
const clipText = (c) => `${foodsText(c.items.length)} from ${esc(c.who)}’s ${c.meal} on ${fmtDate(c.at, { day: 'numeric', month: 'short' })}${c.title ? ` (“${esc(c.title)}”)` : ''}`

/**
 * Foods copied from a meal, kept while the coach moves between people, to paste into any meal. The meal's name
 * goes with them only when all of its foods do.
 */
function copyFoods(items, { meal, at, title }) {
  const who = state.users.find((u) => u.id === state.selected)
  state.mealClip = { who: who?.profile?.display_name || who?.email || 'someone', meal, at, title: title?.trim() || null, items: items.map(({ per: _per, pick: _pick, ...i }) => ({ ...i })) }
  toast(`Copied ${foodsText(items.length)}: paste ${items.length === 1 ? 'it' : 'them'} into any meal`)
}

/** A food with its amount (and its nutrients) times k. */
function scaledItem(it, k) {
  const out = { ...it, grams: Math.round((Number(it.grams) || 0) * k) }
  for (const n of NUTRIENTS) out[n] = nutrientValue(n, (Number(it[n]) || 0) * k)
  if (it.salt_g != null && it.salt_g !== '') out.salt_g = Math.round(Number(it.salt_g) * k * 100) / 100
  if (it.satfat_g != null && it.satfat_g !== '') out.satfat_g = nutrientValue('satfat_g', Number(it.satfat_g) * k)
  return out
}

async function mealAction(action, btn) {
  const m = state.mealEdit
  if (action === 'meal-new' || action === 'meal-edit' || action === 'meal-paste-new') {
    state.foods ??= await api('/api/foods')
    // The family's foods and meals change with every meal logged: read again each time.
    state.picks = await api(`/api/users/${state.selected}/food-picks`).catch(() => state.picks ?? null)
    const f = action === 'meal-edit' ? state.data.food.find((x) => x.id === btn.dataset.id) : null
    // Pasted as a new meal: the copied foods, as the same meal of the day, now.
    const clip = action === 'meal-paste-new' ? state.mealClip : null
    const items = f ? mealFoods(f) : (clip?.items ?? [])
    state.mealEdit = { id: f?.id ?? null, meal: f?.meal ?? clip?.meal ?? 'snack', at: localInput(f?.eaten_at ?? new Date()), title: f?.title ?? clip?.title ?? '', items: items.map(withPer) }
    render()
    return document.getElementById('meal-editor')?.scrollIntoView({ behavior: 'smooth' })
  }
  if (action === 'meal-copy-foods') {
    const f = state.data.food.find((x) => x.id === btn.dataset.id)
    if (f) copyFoods(mealFoods(f), { meal: f.meal, at: f.eaten_at, title: f.title })
  }
  if (action === 'meal-copy-picked') {
    const picked = m.items.filter((i) => i.pick)
    if (!m.items.length) return toast('Add a food first')
    copyFoods(picked.length ? picked : m.items, { meal: m.meal, at: m.at, title: picked.length && picked.length < m.items.length ? null : m.title })
    for (const i of m.items) delete i.pick
  }
  if (action === 'meal-paste') {
    // Into an empty meal, a whole meal brings its name too.
    if (!m.items.length && !m.title.trim() && state.mealClip.title) m.title = state.mealClip.title
    m.items.push(...state.mealClip.items.map(withPer))
  }
  if (action === 'meal-clip-clear') state.mealClip = null
  if (action === 'meal-cancel') state.mealEdit = null
  if (action === 'meal-item-del') m.items.splice(Number(btn.dataset.i), 1)
  if (action === 'meal-add-other') m.items.push(withPer({ name: '', grams: 100, kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fiber_g: 0, sugar_g: 0 }))
  if (action === 'meal-scale') m.items = m.items.map((it) => withPer(scaledItem(it, Number(btn.dataset.f))))
  if (action === 'meal-add-food') {
    const lang = state.data.profile?.locale === 'it' ? 'it' : 'en'
    const typed = document.getElementById('meal-food').value.trim()
    const choices = foodChoices(lang)
    const choice = choices.get(typed) ?? [...choices].find(([v]) => v.toLowerCase() === typed.toLowerCase())?.[1] ?? state.foods.find((f) => [f.name.en, f.name.it].some((n) => n.toLowerCase() === typed.toLowerCase()))
    if (!choice) return toast('Choose a food or a meal from the list')
    const grams = Number(document.getElementById('meal-food-g').value) || 0
    if (choice.kind === 'meal') {
      // All of the meal's foods; with grams, the whole meal scaled to that weight.
      const total = choice.meal.items.reduce((s, i) => s + (Number(i.grams) || 0), 0)
      const k = grams && total ? grams / total : 1
      for (const it of choice.meal.items) m.items.push(withPer(scaledItem(it, k)))
      if (!m.title.trim()) m.title = choice.meal.title
    } else if (choice.kind === 'family') {
      // The family database's values are per 100 g; the food counts as used again, not copied.
      const f = choice.food
      const g = grams || f.portion_g || 100
      const name = f.brand && !f.name.toLowerCase().includes(f.brand.toLowerCase()) ? `${f.name} (${f.brand})` : f.name
      m.items.push(withPer({ name, grams: g, ...Object.fromEntries(NUTRIENTS.map((n) => [n, nutrientValue(n, ((Number(f[n]) || 0) * g) / 100)])), salt_g: f.salt_g == null ? null : Math.round(Number(f.salt_g) * g) / 100, satfat_g: f.satfat_g == null ? null : nutrientValue('satfat_g', (Number(f.satfat_g) * g) / 100), food_id: f.id }))
    } else {
      const food = choice.food ?? choice
      const g = grams || food.portion
      // The table's values are per 100 g.
      const per100 = { kcal: food.kcal, protein_g: food.protein, carbs_g: food.carbs, fat_g: food.fat, fiber_g: food.fiber, sugar_g: food.sugar }
      m.items.push(withPer({ name: food.name[lang], grams: g, ...Object.fromEntries(NUTRIENTS.map((n) => [n, nutrientValue(n, (per100[n] * g) / 100)])), salt_g: Math.round((food.salt ?? 0) * g) / 100, satfat_g: nutrientValue('satfat_g', ((food.satfat ?? 0) * g) / 100), builtin: food.id }))
    }
  }
  if (action === 'meal-save') {
    if (!m.items.length) return toast('Add at least one food')
    const body = { meal: m.meal, eaten_at: new Date(m.at).toISOString(), title: m.title, items: m.items.map(({ per: _per, pick: _pick, ...i }) => i) }
    if (m.id) await api(`/api/food/${m.id}`, { method: 'PUT', body })
    else await api(`/api/users/${state.selected}/food`, { method: 'POST', body })
    state.mealEdit = null
    toast(m.id ? 'Meal changed' : 'Meal added')
    return reloadFood()
  }
  if (action === 'meal-copy') {
    const ids = [...app.querySelectorAll('[data-meal-pick]:checked')].map((el) => el.dataset.mealPick)
    if (!ids.length) return toast('Tick the meals to copy first')
    const select = document.getElementById('meal-copy-to')
    const name = select.selectedOptions[0]?.textContent
    if (!confirm(`Copy ${ids.length === 1 ? 'this meal' : `these ${ids.length} meals`} to ${name}'s food log, at the same time? ${name} can change or delete the copy.`)) return
    const r = await api(`/api/users/${state.selected}/copy-meals`, { method: 'POST', body: { to: select.value, ids } })
    for (const el of app.querySelectorAll('[data-meal-pick]:checked')) el.checked = false
    return toast(`Copied ${r.copied} ${r.copied === 1 ? 'meal' : 'meals'} to ${name}`)
  }
  if (action === 'meal-del') {
    const f = state.data.food.find((x) => x.id === btn.dataset.id)
    if (!confirm(`Delete “${f?.title ?? 'this meal'}”? It disappears from their phone too.`)) return
    await api(`/api/food/${btn.dataset.id}`, { method: 'DELETE' })
    toast('Meal deleted')
    return reloadFood()
  }
  render()
}

/** Shows the food log again after a change, keeping any unsaved change to the plan. */
async function reloadFood() {
  const d = await api(`/api/users/${state.selected}`)
  state.data.food = d.food
  render()
  loadPhotos()
}

/** A grams change scales that food; a nutrient typed in becomes its new value per gram. */
function mealItemInput(el) {
  const i = Number(el.dataset.mealItem)
  const it = state.mealEdit.items[i]
  const k = el.dataset.field
  if (k === 'name') {
    it.name = el.value
    return
  }
  const v = Math.max(0, Number(el.value) || 0)
  it[k] = OPTIONAL_NUTRIENTS.includes(k) && el.value === '' ? null : v
  if (k === 'grams' && it.per) {
    for (const n of [...NUTRIENTS, ...OPTIONAL_NUTRIENTS]) {
      if (it.per[n] == null) continue
      it[n] = n === 'salt_g' ? Math.round(it.per[n] * v * 100) / 100 : nutrientValue(n, it.per[n] * v)
      const field = app.querySelector(`[data-meal-item="${i}"][data-field="${n}"]`)
      if (field) field.value = it[n]
    }
  } else it.per = withPer(it).per
  document.getElementById('meal-totals').textContent = mealTotalsText()
}

const EXPERIMENTS = {
  breakfast_protein: 'If I have breakfast, then I add a Greek yogurt or an egg.',
  protein_lunch_dinner: 'If I make lunch or dinner, then the protein goes on the plate first.',
  snack_swap: 'If I get hungry in the afternoon, then yogurt, fruit or nuts instead of biscuits or snacks.',
  whole_day: 'If I go shopping, then real food instead of packaged products.',
}
const shortDay = (day) => fmtDate(`${day}T12:00:00`, { day: 'numeric', month: 'short' })
const dayRange = (a, b) => (a === b ? shortDay(a) : `${shortDay(a)} – ${shortDay(b)}`)

/** One alert, in words: what the app said, and how it went. */
function alertItem(a) {
  const x = a.detail
  const when = `${dayRange(a.from, a.to)} · ${a.days} ${a.days === 1 ? 'day' : 'days'}${a.ongoing ? ' · <span class="pill info">showing now</span>' : ''}`
  let icon, title, body, tone
  if (x.kind === 'payback') {
    const ok = x.plan.filter((p) => p.state === 'done').length
    const past = x.plan.filter((p) => p.state === 'done' || p.state === 'missed').length
    icon = '🔥'
    tone = past === 0 ? 'info' : ok === past ? 'good' : ok ? 'info' : 'warn'
    title = `Over the target ${x.streak.length} days in a row (${dayRange(x.streak[0], x.streak.at(-1))}): +${fmtNum(x.surplus)} kcal`
    body = `Asked for 3 lighter days, paying back ${fmtNum(x.paidBack)} kcal:<ul class="tight">${x.plan
      .map((p) => `<li>${shortDay(p.day)}: ${fmtNum(p.kcal)} kcal (usual ${fmtNum(p.usual)}) → ${p.state === 'next' ? 'to come' : `ate ${fmtNum(p.eaten)}${p.state === 'today' ? ' so far' : ''} ${p.state === 'done' ? '✓' : p.state === 'missed' ? (p.eaten ? '✗ over' : '✗ nothing logged') : ''}`}</li>`)
      .join('')}</ul>${past ? `<b>${ok} of ${past}</b> lighter ${past === 1 ? 'day' : 'days'} kept.` : ''}`
  } else if (x.kind === 'protein_short' || x.kind === 'kcal_short') {
    const unit = x.kind === 'protein_short' ? 'g' : 'kcal'
    icon = x.kind === 'protein_short' ? '🥚' : '🍽️'
    tone = 'warn'
    title = x.kind === 'protein_short' ? 'Short of protein' : 'Short of calories'
    body = `Days short ate about ${fmtNum(x.eaten)} ${unit} (target ${fmtNum(x.target)} ${unit}), up to ${x.worstShort} of the last 3 days. The app suggested foods to catch up.`
  } else if (x.kind === 'protein_run') {
    icon = '🏅'
    tone = 'good'
    title = `On protein ${x.best} days in a row`
    body = 'A badge next to them in the family; the family coach\'s Home suggested cheering them.'
  } else if (x.kind === 'repeat_meal') {
    icon = '🔁'
    tone = 'info'
    title = `«${esc(x.title)}» at ${esc(x.meal)}, ${x.times} times in 7 days`
    body = x.processed && x.protein >= x.aim * 0.8 ? 'Processed foods in it. "Upgrade the usual" suggested a better version.' : `${fmtNum(x.protein)} g of protein, about ${fmtNum(x.aim)} g expected for that meal. "Upgrade the usual" suggested one food to add.`
  } else if (x.kind === 'processed') {
    icon = '🏭'
    tone = 'info'
    title = `Processed foods in ${x.meals} meals on ${x.days} days (2 weeks)`
    body = `${x.names.map(esc).join(', ')}. The app suggested swaps.`
  } else {
    icon = '🧪'
    const tried = x.done ?? 0
    tone = a.ongoing ? 'info' : tried >= 5 ? 'good' : 'warn'
    title = `7-day experiment: ${esc(EXPERIMENTS[x.action] ?? x.action)}`
    body = a.ongoing ? `Day ${a.days} of 7: said done on ${tried} of ${x.checked} days asked so far.` : `Said done on ${tried} of 7 days.`
  }
  return `<li class="alert alert-${tone}"><div class="alert-icon" aria-hidden="true">${icon}</div><div><div class="small muted">${when}</div><b>${title}</b><div class="small">${body}</div></div></li>`
}

/** The messages and alarms their app showed, replayed from what they logged. */
function alertsView(d) {
  const a = state.alerts?.[state.selected]
  if (!a) return '<div class="card muted">Replaying 8 weeks of their logs…</div>'
  if (a.error) return `<div class="card">Could not load the alerts: ${esc(a.error)}</div>`
  const count = (k) => a.alerts.filter((x) => x.kind === k)
  const days = (k) => count(k).reduce((s, x) => s + x.days, 0)
  const pb = count('payback')
  const kept = pb.flatMap((x) => x.detail.plan).filter((p) => p.state === 'done').length
  const due = pb.flatMap((x) => x.detail.plan).filter((p) => p.state === 'done' || p.state === 'missed').length
  const best = Math.max(0, ...count('protein_run').map((x) => x.detail.best))
  const tiles = [
    ['Days over (3+ in a row)', pb.length ? `${pb.length}×` : 'none', due ? `${kept} of ${due} lighter days kept` : ''],
    ['Short of protein', days('protein_short') ? `${days('protein_short')} days` : 'never', 'days the catch-up card asked'],
    ['Best protein run', best ? `${best} days` : '—', `${count('protein_run').length} ${count('protein_run').length === 1 ? 'run' : 'runs'} of 3+ days`],
    ['Same meal again', count('repeat_meal').length ? `${count('repeat_meal').length} ${count('repeat_meal').length === 1 ? 'meal' : 'meals'}` : 'none', 'low in protein or processed'],
  ]
  const list = a.alerts.map(alertItem).join('')
  return `<div class="card">
      <h2>Alerts, last 8 weeks</h2>
      <p class="muted small">What their app told ${esc(p(d).display_name || 'them')}, replayed day by day from what they logged, with the app's own rules (each card as it was in the morning). They may have closed a card without reading it.${a.nudgesOff ? ' <b>They turned the protein nudges off in Settings</b>: the protein run, same meal and experiment cards did not show.' : ''}${a.driver ? ` What matters most to them: <b>${esc(a.driver)}</b>.` : ''}</p>
      <div class="tiles">${tiles.map(([l, v, h]) => `<div class="tile"><div class="label">${l}</div><div class="value" style="font-size:18px">${v}</div><div class="small muted">${h}</div></div>`).join('')}</div>
    </div>
    <div class="card">${list ? `<ul class="alerts">${list}</ul>` : '<p class="muted">No alerts in the last 8 weeks.</p>'}</div>`
}

async function loadAlerts(id) {
  state.alerts ??= {}
  try {
    state.alerts[id] = await api(`/api/users/${id}/alerts`)
  } catch (e) {
    state.alerts[id] = { error: e.message }
  }
  if (state.selected === id && state.tab === 'alerts') render()
}

function checkinsView(d) {
  if (!d.checkins.length) return '<div class="card muted">No check-ins yet.</div>'
  const face = (n) => (n ? ['😫', '😕', '😐', '🙂', '😄'][n - 1] : '—')
  return `<div class="card"><table><thead><tr><th>Date</th><th>Energy</th><th>Sleep</th><th>Mood</th><th class="num">Waist</th><th>Notes</th></tr></thead><tbody>
    ${d.checkins.map((c) => `<tr><td>${fmtDate(c.created_at)}</td><td>${face(c.energy)}</td><td>${face(c.sleep)}</td><td>${face(c.mood)}</td><td class="num">${c.waist_cm ? `${fmtNum(c.waist_cm, 1)} cm` : '—'}</td><td>${esc(c.notes ?? '')}</td></tr>`).join('')}
  </tbody></table></div>`
}

function accountView() {
  const user = state.users.find((u) => u.id === state.selected)
  return `<div class="card"><h2>Password</h2>
      <p class="muted small">Not needed with the QR code. Set one if they also want to sign in with ${user?.no_email ? 'an email and password (add a real email first)' : `<b>${esc(user?.email)}</b> and a password`}.</p>
      <form class="row" data-form="password"><input name="password" type="text" minlength="8" required placeholder="new password" autocomplete="off"><button class="btn">Set password</button></form>
      <p class="muted small">Last sign-in: ${fmtDate(user?.last_sign_in_at, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })} · created ${fmtDate(user?.created_at)}</p></div>
    <div class="card"><h2>Delete account</h2>
      <p class="muted">Permanently deletes the account and all of its data (weights, workouts, food, photos). This cannot be undone.</p>
      <form class="row" data-form="delete"><input name="confirm" placeholder="type the email to confirm" style="min-width:260px"><button class="btn danger">Delete forever</button></form></div>`
}

// ---------------------------------------------------------------------------
// Lessons & tips: the knowledge base, as the app shows it to everyone
// ---------------------------------------------------------------------------

/** Built-in lessons with the coach's changes on top, per track, in the order the app shows them. */
function kbLessons() {
  const kb = state.kb
  const rows = new Map(kb.lessons.map((r) => [r.id, r]))
  const all = kb.builtIn.lessons.map((l) => ({ ...l, row: rows.get(l.id) ?? null, builtIn: true }))
  for (const r of kb.lessons) if (!all.some((l) => l.id === r.id)) all.push({ id: r.id, track: r.track, position: null, ...r.content, row: r, builtIn: false })
  const view = (l) => ({ ...l, ...(l.row?.content ?? {}), track: l.row?.track ?? l.track, hidden: l.row?.hidden ?? false, order: l.row?.position ?? l.position ?? 999 })
  const lessons = all.map(view)
  return ['course', 'expert'].map((track) => lessons.filter((l) => l.track === track).sort((a, b) => a.order - b.order))
}

const KB_BLOCK_EXAMPLE = `[
  { "type": "intro", "text": { "en": "One or two sentences.", "it": "Una o due frasi." } },
  { "type": "callout", "emoji": "💡", "text": { "en": "The one thing to remember.", "it": "La cosa da ricordare." } },
  { "type": "steps", "title": { "en": "How to", "it": "Come fare" }, "items": [{ "title": { "en": "First", "it": "Primo" } }] },
  { "type": "dodont", "dos": [{ "en": "Do this", "it": "Fai questo" }], "donts": [{ "en": "Not this", "it": "Non questo" }] }
]`

const KB_QUIZ_EXAMPLE = `[
  {
    "q": { "en": "How much of the plate should be vegetables?", "it": "Quanta parte del piatto dovrebbe essere verdura?" },
    "options": [{ "en": "Half", "it": "Metà" }, { "en": "A quarter", "it": "Un quarto" }],
    "answer": 0,
    "why": { "en": "Half a plate of vegetables: volume and fibre for few calories.", "it": "Metà piatto di verdure: volume e fibre con poche calorie." }
  }
]`

function knowledgeView() {
  const kb = state.kb
  if (!kb) return '<p class="pad muted">Loading…</p>'
  if (state.kbEdit) return `<div class="pad">${lessonEditor(state.kbEdit)}</div>`
  const [course, expert] = kbLessons()
  // A lesson only moved keeps the built-in text (and its later updates): it is not "changed".
  const edited = (l) => l.row && (Object.keys(l.row.content ?? {}).length > 0 || l.row.track !== kb.builtIn.lessons.find((b) => b.id === l.id)?.track)
  const status = (l) => (l.hidden ? '<span class="pill warn">hidden</span>' : !l.builtIn ? '<span class="pill good">new</span>' : edited(l) ? '<span class="pill info">changed</span>' : '')
  const moved = kb.lessons.some((r) => r.position != null && kb.builtIn.lessons.some((b) => b.id === r.id))
  const rows = (list) =>
    list
      .map(
        (l, i) => `<tr${l.hidden ? ' class="muted"' : ''}><td>${esc(l.emoji ?? '')}</td><td><b>${esc(l.title?.en ?? l.id)}</b><div class="small muted">${esc(l.title?.it ?? '')}</div></td><td>${status(l)}</td>
        <td class="row" style="flex-wrap:nowrap"><button class="btn secondary small" data-action="kb-move" data-id="${esc(l.id)}" data-dir="-1" ${i ? '' : 'disabled'}>↑</button><button class="btn secondary small" data-action="kb-move" data-id="${esc(l.id)}" data-dir="1" ${i < list.length - 1 ? '' : 'disabled'}>↓</button>
        <button class="btn secondary small" data-action="kb-edit" data-id="${esc(l.id)}">Edit</button><button class="btn secondary small" data-action="kb-hide" data-id="${esc(l.id)}">${l.hidden ? 'Show' : 'Hide'}</button></td></tr>`,
      )
      .join('')
  const lessonsTable = (title, list) => `<h3>${title}</h3><table><tbody>${rows(list)}</tbody></table>`
  const tipRows = new Map(kb.tips.map((r) => [r.id, r]))
  const tips = [...kb.builtIn.tips.map((t) => ({ id: t.id, text_en: t.text.en, text_it: t.text.it, topic: t.topic, builtIn: true })), ...kb.tips.filter((r) => !kb.builtIn.tips.some((t) => t.id === r.id))]
    .map((t) => ({ ...t, ...(tipRows.get(t.id) ?? {}) }))
  const lessonOptions = (selected) => [...course, ...expert].map((l) => `<option value="${esc(l.id)}" ${l.id === selected ? 'selected' : ''}>${esc(l.title?.en ?? l.id)}</option>`).join('')
  const idea = state.kbIdea
  return `<div class="pad">
    <div class="card"><h2>Ideas from a topic</h2>
      <p class="muted">Write a topic (for example “sleep habits” or “protein at breakfast”): the food AI drafts a short lesson with its quiz, and tips of the day, in English and Italian. Check them before using them: references come only from the app's verified list.</p>
      <div class="row"><input id="kb-topic" placeholder="e.g. sleep habits" value="${esc(state.kbTopic ?? '')}" style="flex:1;min-width:220px"><button class="btn" data-action="kb-suggest">Suggest a lesson and tips</button></div>
      ${
        idea
          ? `<div class="kb-edit" style="margin-top:12px"><div class="stack">
              <h3>${esc(idea.lesson.emoji)} ${esc(idea.lesson.title.en)} · <span class="muted">${esc(idea.lesson.title.it)}</span></h3>
              <p class="small muted">${esc(idea.lesson.subtitle.en)}</p>
              <p class="small">${idea.lesson.quiz.length} quiz questions · ${idea.lesson.sources.length ? `references: ${idea.lesson.sources.map(esc).join(', ')}` : 'no reference from the list fits: add one before saving'}</p>
              <div class="row"><button class="btn" data-action="kb-idea-use">Use this lesson (edit, then save)</button><button class="btn secondary" data-action="kb-idea-close">Close</button></div>
              <h3 style="margin-top:8px">Tips of the day</h3>
              <ul class="media-list">${idea.tips.map((t, i) => `<li><span style="flex:1">${esc(t.en)}<br><span class="muted small">${esc(t.it)}</span></span>${idea.added?.includes(i) ? '<span class="ok small">added</span>' : `<button class="btn small secondary" data-action="tip-idea-add" data-i="${i}">Add</button>`}</li>`).join('')}</ul>
            </div>${previewFrame('idea')}</div>`
          : ''
      }
    </div>
    <div class="card"><h2>Lessons</h2>
      <p class="muted">Change a lesson, hide it, move it, or write a new one: everyone sees it in Forza! the next time they open Learn. ${state.status?.appUrl ? `Preview: <a href="${esc(state.status.appUrl)}#/learn" target="_blank">open Learn ↗</a>` : ''}</p>
      ${lessonsTable("Beginners' course", course)}
      ${lessonsTable('Expert lessons', expert)}
      <div class="row" style="margin-top:10px"><button class="btn" data-action="kb-new">+ New lesson</button>${moved ? '<button class="btn secondary" data-action="kb-order-reset">Original order</button>' : ''}</div>
    </div>
    <div class="card"><h2>Tips of the day</h2>
      <p class="muted">One a day on everyone's Home page, with a link to the lesson that explains it.</p>
      ${state.tipPreview ? previewFrame('tip') : ''}
      <table><thead><tr><th>English</th><th>Italiano</th><th>Lesson</th><th></th></tr></thead><tbody>
      ${tips
        .map(
          (t) => `<tr data-tip="${esc(t.id)}"${t.hidden ? ' class="muted"' : ''}><td><textarea name="text_en" rows="2">${esc(t.text_en)}</textarea></td><td><textarea name="text_it" rows="2">${esc(t.text_it)}</textarea></td>
          <td><select name="topic"><option value="">—</option>${lessonOptions(t.topic)}</select></td>
          <td class="row" style="flex-wrap:nowrap"><button class="btn small secondary" data-action="tip-preview" data-id="${esc(t.id)}">Preview</button><button class="btn small" data-action="tip-save" data-id="${esc(t.id)}">Save</button><button class="btn secondary small" data-action="tip-hide" data-id="${esc(t.id)}">${t.hidden ? 'Show' : 'Hide'}</button>${tipRows.has(t.id) ? `<button class="btn secondary small" data-action="tip-reset" data-id="${esc(t.id)}" title="${t.builtIn ? 'Back to the original' : 'Delete'}">${t.builtIn ? 'Undo' : '✕'}</button>` : ''}</td></tr>`,
        )
        .join('')}
      </tbody></table>
      <div class="row" style="margin-top:10px"><button class="btn secondary" data-action="tip-new">+ New tip</button></div>
    </div></div>`
}

function quizDays(d) {
  const n = new Set((d.quiz ?? []).map((a) => a.day)).size
  return `${n} day${n === 1 ? '' : 's'}`
}

/** The lesson as written in the editor (throws when the blocks or the quiz are not valid JSON). */
function lessonFromForm(form) {
  const data = Object.fromEntries(new FormData(form))
  const lines = String(data.sources ?? '').split('\n').map((x) => x.trim()).filter(Boolean)
  const known = new Set(state.kb.builtIn.sources.map((x) => x.id))
  const sources = lines.map((line) => {
    if (known.has(line)) return line
    const url = line.match(/https?:\/\/\S+/)?.[0]
    return { title: line.replace(url ?? '', '').trim().replace(/[.\s]+$/, ''), ...(url ? { url } : {}) }
  })
  const blocks = JSON.parse(data.blocks || '[]')
  const quiz = JSON.parse(data.quiz || '[]')
  return {
    emoji: data.emoji,
    tone: data.tone,
    title: { en: data.title_en, it: data.title_it },
    subtitle: { en: data.subtitle_en ?? '', it: data.subtitle_it ?? '' },
    blocks,
    sources,
    ...(quiz.length ? { quiz } : {}),
  }
}

/** The app itself, in a frame, drawing what is being written (a lesson or a tip). */
function previewFrame(kind) {
  const app = state.status?.appUrl
  if (!app) return '<p class="muted small">Set the app address in Setup to see the preview.</p>'
  return `<div class="preview-pane"><p class="small muted" style="margin:0 0 4px">As on their phone</p><iframe class="kb-frame" data-kind="${kind}" src="${esc(app)}#/learn/preview?lang=it" title="Preview"></iframe></div>`
}

const appOrigin = () => {
  try {
    return new URL(state.status?.appUrl).origin
  } catch {
    return '*'
  }
}

/** What each preview shows: the lesson in the editor, the suggested lesson, or a tip. */
function previewOf(kind) {
  if (kind === 'lesson') {
    const form = document.querySelector('form[data-form="kb-lesson"]')
    try {
      return form ? { lesson: lessonFromForm(form) } : null
    } catch {
      return null
    }
  }
  if (kind === 'idea') return state.kbIdea ? { lesson: state.kbIdea.lesson } : null
  if (kind === 'tip') {
    const row = state.tipPreview && document.querySelector(`[data-tip="${CSS.escape(state.tipPreview)}"]`)
    if (!row) return null
    const text = { en: row.querySelector('[name=text_en]').value, it: row.querySelector('[name=text_it]').value }
    const topic = row.querySelector('[name=topic]').value
    const lesson = [...kbLessons()[0], ...kbLessons()[1]].find((x) => x.id === topic)
    return { tip: { text, lesson: lesson ? { emoji: lesson.emoji, title: lesson.title } : null } }
  }
  return null
}

function sendPreviews(onlyWindow = null) {
  for (const frame of document.querySelectorAll('.kb-frame')) {
    if (onlyWindow && frame.contentWindow !== onlyWindow) continue
    const payload = previewOf(frame.dataset.kind)
    if (payload) frame.contentWindow?.postMessage({ type: 'forza-preview', ...payload }, appOrigin())
  }
}

let previewTimer = 0
const schedulePreview = () => {
  clearTimeout(previewTimer)
  previewTimer = setTimeout(() => sendPreviews(), 300)
}

window.addEventListener('message', (e) => {
  if (e.data?.type === 'forza-preview-ready') sendPreviews(e.source)
})

function lessonEditor(l) {
  const sources = (l.sources ?? []).map((s) => (typeof s === 'string' ? s : [s.authors && `${s.authors}${s.year ? ` (${s.year})` : ''}.`, s.title, s.journal, s.url].filter(Boolean).join(' '))).join('\n')
  const field = (name, label, value, extra = '') => `<label class="field">${label}<input name="${name}" value="${esc(value ?? '')}" ${extra}></label>`
  return `<div class="kb-edit"><form class="card stack" data-form="kb-lesson">
    <h2>${l.isNew ? 'New lesson' : `Edit: ${esc(l.title?.en ?? l.id)}`}</h2>
    <div class="grid2">
      ${field('id', 'Id (letters, digits, - and _)', l.id, l.isNew ? 'required pattern="[a-z0-9_-]{2,40}"' : 'readonly')}
      ${field('emoji', 'Emoji', l.emoji)}
      <label class="field">Colour<select name="tone">${['orange', 'green', 'blue', 'yellow', 'pink', 'purple'].map((t) => `<option ${t === l.tone ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field">Track<select name="track"><option value="course" ${l.track === 'expert' ? '' : 'selected'}>Beginners' course</option><option value="expert" ${l.track === 'expert' ? 'selected' : ''}>Expert lessons</option></select></label>
      ${field('title_en', 'Title (English)', l.title?.en, 'required')}
      ${field('title_it', 'Titolo (italiano)', l.title?.it, 'required')}
      ${field('subtitle_en', 'Subtitle (English)', l.subtitle?.en)}
      ${field('subtitle_it', 'Sottotitolo (italiano)', l.subtitle?.it)}
    </div>
    <label class="field">Content: blocks, in JSON (each block is shown as a card in the lesson)<textarea name="blocks" rows="18" style="font-family:ui-monospace,monospace;font-size:12px">${esc(JSON.stringify(l.blocks ?? [], null, 2))}</textarea></label>
    <details><summary class="small">Block types and an example</summary><p class="small muted">Types: intro, callout, steps, dodont, cards, swaps, timeline, bars, stack, foods, meals, plate, hands, scale. Every text has "en" and "it".</p><pre class="small">${esc(KB_BLOCK_EXAMPLE)}</pre></details>
    <label class="field">Quiz: questions in JSON, at the end of the lesson and in the daily "Gain Family Points" quiz ("answer" is 0 for the first option)<textarea name="quiz" rows="8" style="font-family:ui-monospace,monospace;font-size:12px">${esc(JSON.stringify(l.quiz ?? [], null, 2))}</textarea></label>
    <details><summary class="small">A quiz question</summary><pre class="small">${esc(KB_QUIZ_EXAMPLE)}</pre></details>
    <label class="field">Sources, one per line: the id of a known source (${esc(state.kb.builtIn.sources.slice(0, 3).map((s) => s.id).join(', '))}…) or a reference with its link<textarea name="sources" rows="4">${esc(sources)}</textarea></label>
    <details><summary class="small">Known sources</summary><ul class="small">${state.kb.builtIn.sources.map((s) => `<li><code>${esc(s.id)}</code> ${esc(s.authors)} (${s.year}). ${esc(s.title)}</li>`).join('')}</ul></details>
    <div class="row"><button class="btn">Save</button><button type="button" class="btn secondary" data-action="kb-cancel">Cancel</button>
      ${l.row ? `<button type="button" class="btn danger" data-action="kb-reset" data-id="${esc(l.id)}">${l.builtIn ? 'Back to the original' : 'Delete lesson'}</button>` : ''}</div>
  </form>${previewFrame('lesson')}</div>`
}

const isVideo = (u) => /\.(mp4|webm|mov)(\?|#|$)/i.test(u)

/** The exercise as the app shows it: photos in turn like a slow animation, a GIF, or a video playing on its own. */
function mediaPreview(urls, cls = '') {
  if (!urls.length) return `<div class="ex-media empty ${cls}" aria-hidden="true">🏋️</div>`
  const video = urls.find(isVideo)
  if (video) return `<div class="ex-media ${cls}"><video src="${esc(video)}" autoplay muted loop playsinline></video></div>`
  return `<div class="ex-media ${cls}" ${urls.length > 1 ? 'data-frames' : ''}>${urls.map((u, i) => `<img src="${esc(u)}" alt="" loading="lazy" class="${i ? '' : 'on'}">`).join('')}</div>`
}

// Photos shown in turn every 1.1 s, as in the app.
setInterval(() => {
  for (const box of document.querySelectorAll('.ex-media[data-frames]')) {
    const imgs = [...box.querySelectorAll('img')]
    const i = imgs.findIndex((x) => x.classList.contains('on'))
    imgs[i]?.classList.remove('on')
    imgs[(i + 1) % imgs.length]?.classList.add('on')
  }
}, 1100)

/** Every exercise with what the app shows for it. */
function exerciseList() {
  const c = state.catalogue
  const ov = new Map(c.overrides.map((o) => [o.exercise_id, o]))
  const builtIn = c.builtIn.map((e) => {
    const own = e.src ? [`/builtin-exercises/${e.id}/0.jpg`, `/builtin-exercises/${e.id}/1.jpg`] : []
    const o = ov.get(e.id) ?? {}
    return { id: e.id, custom: false, name_en: e.name.en, name_it: e.name.it, kind: e.kind, own, media: o.media_urls?.length ? o.media_urls : own, changed: Boolean(o.media_urls?.length), video_url: o.video_url ?? '', note_en: o.note_en ?? '', note_it: o.note_it ?? '' }
  })
  const custom = c.custom.map((x) => ({ ...x, custom: true, own: [], media: x.image_urls ?? [], shared: !x.owner_id }))
  return [...custom, ...builtIn]
}

function exercisesView() {
  const c = state.catalogue
  if (!c) return '<p class="pad muted">Loading…</p>'
  if (state.exEdit) return `<div class="pad">${exerciseEditor(state.exEdit)}</div>`
  const q = (state.exQuery ?? '').trim().toLowerCase()
  const list = exerciseList().filter((e) => !q || `${e.name_en} ${e.name_it}`.toLowerCase().includes(q))
  const kinds = { reps: 'weight × reps', bodyweight: 'bodyweight', time: 'time', cardio: 'cardio' }
  const lib = state.lib ?? {}
  const muscles = (m) => m.map((x) => x.replace('_', ' ')).join(' · ')
  return `<div class="pad">
    <div class="card"><h2>Add from the exercise library</h2>
      <p class="muted">Describe the movement in everyday words, in any language: "I raise a knee and touch it with the opposite elbow". The closest exercises of a free database (870+, with photos) appear: check the photos, then add the right one for the whole family, with steps in English and Italian.</p>
      <div class="row"><input id="lib-query" placeholder="What does the exercise look like?" value="${esc(lib.query ?? '')}" style="flex:1;min-width:240px"><button class="btn" data-action="lib-search" ${lib.busy ? 'disabled' : ''}>${lib.busy ? 'Looking…' : 'Find it'}</button></div>
      ${
        lib.matches
          ? lib.matches.length
            ? `<table style="margin-top:10px"><tbody>${lib.matches
                .map(
                  (m) => `<tr><td style="width:110px">${mediaPreview(m.images, 'small')}</td>
                  <td><b>${esc(m.name_en)}</b> <span class="small muted">${esc(m.name_it)}</span><div class="small">${esc(m.why)}</div><div class="small muted">${esc(muscles(m.muscles))} · ${esc(m.equipment)}</div></td>
                  <td><button class="btn small" data-action="lib-add" data-id="${esc(m.id)}" ${lib.adding ? 'disabled' : ''}>${lib.adding === m.id ? 'Adding…' : 'Add for the family'}</button></td></tr>`,
                )
                .join('')}</tbody></table>`
            : '<p class="muted">Nothing close: try other words.</p>'
          : ''
      }
    </div>
    <div class="card"><h2>Exercises, photos and videos</h2>
      <p class="muted">What everyone sees in Forza!: change the photos, add a GIF or a short video, a video link and your own tip. The family's own exercises are at the top.</p>
      <div class="row" style="margin-bottom:10px"><input id="ex-search" placeholder="Search" value="${esc(state.exQuery ?? '')}" style="flex:1;min-width:200px"><button class="btn" data-action="exm-new">+ New exercise</button></div>
      <table><tbody>${list
        .map(
          (e) => `<tr${e.archived ? ' class="muted"' : ''}><td style="width:110px">${mediaPreview(e.media, 'small')}</td>
          <td><b>${esc(e.name_en)}</b><div class="small muted">${esc(e.name_it ?? '')} · ${kinds[e.kind] ?? e.kind}</div></td>
          <td>${e.custom ? `<span class="pill ${e.archived ? 'warn' : 'good'}">${e.archived ? 'retired' : e.shared ? 'family' : 'made by a person'}</span>` : e.changed ? '<span class="pill info">your media</span>' : ''}${e.video_url ? ' <span class="pill info">video link</span>' : ''}</td>
          <td><button class="btn small secondary" data-action="exm-edit" data-id="${esc(e.id)}">Edit</button></td></tr>`,
        )
        .join('')}</tbody></table>
    </div></div>`
}

function exerciseEditor(e) {
  const field = (name, label, value, extra = '') => `<label class="field">${label}<input name="${name}" value="${esc(value ?? '')}" ${extra}></label>`
  const area = (name, label, value) => `<label class="field">${label}<textarea name="${name}" rows="3">${esc(Array.isArray(value) ? value.join('\n') : (value ?? ''))}</textarea></label>`
  return `<form class="card stack" data-form="exercise">
    <h2>${e.isNew ? 'New exercise' : esc(e.name_en)}</h2>
    <div class="ex-edit">
      <div class="stack">
        ${mediaPreview(e.media)}
        <p class="small muted">As the app shows it: photos take turns (start and end of the movement), a GIF moves, a video plays on its own without sound.</p>
      </div>
      <div class="stack">
        <b>Photos, GIFs and videos</b>
        ${e.media.length ? `<ul class="media-list">${e.media
          .map(
            (u, i) => `<li>${isVideo(u) ? '🎬' : '🖼️'} <a href="${esc(u)}" target="_blank" rel="noreferrer" class="small">${esc(decodeURIComponent(u.split('/').pop()).slice(0, 40))}</a>
              <span class="row" style="margin-left:auto;flex-wrap:nowrap"><button type="button" class="btn small secondary" data-action="media-move" data-i="${i}" data-dir="-1" ${i ? '' : 'disabled'}>↑</button><button type="button" class="btn small secondary" data-action="media-move" data-i="${i}" data-dir="1" ${i < e.media.length - 1 ? '' : 'disabled'}>↓</button><button type="button" class="btn small danger" data-action="media-del" data-i="${i}">✕</button></span></li>`,
          )
          .join('')}</ul>`
          : '<p class="muted small">None: the app shows a dumbbell.</p>'}
        <label class="btn secondary" style="text-align:center">Add photos, GIFs or a video<input type="file" id="media-file" accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime" multiple hidden></label>
        <div class="row"><input id="media-url" placeholder="…or paste the address of a picture or video" style="flex:1"><button type="button" class="btn small secondary" data-action="media-url">Add</button></div>
        ${!e.custom && JSON.stringify(e.media) !== JSON.stringify(e.own) ? `<button type="button" class="btn small secondary" data-action="media-reset">Back to the built-in photos</button>` : ''}
        <p class="small muted">Photos and GIFs: JPEG, PNG, WebP or GIF. Videos: MP4, WebM or MOV, up to 25 MB; a few seconds on a loop is best.</p>
      </div>
    </div>
    ${
      e.custom
        ? `<div class="grid2">${field('name_en', 'Name (English)', e.name_en, 'required')}${field('name_it', 'Nome (italiano)', e.name_it)}
            <label class="field">How it is measured<select name="kind">${[['reps', 'Weight × reps'], ['bodyweight', 'Bodyweight reps'], ['time', 'Time'], ['cardio', 'Cardio (minutes)']].map(([v, l]) => `<option value="${v}" ${e.kind === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
            ${field('muscles', 'Main muscles (comma separated)', Array.isArray(e.muscles) ? e.muscles.join(', ') : e.muscles)}</div>
          ${area('steps_en', 'Steps (one per line, English)', e.steps_en)}${area('steps_it', 'Passaggi (uno per riga, italiano)', e.steps_it)}`
        : `<div class="grid2">${field('note_en', 'Your tip (English), instead of the built-in one', e.note_en)}${field('note_it', 'Il tuo consiglio (italiano)', e.note_it)}</div>`
    }
    ${field('video_url', 'Video link (YouTube or any page), instead of the automatic "Find a video" search', e.video_url, 'placeholder="https://…"')}
    <div class="row"><button class="btn">Save</button><button type="button" class="btn secondary" data-action="exm-cancel">Cancel</button>
      ${e.custom && !e.isNew ? `<button type="button" class="btn danger" data-action="exm-delete">${e.archived ? 'Delete for good' : 'Delete'}</button>${e.archived ? '<button type="button" class="btn secondary" data-action="exm-restore">Bring back</button>' : ''}` : ''}</div>
    ${e.archived ? '<p class="small muted">Retired: it is in a plan or in past workouts, so it stays there, but nobody can pick it any more.</p>' : ''}
  </form>`
}

const readAsBase64 = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1])
    r.onerror = reject
    r.readAsDataURL(file)
  })

async function exerciseAction(action, btn) {
  if (action === 'lib-search') {
    const query = document.getElementById('lib-query').value.trim()
    if (query.length < 3) return toast('Describe the exercise first')
    state.lib = { query, busy: true }
    render()
    try {
      state.lib = { query, matches: (await api('/api/exercise-library/search', { method: 'POST', body: { query } })).matches ?? [] }
    } catch (err) {
      state.lib = { query }
      throw err
    } finally {
      render()
    }
    return
  }
  if (action === 'lib-add') {
    state.lib = { ...state.lib, adding: btn.dataset.id }
    render()
    try {
      const row = await api('/api/exercise-library/add', { method: 'POST', body: { id: btn.dataset.id } })
      state.catalogue = await api('/api/catalogue')
      toast(`Added: ${row.name_en}. Everyone can now pick it in their workouts.`)
    } finally {
      state.lib = { ...state.lib, adding: null }
      render()
    }
    return
  }
  const e = state.exEdit
  if (action === 'exm-new') state.exEdit = { isNew: true, custom: true, id: `new-${Date.now()}`, name_en: '', name_it: '', kind: 'reps', muscles: [], steps_en: [], steps_it: [], media: [], own: [], video_url: '' }
  if (action === 'exm-edit') {
    const x = exerciseList().find((y) => y.id === btn.dataset.id)
    state.exEdit = { ...x, media: [...x.media] }
  }
  if (action === 'exm-cancel') state.exEdit = null
  if (action === 'media-move') {
    const i = Number(btn.dataset.i)
    const j = i + Number(btn.dataset.dir)
    ;[e.media[i], e.media[j]] = [e.media[j], e.media[i]]
  }
  if (action === 'media-del') e.media.splice(Number(btn.dataset.i), 1)
  if (action === 'media-reset') e.media = [...e.own]
  if (action === 'media-url') {
    const url = document.getElementById('media-url').value.trim()
    if (!/^https?:\/\/\S+$/.test(url)) return toast('Paste a web address (https://…)')
    e.media.push(url)
  }
  if (action === 'exm-delete') {
    if (!confirm(`Delete “${e.name_en}”? If it is in a plan or in past workouts it is retired instead: nobody can pick it, the history keeps it.`)) return
    const r = await api(`/api/custom-exercises/${e.id}`, { method: 'DELETE' })
    toast(r.archived ? `Retired: it is in ${r.plans} plan(s) and ${r.sets} logged set(s)` : 'Deleted')
    state.exEdit = null
    state.catalogue = await api('/api/catalogue')
  }
  if (action === 'exm-restore') {
    await api(`/api/custom-exercises/${e.id}`, { method: 'PUT', body: { ...e, image_urls: e.media, archived: false } })
    state.exEdit = null
    state.catalogue = await api('/api/catalogue')
    toast('Back in the exercise lists')
  }
  render()
}

/** Files chosen in the editor: uploaded one by one, then shown in the preview. */
async function uploadExerciseFiles(files) {
  const e = state.exEdit
  for (const file of files) {
    if (file.size > 25 * 1024 * 1024) {
      toast(`${file.name} is over 25 MB`)
      continue
    }
    toast(`Uploading ${file.name}…`)
    const { url } = await api('/api/exercise-media', { method: 'POST', body: { exercise_id: e.id, mime: file.type, data: await readAsBase64(file) } })
    e.media.push(url)
    render()
  }
}

// ---------------------------------------------------------------------------
// Setup: Supabase project, food AI, app address
// ---------------------------------------------------------------------------

function jobLog(job) {
  if (!job) return ''
  const head = job.status === 'running' ? '<p class="muted">Working… keep this page open.</p>' : job.status === 'done' ? '<p class="ok">Done.</p>' : `<p class="pill warn">${esc(job.error ?? 'Stopped')}</p>`
  return `${head}<div class="log" id="job-log">${esc(job.log.join('\n'))}</div>${job.status === 'running' ? `<button class="btn secondary small no-print" data-action="job-stop" data-job="${esc(job.id)}" style="margin-top:8px">Stop</button>` : ''}`
}

function setupView() {
  const st = state.status
  const su = state.setup
  if (st.configured && state.view === 'setup') return serverView()
  const step = (n, title, status, body) => `<div class="card step ${status}"><div class="num">${status === 'done' ? '✓' : n}</div><div><h2>${title}</h2>${body}</div></div>`
  const tokenDone = st.accessToken && su.projects
  const projectList = (su.projects ?? [])
    .map((p) => `<label class="row"><input type="radio" name="project" value="${esc(p.ref ?? p.id)}" ${su.choice === (p.ref ?? p.id) ? 'checked' : ''}> <b>${esc(p.name)}</b> <span class="muted small">${esc(p.region)} · ${esc(p.status)}</span></label>`)
    .join('')
  const orgs = su.organizations.map((o) => `<option value="${esc(o.slug ?? o.id)}">${esc(o.name)}</option>`).join('')
  return `<div class="wizard">
    <div class="card"><h2>Welcome to Forza! Coach 👋</h2>
      <p>This sets up Forza! for your family in about 10 minutes. You need a computer (this one), an internet connection and, later, the phone of the person you are helping.</p>
      <p class="muted small">Everything stays in a free database that belongs to you (Supabase). The keys are kept in this computer's password store (${esc({ keychain: 'macOS Keychain', 'credential-manager': 'Windows Credential Manager', 'secret-service': 'the system keyring', file: 'a private file' }[st.store] ?? st.store)}).</p>
      <p class="muted small">Step-by-step guide with pictures: <a href="https://github.com/gabripo/forza/blob/main/docs/coach-guide.md" target="_blank" rel="noreferrer">Coach guide</a>.</p>
    </div>
    ${step(1, 'Create a free Supabase account and an access token', tokenDone ? 'done' : 'current', `
      <ol>
        <li>Open <a href="https://supabase.com/dashboard/sign-up" target="_blank" rel="noreferrer">supabase.com</a> and create a free account (you can use "Continue with GitHub" or your email).</li>
        <li>Open <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">Account → Access Tokens</a>, click <b>Generate new token</b>, name it "Forza Coach", and copy it.</li>
        <li>Paste it here. It lets Forza! Coach install Forza! in your database; it is stored only on this computer.</li>
      </ol>
      <form class="row" data-form="setup-token"><input name="token" type="password" placeholder="sbp_…" required autocomplete="off" style="min-width:280px"><button class="btn">${st.accessToken ? 'Replace token' : 'Save token'}</button></form>
      ${st.accessToken && !su.projects ? '<p class="small"><button class="btn secondary small" data-action="setup-projects">Use the saved token</button></p>' : ''}`)}
    ${step(2, 'Choose where Forza! lives', su.choice ? 'done' : tokenDone ? 'current' : '', tokenDone ? `
      ${projectList ? `<p>Your projects:</p><div class="stack">${projectList}</div>` : '<p class="muted">You have no projects yet.</p>'}
      <details ${projectList ? '' : 'open'} style="margin-top:10px"><summary>Create a new free project</summary>
        <form class="row" data-form="setup-create" style="margin-top:8px">
          <input name="name" value="forza" required>
          <select name="organization">${orgs}</select>
          <select name="region"><option value="emea" ${st.region === 'emea' ? 'selected' : ''}>Europe</option><option value="americas" ${st.region === 'americas' ? 'selected' : ''}>Americas</option><option value="apac" ${st.region === 'apac' ? 'selected' : ''}>Asia-Pacific</option></select>
          <button class="btn">Create project</button>
        </form>
        <p class="muted small">The free plan allows 2 projects. A new project takes about 2 minutes to start.</p>
      </details>` : '<p class="muted">After step 1.</p>')}
    ${step(3, 'Food photos (optional, free)', '', `
      <p>To estimate calories from a photo, Forza! uses Google Gemini. Its free tier is enough for a family.</p>
      <ol><li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio → API keys</a> (sign in with a Google account).</li><li>Click <b>Create API key</b>, copy it and paste it here. You can also add it later in Setup.</li></ol>
      <input id="gemini-key" type="password" placeholder="AIza…" autocomplete="off" style="min-width:280px">`)}
    ${step(4, 'Install', state.setup.job?.status === 'done' ? 'done' : su.choice ? 'current' : '', `
      <details><summary class="small">Advanced: the app's address</summary>
        <p class="muted small">Everyone can use the shared app at ${esc(st.appUrl)}: your data still goes only to your own database. If you publish your own copy (see docs/advanced-setup.md), put its address here.</p>
        <input id="app-url" value="${esc(st.appUrl)}" style="min-width:320px">
      </details>
      <p>Forza! Coach prepares the database, the server functions and the sign-in settings. It takes about a minute.</p>
      <button class="btn" data-action="setup-install" ${su.choice ? '' : 'disabled'}>Install Forza!</button>
      ${jobLog(state.setup.job)}`)}
  </div>`
}

function serverView() {
  const st = state.status
  return `<div class="wizard">
    <div class="card"><h2>Your Forza! server</h2>
      <p>Database: <b>${esc(st.url)}</b>${st.local ? ' (local development stack)' : ''}<br>App: <a href="${esc(st.appUrl)}" target="_blank" rel="noreferrer">${esc(st.appUrl)}</a><br>
      <span class="muted small">Keys stored in: ${esc(st.store)}${st.store === 'file' ? ' — no system password store found, so they are in a private file in your user folder' : ''}</span></p>
    </div>
    <div class="card"><h2>Update Forza!</h2>
      <p>After downloading a newer version of Forza!, run this once: it brings the database and the server functions up to date. Nothing is deleted.</p>
      <p class="muted small">Coach is running from ${esc(st.folder)}, version ${esc(st.code)}.</p>
      ${st.accessToken
        ? `<button class="btn" data-action="setup-update" ${st.ref ? '' : 'disabled'}>Update the server</button>`
        : `<p class="muted small">Needs a Supabase access token: <a href="https://supabase.com/dashboard/account/tokens" target="_blank" rel="noreferrer">Account → Access Tokens</a> → Generate new token, then paste it here.</p>
          <form class="row" data-form="setup-token"><input name="token" type="password" placeholder="sbp_…" required autocomplete="off" style="min-width:280px"><button class="btn">Save token</button></form>`}
      ${jobLog(state.setup.job)}
    </div>
    ${aiCards(st)}
    <div class="card"><h2>Run in the background</h2>
      <label class="row"><input type="checkbox" data-action="autostart" ${state.autostart ? 'checked' : ''}> Start Forza! Coach when I log in to this computer</label>
      <p class="muted small">Needed for automatic Build With Science syncs. Coach then runs without a window; open it as usual (the start file) to see it.</p>
    </div>
    <div class="card"><h2>App address</h2>
      <form class="row" data-form="app-url"><input name="appUrl" value="${esc(st.appUrl)}" style="min-width:320px"><button class="btn secondary">Save</button></form>
      <p class="muted small">Used in sign-in QR codes. Keep the shared address unless you publish your own copy of the app.</p>
    </div>
  </div>`
}

// ---------------------------------------------------------------------------
// One person: phone sign-in, profile, imports
// ---------------------------------------------------------------------------

function phoneView() {
  const sc = state.signin
  const p = state.data?.profile ?? {}
  const it = (p.locale ?? 'it') === 'it'
  return `<div class="card no-print"><h2>Sign in their phone with a QR code</h2>
      <p>On their phone, open the <b>camera</b> and point it at the code (or, in the Forza! app, tap <b>Scan my code</b>). Forza! opens already signed in; they stay signed in.</p>
      <p class="muted small">Each code works once, for 24 hours. Make a new one any time, e.g. for a new phone.</p>
      <button class="btn" data-action="signin-code">${sc ? 'Make a new code' : 'Make a sign-in code'}</button>
      ${sc ? '<button class="btn secondary" data-action="print">Print a welcome card</button>' : ''}
    </div>
    ${sc ? `<div class="card">
      <div class="row" style="align-items:flex-start;gap:24px">
        <div class="qr">${sc.svg}</div>
        <div style="flex:1;min-width:240px">
          <h2 style="font-size:24px">${it ? `Ciao ${esc(sc.name)}! 💪` : `Hi ${esc(sc.name)}! 💪`}</h2>
          <ol style="font-size:17px;line-height:1.5">
            ${it
              ? `<li>Apri la <b>fotocamera</b> del telefono e inquadra il codice, poi tocca il link: si apre <b>Forza!</b>.</li><li><b>Android</b>: tocca <b>Inizia</b>, poi menu ⋮ → <b>Installa app</b>.</li><li><b>iPhone</b>: tocca <b>Copia il codice</b>; la prima volta, Condividi → <b>Aggiungi alla schermata Home</b>. Apri Forza! dall'icona, tocca <b>Incolla il mio codice</b>, poi <b>Inizia</b>.</li><li>Rispondi a poche domande: fatto!</li>`
              : `<li>Open your phone's <b>camera</b>, point it at the code and tap the link: <b>Forza!</b> opens.</li><li><b>Android</b>: tap <b>Start</b>, then menu ⋮ → <b>Install app</b>.</li><li><b>iPhone</b>: tap <b>Copy the code</b>; the first time, Share → <b>Add to Home Screen</b>. Open Forza! from the icon, tap <b>Paste my code</b>, then <b>Start</b>.</li><li>Answer a few questions: done!</li>`}
          </ol>
          <p class="muted small">${it ? 'Codice valido fino a' : 'Code valid until'} ${fmtDate(sc.expires_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
        </div>
      </div>
      <details class="no-print"><summary class="small">Link (to send in a private message instead)</summary><p class="small" style="word-break:break-all"><code>${esc(sc.url)}</code></p><button class="btn secondary small" data-action="copy-link">Copy link</button></details>
    </div>` : ''}`
}

/**
 * Their Forza! app in this browser, signed in as them: the same screens, working as on their phone. It lives at an
 * address of its own for each person (served by Coach), so the coach's own Forza! and the others' stay signed in.
 */
function theirAppView() {
  const p = state.data?.profile ?? {}
  const name = esc(p.display_name || 'them')
  const v = state.appView?.id === state.selected ? state.appView : null
  // The sign-in in the address works once: the frame drawn again opens the app as it is.
  const src = v ? (v.shown ? v.plain : v.url) : null
  if (v) v.shown = true
  const link = state.appLink?.id === state.selected ? state.appLink : null
  return `<div class="card no-print"><h2>${name}'s app, as they see it</h2>
      <p>Forza! signed in as ${name}, in a place of its own in this browser: your own Forza! and everyone else's stay as they are. What you log or change here is in ${name}'s app, on their phone too.</p>
      <p class="muted small">The first time, tap <b>Start</b> in the app. That counts as a sign-in for ${name}, and a sign-in code made for them and not used yet stops working: make a new one if they still need it.</p>
      <div class="row">
        <button class="btn" data-action="app-view">${v ? 'Reload' : 'Show their app'}</button>
        <button class="btn secondary" data-action="app-view-tab">Open in a new tab</button>
        ${v ? '<button class="btn secondary" data-action="app-view-signin">Asks for a code? Sign in again</button>' : ''}
      </div>
      ${link ? `<p class="small">This browser did not open a new tab: <a href="${esc(link.url)}" target="_blank" rel="noopener" data-action="app-link">open ${name}'s app</a>.</p>` : ''}
    </div>
    ${src ? `<div class="app-phone"><iframe src="${esc(src)}" title="${name}'s app" allow="camera; clipboard-read; clipboard-write"></iframe></div>` : ''}`
}

/**
 * What their phone sent on its last sync, per kind of data: allowed in Health Connect? How many? From
 * which apps? So "no weight" can be told apart from "weight not allowed" without holding the phone.
 */
function syncReportView(d) {
  const r = d.sync?.last_report
  if (!r) return ''
  const NAMES = { steps: 'Steps', weight: 'Weigh-ins', body_fat: 'Body fat', exercise: 'Walks & workouts', meals: 'Meals' }
  const APPS = { 'com.google.android.apps.fitness': 'Google Fit', 'com.oceanwing.smarthome': 'EufyLife', 'com.sec.android.app.shealth': 'Samsung Health', 'com.mi.health': 'Mi Fitness', 'com.xiaomi.wearable': 'Mi Fitness', 'com.bws.appv2': 'Build With Science' }
  const HINTS = {
    steps: 'No app writes steps into Health Connect on this phone: in Health Connect → Data and access → Steps, a fitness app (Google Fit, the phone maker\'s app) must be a source.',
    weight: 'Nothing from the scale yet. EufyLife (Android): Me → Health Connect → turn on Weight, on their own EufyLife account (only its main user is synced); then a new weigh-in. Older weigh-ins are not sent.',
  }
  const rows = r.types
    ? Object.entries(r.types)
        .map(([k, t]) => {
          const state = !t.allowed ? '<span class="warn">not allowed in the helper</span>' : t.found ? `<span class="ok">${t.found}</span>` : '<span class="warn">none in Health Connect</span>'
          const apps = [...new Set((t.sources ?? []).map((s) => (s.startsWith('com.android.healthconnect.phone') ? 'the phone itself' : APPS[s] ?? s)))].join(', ')
          const hint = t.allowed && !t.found && HINTS[k] ? `<div class="small muted">${esc(HINTS[k])}</div>` : !t.allowed && (k === 'steps' || k === 'weight') ? '<div class="small muted">On their phone: Forza! Health → Allow access → turn it on.</div>' : ''
          return `<tr><td>${esc(NAMES[k] ?? k)}</td><td>${state}${hint}</td><td class="small">${esc(apps)}</td></tr>`
        })
        .join('')
    : Object.entries(r.received ?? {}).map(([k, n]) => `<tr><td>${esc(k)}</td><td>${n ? `<span class="ok">${n}</span>` : '<span class="warn">0</span>'}</td><td></td></tr>`).join('')
  const device = r.app === 'android' ? `Android ${esc(r.android ?? '')} · ${esc(r.device ?? '')} · helper ${esc(r.helper ?? '?')}` : r.source === 'apple_health' ? 'iPhone (Shortcut)' : esc(r.source ?? '')
  return `<div class="card"><h2>Last health sync</h2>
    <p class="small muted">${device} · ${fmtDate(d.sync.last_used_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${r.app === 'android' && r.history === false ? ' · history permission not given (only the last 30 days are readable)' : ''}</p>
    <table><thead><tr><th>Data</th><th>Found</th><th>From</th></tr></thead><tbody>${rows}</tbody></table></div>`
}

function profileView(d) {
  const p = d.profile ?? {}
  const opt = (name, values, labels) => `<select name="${name}">${['', ...values].map((v, i) => `<option value="${esc(v)}" ${String(p[name] ?? '') === String(v) ? 'selected' : ''}>${i ? labels[i - 1] : '—'}</option>`).join('')}</select>`
  return `<div class="card"><h2>Profile</h2>
    <p class="muted">Fill this in for them if you like: the app then skips the first questions${p.onboarded_at ? '' : ' (tick "set-up done" below)'}. They can change everything later in the app's Settings.</p>
    <form class="stack" data-form="profile">
      <div class="grid2">
        <label class="field">Name<input name="display_name" value="${esc(p.display_name ?? '')}"></label>
        <label class="field">Language${opt('locale', ['it', 'en'], ['Italiano', 'English'])}</label>
        <label class="field">Sex (for the energy formula)${opt('sex', ['female', 'male'], ['Female', 'Male'])}</label>
        <label class="field">Year of birth<input name="birth_year" inputmode="numeric" value="${esc(p.birth_year ?? '')}"></label>
        <label class="field">Height (cm)<input name="height_cm" inputmode="decimal" value="${esc(p.height_cm ?? '')}"></label>
        <label class="field">Weight at start (kg)<input name="start_weight_kg" inputmode="decimal" value="${esc(p.start_weight_kg ?? '')}"></label>
        <label class="field">Target weight (kg)<input name="target_weight_kg" inputmode="decimal" value="${esc(p.target_weight_kg ?? '')}"></label>
        <label class="field">Goal${opt('goal', ['fat_loss', 'recomp', 'muscle_gain', 'maintain'], ['Lose fat', 'Recompose (lose fat, build muscle)', 'Build muscle', 'Stay healthy'])}</label>
        <label class="field">Activity${opt('activity_level', ['sedentary', 'light', 'moderate', 'active', 'very_active'], ['Sedentary (× 1.4)', 'Light (× 1.55)', 'Moderate (× 1.7)', 'Active (× 1.85)', 'Very active (× 2.1)'])}</label>
        <label class="field">Experience${opt('experience', ['beginner', 'intermediate'], ['Beginner', 'Some experience'])}</label>
        <label class="field">Workouts a week<input name="workouts_per_week" inputmode="numeric" value="${esc(p.workouts_per_week ?? 3)}"></label>
        <label class="field">Daily steps goal<input name="steps_goal" inputmode="numeric" value="${esc(p.steps_goal ?? 7000)}"></label>
        <label class="field">Pace towards the goal${opt('goal_pace', ['slow', 'normal', 'fast'], ['Slow (fat loss 0.25% of the weight a week · muscle +150 kcal/day)', 'Normal (0.5% a week · +250 kcal/day)', 'Fast (0.75% a week · +400 kcal/day)'])}</label>
        <label class="field">Calorie adjustment (kcal/day)<input name="kcal_manual" inputmode="numeric" value="${esc(p.kcal_manual ?? 0)}" title="Added every day to what Forza! works out; negative to lower it"></label>
        <label class="field">Calorie target from<select name="kcal_source"><option value="forza" ${p.kcal_source === 'bws' || p.kcal_source === 'manual' ? '' : 'selected'}>Forza! (worked out from their data)</option><option value="manual" ${p.kcal_source === 'manual' ? 'selected' : ''}>A number set by hand (below)</option><option value="bws" ${p.kcal_source === 'bws' ? 'selected' : ''} ${p.bws_targets ? '' : 'disabled'}>Build With Science${p.bws_targets?.kcal ? ` (${p.bws_targets.kcal[0]}–${p.bws_targets.kcal[1]} kcal, read ${fmtDate(p.bws_targets_at)})` : ' (not read yet: needs a workout sync on their phone)'}</option></select></label>
        <label class="field">Daily calories, set by hand<input name="kcal_target" inputmode="numeric" value="${esc(p.kcal_target ?? '')}" placeholder="e.g. 1800" title="Used with “A number set by hand”: protein, carbs and fat follow it"></label>
        <fieldset class="field tune">
          <legend>Fine-tune the targets <span class="muted small">(empty = Forza!'s default)</span></legend>
          <div class="grid3">
            <label class="field">Protein (g per kg)<input name="tune_protein_per_kg" inputmode="decimal" value="${esc(p.target_tuning?.protein_per_kg ?? '')}" placeholder="${esc(d.breakdown?.protein && !p.target_tuning?.protein_per_kg ? fmtNum(d.breakdown.protein.perKg, 1) : '1.4–1.8')}" title="1 to 2.6 g per kg. Defaults: 1.4 maintenance, 1.8 fat loss, 1.6 muscle gain"></label>
            <label class="field">Fat (% of calories, middle)<input name="tune_fat_pct" inputmode="numeric" value="${esc(p.target_tuning?.fat_pct ?? '')}" placeholder="${esc(d.tuningDefaults?.fat_pct ?? 30)}" title="20 to 40%. The range is this ± 5 points"></label>
            <label class="field">Calorie range (± kcal)<input name="tune_kcal_band" inputmode="numeric" value="${esc(p.target_tuning?.kcal_band ?? '')}" placeholder="${esc(d.tuningDefaults?.kcal_band ?? 50)}" title="25 to 250 kcal either side of the middle"></label>
          </div>
          <p class="muted small">Carbohydrates take the calories left. To move the calories themselves, use the pace, the calorie adjustment above, or a number set by hand.</p>
        </fieldset>
        <label class="field">Salt and sodium<select name="track_salt"><option value="false" ${p.track_salt ? '' : 'selected'}>Not shown</option><option value="true" ${p.track_salt ? 'selected' : ''}>Shown in the food log (limit 5 g of salt a day)</option></select></label>
        <label class="field">Energy and weight in detail (in the app)<select name="show_energy_trend"><option value="false" ${p.show_energy_trend ? '' : 'selected'}>Hidden</option><option value="true" ${p.show_energy_trend ? 'selected' : ''}>Shown: a page with the energy used and the weight trend week by week</option></select></label>
        <label class="field">Training section<select name="hide_training"><option value="false" ${p.hide_training ? '' : 'selected'}>Shown</option><option value="true" ${p.hide_training ? 'selected' : ''}>Hidden (never logs workouts in the app)</option></select></label>
      </div>
      ${p.onboarded_at ? `<p class="muted small">Set-up done on ${fmtDate(p.onboarded_at)}.</p>` : '<label class="row small"><input type="checkbox" name="finish_setup" value="1"> Set-up done: they go straight to the home screen</label>'}
      <div><button class="btn">Save profile</button></div>
    </form></div>
    ${switchesView(d)}
    ${homeOrderView(d)}`
}

/** Whether a switch waits because something above it is off (as shared/coach-switches.mjs does in the app). */
function closedAbove(d, off, id) {
  const parent = d.switches.find((s) => s.id === id)?.parent
  return id !== 'all' && (off.includes('all') || (parent !== undefined && off.includes(parent)))
}

/** What they can use in the app, section by section, and the message that says why something is off. */
function switchesView(d) {
  const p = d.profile ?? {}
  const name = esc(p.display_name || 'this person')
  const card = (body) => `<div class="card" id="switches-card"><h2>What ${name} can use</h2>${body}</div>`
  if (state.family?.coach_id === state.selected) return card(`<p class="muted">${name} is the family coach: everything is always on.</p>`)
  if (p.coach_note === undefined) return card('<p class="muted">Open <b>Setup</b> and click <b>Update the server</b> to turn sections of the app on and off.</p>')
  const off = p.food_logging_off ?? []
  const rows = d.switches
    .map(({ id, parent, en }) => {
      const closed = closedAbove(d, off, id)
      return `<label class="row small" style="flex-wrap:nowrap;padding:3px 0 3px ${parent ? 26 : 0}px${closed ? ';opacity:.55' : ''}"><input type="checkbox" role="switch" data-switch="${esc(id)}" ${off.includes(id) || closed ? '' : 'checked'} ${closed ? 'disabled' : ''}> ${parent ? esc(en) : `<b>${esc(en)}</b>`}</label>`
    })
    .join('')
  const writing = state.note?.id === state.selected ? state.note : null
  const message = !off.length
    ? ''
    : writing
      ? `<form class="stack" data-form="coach-note" style="margin-top:12px">
          <label class="field"><b>Tell ${name} why?</b><textarea name="note" rows="4" maxlength="500" placeholder="For example: “Let’s take a break from counting calories. Just enjoy your workouts for two weeks!”">${esc(writing.text)}</textarea></label>
          <p class="muted small">Only ${name} sees it: on Home and wherever something is off. It goes away once everything is on again.</p>
          <div class="row"><button class="btn">Send message</button><button type="button" class="btn secondary" data-action="note-cancel">${p.coach_note ? 'Cancel' : 'No message'}</button></div>
        </form>`
      : `<div style="margin-top:12px">${p.coach_note ? `<p class="small"><b>Your message to ${name}</b><br><span style="white-space:pre-line;overflow-wrap:anywhere">${esc(p.coach_note)}</span></p>` : ''}
          <div class="row"><button class="btn secondary small" data-action="note-write">${p.coach_note ? 'Change message' : `Write to ${name} why`}</button>${p.coach_note ? '<button class="btn secondary small" data-action="note-remove">Remove message</button>' : ''}</div></div>`
  return card(`<p class="muted">Untick what you want to turn off: it applies at once, and disappears from ${name}'s app the next time it opens. The same switches are in your own app: Food → What each person can use.</p>
    ${rows}
    ${off.includes('all') ? `<p class="small">${name} sees “The coach is on vacation” and can only log their weight.</p>` : ''}
    ${message}
    <p class="muted small" style="margin-top:12px">For a meal between two people, both sides must be on. Steps, weigh-ins and workouts from other apps keep coming in; meals stop when food, or logging their own, is off. Nothing is deleted, and you can turn it back on at any time.</p>`)
}

/** Only these two cards: a profile being filled in above is not touched. */
function renderSwitches() {
  const card = document.getElementById('switches-card')
  if (!card) return
  card.outerHTML = switchesView(state.data)
  document.getElementById('home-card').outerHTML = homeOrderView(state.data)
}

/** The order of the sections on their Home page: what they see first when they open Forza!. */
function homeOrderView(d) {
  const p = d.profile ?? {}
  const rows = d.homeOrder
    .map((id, i) => {
      const s = d.homeSections.find((x) => x.id === id)
      const hidden = s.training && p.hide_training
      const notCoach = s.coach && state.family?.coach_id !== state.selected
      const noEnergy = s.energy && !p.show_energy_trend
      const off = state.family?.coach_id === state.selected ? [] : (p.food_logging_off ?? [])
      const feature = s.training ? 'workouts' : d.homeFeature[id]
      const turnedOff = feature && (off.includes(feature) || closedAbove(d, off, feature))
      const on = !d.homeHidden.includes(id)
      return `<tr><td>${i + 1}</td><td><label class="row small" style="flex-wrap:nowrap"><input type="checkbox" data-home-shown="${esc(id)}" ${on ? 'checked' : ''}> ${esc(s.en)}</label>${turnedOff ? ' <span class="muted small">(hidden: turned off above)</span>' : hidden ? ' <span class="muted small">(hidden: training section is off)</span>' : notCoach ? ' <span class="muted small">(hidden: not the family coach)</span>' : noEnergy ? ' <span class="muted small">(hidden: "Energy and weight in detail" is off)</span>' : ''}</td>
        <td class="row" style="flex-wrap:nowrap"><button class="btn secondary small" data-action="home-up" data-i="${i}" ${i ? '' : 'disabled'}>↑</button><button class="btn secondary small" data-action="home-down" data-i="${i}" ${i < d.homeOrder.length - 1 ? '' : 'disabled'}>↓</button></td></tr>`
    })
    .join('')
  return `<div class="card" id="home-card"><h2>Home page</h2>
    <p class="muted">What they see first when they open Forza!. Tick the parts to show, move them up or down, then save: their phone shows the new Home page the next time the app opens. They can also change it in the app (Settings → Arrange the Home page).</p>
    <table><tbody>${rows}</tbody></table>
    <div class="row" style="margin-top:8px"><button class="btn" data-action="home-save">Save Home page</button>${p.home_order || p.home_hidden ? '<button class="btn secondary" data-action="home-reset">Back to the usual Home page</button>' : ''}</div>
  </div>`
}

/** Weigh-ins from a CSV file: who is in it, and which person each member is. */
function weightsCsvCard() {
  const w = state.weightsCsv
  const people = state.users ?? []
  const day = (d) => fmtDate(d, { day: 'numeric', month: 'short', year: 'numeric' })
  return `<div class="card"><h2>Weigh-ins from a file (EufyLife and others)</h2>
    <p class="muted small">In EufyLife: Me → Settings → Export data (or "Esporta dati"), then choose the file here. Other apps and spreadsheets work too: a date column and a weight column are enough. A file with the whole family is fine: choose who each member is. Weigh-ins already in Forza! are skipped.</p>
    <label class="btn secondary" style="display:inline-block">Choose a CSV file<input type="file" id="weights-csv" accept=".csv,text/csv,text/plain" hidden></label>
    ${
      w
        ? `<table style="margin-top:10px"><thead><tr><th>In the file</th><th class="num">Weigh-ins</th><th>From – to</th><th>Import into</th></tr></thead><tbody>
        ${w.members
          .map(
            (m) => `<tr><td><b>${esc(m.member ?? 'Everyone in the file')}</b>${m.withFat ? `<div class="small muted">${m.withFat} with body fat</div>` : ''}</td><td class="num">${m.count}</td><td class="small">${day(m.from)} – ${day(m.to)}</td>
          <td><select data-wcsv="${esc(m.member ?? '')}"><option value="">Don't import</option>${people.map((u) => `<option value="${esc(u.id)}" ${w.map[m.member ?? ''] === u.id ? 'selected' : ''}>${esc(u.profile?.display_name || u.email)}</option>`).join('')}</select></td></tr>`,
          )
          .join('')}
        </tbody></table>
        <div class="row" style="margin-top:10px"><button class="btn" data-action="wcsv-import">Import</button><button class="btn secondary" data-action="wcsv-cancel">Cancel</button></div>`
        : ''
    }
  </div>`
}

function importView() {
  const b = state.bws
  const dev = b.devices
  const devices = dev?.devices ?? []
  const ready = devices.filter((x) => x.state === 'device')
  return `${weightsCsvCard()}<div class="card"><h2>Import from Build With Science</h2>
      <p>Brings over their past workouts (every set, with effort), the weekly plan (days, supersets) and their goal. Weigh-ins come by themselves through Health Connect once the Forza! helper app is set up.</p>
      <ol>
        <li>On their Android phone: Settings → About phone → tap <b>Build number</b> 7 times; then Settings → System → Developer options → turn on <b>USB debugging</b>.</li>
        <li>Connect the phone to this computer with a USB cable and tap <b>Allow</b> on the phone.</li>
        <li>Unlock the phone, keep it unlocked (set the screen timeout to 30 minutes) and don't touch it while it works: Forza! Coach opens Build With Science and reads the screens. About 30 seconds per workout.</li>
      </ol>
      <div class="row">
        <button class="btn secondary" data-action="bws-devices">Check the phone</button>
        ${dev && !dev.adb ? '<button class="btn secondary" data-action="bws-adb">Download Android tools (15 MB, from Google)</button>' : ''}
      </div>
      ${dev ? `<p class="small">${!dev.adb ? 'Android tools (adb) are not installed yet.' : !devices.length ? 'No phone found: check the cable and USB debugging.' : devices.map((x) => `${esc(x.model || x.serial)}: ${x.state === 'device' ? '<span class="ok">ready</span>' : x.state === 'unauthorized' ? 'tap Allow on the phone' : esc(x.state)}`).join('<br>')}</p>` : ''}
      ${ready.length ? `<form class="stack" data-form="bws" style="margin-top:8px">
        ${ready.length > 1 ? `<label class="field">Phone<select name="serial">${ready.map((x) => `<option value="${esc(x.serial)}">${esc(x.model || x.serial)}</option>`).join('')}</select></label>` : `<input type="hidden" name="serial" value="${esc(ready[0].serial)}">`}
        <label class="row small"><input type="radio" name="since" value="new" checked> Only workouts not imported yet</label>
        <label class="row small"><input type="radio" name="since" value="all"> Everything from the last 12 months</label>
        <label class="row small"><input type="checkbox" name="plan" value="1" checked> Plan and weekly schedule</label>
        <label class="row small"><input type="checkbox" name="profile" value="1" checked> Goal and settings</label>
        <div><button class="btn">Start the import</button></div>
      </form>` : ''}
      ${b.job ? jobLog(b.job) : ''}
      ${b.job?.status === 'done' ? '<p class="small"><button class="btn secondary small" data-action="bws-file">Download the file</button> <span class="muted">(to keep, or to import in the app: Settings → Connect Health & scale)</span></p>' : ''}
    </div>
    ${autoSyncCard(ready)}
    <div class="card"><h2>Import a history file</h2>
      <p class="muted">A <code>forza-history-v1</code> JSON file (workouts with every set, a plan, weigh-ins, meals), for example converted from another app. Importing the same file again does not create duplicates.</p>
      <form class="row" data-form="import"><input name="file" type="file" accept="application/json,.json" required><button class="btn">Import</button></form></div>`
}

function autoSyncCard(ready) {
  const a = state.auto?.settings
  const on = Boolean(a?.enabled)
  const when = (t) => fmtDate(t, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  return `<div class="card"><h2>Automatic sync</h2>
    <p>Forza! Coach can import new workouts by itself whenever ${on ? `<b>${esc(a.model || 'this phone')}</b>` : 'this phone'} is connected to this computer, with a cable or with <b>Wi-Fi debugging</b> (Developer options → Wireless debugging; then <code>adb pair</code> once). It waits until the phone has been unlocked and untouched for 3 minutes, shows a notice on it, imports, then goes back to the home screen. Touching the phone stops it; it tries again later.</p>
    <p class="muted small">Meals and weigh-ins need no computer: the Forza! Health app on the phone sends them every hour through Health Connect.</p>
    ${on
      ? `<p><span class="pill good">On</span> every ${esc(a.everyHours)} h · plan ${a.plan === false ? 'not synced' : 'kept in sync'}<br>
         <span class="small muted">Last import: ${a.lastRun ? `${when(a.lastRun)} (${esc(a.lastResult ?? '')})` : 'not yet'}${a.lastError ? ` · last problem: ${esc(a.lastError)}` : ''}</span></p>
         ${state.auto?.background ? '' : '<p class="note small">Forza! Coach must be running for this. To keep it running without opening it, turn on <b>Setup → Run in the background</b>.</p>'}
         <div class="row"><button class="btn" data-action="sync-now">Sync now</button><button class="btn secondary" data-action="auto-off">Turn off</button></div>
         <p class="muted small">Sync now runs within a minute if the phone is connected and unlocked (no need to wait for it to be idle). The person can also press "Sync now" in the app.</p>`
      : ready.length
        ? `<form class="row" data-form="auto-on">
            ${ready.length > 1 ? `<select name="serial">${ready.map((x) => `<option value="${esc(x.serial)}">${esc(x.model || x.serial)}</option>`).join('')}</select>` : `<input type="hidden" name="serial" value="${esc(ready[0].serial)}">`}
            <label class="small">every <select name="everyHours">${[1, 3, 6, 12, 24].map((h) => `<option value="${h}" ${h === 3 ? 'selected' : ''}>${h} h</option>`).join('')}</select></label>
            <label class="row small"><input type="checkbox" name="plan" value="1" checked> keep the plan in sync (Build With Science is the source of the plan)</label>
            <button class="btn">Turn on</button></form>`
        : '<p class="muted small">Check the phone above first.</p>'}
    ${state.auto?.job ? `<details style="margin-top:8px"><summary class="small">Last automatic run</summary>${jobLog(state.auto.job)}</details>` : ''}
  </div>`
}

// ---------------------------------------------------------------------------
// Food photo AI: keys overview and model use order
// ---------------------------------------------------------------------------

function aiCards(st) {
  if (!st.accessToken) return '<div class="card"><h2>Food photo AI</h2><p class="muted">Add your Supabase access token above to manage the AI keys.</p></div>'
  const ai = state.ai
  if (!ai) return '<div class="card"><h2>Food photo AI</h2><p class="muted">Loading…</p></div>'
  const provider = (id) => ai.providers.find((p) => p.id === id)
  const keyRows = ai.providers
    .map(
      (p) => `<tr>
        <td><b>${esc(p.name)}</b><div class="muted small">${esc(p.note)}</div></td>
        <td>${p.set ? '<span class="pill good">key saved</span>' : '<span class="pill info">no key</span>'}</td>
        <td><form class="row" data-form="ai-key" data-provider="${esc(p.id)}" style="flex-wrap:nowrap">
          ${p.base ? '<input name="base" placeholder="https://…/v1" style="width:150px" autocomplete="off">' : ''}
          <input name="key" type="password" placeholder="${p.set ? 'replace key' : 'paste key'}" autocomplete="off" style="width:170px" required>
          <button class="btn secondary small">Save</button></form></td>
        <td class="row" style="flex-wrap:nowrap">${p.keyUrl ? `<a class="small" href="${esc(p.keyUrl)}" target="_blank" rel="noreferrer">Get a key ↗</a>` : ''}
          ${p.set ? `<button class="btn danger small" data-action="ai-key-del" data-provider="${esc(p.id)}">Remove</button>` : ''}</td>
      </tr>`,
    )
    .join('')
  let usable = 0
  const orderRows = ai.order
    .map((step, i) => {
      const has = provider(step.provider)?.set
      const testIndex = has ? usable++ : null
      const models = state.aiModels[step.provider] ?? []
      return `<tr>
        <td class="num"><b>${i + 1}</b></td>
        <td><select data-ai="${i}" data-field="provider">${ai.providers.map((p) => `<option value="${esc(p.id)}" ${p.id === step.provider ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></td>
        <td><input data-ai="${i}" data-field="model" value="${esc(step.model)}" list="models-${esc(step.provider)}" style="width:100%;min-width:220px" placeholder="model name">
          <datalist id="models-${esc(step.provider)}">${models.map((m) => `<option value="${esc(m.id)}">${m.free ? 'free' : ''}</option>`).join('')}</datalist></td>
        <td>${has ? '' : '<span class="pill warn" title="Add this provider\'s key above">no key: skipped</span>'}</td>
        <td class="row" style="flex-wrap:nowrap">
          <button class="btn secondary small" data-action="ai-up" data-i="${i}" ${i ? '' : 'disabled'}>↑</button>
          <button class="btn secondary small" data-action="ai-down" data-i="${i}" ${i < ai.order.length - 1 ? '' : 'disabled'}>↓</button>
          <button class="btn danger small" data-action="ai-del" data-i="${i}" ${ai.order.length > 1 ? '' : 'disabled'}>✕</button>
          ${testIndex !== null ? `<button class="btn secondary small" data-action="ai-test-one" data-only="${testIndex}" title="Test only this model (save the order first)">Test</button>` : ''}
        </td></tr>`
    })
    .join('')
  return `<div class="card"><h2>Food photo AI: keys</h2>
      <p class="muted small">Keys are stored as secrets of your Supabase project, never on this computer, and are never shown again. Add as many as you like: the order below decides which one is used.</p>
      <table><tbody>${keyRows}</tbody></table>
    </div>
    <div class="card"><h2>Food photo AI: model use order</h2>
      <p>Tried from the top. When a model is busy, hits its free limit or fails, the next one answers the photo. Models whose provider has no key are skipped.</p>
      <table><thead><tr><th>#</th><th>Provider</th><th>Model</th><th></th><th></th></tr></thead><tbody>${orderRows}</tbody></table>
      <div class="row" style="margin-top:10px">
        <button class="btn secondary" data-action="ai-add">+ Model</button>
        <span style="flex:1"></span>
        <button class="btn" data-action="ai-order-save">Save order</button>
      </div>
      <p class="muted small" style="margin-top:12px">Test with a photo of a meal or of a nutrition label: the whole order, or one row (its Test button).</p>
      <form class="row" data-form="ai-test"><input name="photo" type="file" accept="image/*" required><select name="mode"><option value="plate">Plate</option><option value="label">Nutrition label</option></select><button class="btn">Test the whole order</button></form>
      <div id="ai-result"></div>
    </div>`
}

async function loadAi() {
  if (!state.status?.accessToken) return
  state.ai = await api('/api/setup/ai').catch((e) => {
    toast(`AI settings: ${e.message}`)
    return null
  })
  for (const p of new Set((state.ai?.order ?? []).map((s) => s.provider))) await loadModels(p)
}

async function loadModels(provider) {
  if (!state.aiModels[provider]) state.aiModels[provider] = await api(`/api/setup/ai-models?provider=${encodeURIComponent(provider)}`).catch(() => [])
}

function showAiResult(r) {
  const out = document.getElementById('ai-result')
  const rows = r.items ?? [{ name: `${r.name} (per 100 g)`, grams: 100, kcal: r.kcal, protein_g: r.protein_g, carbs_g: r.carbs_g, fat_g: r.fat_g }]
  out.innerHTML = `<p class="ok">It works: ${esc(r.model)}, ${fmtNum(r.ms / 1000, 1)} s</p>
    ${r.tried?.length ? `<details><summary class="small">Skipped before it (${r.tried.length})</summary><pre class="log">${esc(r.tried.join('\n'))}</pre></details>` : ''}
    <table><thead><tr><th>Food</th><th class="num">g</th><th class="num">kcal</th><th class="num">P / C / F</th></tr></thead><tbody>${rows.map((i) => `<tr><td>${esc(i.name)}</td><td class="num">${fmtNum(i.grams)}</td><td class="num">${fmtNum(i.kcal)}</td><td class="num">${fmtNum(i.protein_g, 1)} / ${fmtNum(i.carbs_g, 1)} / ${fmtNum(i.fat_g, 1)}</td></tr>`).join('')}</tbody></table>${r.tip ? `<p class="muted small">${esc(r.tip)}</p>` : ''}`
}

async function testAi(only) {
  const out = document.getElementById('ai-result')
  if (!state.aiPhoto) {
    out.innerHTML = '<p class="pill warn">Choose a test photo first (below).</p>'
    return
  }
  out.innerHTML = '<p class="muted">Asking the AI…</p>'
  try {
    showAiResult(await api('/api/setup/test-ai', { method: 'POST', body: { image: state.aiPhoto.image, mode: state.aiPhoto.mode, ...(only !== undefined ? { only } : {}) } }))
  } catch (e) {
    out.innerHTML = `<p class="pill warn">Did not work</p><pre class="log">${esc(e.message)}</pre>`
  }
}

async function loadAuto() {
  if (state.selected) state.auto = await api(`/api/users/${state.selected}/auto-sync`)
}

async function pollJob(id, holder) {
  for (;;) {
    const job = await api(`/api/jobs/${id}`)
    holder.job = job
    render()
    const log = document.getElementById('job-log')
    if (log) log.scrollTop = log.scrollHeight
    if (job.status !== 'running') return job
    await new Promise((r) => setTimeout(r, 1500))
  }
}

async function loadStatus() {
  state.status = await api('/api/status')
}

const fileToBase64 = (file) =>
  new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const scale = Math.min(1, 1600 / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * scale)
      c.height = Math.round(img.height * scale)
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
      resolve(c.toDataURL('image/jpeg', 0.85).split(',')[1])
    }
    img.onerror = reject
    img.src = URL.createObjectURL(file)
  })

/** Buttons of the Lessons & tips page. */
async function knowledgeAction(action, btn) {
  const kb = state.kb
  if (action === 'kb-suggest') {
    const topic = document.getElementById('kb-topic').value.trim()
    if (!topic) return toast('Write a topic first')
    state.kbTopic = topic
    toast('Writing a draft… (up to a minute)')
    btn.disabled = true
    try {
      state.kbIdea = { ...(await api('/api/kb/suggest', { method: 'POST', body: { topic } })), added: [] }
    } finally {
      btn.disabled = false
    }
    return render()
  }
  if (action === 'kb-idea-close') {
    state.kbIdea = null
    return render()
  }
  if (action === 'kb-idea-use') {
    const x = state.kbIdea.lesson
    const id = x.title.en.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'new_lesson'
    state.kbEdit = { ...x, id: kbLessons().flat().some((l) => l.id === id) ? `${id}_2`.slice(0, 40) : id, isNew: true, track: 'course' }
    return render()
  }
  if (action === 'tip-idea-add') {
    const i = Number(btn.dataset.i)
    const tip = state.kbIdea.tips[i]
    const n = Math.max(0, ...[...kb.builtIn.tips, ...kb.tips].map((t) => Number(/^tip(\d+)$/.exec(t.id)?.[1] ?? 0))) + 1
    await api(`/api/kb/tips/tip${n}`, { method: 'PUT', body: { text_en: tip.en, text_it: tip.it, topic: '', hidden: false } })
    state.kbIdea.added.push(i)
    state.kb = await api('/api/kb')
    toast('Tip added: it is now among the tips of the day')
    return render()
  }
  if (action === 'tip-preview') {
    state.tipPreview = state.tipPreview === btn.dataset.id ? null : btn.dataset.id
    render()
    return sendPreviews()
  }
  const [course, expert] = kbLessons()
  const lesson = [...course, ...expert].find((l) => l.id === btn.dataset.id)
  const save = (l, patch) => api(`/api/kb/lessons/${encodeURIComponent(l.id)}`, { method: 'PUT', body: { track: l.track, position: l.row?.position ?? null, hidden: l.hidden, content: l.row?.content ?? {}, ...patch } })
  if (action === 'kb-edit') state.kbEdit = { ...lesson, isNew: false }
  if (action === 'kb-new') state.kbEdit = { id: '', isNew: true, track: 'course', emoji: '📘', tone: 'blue', title: { en: '', it: '' }, subtitle: { en: '', it: '' }, blocks: JSON.parse(KB_BLOCK_EXAMPLE).slice(0, 2), sources: [] }
  if (action === 'kb-cancel') state.kbEdit = null
  if (action === 'kb-hide') await save(lesson, { hidden: !lesson.hidden })
  if (action === 'kb-move') {
    // Every lesson of the track gets its place, so the order is the same everywhere.
    const list = lesson.track === 'expert' ? expert : course
    const i = list.indexOf(lesson)
    const j = i + Number(btn.dataset.dir)
    ;[list[i], list[j]] = [list[j], list[i]]
    await Promise.all(list.map((l, k) => save(l, { position: k })))
  }
  if (action === 'kb-order-reset') {
    // Built-in lessons go back to their places; new lessons stay where they are, after them.
    const builtIn = (r) => kb.builtIn.lessons.find((b) => b.id === r.id)
    await Promise.all(
      kb.lessons
        .filter((r) => r.position != null && builtIn(r))
        .map((r) =>
          !r.hidden && !Object.keys(r.content ?? {}).length && r.track === builtIn(r).track
            ? api(`/api/kb/lessons/${encodeURIComponent(r.id)}`, { method: 'DELETE' })
            : api(`/api/kb/lessons/${encodeURIComponent(r.id)}`, { method: 'PUT', body: { ...r, position: null } }),
        ),
    )
  }
  if (action === 'kb-reset') {
    if (!confirm(lesson.builtIn ? 'Go back to the original lesson? Your changes to it are lost.' : 'Delete this lesson for everyone?')) return
    await api(`/api/kb/lessons/${encodeURIComponent(lesson.id)}`, { method: 'DELETE' })
    state.kbEdit = null
  }
  const tipRow = (id) => app.querySelector(`[data-tip="${CSS.escape(id)}"]`)
  const tipBody = (id) => Object.fromEntries([...tipRow(id).querySelectorAll('textarea, select')].map((x) => [x.name, x.value.trim()]))
  if (action === 'tip-save') await api(`/api/kb/tips/${btn.dataset.id}`, { method: 'PUT', body: { ...tipBody(btn.dataset.id), hidden: kb.tips.find((t) => t.id === btn.dataset.id)?.hidden ?? false } })
  if (action === 'tip-hide') {
    const current = kb.tips.find((t) => t.id === btn.dataset.id)
    await api(`/api/kb/tips/${btn.dataset.id}`, { method: 'PUT', body: { ...tipBody(btn.dataset.id), hidden: !current?.hidden } })
  }
  if (action === 'tip-reset') await api(`/api/kb/tips/${btn.dataset.id}`, { method: 'DELETE' })
  if (action === 'tip-new') {
    const n = Math.max(0, ...[...kb.builtIn.tips, ...kb.tips].map((t) => Number(/^tip(\d+)$/.exec(t.id)?.[1] ?? 0))) + 1
    await api(`/api/kb/tips/tip${n}`, { method: 'PUT', body: { text_en: 'New tip', text_it: 'Nuovo consiglio', topic: '', hidden: false } })
  }
  if (!['kb-edit', 'kb-new', 'kb-cancel'].includes(action)) {
    state.kb = await api('/api/kb')
    toast('Saved')
  }
  render()
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

document.querySelector('.top nav').addEventListener('click', async (e) => {
  const view = e.target.closest('button')?.dataset.view
  if (!view) return
  state.view = view
  if (view === 'knowledge') {
    render()
    state.kb = await api('/api/kb')
  }
  if (view === 'setup') {
    state.autostart = (await api('/api/setup/autostart').catch(() => ({ enabled: false }))).enabled
    render()
    await loadAi()
  }
  render()
})

app.addEventListener('change', async (e) => {
  if (e.target.dataset?.bind === 'trendFrom' || e.target.dataset?.bind === 'trendTo') {
    const view = (state.trendView ??= { ...TREND_VIEW })
    view[e.target.dataset.bind === 'trendFrom' ? 'from' : 'to'] = e.target.value || null
    // From after To: the two swap, so the range is never empty by mistake.
    if (view.from && view.to && view.from > view.to) [view.from, view.to] = [view.to, view.from]
    return render()
  }
  if (e.target.dataset?.bind === 'bwsTdee') {
    const v = Number(e.target.value)
    state.bwsTdee = v > 0 ? v : null
    return render()
  }
  // A Home page part ticked or not: kept until saved (moving a part redraws the list).
  if (e.target.dataset?.homeShown && state.data?.homeHidden) {
    const id = e.target.dataset.homeShown
    state.data.homeHidden = e.target.checked ? state.data.homeHidden.filter((x) => x !== id) : [...state.data.homeHidden, id]
    return
  }
  // Something they can use, on or off: at once. What is being written to them stays.
  if (e.target.dataset?.switch) {
    const { selected, data } = state
    const what = e.target.dataset.switch
    const on = e.target.checked
    const draft = document.querySelector('#switches-card textarea')
    if (draft && state.note) state.note.text = draft.value
    document.querySelectorAll('[data-switch]').forEach((x) => (x.disabled = true))
    let ask = false
    try {
      Object.assign(data.profile, await api(`/api/users/${selected}/switch`, { method: 'PUT', body: { what, on } }))
      if (!data.profile.food_logging_off.length) state.note = null
      // Just turned off, with no message yet: the moment to say why, asked once per person.
      ask = !on && !data.profile.coach_note && !state.note && !state.noteAsked.has(selected)
      if (ask) {
        state.noteAsked.add(selected)
        state.note = { id: selected, text: '' }
      }
    } catch (err) {
      toast(`Error: ${err.message}`)
    }
    if (state.data !== data) return
    renderSwitches()
    return (ask ? document.querySelector('#switches-card textarea') : document.querySelector(`[data-switch="${what}"]`))?.focus()
  }
  if (e.target.id === 'weights-csv') {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const { members } = await api('/api/weights-csv/preview', { method: 'POST', body: { text } })
      // Each member goes to the person with the same name; a file without names goes to the person open here.
      const map = Object.fromEntries(members.map((m) => [m.member ?? '', m.person ?? (m.member ? '' : state.selected)]))
      state.weightsCsv = { text, members, map }
    } catch (err) {
      toast(`Error: ${err.message}`)
    }
    return render()
  }
  if (e.target.id === 'family-coach') {
    try {
      state.family = await api('/api/family', { method: 'PUT', body: { coach_id: e.target.value || null } })
      const who = state.users.find((u) => u.id === state.family.coach_id)
      toast(who ? `${who.profile?.display_name || who.email} is the family coach` : 'No family coach')
    } catch (err) {
      toast(`Error: ${err.message}`)
    }
    return render()
  }
  if (e.target.id === 'food-day') {
    state.foodDay = e.target.value || null
    return render()
  }
  if (e.target.id === 'dash-exercise') {
    state.dash.exercise = e.target.value
    return render()
  }
  // Any two days: changing one makes the period the coach's own.
  if (e.target.id === 'dash-from' || e.target.id === 'dash-to') {
    const a = document.getElementById('dash-from').value
    const b = document.getElementById('dash-to').value
    if (!a || !b) return
    state.dash = { ...state.dash, range: null, from: a <= b ? a : b, to: a <= b ? b : a }
    return render()
  }
  if (e.target.dataset?.move !== undefined && e.target.value) {
    const { move: template_id, from: from_day } = e.target.dataset
    try {
      await api(`/api/users/${state.selected}/moves`, { method: 'POST', body: { template_id, from_day, to_day: e.target.value } })
      toast('Moved: their phone shows it on the new day')
    } catch (err) {
      toast(`Error: ${err.message}`)
    }
    return selectUser(state.selected)
  }
  // A food ticked in the meal editor, to copy.
  if (e.target.dataset?.mealCopy !== undefined) {
    state.mealEdit.items[Number(e.target.dataset.mealCopy)].pick = e.target.checked
    return
  }
  if (e.target.dataset?.wcsv !== undefined) {
    state.weightsCsv.map[e.target.dataset.wcsv] = e.target.value
    return
  }
  if (e.target.id === 'media-file') {
    await uploadExerciseFiles([...e.target.files]).catch((err) => toast(`Error: ${err.message}`))
    return
  }
  if (e.target.dataset?.ai !== undefined && e.target.dataset.field === 'provider') {
    await loadModels(e.target.value)
    return render()
  }
  if (e.target.name === 'project') {
    state.setup.choice = e.target.value
    render()
  }
})

app.addEventListener('input', (e) => {
  const el = e.target
  if (el.id === 'ex-search') {
    state.exQuery = el.value
    render()
    const box = document.getElementById('ex-search')
    box.focus()
    box.setSelectionRange(box.value.length, box.value.length)
    return
  }
  if (el.id === 'kb-topic') {
    state.kbTopic = el.value
    return
  }
  // The previews follow what is typed in a lesson or a tip.
  if (el.closest('form[data-form="kb-lesson"]') || (state.tipPreview && el.closest(`[data-tip="${CSS.escape(state.tipPreview)}"]`))) schedulePreview()
  // What is typed in the exercise editor survives the redraw after an upload.
  if (el.name && el.closest('form[data-form="exercise"]')) {
    state.exEdit[el.name] = el.value
    return
  }
  if (el.dataset.mealField) {
    state.mealEdit[el.dataset.mealField] = el.value
    return
  }
  if (el.dataset.mealItem !== undefined) return mealItemInput(el)
  // The workout editor: its fields, and each set.
  if (el.dataset.sesField) {
    state.sesEdit[el.dataset.sesField] = el.value
    // A new workout taken from the plan: its exercises, with the sets of last time.
    const t = el.dataset.sesField === 'template_id' && !state.sesEdit.id ? state.data.templates.find((x) => x.id === el.value) : null
    if (t) {
      Object.assign(state.sesEdit, { name: t.name, exercises: setsFromTemplate(state.data, t) })
      render()
    }
    return
  }
  if (el.dataset.sesEx !== undefined) {
    const ex = state.sesEdit.exercises[Number(el.dataset.sesEx)]
    if (el.dataset.field === 'exercise_id') {
      ex.exercise_id = el.value
      return render()
    }
    ex.sets[Number(el.dataset.sesSet)][el.dataset.field] = el.value === '' ? null : Number(el.value)
    return
  }
  if (el.dataset.ai !== undefined) {
    state.ai.order[Number(el.dataset.ai)][el.dataset.field] = el.value
    return
  }
  if (el.dataset.plan === undefined || !el.dataset.field) return
  const t = state.plan[Number(el.dataset.plan)]
  if (el.dataset.ex !== undefined) t.exercises[Number(el.dataset.ex)][el.dataset.field] = el.value
  else t[el.dataset.field] = el.value
})

app.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]')
  if (!btn) return
  const { action } = btn.dataset
  const ti = Number(btn.dataset.plan)
  const ei = Number(btn.dataset.ex)
  try {
    if (action === 'recal-open') {
      state.recal = { rows: null }
      render()
      state.recal.rows = await api('/api/recalibrate')
      return render()
    }
    if (action === 'recal-close') {
      state.recal = null
      return render()
    }
    if (action === 'recal-apply') {
      const ids = [...document.querySelectorAll('.recal-pick:checked')].map((x) => x.value)
      if (!ids.length) return toast('Tick at least one person')
      const names = state.recal.rows.filter((r) => ids.includes(r.id)).map((r) => r.name).join(', ')
      if (!confirm(`Put ${names} on maintenance? Their goal becomes "maintenance", and check-ins, adjustments and hand-set calories are cleared.`)) return
      btn.disabled = true
      try {
        const { done } = await api('/api/recalibrate', { method: 'POST', body: { ids } })
        toast(`Done: ${done.map((x) => `${x.name} ${fmtNum(x.kcal)} kcal`).join(', ')}`)
        state.recal = null
        await loadUsers()
        if (state.selected) await selectUser(state.selected)
        return render()
      } finally {
        btn.disabled = false
      }
    }
    if (action === 'select') {
      state.recal = null
      state.signin = null
      state.mealEdit = null
      return selectUser(btn.dataset.id)
    }
    if (action === 'setup-projects') {
      Object.assign(state.setup, await api('/api/setup/projects'))
      return render()
    }
    if (action === 'setup-install' || action === 'setup-update') {
      const ref = action === 'setup-update' ? state.status.ref : state.setup.choice
      const body = { ref, geminiKey: document.getElementById('gemini-key')?.value.trim() || null, appUrl: document.getElementById('app-url')?.value.trim() || state.status.appUrl }
      const { id } = await api('/api/setup/install', { method: 'POST', body })
      const job = await pollJob(id, state.setup)
      await loadStatus()
      if (job.status === 'done' && action === 'setup-install') {
        toast('Forza! is installed')
        state.view = 'people'
        ;[state.catalogue] = await Promise.all([api('/api/catalogue'), loadUsers()])
      }
      return render()
    }
    if (action === 'setup-wizard') {
      state.status = { ...state.status, configured: false }
      return render()
    }
    if (action === 'job-stop') {
      await api(`/api/jobs/${btn.dataset.job}/stop`, { method: 'POST' })
      return toast('Stopping after the current step…')
    }
    if (action === 'app-view' || action === 'app-view-signin') {
      const r = await api(`/api/users/${state.selected}/app-view`, { method: 'POST', body: { signIn: action === 'app-view-signin' } })
      state.appView = { id: state.selected, ...r }
      return render()
    }
    if (action === 'app-link') {
      // Its sign-in works once: the link goes once it is followed.
      state.appLink = null
      return void setTimeout(render, 0)
    }
    if (action === 'app-view-tab') {
      // Opened during the click (a window opened after waiting is blocked), then sent to their app.
      const w = window.open('', `forza-${state.selected}`)
      try {
        const r = await api(`/api/users/${state.selected}/app-view`, { method: 'POST', body: {} })
        if (w) {
          w.opener = null
          w.location.href = r.url
          return
        }
        // New tabs blocked: a link to click instead.
        state.appLink = { id: state.selected, url: r.url }
      } catch (err) {
        w?.close()
        throw err
      }
      return render()
    }
    if (action === 'signin-code') {
      state.signin = await api(`/api/users/${state.selected}/signin-code`, { method: 'POST' })
      return render()
    }
    if (action === 'print') return window.print()
    if (action === 'copy-link') {
      await navigator.clipboard.writeText(state.signin.url)
      return toast('Link copied: send it only to them')
    }
    if (action === 'bws-devices') {
      state.bws.devices = await api('/api/bws/devices')
      await loadAuto()
      return render()
    }
    if (action === 'ai-up' || action === 'ai-down' || action === 'ai-del' || action === 'ai-add') {
      const order = state.ai.order
      const i = Number(btn.dataset.i)
      if (action === 'ai-up') [order[i - 1], order[i]] = [order[i], order[i - 1]]
      if (action === 'ai-down') [order[i + 1], order[i]] = [order[i], order[i + 1]]
      if (action === 'ai-del') order.splice(i, 1)
      if (action === 'ai-add') order.push({ provider: 'openrouter', model: '' })
      await loadModels(order.at(-1).provider)
      return render()
    }
    if (action === 'note-write' || action === 'note-cancel') {
      state.note = action === 'note-write' ? { id: state.selected, text: state.data.profile.coach_note } : null
      renderSwitches()
      return document.querySelector('#switches-card textarea')?.focus()
    }
    if (action === 'note-remove') {
      const { selected, data } = state
      Object.assign(data.profile, await api(`/api/users/${selected}/note`, { method: 'PUT', body: { note: '' } }))
      toast('Message removed')
      return renderSwitches()
    }
    if (action === 'home-up' || action === 'home-down') {
      const order = state.data.homeOrder
      const i = Number(btn.dataset.i)
      const j = action === 'home-up' ? i - 1 : i + 1
      ;[order[i], order[j]] = [order[j], order[i]]
      return render()
    }
    if (action === 'home-save' || action === 'home-reset') {
      const save = action === 'home-save'
      const home_order = save ? state.data.homeOrder : null
      const home_hidden = save ? state.data.homeHidden : null
      state.data.profile = await api(`/api/users/${state.selected}/profile`, { method: 'PUT', body: { home_order, home_hidden } })
      if (!home_order) state.data.homeOrder = state.data.homeSections.map((s) => s.id)
      state.data.homeHidden = home_hidden ?? state.data.homeSections.filter((s) => s.hidden).map((s) => s.id)
      toast('Home page saved')
      return render()
    }
    if (action === 'ai-order-save') {
      state.ai = await api('/api/setup/ai-order', { method: 'POST', body: { order: state.ai.order } })
      toast('Order saved: the next food photo uses it')
      return render()
    }
    if (action === 'ai-key-del') {
      if (!confirm('Remove this key from your Supabase project?')) return
      state.ai = await api(`/api/setup/ai-key/${btn.dataset.provider}`, { method: 'DELETE' })
      return render()
    }
    if (action === 'ai-test-one') return testAi(Number(btn.dataset.only))
    if (action === 'sync-now') {
      await api(`/api/users/${state.selected}/sync-now`, { method: 'POST' })
      return toast('Requested: it starts within a minute if the phone is connected and unlocked')
    }
    if (action === 'auto-off') {
      state.auto = await api(`/api/users/${state.selected}/auto-sync`, { method: 'POST', body: { enabled: false } })
      toast('Automatic sync turned off')
      return render()
    }
    if (action === 'autostart') {
      const { enabled } = await api('/api/setup/autostart', { method: 'POST', body: { enabled: btn.checked } })
      state.autostart = enabled
      toast(enabled ? 'Forza! Coach will start when you log in' : 'Forza! Coach will not start by itself')
      return render()
    }
    if (action === 'bws-adb') {
      const { id } = await api('/api/bws/download-adb', { method: 'POST' })
      await pollJob(id, state.bws)
      state.bws.devices = await api('/api/bws/devices')
      return render()
    }
    if (action === 'bws-file') {
      const file = await api(`/api/users/${state.selected}/bws-file`)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([JSON.stringify(file)], { type: 'application/json' }))
      a.download = 'forza-history-build-with-science.json'
      a.click()
      return
    }
    if (action === 'tab') {
      state.tab = btn.dataset.tab
      render()
      if (state.tab === 'food') loadPhotos()
      if (state.tab === 'alerts') loadAlerts(state.selected)
      if (state.tab === 'import') {
        await loadAuto()
        render()
      }
      return
    }
    if (action === 'ex-add') state.plan[ti].exercises.push({ exercise_id: state.catalogue?.builtIn[0]?.id ?? 'goblet_squat', sets: 3, rep_min: 8, rep_max: 12, rest_s: 90 })
    if (action === 'ex-del') state.plan[ti].exercises.splice(ei, 1)
    if (action === 'ex-up' && ei > 0) {
      const xs = state.plan[ti].exercises
      ;[xs[ei - 1], xs[ei]] = [xs[ei], xs[ei - 1]]
    }
    if (action === 'ex-down') {
      const xs = state.plan[ti].exercises
      if (ei < xs.length - 1) [xs[ei + 1], xs[ei]] = [xs[ei], xs[ei + 1]]
    }
    if (action === 'tpl-new') state.plan.push({ name: `Workout ${String.fromCharCode(65 + state.plan.length)}`, notes: '', position: state.plan.length, exercises: [], managed_by_admin: true })
    if (action === 'tpl-save') {
      const t = { ...state.plan[ti], position: ti }
      const saved = t.id ? await api(`/api/templates/${t.id}`, { method: 'PUT', body: t }) : await api(`/api/users/${state.selected}/templates`, { method: 'POST', body: t })
      state.plan[ti] = saved
      toast('Workout saved: it will appear on their phone')
    }
    if (action === 'tpl-del') {
      if (!confirm('Remove this workout from their plan? Their history is kept.')) return
      await api(`/api/templates/${state.plan[ti].id}`, { method: 'DELETE' })
      state.plan.splice(ti, 1)
      toast('Workout removed')
    }
    if (action === 'tpl-versions') {
      const t = state.plan[ti]
      state.versions = state.versions ?? {}
      state.versions[t.id] = state.versions[t.id] ? null : await api(`/api/templates/${t.id}/versions`)
    }
    if (action === 'tpl-restore') {
      const t = state.plan[ti]
      if (!confirm('Restore this version? The current version is kept in the list, so you can undo.')) return
      state.plan[ti] = await api(`/api/templates/${t.id}/restore/${btn.dataset.version}`, { method: 'POST' })
      state.versions[t.id] = await api(`/api/templates/${t.id}/versions`)
      toast('Version restored')
    }
    if (action === 'show-photos') {
      const grid = document.getElementById('photo-grid')
      grid.innerHTML = ''
      for (const ph of state.data.photos.slice(0, 24)) {
        const { url } = await api(`/api/progress-photo?path=${encodeURIComponent(ph.path)}`)
        if (!url) continue
        const fig = document.createElement('figure')
        fig.style.margin = '0'
        fig.innerHTML = `<img src="${esc(url)}" alt="" style="width:120px;height:160px;object-fit:cover;border-radius:10px"><figcaption class="small muted">${fmtDate(ph.taken_at)}${ph.weight_kg ? ' · ' + fmtKg(ph.weight_kg) + ' kg' : ''}</figcaption>`
        grid.append(fig)
      }
      return
    }
    if (action === 'plan-copy') {
      const from = document.getElementById('copy-from').value
      if (!confirm('Copy that person’s whole plan here? Workouts with the same name are replaced; starting weights are not copied.')) return
      const r = await api(`/api/users/${state.selected}/copy-plan`, { method: 'POST', body: { from } })
      toast(`Copied ${r.copied} workouts (${r.added} new, ${r.replaced} replaced)`)
      return selectUser(state.selected)
    }
    if (action.startsWith('kb-') || action.startsWith('tip-')) return knowledgeAction(action, btn)
    if (action.startsWith('meal-')) return mealAction(action, btn)
    if (action.startsWith('ses-')) return sessionAction(action, btn)
    if (action === 'food-day') {
      const step = Number(btn.dataset.step)
      const at = new Date(`${pickedDay(state.data).day}T12:00:00`)
      at.setDate(at.getDate() + step)
      state.foodDay = step && dayKey(at) < dayKey(new Date()) ? dayKey(at) : null
      return render()
    }
    if (action === 'split-nutrient') {
      state.mealSplit = btn.dataset.k
      return render()
    }
    if (action === 'trend-weeks' || action === 'trend-series') {
      const view = (state.trendView ??= { ...TREND_VIEW })
      // A preset clears the dates typed.
      if (action === 'trend-weeks') Object.assign(view, { weeks: Number(btn.dataset.n), from: null, to: null })
      else view.hidden = view.hidden.includes(btn.dataset.key) ? view.hidden.filter((k) => k !== btn.dataset.key) : [...view.hidden, btn.dataset.key]
      return render()
    }
    if (action === 'dash-metric' || action === 'dash-range') {
      state.dash = { ...state.dash, ...(action === 'dash-metric' ? { metric: btn.dataset.k } : { range: Number(btn.dataset.r) }) }
      return render()
    }
    if (action === 'wcsv-cancel') {
      state.weightsCsv = null
      return render()
    }
    if (action === 'wcsv-import') {
      const w = state.weightsCsv
      const { result } = await api('/api/weights-csv/import', { method: 'POST', body: { text: w.text, map: w.map } })
      state.weightsCsv = null
      const name = (id) => (state.users ?? []).find((u) => u.id === id)?.profile?.display_name ?? 'someone'
      toast(result.length ? result.map((r) => `${name(r.user_id)}: ${r.added} added${r.skipped ? `, ${r.skipped} already there` : ''}`).join(' · ') : 'Nothing to import')
      await loadUsers()
      return selectUser(state.selected)
    }
    if (action.startsWith('exm-') || action.startsWith('media-') || action.startsWith('lib-')) return exerciseAction(action, btn)
    if (action === 'tpl-copy') {
      const t = state.data.templates[Number(btn.dataset.plan)]
      const select = document.getElementById(`copy-to-${btn.dataset.plan}`)
      const name = select.selectedOptions[0]?.textContent
      if (!confirm(`Copy "${t.name}" to ${name}'s plan? A workout with the same name there is replaced; starting weights are not copied.`)) return
      const r = await api(`/api/users/${state.selected}/copy-workouts`, { method: 'POST', body: { to: select.value, ids: [t.id] } })
      toast(r.replaced ? `Replaced "${t.name}" in ${name}'s plan` : `Added "${t.name}" to ${name}'s plan`)
      return
    }
    render()
  } catch (err) {
    toast(`Error: ${err.message}`)
  }
})

app.addEventListener('submit', async (e) => {
  e.preventDefault()
  const form = e.target
  const data = Object.fromEntries(new FormData(form))
  try {
    if (form.dataset.form === 'create-user') {
      const { id } = await api('/api/users', { method: 'POST', body: data })
      toast('Account created')
      await loadUsers()
      state.tab = 'phone'
      state.signin = null
      return selectUser(id)
    }
    if (form.dataset.form === 'setup-token') {
      Object.assign(state.setup, await api('/api/setup/token', { method: 'POST', body: data }))
      await loadStatus()
      toast('Token saved')
      if (state.status.configured) await loadAi()
      return render()
    }
    if (form.dataset.form === 'setup-create') {
      const p = await api('/api/setup/create-project', { method: 'POST', body: data })
      toast('Project created: it is starting, this takes about 2 minutes')
      Object.assign(state.setup, await api('/api/setup/projects'))
      state.setup.choice = p.ref ?? p.id
      return render()
    }
    if (form.dataset.form === 'ai-key') {
      state.ai = await api('/api/setup/ai-key', { method: 'POST', body: { ...data, provider: form.dataset.provider } })
      toast('Key saved as a secret of your Supabase project')
      return render()
    }
    if (form.dataset.form === 'ai-test') {
      state.aiPhoto = { image: await fileToBase64(form.querySelector('input[type=file]').files[0]), mode: data.mode }
      return testAi()
    }
    if (form.dataset.form === 'app-url') {
      await api('/api/setup/app-url', { method: 'POST', body: data })
      await loadStatus()
      toast('Saved')
      return render()
    }
    if (form.dataset.form === 'kb-lesson') {
      const l = state.kbEdit
      let content
      try {
        content = lessonFromForm(form)
      } catch (err) {
        return toast(`The content or the quiz is not valid JSON: ${err.message}`)
      }
      // A built-in lesson keeps only what was changed, so the rest still gets the app's own updates.
      const original = state.kb.builtIn.lessons.find((x) => x.id === data.id)
      if (original) for (const k of Object.keys(content)) if (JSON.stringify(content[k]) === JSON.stringify(original[k])) delete content[k]
      const track = data.track
      // A lesson moved to the other track goes to its end.
      const position = l.track === track ? (l.row?.position ?? null) : null
      await api(`/api/kb/lessons/${encodeURIComponent(data.id)}`, { method: 'PUT', body: { track, position, hidden: l.hidden ?? false, content } })
      state.kbEdit = null
      state.kb = await api('/api/kb')
      toast('Saved: everyone sees it the next time they open Learn')
      return render()
    }
    if (form.dataset.form === 'coach-note') {
      const { selected, data } = state
      Object.assign(data.profile, await api(`/api/users/${selected}/note`, { method: 'PUT', body: { note: form.elements.note.value } }))
      state.note = null
      toast('Message saved')
      return renderSwitches()
    }
    if (form.dataset.form === 'profile') {
      const body = { ...data, finish_setup: Boolean(data.finish_setup) }
      const tuning = {}
      for (const k of ['protein_per_kg', 'fat_pct', 'kcal_band']) tuning[k] = data[`tune_${k}`] ?? ''
      for (const k of Object.keys(data)) if (k.startsWith('tune_')) delete body[k]
      body.target_tuning = tuning
      const before = state.data.energy?.targets?.kcal
      state.data.profile = await api(`/api/users/${state.selected}/profile`, { method: 'PUT', body })
      // The targets are worked out on the server from the profile: load them again, or the old ones stay on screen.
      const [fresh] = await Promise.all([api(`/api/users/${state.selected}`), loadUsers()])
      Object.assign(state.data, { profile: fresh.profile, energy: fresh.energy, breakdown: fresh.breakdown, targetHistory: fresh.targetHistory, partialDays: fresh.partialDays, foodDays: fresh.foodDays })
      const after = state.data.energy?.targets?.kcal
      toast(before && after && before !== after ? `Profile saved: daily calories ${fmtNum(before)} → ${fmtNum(after)} kcal` : 'Profile saved')
      return render()
    }
    if (form.dataset.form === 'auto-on') {
      state.auto = await api(`/api/users/${state.selected}/auto-sync`, { method: 'POST', body: { enabled: true, serial: data.serial, everyHours: data.everyHours, plan: Boolean(data.plan) } })
      toast('Automatic sync is on')
      return render()
    }
    if (form.dataset.form === 'bws') {
      const body = { serial: data.serial, since: data.since, plan: Boolean(data.plan), profile: Boolean(data.profile) }
      const { id } = await api(`/api/users/${state.selected}/bws`, { method: 'POST', body })
      const job = await pollJob(id, state.bws)
      if (job.status === 'done') {
        toast(`Imported ${job.result.sessions ?? 0} workouts`)
        return selectUser(state.selected)
      }
      return
    }
    if (form.dataset.form === 'password') {
      await api(`/api/users/${state.selected}/password`, { method: 'POST', body: data })
      toast('Password updated')
      form.reset()
    }
    if (form.dataset.form === 'import') {
      const file = form.querySelector('input[type=file]').files[0]
      const body = JSON.parse(await file.text())
      toast('Importing…')
      const r = await api(`/api/users/${state.selected}/import`, { method: 'POST', body })
      toast(`Imported ${r.sessions} workouts (${r.sets} sets), ${r.templates} plan workouts, ${r.weights} weigh-ins, ${r.food} meals${r.custom_exercises ? `, ${r.custom_exercises} new exercises` : ''}`)
      return selectUser(state.selected)
    }
    if (form.dataset.form === 'delete') {
      const user = state.users.find((u) => u.id === state.selected)
      if (data.confirm !== user?.email) return toast('Type the exact email to confirm')
      await api(`/api/users/${state.selected}`, { method: 'DELETE' })
      toast('Account deleted')
      state.selected = null
      state.data = null
      await loadUsers()
      render()
    }
    if (form.dataset.form === 'exercise') {
      const e = state.exEdit
      if (!e.custom) await api(`/api/overrides/${e.id}`, { method: 'PUT', body: { ...data, media_urls: JSON.stringify(e.media) === JSON.stringify(e.own) ? [] : e.media } })
      else if (e.isNew) await api('/api/custom-exercises', { method: 'POST', body: { ...data, image_urls: e.media } })
      else await api(`/api/custom-exercises/${e.id}`, { method: 'PUT', body: { ...data, image_urls: e.media, archived: e.archived ?? false } })
      state.exEdit = null
      state.catalogue = await api('/api/catalogue')
      toast('Saved: everyone sees it the next time they open the exercise')
      render()
    }
  } catch (err) {
    toast(`Error: ${err.message}`)
  }
})

async function loadPhotos() {
  for (const img of app.querySelectorAll('img[data-photo]')) {
    const { url } = await api(`/api/photo?path=${encodeURIComponent(img.dataset.photo)}`)
    if (url) img.src = url
  }
}

// ---------------------------------------------------------------------------

;(async () => {
  render()
  if (!TOKEN) return
  try {
    await loadStatus()
    render()
    if (!state.status.configured) {
      if (state.status.accessToken) Object.assign(state.setup, await api('/api/setup/projects').catch(() => ({})))
      return render()
    }
    ;[state.catalogue] = await Promise.all([api('/api/catalogue'), loadUsers()])
    render()
  } catch (err) {
    app.innerHTML = `<p class="pad">Could not reach the database: ${esc(err.message)}</p>`
  }
})()

// Reading the interactive charts: the nearest day or week to the pointer or finger.
app.addEventListener('mousemove', readChart)
app.addEventListener('touchstart', readChart, { passive: true })
app.addEventListener('touchmove', readChart, { passive: true })
app.addEventListener('mouseout', (e) => {
  const box = e.target.closest?.('.ichart')
  if (!box || box.contains(e.relatedTarget)) return
  box.querySelector('.tip').hidden = true
  for (const el of box.querySelectorAll('.cross, .hot')) el.setAttribute('visibility', 'hidden')
})

