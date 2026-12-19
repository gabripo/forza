// The sections of the Home page and their default order. Shared by the app and Forza! Coach, so a coach
// can rearrange someone's Home page from the computer.

// `hidden`: off unless the person (or their coach) turns it on. `training`: not for people who hide training.
// `coach`: the family coach's only. `energy`: only with "Energy and weight in detail" turned on.
export const HOME_SECTIONS = [
  { id: 'weighin', en: 'Morning weigh-in', it: 'Pesata del mattino' },
  { id: 'anomaly', en: 'A meal that looks wrong', it: 'Un pasto che sembra sbagliato' },
  { id: 'checkin', en: 'Weekly check-in', it: 'Check-in settimanale', hidden: true },
  { id: 'summary', en: 'Last week’s summary', it: 'Riepilogo della settimana scorsa', hidden: true },
  { id: 'log', en: 'Log food (photo, dictate, barcode)', it: 'Registra il cibo (foto, detta, codice)' },
  { id: 'tip', en: 'Tip of the day', it: 'Consiglio del giorno', hidden: true },
  { id: 'checklist', en: 'Today’s checklist', it: 'Checklist di oggi', hidden: true },
  { id: 'workout', en: 'Next workout', it: 'Prossimo allenamento', training: true },
  { id: 'lesson', en: 'Next lesson', it: 'Prossima lezione', hidden: true },
  { id: 'weight', en: 'Weight', it: 'Peso' },
  { id: 'trend', en: 'Energy and weight in detail', it: 'Energia e peso nel dettaglio', energy: true },
  { id: 'food', en: 'Food today', it: 'Cibo di oggi' },
  { id: 'family', en: 'Your family today', it: 'La tua famiglia oggi', coach: true },
  { id: 'points', en: 'Points and family challenge', it: 'Punti e sfida di famiglia', hidden: true },
  { id: 'strength', en: 'Strength', it: 'Forza', training: true, hidden: true },
  { id: 'week', en: 'This week', it: 'Questa settimana', hidden: true },
]

/**
 * A saved order made complete: unknown ids and repeats are dropped, and sections added in a later version
 * of Forza! take their default place (after the section that precedes them by default).
 */
export function homeOrder(saved) {
  const ids = HOME_SECTIONS.map((s) => s.id)
  const order = (Array.isArray(saved) ? saved : []).filter((id, i, all) => ids.includes(id) && all.indexOf(id) === i)
  for (const [i, id] of ids.entries()) {
    if (order.includes(id)) continue
    const before = ids.slice(0, i).reverse().find((p) => order.includes(p))
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id)
  }
  return order
}

/** The sections hidden: the person's own choice, or the default set when they never chose. */
export function homeHidden(saved) {
  return Array.isArray(saved) ? saved : HOME_SECTIONS.filter((s) => s.hidden).map((s) => s.id)
}
