// What a person can use in the app, and the coach's message about it: the same as the family coach's card in the app
// (its rules are in the database functions set_food_logging and set_coach_note, which need a signed-in coach).
import { COACH_NOTE_MAX, SWITCHES } from '../../shared/coach-switches.mjs'

const refuse = (message, status = 400) => Object.assign(new Error(message), { status })

function rows({ data, error }) {
  if (error) throw refuse(error.message)
  return data
}

/** The person's switches as they are now; refused for the family coach, who always has everything on. */
async function current(db, id) {
  const [profile, family] = await Promise.all([
    db.from('profiles').select('*').eq('id', id).maybeSingle(),
    db.from('family').select('coach_id').maybeSingle(),
  ])
  const p = rows(profile)
  if (!p) throw refuse('That person is gone', 404)
  if (p.coach_note === undefined) throw refuse('Open Setup and click "Update the server" first.', 409)
  if (rows(family)?.coach_id === id) throw refuse('For the family coach everything is always on.')
  return p
}

async function save(db, id, patch) {
  const p = rows(await db.from('profiles').update(patch).eq('id', id).select('food_logging_off, coach_note').single())
  return { food_logging_off: p.food_logging_off, coach_note: p.coach_note }
}

/** Turns one thing on or off. The database clears the message once everything is on again. */
export async function setSwitch(db, id, { what, on }) {
  if (!SWITCHES.some((s) => s.id === what) || typeof on !== 'boolean') throw refuse('Unknown switch')
  const off = (await current(db, id)).food_logging_off.filter((x) => x !== what)
  return save(db, id, { food_logging_off: on ? off : [...off, what] })
}

/** The message to them, while something is off; empty takes it away. */
export async function setNote(db, id, { note }) {
  const text = typeof note === 'string' ? note.trim() : null
  // Counted as the database does: an emoji is one.
  if (text === null || [...text].length > COACH_NOTE_MAX) throw refuse(`The message can have up to ${COACH_NOTE_MAX} characters`)
  if (!(await current(db, id)).food_logging_off.length) throw refuse('Turn something off first: the message says why.')
  return save(db, id, { coach_note: text })
}
