import { Camera, ChevronDown, ImagePlus, Lock, PenLine, Sparkles, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CoachNote } from '../../components/CoachNote'
import { CameraCapture } from '../../components/CameraCapture'
import { LogForPicker, useLogFor } from '../../components/LogFor'
import { LogWhenPicker } from '../../components/LogWhen'
import { useLogWhen } from '../../lib/logDay'
import { MealSoFar, PlateAdvice } from '../../components/PlateAdvice'
import { ProcessedSwapHint } from '../../components/Processed'
import { PlateResult } from '../../components/PlateResult'
import { QuickPick } from '../../components/QuickPick'
import { MealCheckWarning, SaveMealButton } from '../../components/SaveMeal'
import { useMealCheck } from '../../lib/mealCheck'
import { Button, Card, Field, Input, Loading, NumberInput, PageHeader } from '../../components/ui'
import { useApp } from '../../lib/auth'
import { scorePlate, sumItems } from '../../lib/calc'
import { addFood, estimatePlate, uploadFoodPhoto, type AiPlate } from '../../lib/data'
import { plainItem, rememberItems, useFoodDb, withGrams, withUsual, type LoggedItem } from '../../lib/foodDb'
import { featureOn } from '../../lib/features'
import { useI18n } from '../../lib/i18n'
import { compressPhoto as compress, photoErrorKey } from '../../lib/image'
import { useEnergy } from '../../lib/useEnergy'

export function FoodSnap() {
  const { t, locale, num } = useI18n()
  const { profile, session } = useApp()
  const { energy, food } = useEnergy()
  const navigate = useNavigate()
  const logFor = useLogFor()
  // The camera inside the app: the phone's camera app can make Android close the browser, and the photo is lost.
  const [camera, setCamera] = useState(false)
  const galleryRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<{ blob: Blob; base64: string; url: string } | null>(null)
  // The day and meal it goes to, at the top: chosen before the photo, and still open once the AI has answered.
  const when = useLogWhen()
  const meal = when.meal
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<AiPlate | null>(null)
  const [items, setItems] = useState<(LoggedItem & { usual?: boolean; base?: LoggedItem })[]>([])
  useFoodDb()
  const [title, setTitle] = useState('')
  const [saving, setSaving] = useState(false)
  const [details, setDetails] = useState(false)
  const check = useMealCheck(items)

  async function onFile(file: File | undefined) {
    setCamera(false)
    if (galleryRef.current) galleryRef.current.value = ''
    if (!file) return
    setError(null)
    setResult(null)
    try {
      setPhoto(await compress(file))
    } catch (e) {
      // A photo that cannot be opened: said, not a page that stays as it was.
      setPhoto(null)
      setError(t(photoErrorKey(e)))
    }
  }

  async function estimate() {
    if (!photo || !profile) return
    setBusy(true)
    setError(null)
    try {
      const r = await estimatePlate({ image: photo.base64, note, locale, goal: profile.goal ?? 'maintain', meal })
      if (!r.is_food || !r.items.length) {
        setError(t('snap.notFood'))
        return
      }
      setResult(r)
      setTitle(r.title)
      // A food the person usually has (a product they logged) stands for what the AI saw: their mozzarella.
      setItems(r.items.map((i) => withUsual({ ...i, grams: Math.round(i.grams), origin: 'ai' as const }, i.name)))
    } catch (e) {
      const code = (e as Error).message
      setError(t(code === 'daily_limit_reached' ? 'snap.limit' : code === 'not_configured' ? 'snap.notConfigured' : code === 'photo_ai_off' ? 'photoAi.off' : 'snap.failed'))
    } finally {
      setBusy(false)
    }
  }

  /** Changing grams scales that item's nutrients proportionally, from the amount first shown. */
  function setGrams(i: number, grams: number | null) {
    setItems((xs) => xs.map((x, j) => (j === i ? withGrams(x, grams) : x)))
  }

  async function save() {
    if (!result || !energy || !session) return
    setSaving(true)
    try {
      const totals = sumItems(items)
      const at = when.at()
      const s = scorePlate(totals, meal, energy.targets.kcal, result.ultra_processed, at)
      let photo_path: string | null = null
      try {
        // A meal logged for someone: the photo goes into their folder, for their app to show.
        if (photo) photo_path = await uploadFoodPhoto(logFor.person?.id ?? session.user.id, photo.blob)
      } catch {
        photo_path = null // the log matters more than the picture
      }
      const name = title.trim() || result.title
      const loggedId = await addFood({
        eaten_at: at.toISOString(),
        meal,
        title: name,
        items: items.map(plainItem),
        ...totals,
        score_fat_loss: s.fatLoss,
        score_muscle_gain: s.muscleGain,
        photo_path,
        source: 'ai',
        ai_notes: result.tip,
        ...logFor.fields(),
      })
      rememberItems(items, 'ai', logFor.person?.id)
      navigate('/food', { state: { ...logFor.saved(loggedId, name, totals.kcal), offset: when.offset() } })
    } finally {
      setSaving(false)
    }
  }

  /** Foods had whole, ticked before any photo: saved as they are, with no picture. */
  async function saveQuick(picked: LoggedItem[]) {
    if (!energy || !session) return
    setSaving(true)
    try {
      const totals = sumItems(picked)
      const at = when.at()
      const s = scorePlate(totals, meal, energy.targets.kcal, false, at)
      const name = picked.map((i) => i.name).join(', ').slice(0, 120)
      const loggedId = await addFood({
        eaten_at: at.toISOString(),
        meal,
        title: name,
        items: picked.map(plainItem),
        ...totals,
        score_fat_loss: s.fatLoss,
        score_muscle_gain: s.muscleGain,
        photo_path: null,
        source: 'manual',
        ai_notes: null,
        ...logFor.fields(),
      })
      rememberItems(picked, 'manual', logFor.person?.id)
      navigate('/food', { state: { ...logFor.saved(loggedId, name, totals.kcal), offset: when.offset() } })
    } finally {
      setSaving(false)
    }
  }

  if (!profile) return <Loading />

  // The family coach turned the AI photos off: the foods to tick stay, and the other ways to log.
  if (!featureOn(profile, 'photo_ai')) {
    return (
      <div className="grid gap-4">
        <PageHeader title={t('photoAi.tick')} back="/food" />
        <LogForPicker logFor={logFor} />
        <LogWhenPicker when={when} />
        <QuickPick onSave={(items) => void saveQuick(items)} saving={saving} disabled={!energy} />
        <Button size="lg" variant="secondary" block onClick={() => navigate('/food/add', { state: when.pass() })}>
          <PenLine className="size-5" aria-hidden /> {t('food.manual')}
        </Button>
        <p className="flex items-start gap-3 rounded-3xl border border-line bg-card-2 p-3 text-sm text-ink-2">
          <Lock className="size-5 shrink-0 text-ink-3" aria-hidden /> {t('photoAi.off')}
        </p>
        <CoachNote />
      </div>
    )
  }

  return (
    <div className="grid gap-4">
      <PageHeader title={t('snap.title')} back="/food">
        {/* Saving is the next step once the AI has answered: at the top, where it is seen at once. */}
        {result && energy ? <SaveMealButton check={check} onSave={save} loading={saving} disabled={!items.length} /> : null}
      </PageHeader>
      {/* A plate that looks too big: the amounts to check, right under the button. */}
      {result && energy ? <MealCheckWarning check={check} onFix={() => setDetails(true)} /> : null}
      <LogForPicker logFor={logFor} />
      <LogWhenPicker when={when} />
      {camera ? <CameraCapture title={t('snap.title')} hint={t('snap.tip1')} onPhoto={(f) => void onFile(f)} onClose={() => setCamera(false)} /> : null}
      <input ref={galleryRef} type="file" accept="image/*" hidden onChange={(e) => void onFile(e.target.files?.[0])} />
      {/* Before the camera: a banana and two mandarins need no photo, only a tick. */}
      {!photo ? <QuickPick onSave={(items) => void saveQuick(items)} saving={saving} disabled={!energy} /> : null}

      {photo ? (
        <img src={photo.url} alt={t('snap.yourPhoto')} className="max-h-72 w-full rounded-3xl object-cover" />
      ) : (
        <Card tone="brand">
          <p className="mb-3 text-lg">{t('snap.intro')}</p>
          <ul className="mb-1 list-disc pl-5 text-sm text-ink-2">
            <li>{t('snap.tip1')}</li>
            <li>{t('snap.tip2')}</li>
          </ul>
        </Card>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Button size="lg" variant={photo ? 'secondary' : 'primary'} onClick={() => setCamera(true)}>
          <Camera className="size-5" aria-hidden /> {photo ? t('snap.retake') : t('snap.take')}
        </Button>
        <Button size="lg" variant="secondary" onClick={() => galleryRef.current?.click()}>
          <ImagePlus className="size-5" aria-hidden /> {t('snap.gallery')}
        </Button>
      </div>
      {!photo && error ? (
        <p className="rounded-2xl bg-danger-soft p-3 font-semibold text-danger" role="alert">
          {error}
        </p>
      ) : null}

      {photo && !result ? (
        <Card>
          <div className="grid gap-4">
            <Field label={t('snap.note')} hint={t('snap.noteHint')}>
              <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('snap.notePlaceholder')} />
            </Field>
            {error ? <p className="rounded-2xl bg-danger-soft p-3 font-semibold text-danger">{error}</p> : null}
            <Button size="lg" block onClick={estimate} loading={busy}>
              <Sparkles className="size-5" aria-hidden /> {busy ? t('snap.thinking') : t('snap.estimate')}
            </Button>
          </div>
        </Card>
      ) : null}

      {result && energy ? (
        <>
          {/* Advice first: what to do with this plate, before any number. */}
          <PlateAdvice
            totals={sumItems(items)}
            meal={meal}
            dailyKcal={energy.targets.kcal}
            ultraProcessed={result.ultra_processed}
            tip={result.tip}
            onRetake={() => {
              setResult(null)
              setPhoto(null)
              setCamera(true)
            }}
            onAdjust={() => navigate('/food/add', { state: { items, ...when.pass() } })}
            context={{ food, targets: energy.targets, at: when.at() }}
          />
          <MealSoFar totals={sumItems(items)} meal={meal} context={{ food, targets: energy.targets, at: when.at() }} salt={Boolean(profile.track_salt)} />
          <ProcessedSwapHint items={items} />
          <Card>
            <button onClick={() => setDetails(!details)} className="flex w-full items-center gap-2 text-left" aria-expanded={details}>
              <span className="flex-1">
                <span className="block text-sm text-ink-2">{title || result.title}</span>
                <span className="block text-2xl font-extrabold tabular">
                  {num(sumItems(items).kcal)} kcal <span className="text-base font-semibold text-ink-2">· {t('macro.protein')} {num(sumItems(items).protein_g)} g</span>
                </span>
              </span>
              <span className="text-sm font-semibold text-brand-ink">{details ? t('snap.hideDetails') : t('snap.details')}</span>
              <ChevronDown className={`size-5 text-brand-ink transition ${details ? 'rotate-180' : ''}`} aria-hidden />
            </button>
            {details ? (
              <div className="mt-4 grid gap-4">
                <Field label={t('snap.dish')}>
                  <Input value={title} onChange={(e) => setTitle(e.target.value)} />
                </Field>
                <ul className="grid gap-2">
                  {items.map((it, i) => (
                    <li key={i} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold leading-tight">{it.name}</p>
                        <p className="text-sm text-ink-2">
                          {it.kcal} kcal · P {it.protein_g} · C {it.carbs_g} · F {it.fat_g}
                        </p>
                        {it.usual ? <p className="text-xs font-semibold text-leaf">★ {t('food.usual')}</p> : null}
                      </div>
                      <div className="w-20">
                        <NumberInput decimals={false} value={it.grams} onChange={(v) => setGrams(i, v)} aria-label={t('snap.grams', { name: it.name })} />
                      </div>
                      <span className="text-sm text-ink-2">g</span>
                      <button onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))} className="grid size-10 place-items-center text-ink-3" aria-label={t('common.delete')}>
                        <Trash2 className="size-5" />
                      </button>
                    </li>
                  ))}
                </ul>
                <p className="text-sm text-ink-3">{t(`snap.confidence.${result.confidence}`)}</p>
                <PlateResult
                  totals={sumItems(items)}
                  meal={meal}
                  goal={profile.goal ?? 'maintain'}
                  dailyKcal={energy.targets.kcal}
                  ultraProcessed={result.ultra_processed}
                  eatenAt={when.at()}
                />
              </div>
            ) : null}
          </Card>
        </>
      ) : null}
    </div>
  )
}
