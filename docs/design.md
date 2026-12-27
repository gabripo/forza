# How Forza! is designed

This document gathers the features of Forza! and the reasons behind its design choices, for
contributors and for anyone who wants to understand what the app does with their data.

## Who it is for

Two people use Forza!, with very different needs:

- **The person training**, often an older parent or grandparent who has never lifted weights, may not like
  apps, and needs short, clear, encouraging steps. Everything they see has to be readable at a glance, with
  big buttons, plain words and no jargon.
- **The coach**, usually a son, daughter or grandchild, sets everything up, prepares the workout plan and
  follows the progress from home. They are comfortable with a computer but are not developers.

So the design splits the work: the app on the phone stays simple; anything technical (accounts, server,
imports, plan editing) happens in **Forza! Coach**, on the coach's computer.

## Principles

1. **Simple and kind.** One main action per screen, big tap targets, a daily checklist instead of
   dashboards full of numbers, verdicts in words (*Good / OK / Needs work*) with one concrete tip.
2. **Every number is explainable.** All health maths lives in one file
   ([`app/src/lib/calc.ts`](../app/src/lib/calc.ts)) and the app can show where each figure comes from
   (for example the step-by-step calorie target).
3. **Private by default.** Each family has its own database; each person sees only their own data;
   accounts are created only by the coach; the master key never leaves the coach's computer.
4. **Free to run.** Every piece works on free plans (Supabase, GitHub Pages, Gemini, Open Food Facts).
5. **Works in a gym basement.** Workouts are saved on the phone first and uploaded when the connection
   comes back; the app is installable and caches what it needs.
6. **Bilingual.** English and Italian everywhere, switchable at any time; the Italian copy is
   gender-neutral.

## Architecture

```
 Phone (any browser, installable PWA)                    Coach's computer (macOS / Windows / Linux)
 ┌──────────────────────────────┐                        ┌───────────────────────────────────────┐
 │ Forza! app (React, Vite)     │                        │ Forza! Coach (Node, local web UI)     │
 │  - publishable key only      │                        │  - secret key in the password store   │
 │  - row-level security        │                        │  - Supabase Management API (set-up)   │
 └──────┬──────────────┬────────┘                        │  - ADB (Build With Science import)    │
        │              │ barcodes                        └──────────────┬────────────────────────┘
        │              └──────────► Open Food Facts                      │
        ▼                                                                ▼
 ┌────────────────────────────────────────────────────────────────────────────────────────┐
 │ The family's Supabase project: Postgres (RLS) · Auth · Storage · Edge Functions        │
 │   food-estimate ──► Google Gemini (or any OpenAI-compatible vision API)                │
 │   health-ingest ◄── Android helper (Health Connect) / Apple Shortcut (Apple Health)    │
 └────────────────────────────────────────────────────────────────────────────────────────┘
```

- **App**: React 19 + TypeScript + Tailwind CSS 4, built with Vite as a Progressive Web App and hosted on
  GitHub Pages. It uses a hash router (`#/…`) because GitHub Pages serves only static files. Charts are
  hand-written SVG (small, accessible, themeable). Exercise photos are cached the first time they are seen.
- **Server**: one Supabase project per family. Tables have row-level security policies "own rows only";
  the few operations that need more power (calling the AI with a shared key, receiving health data from a
  phone helper) are Edge Functions that check the caller themselves.
- **One app for every family**: the app does not hard-code a server. The setup QR code carries the
  family's server address and publishable key (both public by design) and the phone remembers them. A
  build-time default is used until a code is scanned, so a fork can still pin its own server.
- **Forza! Coach**: a small Node web app that listens only on `127.0.0.1`. Node runs the same on the three
  desktop systems, and the browser gives a familiar interface without an installer.

## Accounts and signing in

- **Only the coach creates accounts**; public sign-up is turned off by the installer.
- **No passwords for the person.** Coach makes a one-time sign-in code: a link containing the server, the
  publishable key and the hashed token of a Supabase magic link, shown as a QR code (or printed on a
  welcome card). It works once, for 24 hours. The app asks for confirmation and shows which server it
  connects to, so a stray code cannot silently move someone to another server. Everything sits after the
  `#` of the address, which browsers never send to a server.
- **No email needed.** Without an email, Coach uses a private placeholder address under `.invalid`, a
  domain that by definition never exists; the person signs in with the QR code. A real email and a
  password can be added later.
- **Sessions persist**: the person signs in once per phone. The session's refresh token changes every hour,
  and Supabase ends the whole session when an older one comes back (refresh-token reuse detection). An iPhone
  home-screen app can lose the last token it saved, when the system closes it at the wrong moment, and was
  then signed out. So each phone also keeps a **device key** of its own, made when it signs in and never
  changed (only its SHA-256 hash is stored, in `device_keys`; at most 5 per person). When the server ends the
  session, the app sends the key to the `device-sign-in` function, which answers with a one-time magic-link
  token, as for the sign-in codes: the person stays signed in, with no new code. Signing out from a phone
  deletes its key.
- **On iPhone, a sign-in link opens in Safari**, whose sign-in the home-screen app does not share. So there
  the page does not use the code: it copies it, and the app takes it from **Paste my code**. Each code works
  once, so a code used in Safari by mistake meant a new one from the coach. In Safari on an iPhone the sign-in
  page has no paste button (it points to the icon, with a small "paste here anyway"), and once signed in there,
  Home offers **Copy a code for the icon**: a device key made for the icon, in a link the icon pastes as usual.
  The icon signs in with it, makes a key of its own and forgets that one, so it works once.
- **iPhone**: a home-screen web app keeps its own storage, separate from Safari, so on iPhone the person
  installs the app first and scans the code from inside it ("Scan my code" uses the camera in the app).
- The QR scanner is the same component as the food barcode scanner.
- **The coach sees a person's app as they do** (Coach → *Their app*). A browser keeps one sign-in per origin, so
  opened at the app's usual address it would replace the coach's own. Coach gives each person a port of their own on
  this computer (`http://127.0.0.1:4601/forza/`, …, kept in Coach's settings so the sign-in stays) where it hands out
  the app's files fetched from the app's address (`lib/app-view.mjs`: GET only, only the app's folder, only requests
  addressed to 127.0.0.1 or localhost). The first time, the address carries a one-time sign-in code as for a phone;
  it counts as the person's sign-in and replaces a code made for them and not used yet. Coach shows it in a frame
  (its page allows frames from `http://127.0.0.1:*`) or in a tab of its own.

## Security

| Concern | Measure |
|---|---|
| People seeing each other's data | Postgres row-level security on every table and storage folder |
| Strangers creating accounts | sign-up disabled; only the service key (Coach) can create users |
| The master (secret) key | only in Coach, in the OS password store; never in the app, never in git |
| Other websites calling Coach | Coach binds to 127.0.0.1, rejects other `Host` headers (DNS rebinding), needs a random per-launch token, sends a strict Content-Security-Policy |
| Draining the shared AI key | per-person daily limit (`FOOD_AI_DAILY_LIMIT`), counted server-side |
| The family challenge | opt-in; `family_board()` returns only names and points, and only to people who joined |
| Phone helpers sending data | a personal sync key; only its SHA-256 hash is stored; the helper's setup link asks for confirmation |
| Untrusted values in Coach's UI | every database value is HTML-escaped |
| AI answers | validated and clamped (numbers, ranges, lengths) before reaching the app |
| Android helper updates | signed release key, kept by the maintainer (Keychain + GitHub secrets) |

On macOS, Coach uses Apple's `security` tool rather than a Node keyring library: items created by
`security` are readable by it without an "allow access?" prompt each time Node is updated.

## Features and why they work this way

### Home

Built so that the most frequent action takes one glance and one tap:

1. **Photo**, **dictate** and **barcode** buttons at the very top: logging a meal never needs a menu.
2. **The tip of the day**, highlighted in a coloured card with a link to the lesson that explains it.
3. A **daily checklist** (workout or rest day, weigh-in, meals, steps: "3 of 4 done"). A checklist is
   easier to act on than a page of statistics.
4. The next workout, the weight trend, the next lesson (with a teaser quiz question and the points it is
   worth), today's food, this week's points and the family challenge.

The **Log weight** button disappears when a scale already sends weigh-ins (any weigh-in from Health Connect
or Apple Health in the last 30 days): one less thing to do, and no duplicate entries. Until the day's
weigh-in arrives, the checklist item says "step on the scale (it syncs by itself)". Every weigh-in form reminds people to weigh in the same conditions: just woken
up, after the toilet, before drinking or eating.

**The weigh-in of the day.** From 4:00 to 10:30, until the day has a weight, a card at the top of Home says
it is the right moment and how to log it: **Log weight**, or **Sync now** when a scale sends the weight
through Health Connect. On an iPhone whose Apple Health data already arrives through the **Forza Sync**
shortcut, the card stays all day while there is no weight yet, and its main button runs the shortcut
(`shortcuts://run-shortcut?name=Forza%20Sync`): the scale writes to Apple Health, the shortcut brings it here.
**Not today** hides it until tomorrow. Home reads its data again each time the app comes back to the screen,
so the weight brought by the shortcut shows at once.

Home sits in the middle of the bottom bar, raised, so it is always under the thumb. People who never log
workouts can hide **Train** (Settings → Training section, or from Coach): the tab becomes Settings, and
workout items leave the Home page.

**Arrange the page.** Each part of Home (morning weigh-in, a meal that looks wrong, weekly check-in, last week's
summary, log food, tip, checklist, next workout, lesson, weight, energy and weight in detail, food today, your
family, points, strength, week) can be shown or hidden and moved up or down: in the app (Settings → Arrange the
Home page, an eye to show or hide and big arrow buttons rather than dragging, saved at each change) or by the
coach in Coach (Profile → Home page). The order is one list of ids in the profile (`home_order`), the hidden
parts another (`home_hidden`; null = the default set). Ids are defined once in
[`shared/home-sections.mjs`](../shared/home-sections.mjs), and parts added in later versions slot into
their default place. **A quiet Home by default**: only the morning weigh-in, a meal that looks wrong, log
food, next workout, weight, food today and (for the family coach) your family are shown; the weekly check-in
(also on Food), last week's summary, tip, checklist, lesson, points, strength and week are hidden until turned on.

**Energy and weight in detail** (off by default; Settings, or the coach in Coach → Profile; `show_energy_trend`).
A page (Check → Energy and weight in detail, and a Home part) with the last 12 weeks: the average eaten on
complete days, the energy used (measured, or the starting estimate) and the calorie target, week by week, the
weight trend at the end of each week and its change, and **what food and weight say together**
([`lib/energyTrend.ts`](../app/src/lib/energyTrend.ts)): over the 5-week window, eaten − weight change × 7,700 ÷ 7
= what the body used; the trend against the change the goal and pace plan for (on track, faster or slower than
planned, not moving, gaining too fast, steady or drifting); logged intake below the energy at rest while the weight
does not fall that fast (food missing from the log); the scale against a starting estimate that is off; and a last
week against the 5-week direction (water). Forza! Coach shows the same over 16 weeks on the person's overview
(Energy and weight, week by week).

### Training

- **Exercise library** (84 exercises) with start/end photos (from the public-domain
  [free-exercise-db](https://github.com/yuhonas/free-exercise-db)), three simple steps, one key tip and a
  video search link that the coach can replace with a chosen video.
- **Weights and reps are pre-filled** using **double progression**, the simplest method that works for
  beginners: stay at a weight until every set reaches the top of the rep range, then add the smallest step
  (2 kg for dumbbells, 2.5 kg otherwise). Each set shows what was done last time; ticking the last set of the
  workout opens "All done! Save the workout?".
- **Workouts on any day**: a workout missed or done without the phone is logged afterwards (History → Log
  one, or "Log it" on a missed day of the week, prefilled from the plan with today's suggested weights); any
  workout can be changed (day, time, sets, effort, notes) or deleted. Saving again goes through
  `save_workout`, which now also updates the date.
- **Moving a planned workout**: "Move" on a day of the week shifts that workout to another day (up to a week
  later, or earlier but not in the past), this time only (`workout_moves`); the plan keeps its days, Home's
  "next workout" and the week follow the move, and "its usual day" undoes it.
- **Effort per set** on a four-step scale (Easy · Right · Hard · Limit), stored as reps in reserve.
- **Rest timer** with sound and vibration; the screen stays on during a workout.
- **Warm-up sets** are added automatically to heavy compound lifts (50% × 8, 70% × 4, 85% × 2 of the
  working weight) and never count as records.
- **Supersets**: two exercises alternate with one rest after the round, to save time.
- **Weekly schedule**: workouts can be pinned to weekdays; the app shows today's workout or a rest day
  and the week's done/missed/upcoming days, including walks synced from the phone.
- **Exercise history** with personal records (heaviest weight, best set).
- **Offline first**: a finished workout is written to an outbox on the phone and uploaded by a
  database function (`save_workout`) that is idempotent, so retries never duplicate it.

### Progress

**Progress dashboard** (Progress → Progress dashboard): one period for everything (1 month to all, or any two
days: the ready-made periods fill in From and To, and changing either makes the period one's own) and a card
per measure: weight with its trend, body fat when measured, estimated strength per exercise, workouts and
volume a week, steps, calories and protein a day against their goals. Every chart answers a touch or a hover
with the value of that day or week, and has a table behind it for screen readers.

- **Weight trend**: daily weigh-ins are smoothed with an exponential moving average (15% weight to each
  new day, adjusted for gaps), so one salty dinner does not look like a failure. Body weight is shown
  with **two decimals**, as smart scales measure it.
- **Strength**: estimated one-repetition maximum (Epley formula, capped at 15 reps) per exercise, from
  working sets only.
- **Daily targets over time** (dashboard, and Food → Your targets over time): the calories to eat and the
  energy the body uses, kept once a day in `target_history` (by the app, and by Coach when it opens the
  person); the weeks before are worked out again from the logs with today's settings (marked so). Told as a
  path, never as a judgement, closing with "You are great being on this path to health. Forza!".
- **Verdicts** for weight pace (against the goal pace), strength, consistency, steps and food, each with
  a concrete tip; weekly **check-ins** for energy, sleep, mood and waist.
- **Streaks and records** (weeks in a row with a workout, recent personal records), **progress photos**
  (private storage) and a **"Share with family"** image.

### Food and the calorie target

The calorie target is built in five explainable steps, shown in the app with the person's own numbers
(*Food → How is this calculated?*):

1. **At rest (BMR)**: Mifflin-St Jeor, `10 × weight + 6.25 × height − 5 × age + 5` (men) or `− 161`
   (women), using the smoothed trend weight. When a smart scale gave body fat in the last 90 days (the median of
   the last 5 readings), Katch-McArdle `370 + 21.6 × lean mass` is averaged in: it knows that muscle burns more
   than fat at the same weight, and the average keeps a scale's rough fat reading from counting for everything.
2. **The rule: energy used = BMR × activity factor** (the physical activity level, PAL). FAO/WHO/UNU
   (*Human energy requirements*, 2004, Table 5.1) puts adults living ordinary lives between 1.40 and 2.40:
   1.40–1.69 sedentary or lightly active, 1.70–1.99 active, 2.00–2.40 vigorously active. The **starting
   estimate** takes the factor of the activity level the person chose, from that table: sedentary 1.4, light
   1.55, moderate 1.7, active 1.85, very active 2.1 (`ACTIVITY_FACTOR`; before December 2026 the
   Harris-Benedict 1.2–1.9, whose lower values are below any free-living adult). Steps and workouts are not
   added: they are already inside the measured energy below, and a formula for them added error without making
   the estimate personal. It is only used until the energy is measured (or while the measured factor is out of
   range). Onboarding uses the same.
3. **Measured from the food log and the scale**: from the last 10 whole weeks (`WINDOW_DAYS = 70`; never
   today, never a day not all logged), `measured = average intake − weight change a day × 7,700 kcal` (Hall,
   *Int J Obes* 2008). The weight change is the **smoothed trend** (15% a day) from its last value before the
   window (a weigh-in at most `TREND_LEAD_DAYS = 14` days before it) to the last weigh-in. With a shorter history,
   or after a long pause, it is the least-squares line through the day's first weigh-ins in the window instead:
   a trend that has only just started follows its first weigh-in too closely. It is used **as it is**, with no
   blend with the formula, once there are 21 complete days and weigh-ins on 8 days spanning at least 21 days,
   and only when its activity factor (`measured ÷ BMR`) is between `PAL_MIN = 1.4` and `PAL_MAX = 2.4`.
   Under 1.4 an adult cannot live on that intake for weeks: the Goldberg cut-off for under-recording
   (Goldberg et al., *Eur J Clin Nutr* 1991) and the bottom of the FAO/WHO/UNU range, so food is missing from
   the log; over 2.4 nobody keeps it up for weeks outside elite sport, so food is counted twice. Either way the
   starting estimate stays, and the explainer says which (`tdee.check`: `ok`, `low`, `high`). Before this rule
   anything from 1.0 to 2.6 × BMR was used, so a log missing a fifth of the food still lowered the energy. Its uncertainty (one SD) is shown, not used to weigh anything:
   `√((SD of daily intake ÷ √days)² + (slope SE × 7,700)² + (5% of intake)²)`: food varying from day to day,
   weigh-ins scattering around the line (at least 0.3 kg, so a perfect line claims no false certainty) and what
   a food log usually misses or miscounts. Reliability: high up to ±200 kcal, medium up to ±350, low beyond.
   The explainer (app and Coach) shows every number: average eaten and its spread, the line in kg a week, the
   measured value ± uncertainty with its three parts, and the sources (with DOI links).
   **Why 10 weeks and the trend**: in December 2026 the family compared Forza! with Build With Science+, which
   does not publish its method, on Gabriele's data (Coach → *Compare with Build With Science+*, 32 ways). The
   closest of them was 10 weeks, complete days, smoothed trend: 2,609 against BWS+'s 2,689 kcal, 80 kcal (3%)
   apart, inside the measurement's own uncertainty. So Forza! now measures that way. One person and one day
   are not proof that it is BWS+'s method; the panel stays to check again. The science agrees with a long
   window: with daily weigh-ins, more than 28 days are needed to measure the energy balance within about ±300
   kcal a day (Hall & Chow, *Am J Clin Nutr* 2011); about 31 days of food records are needed to know someone's
   usual intake within 10% (Basiotis et al., *J Nutr* 1987); and weight and intake follow a weekly rhythm, up at
   the weekend (Orsama et al., *Obes Facts* 2014; Racette et al., *Obesity* 2008), so the window is whole weeks.
   A 0.5 kg water swing on the last weigh-in moves a 1-week measurement by 550 kcal a day, a 10-week one by 55,
   and the smoothed trend takes only 15% of it. The price: a change of habits shows fully only after 10 weeks.
   The 3-week minimum (21 complete days, three weekends) keeps a few scattered days from
   replacing the estimate. The explainer links to the two lessons that tell this with examples (below).
4. **Goal and pace**: a daily difference from TDEE, chosen as a pace (*Food → Adjust*, Settings, or
   the coach). Fat loss is a share of the body weight a week: 0.25 / **0.5** / 0.75% (slow / **normal** / fast),
   `deficit = share × trend weight × 7,700 kcal ÷ 7` (normal at 80 kg: 0.4 kg a week, 440 kcal a day), at most
   25% of TDEE; 0.5–1% a week keeps lean mass best (Helms et al. 2014), and a fixed 500 kcal was too much for a
   light person and too little for a heavy one. Muscle gain +150 / **+250** / +400 kcal, maintain = TDEE.
   **Body recomposition** (`recomp`: lose fat and build muscle together) runs from maintenance to a small
   deficit: slow = maintenance, **normal 0.125%**, fast 0.25% of the weight a week (75 kg: about 100 / 200 kcal a
   day), with protein at 2.0 g/kg instead of 1.8. Building muscle needs the energy; the first version (half the
   fat-loss share, 0.125 / 0.25 / 0.375%) left Gabriele 210 kcal under a measured 2,645, which felt too low for a lean
   person who trains. Trained people can add muscle at maintenance or in a small deficit when protein is high and
   they lift (Barakat et al. 2020; Longland et al. 2016: 2.4 g/kg in a 40%
   deficit gained 1.2 kg of lean mass in 4 weeks), and a larger deficit would cost muscle. The scale moves slowly
   by design, since muscle replaces part of the fat; the Progress verdict calls steady to −0.6% a week right.
   **Target weight → plan** (`weightPlan` in calc.ts): with a target set and a goal other than maintain, the goal
   pace runs from the trend weight until the trend is within **0.3 kg** of the target (or past it in the goal's
   direction), then the offset is 0: maintenance, the protein of the goal kept. ETA = kg to go ÷ the weekly rate
   (rate as a share of the current trend weight, so it is worked out again at every weigh-in and the date moves
   with the scale). The weekly check-in and the Energy-trend insights follow the plan's rate, not the goal's name,
   so after the target they hold the weight. Example: 65 → 63 kg, recomposition, normal pace: 0.125% × 65 =
   −0.08 kg a week, 25 weeks, 89 → 90 kcal a day below TDEE, 2.0 g/kg protein. At the slow pace (maintenance) the
   plan has no date: the scale barely moves while muscle replaces fat. A target on the other side of the
   goal (losing fat, target above the weight) counts as reached: Forza! never turns a loss goal into a surplus.
   Shown in Settings and Weight (under the target), in the targets explainer (step 4), and in Forza! Coach
   (Overview → Target tile and the targets breakdown).
   **A new goal, pace or target weight starts the targets again**: each check-in's basis keeps the plan it was set
   for (`planKey`: goal | pace | target); when it differs, the basis is not used, the app saves today's energy and
   weight as the new basis and sets the weekly corrections (`kcal_adjust`) back to 0, since they were made against
   the old pace. Forza! Coach does the same when it saves such a change (`target_basis: null`, `kcal_adjust: 0`).
   A basis saved without a plan (before the 10-week measurement) is not used at all: its energy came from the old
   5-week line and could be far off (Gabriele's targets stayed at 2,180–2,280 kcal against a live 2,550), so the
   targets come from today's numbers and the app saves a new basis; the weekly corrections are kept.
   Without a measured energy (step 3), the weekly check-in (below) also compares the trend with that pace
   and nudges the target by ±100–150 kcal, never more than ±600 in total; once the energy is measured, what
   the scale does is in it already, so the check-in sets that correction back to 0. On top, a **manual adjustment** (±1,500 kcal, in 50 kcal steps in the app); never below
   1,200 (women) / 1,500 (men) kcal. The target can also be **set by hand** (800–6,000 kcal, by the person
   in Food → Adjust or by the coach): protein stays on body weight, fat is 30% of it and carbohydrates the
   rest, and no check-in nudges it. Someone who uses Build With Science can **follow its target** instead:
   the phone reads its daily calorie and macro ranges with the food log, and the app uses their middle
   (no check-in then: Build With Science adjusts its own target).
   **The weekly check-in** (`energy.ts` `weeklyCheckin`, `components/WeeklyCheckin.tsx`, migration
   `20261212000002_weekly_target_checkin.sql`). The energy used (steps 1–3) is worked out again every day, and
   shown as such; the **targets move once a week**. `profiles.target_basis` keeps the energy and the weight trend
   of the last check-in (`{at, tdee, weight_kg}`), and the targets are worked out from them with today's settings,
   so a new goal, pace, fine-tuning or adjustment counts at once. Seven days on, a card on Home and on Food shows
   what moved (energy and weight trend, then the calories and macros now and new) and asks: **Use the new
   targets** (today's energy and weight become the basis) or **Keep these another week** (the same basis, dated
   today). A basis older than 14 days is no longer used: today's numbers count and are kept as the new basis
   without asking; the same when there is none yet (the targets stay what they were that day), and every week for
   Build With Science's targets, which are its own. The explanation works out today's numbers step by step and
   says at the top which targets are in use and when the next check-in comes. The targets kept day by day (target
   history, the family page) are the ones in use; their `tdee` is the day's. Forza! Coach shows the check-in the
   targets come from; its maintenance recalibration clears the basis, so the targets start again from that day.
5. **Split**: protein 1.8 / 1.6 / 1.4 g per kg (at least 1.4 after 60; above BMI 27 the weight at a BMI of
   27 is used, so protein never drops as the weight rises), fat 30% of calories, carbohydrates the rest, fibre 14 g per 1,000 kcal; saturated fat at most
   10% of the calories (WHO).

**Fine-tuning by the coach.** Forza! Coach → Profile → *Fine-tune the targets* sets, per person,
`profiles.target_tuning`: protein in g per kg (1–2.6), the middle of the fat share (20–40% of the calories) and
the calorie range (±25–250 kcal). Empty keeps the default; the app clamps every value (`tuningOf`). The calories
themselves move with the pace, the calorie adjustment or a number set by hand.

**Ranges.** As in Build With Science, calories and macros are ranges: calories ±50 kcal (or the coach's band),
protein ±0.2 g per kg, fat ±5 points around 30% (or the coach's share), carbohydrates the rest of the calories
from the lowest to the highest that fits. The Food page and Home show each range (`2,130–2,330 kcal`) with its
middle marked on the bar and written out ("aim for 2,230 kcal, the middle"): any day inside is fine, the middle
is where to aim; under the range, the page says how much is left to the middle, inside it says so, above it says
how much over the top. Coach's *Daily targets* lists range, middle and what was eaten (under / in range / over),
and *How these targets are worked out* gives each step with the person's numbers (`targetsExplain.ts`, shared
with the app's explainer). People who follow Build With Science get its own ranges.

**Saturated fat.** Next to the other macros, against the limit of 10% of the calories (about 18 g for
1,650 kcal). Past it, the bar turns red and a warning on the Food page and on Home says where saturated fat
usually comes from and what to choose instead. Values come from the built-in table (typical values per 100 g),
Open Food Facts, label photos and the photo AI; meals synced from another app have none yet.

Ways to log a meal:

- **Photo**: the Edge Function asks a vision model for every item with grams and nutrients, using a strict
  JSON schema; portions can be corrected and nutrients scale with the grams. Photos (of a plate, a menu, a
  nutrition label, the foods at home or a written recipe) are taken **in the app**, with a viewfinder on the page,
  not with the phone's camera app: while the camera app is open, Android may close the browser to free memory
  (some phones do it often), and back from the camera the page starts again without the photo. The shutter asks
  the camera itself for a still photo (`ImageCapture.takePhoto()`, Chrome on Android; about 2,000 px wide when the
  camera lets the app choose): drawing the viewfinder's video frame on a canvas swaps red and blue on some phones
  (a Xiaomi with Android 16 gave bluish photos), so the frame is used only where the browser has no still photo,
  on a canvas kept in memory. When the camera
  cannot be opened in the app (not allowed, or none), the camera app and the gallery are offered instead. A photo
  the browser cannot open (a format it does not read) is said so, not silently ignored.
- **No photo for a banana**: above the camera, *Just fruit, or something whole?* lists foods had whole, each with
  a tick box and how many (`lib/quickPick.ts`): the person's own (foods of the app's table counted in units, such
  as an egg or a pot of yogurt, not by the spoon or the handful, ranked by how often they logged them, also from a
  photo or by hand), then everyday fruit; four show, the rest one tap away. *Save without a photo: Banana,
  2x Mandarin* logs them at once (`source = 'manual'`), so a plate of two mandarins and a banana costs no photo
  and no AI call. The person's own product of a food stands for it, as with voice.
- **Barcode**: the phone reads EAN/UPC codes (built-in `BarcodeDetector` on Android, a WebAssembly
  decoder elsewhere, served by the app itself) and looks the product up in **Open Food Facts**: free, open,
  no key, and strong on Italian and European products. This is the same source Build With Science falls
  back to for barcodes. Unknown product? A photo of the **nutrition label** is read by the AI (values per
  100 g). Recently scanned products are one tap away. A scan looks first for the **family's product** with that
  barcode (any logged before), then Open Food Facts. **"Non è questo?"** at the bottom of the product puts a wrong
  one right: the nutrition label read from a photo, the right product found by name (the family's, the app's, Open
  Food Facts'), or the values corrected by hand, each filling a form (name, brand, serving, values per 100 g) to
  check. Kept for the barcode (`fix_product()`: name, brand, values and serving replaced, for everyone's next
  scans) or used this time only, as a food of its own without the barcode. The same scan is used in "Add a
  meal", in recipes and in "Build your own recipe".
- **By hand**: about 230 common foods and Italian dishes with typical portions (searched by everyday names
  too: "hamburger di tacchino", "pasta e fagioli", "nutella"), or custom values.
- **Copy**: many people eat the same breakfast most days. Home has a button for yesterday's meal of this
  time of day ("Copy yesterday's breakfast", or the meal just before if it is still missing today), and the
  Food page asks "Same breakfast as yesterday?"; any past day's meal can be copied with **Copy to today**.
  The copy keeps the foods, nutrients and score, takes the original time of day (or now, if that time has
  not come yet), and can be undone at once. Meals from another app are not offered, so they are not counted
  twice.
- **Any day of the last four weeks**: every way of adding food (photo, voice, barcode, by hand) starts with the
  day (**Today**, **Yesterday**, or **Other day** from the phone's calendar) and the meal, at the top, before the
  food; the meal can still change once the photo or the voice has been read. On a day before, the Food page says
  where food goes ("What you add now goes to Friday 6 Nov", with **Back to today**) and has **Add food to this
  day** under its numbers; its buttons open on that day and on the first main meal missing from it. A meal of a
  day before is saved at that meal's usual time (8:00, 13:00, 16:30, 20:00, as meals from Build With Science
  are); one of today at the time it is logged, or at its usual time when it is an earlier meal (a breakfast
  logged in the evening). The plate is judged with that day's food ("That day with this plate"), without the
  advice for the rest of today. A meal being changed stays on its day; only its meal can change.

Every plate gets a **score for fat loss and for muscle gain** (0–100) from protein share, fibre, calories
against the meal's share of the day, sugar and ultra-processing, with the reasons spelled out. Meals that
arrive without one (synced from another app, or changed in Coach) get theirs when the Food page shows them,
and keep it: good meals count in the family challenge.

**The family food database.** Every food logged that is not in the built-in table joins a shared table,
`foods` (values per 100 g): products scanned or read from a label, foods typed in (with their amount, so they
can be stored per 100 g), foods the AI recognised, products found online. `food_memory` counts how often each
person had each food (built-in ones too). Saving goes through `remember_foods()`: values from a barcode, a
label or typed in replace what the AI had guessed, never the other way round. What comes of it:

- **Your usual foods first.** "Add by hand" opens on the person's most frequent foods, then **the family's
  favourites** (foods logged by at least two people, or often: `family_food_uses()` gives counts only, never
  who); the search lists their own foods, then the family's (the most logged first), then the built-in table.
  Meals added in Coach feed the database too (`remember_foods_as()`, service key only), and Coach's **Add a
  meal** offers it back: the built-in table, the family's foods and the meals the family logged in the last six
  months ("Caffè con zucchero": a meal adds all of its foods). Foods of the built-in table, picked or with its
  name, and foods picked from the family's are counted for the person, never copied into a new row.
- **Your mozzarella is "the" mozzarella.** When a dictated word or a photo names a food the person logged from
  a barcode, a label, by hand or from an online search (all its words in the product's name), that product's
  values replace the generic ones, with "★ Your usual one" next to it. AI guesses never stand in this way, nor
  does a product of another kind: it must be about as rich in energy as the food recognised (within 80 kcal per
  100 g, or half to twice as much), so "latte" (milk) never becomes "Protein Caramel Latte", a protein powder.
- **A meal that looks like a mistake is checked.** Over 1,000 kcal or 100 g of protein in a single meal (an
  extra zero, three scoops heard as 300 g, a product taken for another), a warning under **Save meal** lists
  the foods that weigh most on it; the first tap asks to check the amounts, the second saves (`mealCheck.ts`).
- **Odd meals are asked about until answered.** Meals of the last week are looked at when they are logged and
  again once each meal is over: breakfast at 10:00, lunch at 15:30, dinner (and the snacks) at 21:30, also
  while the app stays open, so meals arriving from another app, a family member or Coach are looked at too
  (`mealAnomaly.ts`). Odd is: a meal whose name says foods it holds none of, and under half as rich as they
  would be ("Taralli classici" logged as 3 g of breadsticks; the foods of the name come ready as the fix);
  a main meal under a quarter of the person's usual one (the middle of that meal over the 4 weeks before, or a
  typical meal until 5 are logged, never against a usual under 200 kcal, so a coffee breakfast is no mistake);
  a meal from elsewhere over 1,000 kcal or 100 g of protein and twice the usual. A card on Home (the first
  one) and on the Food page asks "Shall we correct it?": **Yes** opens the meal's foods to change amounts or
  take foods out (and, for today, to add what is missing); **No, it is right** keeps it. Either way the meal
  is marked `checked_at` and never asked about again; a meal from another app is corrected there.
- **A larger database.** "Search more online" looks the words up in **Open Food Facts** (millions of products,
  many Italian) through the `food-search` function, because its search service does not answer web pages
  directly; a product picked there joins the family database too.

**Salt and sodium (optional).** People who turn it on (Settings, or their coach) see the salt of each meal
and of the day against WHO's limit of 5 g of salt (2,000 mg of sodium; sodium = salt ÷ 2.5); the bar turns
red past it. Salt comes from the built-in table (typical values per 100 g, dishes as salted at home), Open
Food Facts (salt, or sodium × 2.5), the label photo and the photo AI (which includes the salt added when
cooking). Meals synced from another app have none yet.

**Moving a meal.** Tapping a logged meal moves it to another part of the day (breakfast, lunch, snack,
dinner); Coach can do the same.

**Each meal and the whole day.** The Food page shows the day's numbers, then the meals right under them, then
how the day went: Meal by meal, what to eat next, the balanced days and The whole day. Each logged food shows calories and protein, then the other values on a
smaller second line (values a synced meal did not bring are left out, not shown as 0). Each meal shows its
totals, and **Details** opens every value of the meal with its share of the day's target, food by food. Under
the meals, **Meal by meal** draws the target as a ring: one arc per meal in the order of the day
(breakfast, lunch, snack, dinner, clockwise from the top), the rest of the target in grey, and a list with each
meal's value and share of the target; calories, protein, carbs or fat. Past the target the ring is all that was
eaten, and a line across it marks the target. Pointing at an arc or a meal (or touching it) fades the others and
reads it in the middle. The meal colours (yellow, magenta, green, violet) were checked as neighbours on the ring,
dinner next to breakfast too, for colour-blind readers in light and dark mode; none is the red of warnings, and
each meal is also named with its value. Coach's overview has the same ring under the daily targets, for any day
the coach picks (days older than the month it loads come from `GET /api/users/:id/food-day`). Further
down, **The whole day** (snacks included) gives a 0–100 score and what went well or could be added:
energy in its range 30, protein 30, fibre 20, saturated fat under the limit 20; today is judged on the hours
gone by (about 20% of the day by 9, all of it by 21), with gentler words while the day is not over. Home shows
one sentence from the same evaluation: the best thing of the day, then the one thing to add ("Great protein
today! Put some fibre in"). While logging, the plate's advice takes in the same meal logged before (a second
dish of the same lunch is judged with the first) and the whole day with this plate (past the calories, past
the saturated fat, or in the evening still short of protein or fibre), with "Lunch so far" in numbers.

**Days not all logged, meals skipped.** A day under 70% of the calorie target counts as logged only in part:
once it is over, the app asks "Did you log everything?". "No" (or no answer) leaves it out of every sum and
average: the measured energy, the dashboard's food charts (app and Coach). A main meal missing from a day with
other meals logged gets "Did you skip it?" (yes: noted; no, I ate but did not log it: the day is left out;
**Add it now** opens "Add a meal" on that day and meal, and "Did you log everything?" has it too, on the first
main meal missing).
The same meal skipped 3 days in a row gets "Is it your way of eating, as with intermittent fasting?": yes
puts it in `profiles.skip_meals`, so it is never asked about nor suggested, until it is logged on 2 of 5 days
(Settings has it too). Answers are kept in `food_days` (status, skipped meals); one question at a time, the
newest day first, at most 3 days back. Any past day can be changed later on the Food page: "Not all logged:
leave it out", or "It was all I ate" (also for a day under 70% that really was all).

**What happened last week.** On Home, from Monday until "Got it", for a week with at least 4 days with a
weigh-in and 4 complete days of food: days logged and the average calories and protein against the target,
the weight trend against the chosen pace, workouts and steps, and how the energy estimate and the target moved
since the start of the week (worked out again as of that Monday). The targets themselves change in the weekly
check-in, its own card.

**Recipes.** Food → Recipes: a dish written once (name, portions, ingredients one per line, weight when ready),
then anyone in the family logs a portion in one tap. Ingredients are read like a dictated meal (built-in foods,
the person's usual products, the AI for the rest); the weight comes from the grams written on each line, water
and salt included, unless the weight when ready is given (pasta takes up water, a roast loses it). Ingredients can
also be scanned (the same flow as "Add a meal": Open Food Facts, or the nutrition label read from a photo when the
product is unknown, then how much goes in) or photographed: a photo of the foods, or of the recipe written down,
whose amounts the plate AI reads as written. Those keep their exact values next to the lines typed, which are worked
out again whenever they change; on saving they join the family's foods. A food can also be **typed in with its
values** (calories, protein, carbs, fat, and fibre, sugar, saturated fat and salt if known, for the amount used),
and the pencil on any ingredient corrects its values the same way. **The method**, step by step
(`recipeSteps.ts`, stored in `recipes.steps`): steps are added by kind, moved up and down and removed, each with
what to do and the settings its kind has: baking brings 180 °C, a conventional oven, 30 minutes and "preheated"
(all changeable, with fan, grill or both), the hob its heat, frying its temperature, the Thermomix (Bimby) its
minutes and seconds, temperature, speed and reverse, resting and the fridge their time. Steps written as words (on a
Cookidoo page, whose schema.org instructions `food-search` now brings too, or by "Build your own recipe") are read
into the same shape ("10 sec/vel. 5" is the Thermomix; "inforna a 200° ventilato per 30 minuti" is baking). A
recipe opened shows its ingredients and its steps, each with its settings in a line. **From the food log**: a meal
(from its Details), one food of it (synced from Build With Science too), or several picked from the last two weeks
in the editor become a recipe, one portion being what was eaten. Other apps send no weights: each food's weight is
worked out from its calories and those of a food with the same name (the family's own product, or the one food the
name says), marked ≈ to check; changing it never changes the food's values. A food left without a weight needs one,
or the weight of the dish, before saving; foods from the log never join the family's foods again, since their values
per 100 g would rest on a guessed weight. A recipe idea of "Build your own recipe" can be saved as a family recipe
too, with its steps. Saving goes
through `save_recipe()`, which also keeps the dish as a food of the family database (source `recipe`, values per
100 g, a portion = the dish ÷ its portions), so it is found by the search and by name when dictated. **From a
link**: Cookidoo (the Thermomix/Bimby site) puts a schema.org Recipe in its public pages (name, portions,
ingredients, nutrition per portion); the Bimby community site (ricettario-bimby.it) marks each ingredient with
`itemprop="recipeIngredient"`; most recipe sites do one of the two. `food-search` (mode `recipe`) reads the page
on the server (public addresses by name only, redirects checked one by one) and the editor opens filled in,
with the page's own figure per portion to compare. **"Hai un Bimby? Cerca la ricetta!"** searches by name, in
the person's language (`food-search` mode `recipe_search`): in Italian, the results of the official Bimby recipe
community's own search page (ricettario-bimby.it), each read on a tap; Cookidoo's search loads its results
through a private search service the app does not use, so "Search on Cookidoo" opens it in the browser and the
link of the recipe chosen is pasted back. In English there is Cookidoo's English search only: the English
recipe community does not answer requests from servers. A recipe saved from a link is often cooked to be eaten
now: back on the list, it asks at once whether to log a portion today ("No, just save it" keeps it saved only).
**A variant**: any recipe of the family (one imported from Cookidoo, most often) can be the start of another,
from the sheet that logs a portion ("Make a variant"): the editor opens as a new recipe with the same foods,
amounts, portions and weight, named "… (variant)", to change as the dish was cooked this time (less butter,
no cheese, another vegetable). The original stays as it is, and the variant is its maker's to change; it keeps
the original's link ("Original recipe"), and on saving it asks too whether to log a portion now.
**Eaten only in part.** A meal logged whole (a portion of a Cookidoo recipe, a plate) and not finished: tapping it
on the Food page asks "How much of it did you eat?" (25%, 50%, 75%, all, or another percentage). Every food and
total follows, and the share is kept with the meal (`eaten_share`), so it can be changed again from the meal as
logged (from half to three quarters), not from what is left; the meal shows "Eaten: 50%" and is scored again.
Values keep one decimal, so going back to all of it returns to what was logged. Meals from another app are
changed there; a meal rewritten in Coach, or a shared copy changed by the person who shared it, counts as all
eaten again.

**A meal for more people.** One person cooked, more ate: right after saving ("Did someone eat the same?"), or
from a meal's Details or a food's menu, the meal goes into the food logs of the people chosen, same time and
part of the day, each with how much of it they had (25, 50, 75 or 100%, or another percentage from 5 to 300%),
marked "Shared by …". The percentage is of the whole meal as logged: a Cookidoo dish logged whole and eaten
only in part by the person sharing it counts whole (they start from the share they ate themselves), and each
copy keeps its percentage as its share eaten, so its owner can change it later. `share_meal()` copies only the
caller's own meals; the others can change or delete their copy. Meals from another app (Build With
Science, Health Connect) are shared the same way: they cannot be changed here, but the copies are the family's
own and no sync touches them. In Forza! Coach, the coach ticks meals of one person and copies them to another
(**Copy to**), synced ones included; or copies a meal's foods, all or some, and pastes them into a new or an
existing meal of anyone (a clipboard kept in the page while moving between people; the pasted foods are the
meal's own, with no link back). Each copy remembers who shared it and from which meal (`shared_by`,
`shared_from`), so **the person who shared it can change the others' copies** afterwards: under their own meal
("Shared with", each with their percentage of the meal), each person's share of the whole meal, an amount per food (grams, or calories for foods
without grams), a food taken out or put back. `shared_copies()` lists only the copies the caller shared, and
`update_shared_meal()` changes only those, working the totals out again from the foods (salt and saturated fat
stay "not known" when no food says); the other person's app scores the meal again. A meal shared by mistake, or not
eaten after all, can go too: a copy is taken out of one person's log from the same list, and deleting a shared
meal asks whether it goes from everyone's food logs or only from the person's own (`delete_shared_copies()`,
again only for copies the caller shared).

**The family coach.** One person of the family, chosen in Forza! Coach (`family.coach_id`, a one-row table that
only the service key writes; nobody by default), logs meals for the others in the app: the photo, voice and
by-hand pages ask "Whose meal is it?" (only the coach sees it). A meal for someone else is written with their
`user_id`, `logged_by` = the coach and `origin` = the coach's name ("Logged by …" on the person's meal), and no
score: the person's app works it out against their own target. Its photo goes into the person's folder, and its
foods count as used by the person (`remember_foods_for()`). Right after saving, the Food page says where the meal
went, with **Undo**. One extra rule on `food_logs` lets the coach read, change and delete only the meals they
logged for someone, and only while they are the coach (`is_family_coach()`): the others' own meals stay theirs.
Because of it, the app asks for the person's own meals by `user_id` instead of relying on the rules alone.

**Everyone logs for the others.** Since `20261224000001_everyone_logs_for_family.sql` logging for someone is not the
coach's alone: `can_log_for_family()` (the coach, or anyone signed in with a profile set up) takes the place of
`is_family_coach()` in the rule on `food_logs`, in the one for photos (now only into the folder of someone in the
family) and in `remember_foods_for()`. The mark stays compulsory: a row for someone else is accepted only with
`logged_by` = the caller, who can read, change and delete those rows and no others. `family_change_meal()`
accepts whoever logged the meal as well as the coach, so a wrong amount can be put right; `family_meal()` reads any
meal, to copy it. The
app asks `can_log_for_family()` before showing "Whose meal is it?" and **+ Meal**; where the server does not have it
yet, only the coach gets them. A person chosen but not saved is forgotten on Home and on the Food page, so that the
next meal is one's own again. Copy and paste is for everyone too. Changing meals others logged themselves, the alerts
and the kilograms stay with the coach.

**Food logging off, by direction.** `profiles.food_logging_off` lists what the family coach turned off for a person:
`own` (into their own log), `to_others` (from them into the others' logs), `from_others` (from the others into theirs).
The card at the bottom of the coach's Food page reads `family_food_logging()` and writes `set_food_logging()` (family
coach only, never for themselves); a trigger keeps the person's own profile update from changing it. The rule is a
trigger on `food_logs` (`food_logs_logging_off`, `food_logging_blocked()`), so it also holds for security definer
functions such as `share_meal()`. Still allowed: scores, the "looked at" mark, `shared_from` cleared by the database,
and deleting a meal put into someone else's log. The family coach and writes without a signed-in person are never
blocked. `family_people()` lists only the logs this person can write to; `health-ingest` and `bws-ingest` skip meals
while `own` is off. A fourth value, `photo_ai`, turns off the AI reading photos of food: `food-estimate` refuses its
photo mode (plate, foods at home, a recipe's ingredients) with `photo_ai_off`, before the daily count; labels, menus,
voice and words are not touched. Whoever becomes the family coach gets everything on again.
A fifth value, `all`, closes the whole app for the person: `Gate` shows `CoachAway` ("The coach is on vacation", with the weigh-in and its history)
instead of any page. On the server it blocks food logging in every direction and all the AI modes; other writes are
stopped by the app only. The profile is read again when the app comes back on screen, and every minute on that page.
The other values are sections: `workouts`, `food`, `recipes`, `weight`, `steps`, `progress`, `photos`, `learn`,
`challenge`, `family`. `shared/coach-switches.mjs` has the list, what belongs to what (`own`, `photo_ai`, `recipes` and the two
directions to `food`; `photos` to `progress`) and the section of each Home card; `lib/features.ts` has each page's. `Gate` puts
`TurnedOff` in place of any page of a closed section, so no link gets around it; tabs, cards and settings are left
out by the same functions. On the server `food` counts as every food direction off, and `food-estimate` refuses the AI
of a closed section (`section_off`); the other sections are closed by the app only.
`profiles.coach_note` is the coach's message to that person about it (`set_coach_note()`, same guard trigger, which also
clears it when nothing is off). `CoachNote` shows it; the card asks for it after the first switch turned off.
Forza! Coach has the same switches (Profile; `coach/lib/switches.mjs`), writing the two columns with the service key;
the list is in `shared/coach-switches.mjs` for both. As in the app, never for the family coach.

**The family at a glance (family coach only).** On the coach's Home, **Your family today** has one line per person:
calories eaten against their target, and how many meals. It opens **Your family**: day by day (back four weeks),
a card per person (the coach first) with the calories and the three macros against the targets, and the meals
logged, meal by meal, with their calories and macros; **+ Meal** opens "Add a meal" for that person on that day, on
the first main meal they have not logged. A meal opens to show each part logged with its foods and amounts, and
**Change the foods** opens "Change the meal" on it (amounts, foods taken out or added, part of the day): saved through
`family_change_meal()` (coach only; foods, totals, name and part of the day, nothing else), its score cleared for the
person's app to work out against their own target, the new foods counted as used by them. Meals synced from another
app are changed there, as everywhere in the app (`synced_meal`). The editor reads someone else's meal through
`family_meal()`, and shows neither "so far" nor a score: those depend on that person's day and targets. It reads through `family_overview(from, to, day)`, a security-definer function
that only the family coach can call (`not_family_coach` for anyone else), one day at a time: each person's latest
targets on or before the day (`target_history`, kept each day their app opens, or by Forza! Coach; an older one
says from when) and their meals of the day. Read-only: the rules on `food_logs` do not change. The section is in
the shared Home list (`coach: true`), shown and listed in "Arrange the Home page" for the family coach only.

**The family for everyone.** Since `20261208000001_family_sharing.sql`, `family_overview()` and the new
`family_week(from, to)` answer anyone of the family (`is_family_member()`: signed in with a profile set up), not only
the family coach: the family page and **Your family today** on Home are for everyone, read-only. `family_week` gives,
per person, the targets of the week (and the last one kept before it) and each meal's calories and macros, light;
the phone makes the days in its own time zone. `family_meal()`, `family_change_meal()` and the rules on `food_logs`
do not change there (logging for someone was opened to everyone later, see above). Nothing writes, so no sync is
touched.

**The family's weight, without weights.** **Your family → Weight** shows, for everyone, the shape of their weight
trend over the last 12 weeks and a few words (going down / steady / going up, as planned or against the goal, from
the slope of the last 6 weeks), never a number. `family_weight_trends(from, weeks)` (any family member, 2–26 weeks)
sends only each week's average (first weigh-in of each day) as a change from that person's first week, in % rounded
to 0.5%: no kilogram leaves the database, and the chart has no axis, at least ±2% tall so a steady weight looks
flat.

**Others' foods in the reader's language** (`lib/foodNames.ts`, `20261212000001_food_name_translations.sql`). What
someone else logged (often English or German, from Build With Science, Health Connect or a barcode) is shown on the
family page (day cards, the opened meal with its foods, pasting) and in the coach's alerts in the language of the
app reading it. Each name is translated once: `food_name_translations(source, lang)` keeps it for the whole family
(readable when signed in, written only by the Edge Function), so the next time it is a plain read. Missing names go
to `food-estimate` mode `translate` (up to 60 a call, with the same AI keys as the food photo AI, not counted in the
daily AI limit); names already in that language, brands and codes come back as they are. Until a translation is
there, or when the AI is not set up, the name shows as logged. Only the shown text changes: the log keeps its name,
and the opened meal has **Show the names as logged**. Your own foods are never translated.

**The week in bars** (`lib/weekBars.ts`, `components/WeekBars.tsx`): one bar a day, Monday to Sunday, green on
target, red over it (more than 5%, as everywhere), blue today, a grey stub for a day not logged; the target of each
day as a dashed line; the count of days on target and over, and protein, carbs and fat on average (days logged,
today left out) as horizontal bars against their targets. No axes: the numbers are on the bars. On the Food page
for the person (`MyWeekCard`, back twelve weeks) and per person in the family page's **Week**.

**Paying back days over** (`paybackPlan`): more than two days in a row over the target (each over by more than 5%,
today not counted) starts three lighter days, the day after the last one over. The calories over are spread over
them, each day at most 20% under the usual target and never under the safe floor (`kcalFloor`); the rest is let
go. Past days use their own targets (`target_history`), today and the days to come the target of now. The card
(a cheeky opener, the facts, the plan and how each lighter day went) is on the person's own Home and Food page
only, and hides the calorie catch-up card meanwhile, which would say the opposite. A lighter day eaten
over is not a new run: the run before keeps its three lighter days.

**Alerts in Forza! Coach** (`alerts.ts`, bundled into `shared/energy.mjs`). The cards are worked out on the phone and
not saved, so Coach replays them: each morning of the last 8 weeks, the same checks as the app (`paybackPlan`,
`catchUp` in `shortfall.ts`, `proteinStreak`, `repeatedMeals`, `processedHabits`) on the meals logged up to then
and that day's target; consecutive days of the same alert make one episode. Experiments come from the profile,
where they are saved. The checks that need the food database (`catchUp`'s picks, `isSynced`) live in their own
files (`shortfall.ts`, `synced.ts`) so that the bundle stays plain JavaScript.
The family coach sees the same on the phone (Family → Alerts, `FamilyAlerts.tsx`): `family_alerts()` hands the
coach, and only the coach, one person's meals, day notes, targets and experiment of the last 9 weeks, and the phone
replays them with the same `alertHistory`.

**Protein as real food** (`protein.ts`, `experiment.ts`, `ProteinNudges.tsx`). Logging alone changes nothing; the
aim is one small act in the real world. Every card is the person's own, can be turned off in Settings
(`profiles.nudges_off`) and never blocks logging (a ban would push people to stop logging, not to eat better):
- *Why it matters to you.* Asked once (`profiles.food_driver`: weight, energy, health or strength), then every
  protein card closes with the one reason that fits.
- *Protein as food, not grams.* Today's gap becomes one food that covers it, or a pair (a pot of Greek yogurt, a
  tin of tuna), each with a + that logs it. The run of days on target is shown, and is "at stake" when today is
  short (loss aversion). It stays hidden while the protein catch-up card already says the same.
- *Upgrade the usual.* The same meal (same name, same slot) on 3 or more of the last 7 days, short of protein for
  its share of the day or with processed food, gets one add-on (yogurt at breakfast, tuna or chicken at lunch…)
  and its effect in grams. "I really added it" changes today's meal, or opens a new one with it; "Tomorrow" hides
  it for the day. Synced rows are never touched.
- *A 7-day experiment.* When logging is steady but protein rarely on target, the person picks one
  "if…, then…" (implementation intention) for 7 days; each evening the app asks "did you do it?", with the diary's
  own evidence. At the end the result compares their numbers before and during (protein, days on target, weight
  trend), and they choose to keep going, try another one or stop (no offer for 14 days).
- *Cheers from the coach.* After 3 days in a row on protein, a badge shows next to the person in the family, and
  the family coach's Home suggests telling them today (praise from someone close lands best), once per run.

**Copy and paste a meal.** For everyone in the family who can log for the others (`can_log_for_family()`). In an opened meal, **Copy this meal** reads every part in full through
`family_meal()` (without its photo, AI notes and scores for whoever is not its person, its logger or the coach) and
keeps it in `sessionStorage` (`forza.mealClipboard`, this phone only, until put away). Each
person's card then has **Paste**: the meal of the day (the copied one by default) and a portion (50–150%), into the
day shown, at that meal's usual time (never after now). The rows are inserted by the app under the rules already on
`food_logs` (own meals, or `logged_by` = whoever pastes, for someone else, as for any meal logged for them):
`source = 'manual'`, no photo, no `shared_by`/`shared_from`, score cleared for that person's app. So neither the
Health Connect nor the Build With Science sync, which only replace or delete `health_connect` and `import` rows, ever
touches them; a synced part is left out when pasting into its own person's log (it would count twice). Then
**Change the amounts** opens "Change the meal" on it, and **Undo** deletes what was pasted.

**What should I order?** ("Cosa prendo dal menu?"): a photo of a restaurant menu, or the dishes written or
dictated. Two AI steps in `food-estimate` (mode `menu`): a quick, low-cost model (the lite models of the order
first) reads the menu into dishes with rough values per portion; a stronger model (`FOOD_AI_REASONING_ORDER`,
or `GEMINI_REASONING_MODEL`, e.g. a Pro model, when set; then the full models of the usual order before the
lite ones, a busy one tried twice) gets those dishes with what was eaten today and the
targets, picks the one that fits the rest of the day best, and says why in two or three everyday sentences (no
jargon, linked to the day), with one small tweak, up to two other good dishes and up to two to keep for another
time. It counts as one use of the daily AI limit; the chosen dish opens pre-filled to log.

**Build your own recipe** ("Nessuna idea su cosa mangiare? Costruisci la tua ricetta!", `FoodBuild.tsx`,
`recipeIdea.ts`): the foods someone has at home, typed or said (read like a dictated meal: the app's table, then
their own and the family's foods, the rest kept as said), scanned (Open Food Facts) or photographed (the plate AI,
told they are ingredients), plus one tap on their usual foods. The meal chosen gets its share of what is left of
the day: today's targets minus what was eaten, shared among this meal and the main meals not logged yet by their
usual size (breakfast 25%, lunch 35%, dinner 30%, snack 10%), never under a small meal, with at least a fifth of
the calories from protein. `food-estimate` (mode `recipe`, one use of the daily AI limit) writes up to three
different recipes from those foods and pantry staples, each with its steps and why it fits the day; the amounts are
then always the app's: from its own values for the foods it knows (the AI's for the others), a small search moves
each food within sensible amounts for one person (oil 3–15 g, vegetables up to a big portion, never under half or
over double what the AI wrote) towards the meal's calories, enough protein, and the carbs and fat left, rounded as
weighed (whole eggs, oil by 5 g). Each recipe says how it fits ("a little more than what is left for your lunch")
and opens pre-filled to log. A list without protein (or vegetables, for lunch and dinner, or without anything
filling) gets a few foods to add. Without the AI (not set up, the daily limit, offline) the app puts together one
simple dish of its own, shaped by its main food (pasta, rice, bread, eggs, legumes, a salad…) with plain steps.

**The grocery list** ("Devi fare la spesa? La tua lista della spesa, su misura", `FoodGroceries.tsx`, `grocery.ts`),
right under "Build your own recipe" on the Food page: the person's last four weeks of meals, food by food (known
again by name in the app's table, then in the family's foods; a meal kept with its title only is read like a
dictated one, in amounts that make its calories), become what to buy for three days or a week. Whole foods: a
processed food gives way to the first of its alternatives (fizzy drinks to an orange, fish fingers to baked fish),
as often as it was had; white bread and pasta (and those in ready dishes) to wholegrain ones, as many calories;
ready dishes to what they are made of; drinks, alcohol and treats eaten out are left off. Fruit and vegetables every
day (300 g of vegetables and 200 g of fruit, at least): more of the usual ones, then some in season in Italy. The
amounts fit the targets while keeping to what is usually eaten: every food scaled alike to the calories; short of
protein, the protein foods scaled up more and the rest down (down to 40% for starches, so a high protein target in
few calories fits), and the other way round when protein would be over 15% past its target. A usual protein food
stretched past half as much again, or protein still short, brings one more protein food of the kinds the person
eats (one of each kind in turn; no meat or fish for whoever never logs any; any kind with few days logged); fat
short of 80% of its target brings olive oil or nuts, when the calories have room. Amounts as sold: meat and fish
raw (cooked weight × 1.25–1.33), pasta, rice and grains dry (by their calories), lentils dry, chickpeas and beans
tinned; eggs by the piece, tins and pots by the pack, the rest rounded as weighed; a pinch a day is left off. The
page shows what the list brings a day against the targets (calories, protein, fibre, fruit and vegetables), each
food with why it is there ("Già nei tuoi pasti", "Per avere abbastanza proteine", "Integrale, al posto di: Pasta"),
ticks kept on the phone for three days, and shares as text. The amounts check (`check-amounts`) builds the list for
two people (one eating everything, one vegetarian) and fails when calories are 8% off, protein short, fruit and
vegetables under 480 g a day, a processed food is listed, or meat or fish is listed for the vegetarian.

**Changing a meal after logging it**: the pencil on each meal (or "Change foods and amounts" when it is opened)
opens it in "Add a meal": each food's grams (or the calories of a food logged without them), foods out, foods
added from the search, the scanner or by hand, the part of the day. The totals and the score follow; the time it
was eaten, its photo and its name (unless the name was just its foods) stay. Meals synced from another app are
changed there.

**Processed foods, often** (`processed.ts`): meals keep only food names, so processed foods are known by name, in
Italian, English and German (ice cream and puddings, biscuits, pastries and snack cakes, spreads and milk
chocolate, sweets, salty snacks, sugary drinks, frankfurters and salami, fried and fast food, sugary cereals and
bars; not foods made to bring protein, sugar-free ones, dark chocolate or home-made ones). Whoever had them in four
meals or more over the last two weeks, on three days or more, sees on Home and the food page: "Did you know that
processed foods fill you up less and bring fewer nutrients?", kind by kind, what they logged, why it fills up little,
and six to eight alternatives (for ice cream: home-made frozen yogurt, banana "nice cream", skyr with strawberries,
ricotta cream, frozen grapes…, and one scoop with fruit if it must be ice cream), each with its calories and protein
and one tap away from being logged. **I'll give it a try** puts the card away for a week. While a plate with one of
them is being logged, a line suggests what to try instead next time.

**Not obsessed with numbers.** Next to the numbers (Food, Home), "Why one day's numbers matter little" opens an
infographic: a week of uneven days whose average sits on the target, what helps more than any number (a
kitchen that helps, planned meals, sleep, doing it together), and three thought traps with a kinder thought
(all or nothing, perfect numbers, the scale's ups and downs).

**Dictate.** Tap **Dictate** and say the meal. The words come from the phone's own speech recognition (the
Web Speech API in Chrome on Android and Safari on iPhone). Where a browser lacks it, such as Firefox, the same
button records the voice and the food AI writes it down (Gemini models only, which listen to audio; it counts
towards the daily AI limit); without either, the keyboard's microphone key does the same. The words stay in a
text field for corrections, and **Tidy up with AI** rewrites them as a clean list (one food and its amount per
line, recognition mistakes fixed, nothing added), with **Undo**. The sentence is then read
**on the phone**: it is split at "and", "with" and commas, each part is matched to the built-in food table
(with everyday names: "pollo", "spaghetti", "caffè"; singular and plural; longest name first) and its
amount understood (grams, kilos, spoons, slices, glasses, pots, packs, "two", "half"; a bare small number counts
pieces, a large one grams). A piece is one piece: foods whose portion is a handful, a pack or a weight carry the
weight of one piece or slice in the food table ("2 mandorle" is 2.4 g, not two handfuls; "3 fette di prosciutto"
36 g), and small pieces stay pieces while that is a believable amount ("30 pistacchi"). "Pane ai 5 cereali" is a
bread, not five bowls of corn flakes; eggs listed "a frittata" are not one more dish. Several of the same food
show as one item with how many: "due hamburger di tacchino" is **2x Hamburger di tacchino**; changing its grams
changes the count with them. A word not in the table before a food in it is what the food is in ("quattro
frittelle di mele", "torta di mele"): that part goes to the AI whole, with its amount, never as four apples; and an
amount said with an unknown food ("pollo e 3 frittelle") goes with it. The AI answers several of the same food as
one item with a `count` ("quattro frittelle" → **4x Frittelle**, grams for all four; number words in any
language); "4x" is kept off the family's food database, which keeps the food and one piece as its portion. `npm run check-amounts`
(run by CI) reads a list of such phrases and fails when one comes out wrong. Only the words it does not recognise ("lasagne") go to the food AI, as text; if
the AI is not set up, the rest still counts and the person is told what was left out. The words can be
corrected before going on; grams appear as inputs only after **Adjust quantities**, to keep the screen
simple. "Not right? Ask the AI" sends the whole sentence instead.

Dishes are recognised as one food: names containing "e" or "con" ("pasta e fagioli", "toast prosciutto e
formaggio") are kept whole before the sentence is split; a form followed by what it is made of ("hamburger
di salmone", "polpette di tacchino") counts as that food in the form's portion; grams said for a plate of
pasta or risotto are read as the dry pasta in it ("80 grammi di pasta al pomodoro" is a full plate). Words
that are neither food, amount nor description ("al curry") go to the AI. Chrome on Android repeats earlier
words in each new piece of recognised speech ("due hamburger", "due hamburger di tacchino"): pieces are
merged by their overlap, and Android listens one sentence at a time.

**Advice before numbers.** After a photo, the first thing shown is at most three things to do ("Add some
protein!", "Add vegetables", "A smaller portion"), or a compliment if the plate is good; calories and protein
follow in one line, and the item list with grams is behind a **Details** toggle. Tapping a piece of advice
explains it and offers two ways forward: **retake the photo** (after changing the plate) or **adjust it by
hand** (the manual form opens pre-filled with the items). Beginners act on a sentence; a number like
"38% of calories from fat" means nothing to them.

**The next meal.** Once a meal is logged, Forza! suggests the next one. It looks at what the day has so far
against the targets: the nutrient lagging furthest behind the calories (half the calories eaten but a fifth
of the fat → fat), or "something light" when fewer than 300 kcal are left. It picks a real dish built around
that nutrient (salmon and vegetables, a tuna and bean salad, lentils, chicken salad, yogurt with oats…),
made of foods from the built-in table and scaled to the calories left for that meal, so "Log this meal"
opens it pre-filled. Snacks are suggested only to people who log snacks; "Another idea" shows the next best
dish.

**Catching up after short days** (`catchUp.ts`). Home and the food page look at the last three days logged in
full (days left out of the averages do not count): when protein was 10 g or more under its range, or the calories
under 90% of the target (and 150 kcal or more short), yesterday or on two of the three days, a suggestion card says
by how much ("Protein was under target on each of the last 3 days: 93 g a day, out of 129 g") and offers three
foods that bring it, each one tap away from being logged: the person's own usual foods first (their products with
plenty of protein for their calories), then easy additions, each of another kind (a pot of Greek yogurt, a can of
tuna, lentils; almonds, wholegrain bread, a banana; peanut butter, oats, whole milk for gaining muscle). While losing
fat the calories are never asked for, since eating under the target is the plan, and the card says so: protein is
what keeps the muscles. The card goes once today has caught up, or with **Got it** until tomorrow.

The food page shows the last seven days as dots: a day is **balanced** when it has at least two meals,
calories within ±15% of the target and at least 80% of the protein target.

### Sources

The Training section explains why it works the way it does, in plain words, with the studies behind each
point (a "Source" link opens the reference and its DOI): strength training twice a week for every adult
(WHO 2020 guidelines; NSCA position statement on older adults, Fragala 2019), strength gains at any age
(Peterson 2010), progressive overload (ACSM position stand 2009), stopping short of failure (Grgic 2022) and
the reps-in-reserve effort scale (Zourdos 2016), light and heavy loads (Schoenfeld 2017), weekly sets and
frequency (Schoenfeld 2016, 2017), warm-up sets (Fradkin 2010), rest between sets (Grgic 2018), supersets
(Weakley 2017) and protein (Morton 2018). The list lives in
[`app/src/data/sources.ts`](../app/src/data/sources.ts).

### Learn

Two tracks of infographics, in English and Italian:

- **Beginners' course** (14 lessons): why strength matters with age, macronutrients, the balanced plate and
  hand portions, protein, where nutrients are, fibre, insulin sensitivity, eating around training, meal
  ideas, **steady energy** (carbs spread over the day instead of one big pasta lunch) and **meal tricks**
  (protein at breakfast, vegetables first, the "carbs as a side" plate, a protein snack instead of a sweet
  one), moving more, sleep, ten small habits.
- **Expert lessons** (8): glycogen, meal timing, creatine, progressive overload, protein timing, recovery,
  **why measuring your energy takes weeks** (four weeks of weigh-ins against their trend, how far a salty
  dinner moves the result after 1–10 weeks, what Forza! does each week) and **same weight, different energy**
  (two people of 70 kg using 2,390 and 1,645 kcal: rest from fat-free mass, daily movement, training,
  digestion; then muscle, NEAT, age, long diets and what stays unexplained).

Lessons are made of blocks (`app/src/pages/learn/content.ts`): text, cards, steps, do/avoid, swaps, a
timeline, bars, **stacked bars** (one bar per item split into the same parts, numbers inside the parts wide
enough and all of them written below, so colour is never the only key), food groups, meals, the plate, hand
portions and **the scale chart** (28 morning weigh-ins around a 4-week trend). Infographics use one fixed
light palette, so they look the same on screen, as an image and on paper.

Every lesson ends with a **two-question quiz**; each answer explains itself, right or wrong, and then its
**references**: the studies, guidelines and food tables the lesson is based on (`LESSON_SOURCES` in
`app/src/data/sources.ts`), each with its DOI or link.

**The coach shapes the course.** In Forza! Coach (*Lessons & tips*) the coach can change any lesson (texts,
cards, references), hide or reorder lessons, write new ones and change the tips of the day. Changes are rows
in `kb_lessons` and `kb_tips`, laid over the lessons built into the app (a row only stores what changed, so
built-in lessons keep getting the app's updates); the app keeps the last copy, so Learn works offline.
Coach reads the built-in lessons from `shared/knowledge.json`, which `npm run export-knowledge` (in `app/`)
writes from the app's TypeScript, together with the food table (`shared/foods.json`) that Coach uses to add
meals; CI checks both are up to date.

**Printing on A4.** Lessons are real text and SVG, not images, so they print sharp: one lesson, the whole
course, the expert track or everything, laid out on ISO A4 sheets (210 × 297 mm, `@page size A4`, a page
break between lessons and none inside a card). The print page (`#/learn/print/course?lang=it`) works
without signing in, so a coach can print the lessons for someone who does not use a phone; "Save as PDF"
in the print dialog gives a file.

### Motivation

Older beginners do not open a nutrition lesson because it is good for them; they open it because it is
short, it promises something and it pays back at once. The app uses a few well-known levers, gently:

| Lever | In Forza! |
|---|---|
| Immediate reward | points and confetti when a quiz is passed; a trophy on the lesson |
| Curiosity gap | the Home page shows the next lesson's quiz question without the answer (after the course, today's points-quiz question) |
| Goal gradient | the Learn page shows the next badge and how close it is ("2 of 5 lessons") |
| Small wins | lessons take two minutes; quizzes have two questions; a failed quiz just says "try again" |
| Collection | eight badges: first lesson, 5 lessons, 5 quizzes, the course, 3 expert lessons, a balanced week, protein three days in a row, a week of food logging |
| Social proof, friendly | the opt-in family challenge (below) |

Points: workout 20, lesson read 10, quiz passed 20, a right answer in the daily points quiz 5, a good meal
(scoring 70 or more for the person's goal, up to 3 a day) 5, a day with two or more meals logged 10, step goal
reached 10, weigh-in 5. **Nothing is ever scored on weight or calories**: a person who does not yet know what
a calorie is can beat a gym regular by showing up, reading and logging. No streak is ever "lost" with a red
message; the app only counts what was done.

**Gain Family Points.** Lessons and their quizzes pay once, so a person who has read everything would stop
earning those points. The daily points quiz (*Learn*, and on Home once the course is done) asks **two
questions a day** from the quizzes of the lessons already read (including lessons and questions written in
Coach), **5 points for each right answer**: at most 10 a day, like a day at the step goal, so moving still
counts more than quizzing. It is spaced repetition: a question answered wrong comes back the next day, one
answered right after 3, 7, 21 and then 60 days; never-asked questions come before the ones already known, and
the two questions come from different lessons when possible. Today's questions are fixed for the day
(chosen from the days before, with a per-person seed) and the options are shuffled each time a question
comes back. Each answer is saved the moment it is tapped, through `answer_points_quiz()`, which accepts two
answers a day (table `quiz_answers`, readable only by its owner); a wrong answer links back to its lesson.

**Family challenge.** A weekly or monthly leaderboard of the people in the same Forza! project, with
medals and a gentle "12 points to catch up with Anna". It is **opt-in**: people who have not joined do not
appear and cannot see it. The board comes from one database function, `family_board()`, that runs with
elevated rights but returns only display names and point totals (plus workouts, lessons and active days
counts), and only to callers who joined; nobody can read anyone else's weight, meals or photos through it.

### Steps, weight and scales

- **Android**: the *Forza! Health* helper reads steps, weight (with body fat), walks/exercise and **meals**
  from Health Connect every hour (WorkManager, which survives reboots and app updates) and posts them with the
  personal sync key. Meals are grouped per day, meal and source app, each group gets a stable id, and the
  server replaces the whole window it receives: an entry edited or deleted in the food app is edited or
  deleted in Forza! too. Synced meals show their source and are changed only in the app that logged them.
- **iPhone**: an Apple Shortcut reads Apple Health and posts the same data; it can run daily as an automation.
  **Meals** come too when a food app writes them to Apple Health (Build With Science+: *Share Nutrition to
  Apple Health*). Shortcuts reads samples one type at a time and without the food's name, so the Shortcut
  sends one text per nutrient (`kcal_text`, `protein_text`, `carbs_text`, `fat_text`, lines of
  `yyyy-MM-dd'T'HH:mmZ value`); `health-ingest/nutrition.ts` joins samples of the same minute into one food and
  a day's foods into breakfast / lunch / snack / dinner by hour (before 11, 15, 18). A time without its zone
  is read as Europe/Rome. Rows are `source = 'apple_health'`, with stable ids per day and meal, and are
  synced like Health Connect's: meals in the last 6.5 days that no longer arrive were deleted in the food app
  (nothing is deleted when no meal arrives, so a lost Health permission does not empty the week), Build With
  Science copies read from the screens are dropped on those days, and they can't be changed in Forza! or by the
  family coach (`family_change_meal`). **Workouts** in Health come as `activities_text` lines (`start, end, type,
  source`): `health-ingest/workouts.ts` turns strength training (Build With Science+ writes it when logged on the
  Apple Watch) into `workout_sessions` rows without sets (`source = 'apple_health'`, stable id per start, named
  *Build With Science* when that app wrote it), so they count in the week and in the energy estimate; other
  types stay `activities`. A workout already in Forza! from another source within 3 h is skipped, and Apple
  Health ones of the last week that no longer arrive are deleted (not when no workout line arrives at all).
  An automation *when BWS+ is closed* runs the Shortcut right after each workout or meal. The sets, the plan and
  the targets cannot be read on an iPhone: iOS lets no app read another app's screens or data. Those come from a
  support export, or from an Android phone signed in to the same account.
- **Diagnosing from afar**: the helper reports, per kind of data, whether it may read it, how many records
  it found and which apps wrote them (`sync_tokens.last_report`); Coach and the app show it with what to do.
  Health Connect apps cannot see why data is missing on their own: "not allowed" and "nothing written by any
  app" look the same without this. The server answers every request with a message in the person's language
  (what arrived, or what to fix: no key, a key cut short, a replaced key, Health access off), which the
  Shortcut shows as its notification; the key is accepted wherever and however it was pasted.
- **Smart scales** (Eufy and others) write to Health Connect / Apple Health, so they need no integration
  of their own; past weigh-ins can also be imported from a CSV export.
- **Weight history** (*Check → Weight*, `WeightHistory.tsx`, `lib/weightHistory.ts`): any stretch of time, not
  a fixed one. Ready-made ranges (2 weeks, 1, 3, 6 months, 1 year, everything; 3 months to start), moved back
  and forth by half their width, zoomed in or out around their middle (never under a week, never past today),
  or chosen by dragging sideways across the chart (the chart allows vertical scrolling only, so a sideways drag
  is free on a phone too). **By day**: the first weigh-in of each day as dots and the smoothed trend as a line;
  **by week** (Monday to Sunday): the week's average and the trend at its end, with a table (weigh-ins, low–high,
  average, trend, change), and tapping a week opens its seven days. The trend is worked out over the whole
  history and then cut to the window, so it is right at the start of any window; the y axis follows what is
  shown. Under the chart: the trend's change over the window and a week, weigh-ins, lowest and highest; the list
  of weigh-ins below follows the window.
- **Sync now**: Settings → Connect Health & scale has a button that wakes the Android helper at once
  (`forzahealth://sync`), and, for Build With Science, one that asks Coach to import new workouts at its next
  check (a timestamp in the profile, which Coach reads every minute).

### Importing from Build With Science

Build With Science keeps its data in its own cloud and has no export. Reading the copy it keeps on the
phone is not possible either: Android stores each app's database in a private folder (`/data/data/…`) that
only that app can open. A computer over ADB can reach it only if the app is "debuggable" or allows backups,
and Build With Science is neither (`run-as` is refused, backups are disabled and nothing is kept in the shared
folders). Rooting the phone would work but voids its security, which is not acceptable for a family
member's phone. Three paths cover it instead:

| Data | How it reaches Forza! | Automatic? |
|---|---|---|
| Weigh-ins | Build With Science (and the scale) store them in Health Connect → *Forza! Health* helper | yes, hourly |
| Food diary | Build With Science writes every entry to Health Connect (Nutrition) → helper; and the helper reads the food log on the phone, for days Health Connect does not have | yes, hourly (Health Connect); with each workout sync (phone) |
| Workouts, plan, goal | the *Forza! Health* helper reads the app on the phone itself, or Forza! Coach over ADB (below) | on request or with a daily reminder (phone); when the phone is connected and idle (Coach) |

**Sync the meals now.** On the Food page, people whose meals come from Build With Science (on the Android phone
with the helper) see **Sync now**: it wakes the helper (`forzahealth://sync`), which reads the last 14 days of
meals from Health Connect again, so meals added, changed or deleted in Build With Science show at once; the page
looks for them when the person comes back, and again after a few seconds. For a day Health Connect does not
have, a second link starts the helper's reading of Build With Science itself (`forzahealth://bws`).

Workouts are not in Health Connect (Build With Science does not write exercise sessions), so Forza! Coach reads
them the way a person would: through Android's
accessibility tree (`uiautomator dump`) over ADB, plus screenshots for the coloured effort dots
(green = easy, yellow = moderate, orange-red = hard). Design choices:

- **Read-only**: it only taps rows that open and close, "Preview" and "Back"; it refuses to tap anything
  labelled Start, Edit, Change, Delete, Skip or Log, and stops if the phone locks or another app comes to
  the front.
- **Resumable and incremental**: every workout read is saved immediately; a new run skips workouts already
  read or already in Forza!.
- **Stable ids**: each workout gets a UUID derived from its name and date, so importing twice never
  duplicates anything.
- **Faithful plan**: weekdays and supersets come from the plan preview; the number of sets is capped by
  what was really done recently (Build With Science counts optional extra sets).
- **Device-independent**: positions are written for one phone and scaled by screen density.
- **When `uiautomator` never answers** (some phones, e.g. a Motorola Razr): a hanging reader is stopped
  before the next try; after two failures Coach asks the *Forza! Health* helper's accessibility service for the
  same list (an ADB-only broadcast, `BwsDumpReceiver`, prints it to the phone's log) and keeps using it for the
  run. Without the helper it turns animations off for the run and tries again.
- **Automatic sync**: Coach checks every minute for phones with automatic sync on, connected by cable or
  Wi-Fi debugging. It starts only when the phone is awake, unlocked and untouched for 3 minutes (Android's
  power manager reports the last touch), posts a notification on the phone first, imports only the new
  workouts (the plan at most once a day), then returns to the home screen. Each phone is recognised by its
  own serial number, the same over USB and Wi-Fi. "Start when I log in" keeps Coach running in the
  background (a LaunchAgent on macOS, the Startup folder on Windows, XDG autostart on Linux); a second start
  opens the running Coach instead of starting another.
- **Not imported**: height and age (not shown by the app) and progress photos.
- **Food log (phone only)**: `uiautomator dump` gives up on the food log screen (it never stops animating),
  so Coach cannot read it over ADB; the accessibility service has no such limit. With each sync on the phone
  the helper starts from today ("Back to Today": the app reopens on the last day looked at) and walks back
  day by day: a month the first time, then from the last day read (plus two, for later edits). Each meal
  keeps Build With Science's totals (calories, protein, carbohydrates, fat) and lists its foods with
  calories, protein and portion (the list shows carbohydrates and fat per meal only). Days whose meals
  Health Connect already brought are passed without reading, and when Health Connect brings a day later
  its copies replace the ones read from the screen, so nothing is counted twice. Meals get per-person ids;
  a day read again replaces what was read before (a meal deleted in the app goes too).

**On the phone, without a computer.** The extractor talks to the phone through a handful of methods (read
the screen's texts and positions, tap, swipe, back, restart the app, which app is in front, the colour of a
pixel). The *Forza! Health* helper provides the same methods with an Android **accessibility service**: the
accessibility tree (what `uiautomator dump` reads too), gestures (`dispatchGesture`), global Back/Home, and
`takeScreenshot` for the effort dots. The extractor and the converter are not rewritten: the same files
from `coach/lib` are packed into the APK at build time and run in a hidden WebView inside the helper. So:

- one reader for Coach and phone, with the same read-only rules and the same ids, so both can be used;
- conversion happens on the phone, in its time zone, like Coach on the family computer;
- the new `bws-ingest` Edge Function, authenticated with the person's sync key like `health-ingest`, tells
  the phone which workouts it already has (and the last 90 days, which the plan needs) and imports the
  result, keeping only workouts, the plan and the goal from it, with the same plan guard as Coach;
- the service listens only to Build With Science and acts only during a sync the person started (from the
  helper, from Forza!'s *Sync workouts on this phone*, or from the optional daily reminder). A thin bar over
  the status bar keeps the screen on, says what is happening and stops the sync when tapped; locking the
  phone or opening another app stops it too.

Why not something else: Android keeps the app's database private (above); the phone's own *wireless
debugging* could give the helper ADB, but it switches off at every reboot and Wi-Fi change; reading Build With
Science's cloud would mean handling the person's password and going against its terms. Limits: the phone
must be unlocked while it reads (nothing can unlock a phone with a PIN), Android 11 or newer, and on
Android 13+ a helper installed outside the Play Store needs "Allow restricted settings" once.

The result is a `forza-history-v1` file ([format](import-format.md)), imported by code shared between
Coach and the app ([`shared/history-import.mjs`](../shared/history-import.mjs)).

### Forza! Coach

- **Exercise library**: a description in everyday words ("I raise a knee and touch it with the opposite
  elbow") finds the closest exercises of the free exercise database (github.com/yuhonas/free-exercise-db,
  public domain, 870+ exercises with start and end photos): `food-estimate` (mode `exercise`) gives a quick
  model the list and the words and returns up to 5 with why; the photos show before adding. Adding (mode
  `exercise_add`) writes short steps in English and Italian and copies the photos into `exercise-media/library/`
  (never removed by Coach's media clean-up, as other exercises may use them). In Coach the exercise is for the
  whole family; in the app (Train → add an exercise → make your own) it is the person's.
- **Daily targets over time** in Overview: the same history as the app, as a line (calories to eat) and dots
  (energy used).
- **Set-up wizard**: Supabase access token → choose or create a project → optional Gemini key → install.
  It uses the Supabase Management API to apply migrations (recorded like the Supabase CLI does), deploy the
  Edge Functions, close sign-ups and read the keys. No CLI, no Docker. "Update the server" reruns it after
  a new release. The same steps run without the computer: `coach/update-server.mjs` (token in
  `SUPABASE_ACCESS_TOKEN`, keys never written or printed) and the **Update the server** GitHub workflow, after
  each merge into `main` that changes `supabase/` and on demand; it does nothing until the repository has the
  `SUPABASE_ACCESS_TOKEN` secret.
- **People**: create accounts (email optional), make sign-in QR codes and printable welcome cards, fill in
  the profile so the person skips the questions, reset passwords, delete accounts.
- **Following progress**: weight, strength per exercise, workouts with every set, steps, meals with photos,
  check-ins, lessons, calorie check-ins, health-sync status, progress photos (only on request).
- **Plans**: edit exercises, sets, reps, rest, weekdays, supersets, warm-ups and starting weights; copy a
  plan between people; every save keeps the previous version, restorable in one click.
- **Exercises**: for any exercise, photos, GIFs or a short video (uploaded to the public `exercise-media`
  bucket, up to 25 MB, in order) previewed exactly as the app shows them (photos in turn every 1.1 s, a GIF,
  or a silent video on a loop), a video link and a coach note. Family exercises can be added, changed and
  deleted; one already in a plan or in past workouts is retired instead (gone from the lists, kept in plans
  and history).
- **Workouts**: log one afterwards (from the plan, with the sets of last time), change or delete any workout;
  "This week" in Workout plan shows the week as on their phone and moves a planned workout to another day.
- **Progress**: an interactive chart in Overview (weight, strength per exercise, workouts and volume a week,
  steps, calories, protein; 1 month to 1 year, or any two days), reading the nearest day or week under the
  pointer. Overview loads their last year; a period that starts earlier is loaded for the chart alone
  (`GET /api/users/:id/progress?from=&to=`).
- **Lesson and tip ideas**: a topic ("sleep habits") gets a draft lesson (the app's blocks, a two-question
  quiz, references only from the verified list) and three tips of the day in English and Italian, written by
  the food AI in a mode only Coach can call; the coach checks and edits before saving.
- **Previews**: lessons (as they are typed), suggested lessons and tips are shown by the app itself in a frame
  (`#/learn/preview`, which needs no sign-in and draws only what Coach sends it).
- **Daily targets**: each person's calories, protein, carbohydrates, fat, fibre and salt as their phone shows
  them, with what they ate today. Coach runs the app's own calculation (`shared/energy.mjs`, generated by
  `npm run export-knowledge` from `app/src/lib`), so the numbers always agree.
- **Food photo AI**: one key per provider (Gemini, OpenRouter, Groq, Mistral, OpenAI or any
  OpenAI-compatible service), an overview of which keys are set, and the **model use order**: a list of
  models tried top to bottom. Models whose provider has no key are greyed out and skipped. For OpenRouter the
  model list comes live from its catalogue (vision models only, free ones first). **Test** sends a photo
  through one model or the whole order and reports which model answered, how long it took and why the others
  were skipped.
- **Per-person settings**: everything in the profile, including hiding the Train section and the order of
  the Home page.
- **Imports**: Build With Science (cable or Wi-Fi, once or automatically), history files, and weigh-ins from a
  CSV file (EufyLife's export holds the whole family: each member is matched to a person, weigh-ins already in
  Forza! within two minutes are skipped). The reader (`shared/weight-csv.mjs`) is the same in the app; it finds
  columns by whole words in English or Italian and keeps body fat only between 1 and 80 %.
- **Background mode**: optional start at login, so automatic syncs need no one at the computer.
- **Runs everywhere**: double-click launchers for macOS (`.command`), Windows (`.bat`) and Linux (`.sh`)
  install the dependencies on first run; a CLI (`node cli.mjs`) does the same for servers and power users.
  If Android tools are missing, Coach downloads Google's official platform-tools.

## Food photo AI: choices

Gemini is the default because its free tier needs no credit card and handles food photos well, with a
response schema that guarantees valid JSON. Free tiers have daily limits and busy hours, so the function
works through a **model use order** (`FOOD_AI_ORDER`): each model gets 30 seconds; if it is out of quota
(429), overloaded (503), out of credit (402) or silent, the photo goes to the next one, and the person only
notices a slightly longer wait. Besides Gemini, the function speaks the OpenAI chat format, so OpenRouter,
Groq, Mistral, OpenAI or any compatible service (Cloudflare Workers AI, a self-hosted model) can be added with
a key. Measurements and the comparison of free alternatives are in [food-ai.md](food-ai.md).

## What runs where

Everything a person uses daily runs in the cloud, so **the coach's computer can be off or offline**:

| Part | Runs on | Needs the coach's computer? |
|---|---|---|
| The app | GitHub Pages (static files), cached on the phone as a PWA | no |
| Data, sign-in, photos | the family's Supabase project | no |
| Food photo AI | Supabase Edge Function → AI provider | no |
| Steps, weight, scale, meals from other apps | the phone (Android helper, hourly; Apple Shortcut) → Supabase | no |
| Build With Science **workouts** | the phone itself (helper's accessibility service → `bws-ingest`), or Forza! Coach over ADB | no (phone); yes, if Coach does it |
| Following progress, editing plans | Forza! Coach (or nothing: the person's own app works without it) | only when the coach wants to look |

**New versions of the app.** A phone keeps the app open in the background for days (an iPhone above all) and
looks for a new version only when the app starts from scratch. The app also looks each time it comes back to the
screen (at most once a minute, `updates.ts`). The new version takes over at once on a tab's first page (Home,
Train, Progress, Food, Learn), where nothing is being typed; elsewhere it waits for the next such page, so no
meal or workout half entered is lost. Settings → About shows the date of the version the phone has.

Docker is **not** needed to use Forza!: it is only used by developers to run a local copy of Supabase
([advanced set-up](advanced-setup.md#local-development)). Coach talks to the cloud project directly.

## Languages

All texts live in [`app/src/locales/en.ts`](../app/src/locales/en.ts) and `it.ts` (typed, so a missing
translation is a build error). The language can be changed on the sign-in screen, during the first
questions and at any time in Settings (it applies immediately). Numbers and dates follow the language
(76,55 kg in Italian, 76.55 kg in English).

## Testing

- App: TypeScript strict build, `oxlint`, production build (CI on every push).
- Coach: unit tests with Node's test runner (`npm test`): import conversion (ids identical to earlier
  imports, warm-up detection, effort colours, plan sets, dates without a year), screen parsing, regions,
  key storage fallback.
- Edge Functions: `deno check`.
- End to end: the screenshots workflow (`.github/workflows/screenshots.yml`) starts a local Supabase stack
  with the demo data, opens the app and Coach in a browser, goes through the main screens (Home, a workout,
  food by dictation, a barcode, the calorie explanation, lessons, Coach) and commits the pictures that
  changed, so the README always shows the current version ([`scripts/screenshots`](../scripts/screenshots)).

## Known limits

- Build With Science workouts: Android only (iPhone apps cannot be read by another app or a computer), tied
  to the app's current layout (a new version of Build With Science may need small changes to the extractor),
  and the phone must stay unlocked for the 1–3 minutes it reads. Meals and weigh-ins have no such limit.
- The food photo AI gives estimates, not measurements: portions should be checked.
- Dictation uses the browser's speech recognition where it exists (Chrome on Android, Safari on iPhone);
  elsewhere the keyboard's microphone key does the same job. Foods outside the built-in table need the food AI.
- Health data on iPhone needs the Shortcut to run (iOS does not let web apps or background helpers read
  Apple Health on their own).
- Forza! is not a medical device and gives general information only.
