# iPhone: sync steps and weight with an Apple Shortcut

A website cannot read Apple Health directly. A small **Shortcut** reads today's steps and
your recent weigh-ins and sends them to Forza!. You build it **once** (about 5 minutes) and
can then share it with the rest of the family as an iCloud link.

> 🇮🇹 Italian action names are shown in brackets, e.g. *Find Health Samples* [*Trova campioni Salute*].

## What you need

- In Forza! → **Settings → Connect Health & scale**:
  - your **sync key** (tap *Create sync key*, then *Copy*)
  - the **address** shown under the iPhone section (it ends with `/functions/v1/health-ingest`)

## Build the shortcut

Open the **Shortcuts** app [*Comandi*] → **+** → name it exactly **`Forza Sync`**. Add these actions in order:

1. **Text** [*Testo*] → paste your **sync key** (in Forza! tap **Copy**: the key is long, starts with `fz_`
   and must be pasted whole). Rename the variable to `Key` (tap the action's output → *Rename*).
2. **Find Health Samples** [*Trova campioni Salute*]
   - Type: **Steps** [*Passi*]
   - Filter: *Start Date* **is in the last 7 days**
   - **Group By: Day** [*Raggruppa per: Giorno*]
   - Sort by *Start Date*, order *Oldest First*
3. **Repeat with Each** [*Ripeti con ognuno*] item in *Health Samples*:
   - **Format Date** [*Formatta data*] → *Start Date* of *Repeat Item* → Date format **Custom**: `yyyy-MM-dd`, Time format **None**
   - **Text** → `Formatted Date` *space* `Value` (Value of *Repeat Item*)
4. **End Repeat** → then **Combine Text** [*Combina testo*] *Repeat Results* with **New Lines**. Rename to `Steps`.
5. **Find Health Samples** again:
   - Type: **Weight** [*Peso*], unit **kg**
   - Filter: *Start Date* **is in the last 30 days**, no grouping, sort *Oldest First*
6. **Repeat with Each** item:
   - **Format Date** → *Start Date* → Custom: `yyyy-MM-dd'T'HH:mm`
   - **Text** → `Formatted Date` *space* `Value`
7. **End Repeat** → **Combine Text** with **New Lines**. Rename to `Weights`.
8. **Get Contents of URL** [*Ottieni contenuti dell'URL*]
   - URL: the **address** from Forza!
   - Method: **POST**
   - Headers: `x-forza-token` = the **Key variable**: tap the value field, then pick **Key** from the
     variables shown above the keyboard (it appears as a blue bubble). Typing the letters K-e-y sends the
     word "Key" instead of your key, and Forza! refuses it.
   - Request Body: **JSON** with three text fields:
     - `source` = `apple_health`
     - `steps_text` = `Steps`
     - `weights_text` = `Weights`
9. **Get Dictionary Value** [*Ottieni valore dizionario*] → key `message` in *Contents of URL*.
10. **Show Notification** [*Mostra notifica*] → *Dictionary Value*. Forza! answers in your language, for example
    *Forza! ✓ 7 giorni di passi, 2 pesate*, or says exactly what to fix.

**Optional: workouts (Build With Science+ strength sessions, walks, runs…).** Before step 8, add:

- **Find Health Samples** → Type **Workouts** [*Allenamenti*], *Start Date* **is in the last 7 days**, sort *Oldest First*.
- **Repeat with Each** item:
  - **Format Date** → *Start Date* of *Repeat Item* → Custom: **`yyyy-MM-dd'T'HH:mm:ssZ`**
  - **Format Date** → *End Date* of *Repeat Item* → the same format
  - **Text** → `Start`, `End`, then the workout's **type** and its **source**, separated by commas:
    `2026-12-12T18:05:00+0100, 2026-12-12T19:02:00+0100, Traditional Strength Training, BWS+`
    (tap the *Repeat Item* bubble to pick its *Workout Type* and *Source*; their names vary a little between iOS versions).
- **End Repeat** → **Combine Text** with **New Lines**, renamed `Workouts`.

In step 8, add a text field `activities_text` = `Workouts`. Strength training (from Build With Science+ or any
app) becomes a **workout** in Forza!: its date and length, without exercises or sets, which Apple Health does not
pass on. It counts in the week's workouts and in the energy the body uses, and the notification counts them
(*… 2 workouts*). Walks, runs and rides appear as activities on the weekly schedule. A workout deleted in Health
within the last week disappears from Forza! at the next run; one already logged in Forza! at about the same time
is not added twice.

Build With Science+ writes a workout to Apple Health when it is logged on the **Apple Watch** (it then counts in
the activity rings). If they log on the phone only, check once in **Health → Browse → Activity → Workouts**
whether their sessions appear there; if not, only meals, steps and weight arrive.

**Optional: meals from Build With Science+ (or another food app).** On iPhone, Forza! cannot read other apps'
screens as it does on Android, but Build With Science+ can share every food it logs with Apple Health:

- In **BWS+**: **Profile Settings → Integrations → Share Nutrition to Apple Health** on, and allow it to write
  *Dietary Energy*, *Protein*, *Carbohydrates* and *Total Fat* when asked.

Then, in the shortcut, before step 8, add four times the same three actions as steps 5–7, once per type:

| Type [*Italian*] | Unit | Rename the result to |
|---|---|---|
| **Dietary Energy** [*Energia alimentare*] | kcal | `Kcal` |
| **Protein** [*Proteine*] | g | `Protein` |
| **Carbohydrates** [*Carboidrati*] | g | `Carbs` |
| **Total Fat** [*Grassi totali*] | g | `Fat` |

- **Find Health Samples**: the type above, *Start Date* **is in the last 7 days**, no grouping, sort *Oldest First*.
  If other apps also log food on that iPhone, add a filter *Source* **is** *BWS+*, so only those meals arrive.
- **Repeat with Each** → **Format Date** → *Start Date* → Custom: **`yyyy-MM-dd'T'HH:mmZ`** (the `Z` adds the
  time zone, e.g. `2026-12-10T08:30+0100`) → **Text**: `Formatted Date` *space* `Value`.
- **End Repeat** → **Combine Text** with **New Lines**, renamed as in the table.

In step 8, add four more text fields to the JSON body: `kcal_text` = `Kcal`, `protein_text` = `Protein`,
`carbs_text` = `Carbs`, `fat_text` = `Fat`.

Forza! puts together what was logged in the same minute as one food, and groups a day's foods by the hour:
breakfast until 11:00, lunch until 15:00, a snack until 18:00, then dinner. Apple Health does not pass the
foods' names to Shortcuts, so a meal shows as *BWS+ · 08:30* with its calories and macros. Meals changed or
deleted in BWS+ within the last week change or disappear in Forza! at the next run. Like meals synced on
Android, they are changed in BWS+, not in Forza!.

Run it once with ▶︎ and allow access to **Steps** and **Weight** (and the four food types, if added) when asked.
In Forza! the *Last sync* time appears under your sync key.

> Decimal commas (`72,5`) and thousands separators (`8.432`) are handled by the server,
> so it works with Italian and English iPhone settings alike.

## If nothing arrives

Run the shortcut with ▶︎ and read the notification:

| Notification | What to do |
|---|---|
| *the shortcut sends no sync key* | In step 8, the value of `x-forza-token` is not the blue **Key** variable: delete it and pick **Key** from the variables. |
| *the sync key is cut short* | The key was copied partly. In Forza! tap **Copy** and paste it again in step 1. |
| *this sync key is no longer valid* | A new key was created in Forza! after the shortcut was built. Paste the current one in step 1. |
| *✓ 0 days of steps, 0 weigh-ins* | The key works, but Health gives the shortcut nothing: open **Health** → your picture (top right) → **Apps** → **Shortcuts** [*Comandi*] and turn on **Steps** and **Weight**. |
| *No meals from Health in the last 7 days* | In BWS+ turn on **Share Nutrition to Apple Health**; in **Health** → your picture → **Apps** → **Shortcuts** turn on *Dietary Energy*, *Protein*, *Carbohydrates* and *Total Fat*. A *Source is BWS+* filter must match the name Health shows for the app. |
| *Lines arrived without a readable date* | A **Format Date** action is not on the custom format: `yyyy-MM-dd` for steps, `yyyy-MM-dd'T'HH:mm` for weight, `yyyy-MM-dd'T'HH:mmZ` for food. |
| no notification, or an error from Shortcuts | Check the address in step 8: it must end with `/functions/v1/health-ingest`. |

In Forza! (Settings → Connect Health & scale) and in Forza! Coach (the person's Overview, *Last health sync*)
you can see what arrived last time.

## Make it automatic

Shortcuts → **Automation** [*Automazione*] → **+** → **Personal Automation**:

- **When Alarm is Stopped** [*Quando la sveglia viene interrotta*] (recommended: the phone is unlocked, so Health data is readable), or
- **Time of Day** → 21:00, daily.

Choose **Run Immediately** [*Esegui immediatamente*] and turn off *Notify When Run*.
Then select the *Forza Sync* shortcut.

**For someone whose main app is Build With Science+**, add a second automation so Forza! is up to date right
after every workout or meal, with nothing to remember:

- **App** [*App*] → choose **BWS+** → tick **Is Closed** [*Viene chiusa*] (untick *Is Opened*) → **Run Immediately**,
  *Notify When Run* off → *Forza Sync*.

Leaving BWS+ (going back to the home screen or to another app) then sends the last workouts and meals. The daily one stays as a safety net for the days the app is never opened.

There is also a **Sync now** button in Forza! (Settings → Connect Health & scale) that runs the shortcut.

## Share it with the family

In the Shortcuts app, long-press *Forza Sync* → **Share** → **Copy iCloud Link**.
Before sharing, open the shortcut, tap ⓘ → **Setup** and add an **Import Question** on the
*Text* action of step 1 ("Paste your Forza! sync key"), so each person enters their own key.

Put the link in the GitHub repository variable `VITE_IOS_SHORTCUT_URL`: Forza! will then show a
one-tap **Get the shortcut** button instead of these instructions.

## Eufy scale

In the **EufyLife** app: **Me → Apple Health → turn on Weight**. Every weigh-in then goes to
Apple Health and is picked up by the shortcut.
