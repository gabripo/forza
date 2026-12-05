// Copy and paste of whole meals between people of the family, for the family coach: one person's breakfast copied,
// pasted into another's food log (or the coach's own), then changed to what that person had.
import { useState } from 'react'
import { round1, scaleItem } from './calc'
import { eatenAt } from './logDay'
import { isSynced } from './mealAnomaly'
import type { FoodLog, Meal } from './types'

/** A meal copied: who it was of, which meal of the day, and each part logged (a plate, a recipe portion…) in full. */
export interface CopiedMeal {
  from: string
  fromName: string
  meal: Meal
  day: string
  logs: FoodLog[]
}

const KEY = 'forza.mealClipboard'

function read(): CopiedMeal | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    const c = raw ? (JSON.parse(raw) as CopiedMeal) : null
    return c && Array.isArray(c.logs) && c.logs.length ? c : null
  } catch {
    return null
  }
}

function write(c: CopiedMeal | null) {
  try {
    if (c) sessionStorage.setItem(KEY, JSON.stringify(c))
    else sessionStorage.removeItem(KEY)
  } catch {
    // Kept on this page only: still pasted while it stays open.
  }
}

/**
 * The copied meal, kept while the app stays open (moving between days, changing a meal), until another one is copied
 * or it is put away. Only on this phone, never saved anywhere else.
 */
export function useMealClipboard() {
  const [copied, setCopied] = useState<CopiedMeal | null>(read)
  return {
    copied,
    copy(c: CopiedMeal) {
      write(c)
      setCopied(c)
    },
    clear() {
      write(null)
      setCopied(null)
    },
  }
}

/** The parts of a copied meal that can go into this person's log: a meal synced from another app comes back from there to its own person. */
export function pastable(c: CopiedMeal, to: string): FoodLog[] {
  return c.logs.filter((l) => !(to === c.from && isSynced(l)))
}

/** The calories of what would be pasted, at this portion. */
export const pastedKcal = (logs: FoodLog[], factor = 1) => Math.round(logs.reduce((s, l) => s + Number(l.kcal) * factor, 0))

/**
 * The rows that paste a copied meal into someone's food log on a day, at a portion of it (1 = the same).
 * Each is that person's own plain meal: logged by hand (never marked as synced, so no sync from Health Connect or
 * Build With Science ever replaces or deletes it), no photo, no score (their app works it out against their own
 * target). Logged for someone else, it is marked as logged by the coach, as any meal the coach logs for them.
 */
export function pasteRows(
  logs: FoodLog[],
  opts: { to: string; me: string; myName: string | null; day: string; meal: Meal; factor: number; now?: Date },
): Omit<FoodLog, 'id'>[] {
  const now = opts.now ?? new Date()
  const k = opts.factor
  const forOther = opts.to !== opts.me
  // The usual time of that meal on that day (never later than now); each part a minute after the one before, in order.
  const at = eatenAt(opts.day, opts.meal, now)
  return logs.map((l, n) => {
    const when = new Date(Math.min(at.getTime() + n * 60_000, Math.max(at.getTime(), now.getTime())))
    const items = (l.items ?? []).map((it) => (k === 1 ? it : scaleItem(it, k)))
    return {
      user_id: opts.to,
      eaten_at: when.toISOString(),
      meal: opts.meal,
      title: l.title,
      items,
      kcal: Math.round(Number(l.kcal) * k),
      protein_g: round1(Number(l.protein_g) * k),
      carbs_g: round1(Number(l.carbs_g) * k),
      fat_g: round1(Number(l.fat_g) * k),
      fiber_g: round1(Number(l.fiber_g) * k),
      sugar_g: round1(Number(l.sugar_g) * k),
      salt_g: l.salt_g == null ? null : Math.round(Number(l.salt_g) * k * 100) / 100,
      satfat_g: l.satfat_g == null ? null : round1(Number(l.satfat_g) * k),
      score_fat_loss: null,
      score_muscle_gain: null,
      photo_path: null,
      source: 'manual',
      ai_notes: null,
      ...(forOther ? { logged_by: opts.me, origin: opts.myName || null } : { origin: null }),
    } as Omit<FoodLog, 'id'>
  })
}
