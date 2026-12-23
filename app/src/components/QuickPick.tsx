import { Check, Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { foodAt } from '../data/foods'
import { useFoodDb, type LoggedItem } from '../lib/foodDb'
import { useI18n } from '../lib/i18n'
import { oneOf, quickFoods, quickItem, shortName } from '../lib/quickPick'
import { Button, Card } from './ui'

const SHOWN = 4
const MOST = 20

/**
 * Before the photo: foods had whole (a banana, two mandarins) ticked with how many, and saved with no picture.
 */
export function QuickPick({ onSave, saving, disabled }: { onSave: (items: LoggedItem[]) => void; saving: boolean; disabled?: boolean }) {
  const { t, l, num } = useI18n()
  const db = useFoodDb()
  const foods = useMemo(() => quickFoods(db), [db])
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [all, setAll] = useState(false)
  const set = (id: string, n: number) => setCounts((c) => ({ ...c, [id]: Math.max(0, Math.min(MOST, n)) }))
  // A ticked food stays in view when the list closes again.
  const shown = all ? foods : foods.filter((f, i) => i < SHOWN || counts[f.id])
  const picked = foods.filter((f) => counts[f.id]).map((f) => quickItem(f, counts[f.id], l))

  return (
    <Card title={t('quick.title')}>
      <p className="mb-3 text-sm text-ink-2">{t('quick.text')}</p>
      <ul className="grid gap-2">
        {shown.map((f) => {
          const n = counts[f.id] ?? 0
          const one = oneOf(f) ?? f.portion
          const name = shortName(f, l)
          return (
            <li key={f.id} className="flex items-center gap-2">
              <button
                role="checkbox"
                aria-checked={n > 0}
                onClick={() => set(f.id, n ? 0 : 1)}
                className={`flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-2xl border px-3 py-2 text-left ${n ? 'border-brand bg-brand-soft' : 'border-line bg-card'}`}
              >
                <span className={`grid size-6 shrink-0 place-items-center rounded-md border-2 ${n ? 'border-brand bg-brand text-white' : 'border-ink-3'}`}>
                  {n ? <Check className="size-4" aria-hidden /> : null}
                </span>
                <span className="min-w-0">
                  <span className="block font-semibold leading-tight">{name}</span>
                  <span className="block text-sm text-ink-2">{t('quick.each', { grams: num(one), kcal: num(foodAt(f, one).kcal) })}</span>
                </span>
              </button>
              {n ? (
                <div className="flex shrink-0 items-center">
                  <button onClick={() => set(f.id, n - 1)} className="grid size-10 place-items-center rounded-full border border-line bg-card" aria-label={t('quick.less', { name })}>
                    <Minus className="size-5" aria-hidden />
                  </button>
                  <span className="w-7 text-center text-lg font-bold tabular" aria-live="polite">
                    {n}
                  </span>
                  <button onClick={() => set(f.id, n + 1)} className="grid size-10 place-items-center rounded-full border border-line bg-card" aria-label={t('quick.more', { name })}>
                    <Plus className="size-5" aria-hidden />
                  </button>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>
      {foods.length > SHOWN ? (
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => setAll(!all)}>
          {all ? t('quick.fewer') : t('quick.others')}
        </Button>
      ) : null}
      {picked.length ? (
        <Button size="lg" block className="mt-3 h-auto min-h-14 py-3 leading-tight" loading={saving} disabled={disabled} onClick={() => onSave(picked)}>
          <Check className="size-5" aria-hidden /> {t('quick.save', { foods: picked.map((i) => i.name).join(', ') })}
        </Button>
      ) : null}
    </Card>
  )
}
