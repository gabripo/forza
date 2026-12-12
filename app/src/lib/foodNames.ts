// Food names in the reader's language. What someone else logged (often in English or German, from Build With
// Science or Apple Health) is shown in the language of this app: each name is translated once by the food AI on the
// server and kept for everyone (food_name_translations), so after the first time it is a plain read.
import { useEffect, useMemo, useState } from 'react'
import { invokeFoodAi } from './data'
import { useI18n } from './i18n'
import { supabase } from './supabase'

type Lang = 'it' | 'en'

/** Already known in this session: `${lang}|${name}` → translation. */
const known = new Map<string, string>()
const key = (lang: Lang, name: string) => `${lang}|${name}`
const CHUNK = 60

const clean = (names: string[]) => [...new Set(names.map((n) => (n ?? '').trim()).filter((n) => n && n.length <= 160))]

/** The translations of `names` into `lang`: from this session, then the table, then the AI. Names it cannot
 * translate (the AI not set up, busy…) are left out, and shown as logged. */
export async function translateFoodNames(names: string[], lang: Lang): Promise<Map<string, string>> {
  const want = clean(names)
  let missing = want.filter((n) => !known.has(key(lang, n)))
  for (let i = 0; i < missing.length; i += CHUNK) {
    const part = missing.slice(i, i + CHUNK)
    const { data } = await supabase.from('food_name_translations').select('source, translated').eq('lang', lang).in('source', part)
    for (const r of (data ?? []) as { source: string; translated: string }[]) known.set(key(lang, r.source), r.translated)
  }
  missing = missing.filter((n) => !known.has(key(lang, n)))
  for (let i = 0; i < missing.length; i += CHUNK) {
    try {
      const res = await invokeFoodAi<{ translations?: Record<string, string> }>({ mode: 'translate', texts: missing.slice(i, i + CHUNK), locale: lang })
      for (const [source, translated] of Object.entries(res.translations ?? {})) if (translated) known.set(key(lang, source), translated)
    } catch {
      // Not translated now: shown as logged, tried again next time.
    }
  }
  return new Map(want.flatMap((n) => (known.has(key(lang, n)) ? [[n, known.get(key(lang, n))!] as const] : [])))
}

/**
 * `name(text)`: the food name in the app's language (as logged until its translation arrives). `translated`: whether
 * any shown name differs from the one logged, to offer the originals.
 */
export function useFoodNames(names: string[], enabled = true): { name: (text: string) => string; translated: boolean } {
  const { locale } = useI18n()
  const lang: Lang = locale === 'it' ? 'it' : 'en'
  const list = useMemo(() => clean(names), [names])
  const signature = list.join('\n')
  const [map, setMap] = useState<Map<string, string>>(() => new Map())
  useEffect(() => {
    if (!enabled || !list.length) return
    let live = true
    void translateFoodNames(list, lang).then((m) => {
      if (live) setMap(m)
    })
    return () => {
      live = false
    }
    // `signature` stands for the list's content.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, lang, enabled])
  const name = (text: string) => (enabled ? (map.get((text ?? '').trim()) ?? text) : text)
  const translated = enabled && list.some((n) => (map.get(n) ?? n) !== n)
  return { name, translated }
}
