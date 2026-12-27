# Coach guide: set up Forza! for someone you love

*🇮🇹 [Leggi in italiano](coach-guide.it.md)*

This guide is for you if you are setting Forza! up for a parent, a grandparent or another relative.
We call you the **coach**: you prepare everything on your computer, they just use the app on their phone.

You need no technical knowledge. Plan **about 30 minutes** the first time, with their phone next to you.

**What you need**

- A computer: Mac, Windows or Linux.
- Their phone: Android or iPhone, with internet.
- An email address for you (to create two free accounts: Supabase and, optionally, Google).

**What it costs**: nothing. Every piece runs on free plans that are more than enough for a family.

---

## 1. Get Forza! Coach on your computer

Forza! Coach is a small app that runs **only on your computer**. It creates the accounts, shows
everyone's progress and lets you change their workout plan from home.

1. **Install Node.js** (free, needed by Forza! Coach): open [nodejs.org](https://nodejs.org/en/download),
   download the **LTS** version for your computer and install it like any other program.
2. **Download Forza!**: on the [Forza! page on GitHub](https://github.com/gabripo/forza), click the green
   **Code** button → **Download ZIP**. Unzip it (double-click the file) and move the `forza` folder
   somewhere you will find it again, like *Documents*.
3. **Start Forza! Coach** from the `forza` folder:

   | Computer | Do this |
   |---|---|
   | **Mac** | Double-click **Forza Coach (Mac).command**. The first time macOS may say it cannot verify the developer: right-click the file → **Open** → **Open**. |
   | **Windows** | Double-click **Forza Coach (Windows).bat**. If Windows shows "Windows protected your PC", click **More info** → **Run anyway**. |
   | **Linux** | Run `./forza-coach-linux.sh` in a terminal (or right-click → *Run as a program*). |

   A window with some text opens (keep it open while you use Coach) and, after a few seconds,
   Forza! Coach appears in your web browser. The first start takes a minute longer.

> To use Coach again later, double-click the same file. Close the text window to stop it.

## 2. First set-up (once)

The first time, Forza! Coach shows a short set-up with four steps.

### Step 1: a free Supabase account

[Supabase](https://supabase.com) keeps Forza!'s data online (it is a database company; the free plan is
enough). The data belongs to you: nobody else, not even the authors of Forza!, can see it.

1. Open [supabase.com/dashboard/sign-up](https://supabase.com/dashboard/sign-up) and create an account.
2. Open [Account → Access Tokens](https://supabase.com/dashboard/account/tokens) → **Generate new token**,
   call it "Forza Coach", and copy it.
3. Paste it in Forza! Coach and click **Save token**.

### Step 2: where Forza! lives

Click **Create a new free project** (leave the name "forza" and your region) and wait about two minutes.
If you already have a Supabase project you want to use, pick it from the list instead.

### Step 3: food photos (optional)

Forza! can estimate the calories of a meal from a photo with Google's Gemini AI. Its free tier is enough
for a family.

1. Open [Google AI Studio → API keys](https://aistudio.google.com/apikey) and sign in with a Google account.
2. Click **Create API key**, copy it and paste it in Forza! Coach.

You can skip this and add it later from **Setup**. Without it, people can still log meals by hand or
scan barcodes.

**More keys, and what happens when one is busy.** Free AI plans have daily limits. In **Setup → Food photo
AI: keys** you can add keys for other services too (OpenRouter has many free models, Groq and Mistral have
free plans, OpenAI is paid); each row has a **Get a key ↗** link and shows whether a key is set. Then, in
**Food photo AI: model use order**, list the models from first choice to last resort: if one is busy, out of
quota or slow (30 seconds), the photo goes to the next one. Models of a service without a key are skipped.
Click **Save order**, choose a test photo and click **Test the whole order**: Coach shows which model
answered, how long it took and which ones were skipped and why. Each row also has its own **Test**.

### Step 4: install

Click **Install Forza!**. In about a minute Coach prepares the database, the server functions and the
sign-in settings. When it says **Forza! is ready**, the set-up is over.

## 3. Add a person and sign in their phone

1. In **People → Add a person**, type their name and language and click **Create account**.
   An email is not needed.
2. Coach opens **Sign in a phone**. Click **Make a sign-in code**: a QR code appears.
3. Give them their phone and ask them to open the **camera** and point it at the code on your screen,
   then tap the link that appears. (Or print a **welcome card** with the code and the instructions.)
   - **Android**: Forza! opens in Chrome. Tap **Start**, then add it to the home screen:
     menu ⋮ → **Install app** (or *Add to Home screen*).
   - **iPhone**: Forza! opens in Safari. Tap **Copy the code** (not Start: on iPhone, the home-screen app
     keeps its own sign-in, separate from Safari). The first time, tap the Share button → **Add to Home
     Screen**. Open Forza! from its icon, tap **Paste my code**, then **Start**. The same works with the
     link sent by message.
4. They answer a few simple questions (or fill in their **Profile** in Coach beforehand: they then go
   straight to the home screen).

<p><img src="screenshots/coach-signin.jpg" width="480" alt="A sign-in code in Forza! Coach"> <img src="screenshots/welcome.jpg" width="200" alt="The welcome screen on the phone"></p>

Each code works **once**, for **24 hours**. Make a new one whenever needed (a new phone, a reset).
They stay signed in: no password to remember.

**See their app as they do.** In Coach, **People → (the person) → Their app** shows Forza! signed in as them, in a
phone-sized frame (or **Open in a new tab**): the same screens, and it works, so what you log or change there is in
their app on their phone too. Each person's app has an address of its own on this computer, so your own Forza! and
everyone else's stay signed in as they are. The first time, tap **Start** in the app: that counts as a sign-in for
them, and a sign-in code made for them and not used yet stops working (make a new one if they still need it). After
that it stays signed in; if it ever asks for a code, click **Asks for a code? Sign in again**.

**Logging for someone else.** Everyone in the family can log a meal for the others in the app: whoever cooks, or
is at the table with someone who does not log. When they add a meal (photo, voice or by hand), the app asks **Whose
meal is it?**: a meal for someone else goes into that person's food log, marked "Logged by …", and their app scores
it against their own target. Right after saving, **Undo** takes it back out. On the family page, **+ Meal** under
someone logs one for them on the day shown, and a meal opened there has **Change the foods** for whoever logged it.
The person can change or delete it too, like any meal of theirs. Needs the server updated (Setup → Update the
server); until then only the family coach can.

**Copy and paste a meal.** Also for everyone: open a meal on the family page, and **Copy this meal** keeps the whole of
it (all its parts) on the phone. **Paste** under anyone (on the day shown, even another day) puts it into their food
log, as the same or another meal of the day and at a portion (50–150%); then **Change the amounts** sets what they
really ate, and **Undo** takes it back out. A pasted meal is a plain meal logged by hand, marked "Logged by …" when it
is someone else's: no sync ever replaces or deletes it, and a meal synced from another app is never pasted back into
its own person's log.

**Family coach.** One person can do more: choose them in **People → Family coach** (or **Nobody**). On the family
page they can open anyone's meal and **Change the foods** in it, not only in those they logged; that person's app then
scores it again. Meals from another app (Build With Science) are changed there.

**What each person can use.** At the bottom of the family coach's **Food** page, tap a person to see their switches:
**The whole app**, **Workouts**, **Food**, **Weight**, **Steps and health apps**, **Progress**, **Lessons and tips**,
**Points and family challenge** and **Family page**. A section that is off disappears from that person's app: its tab,
its cards on Home and its settings; an old link to it says that the coach turned it off. So someone can keep the
workouts with no food at all. Nothing is deleted, everything can be turned on again, and the family coach always has
everything. Needs the server updated.

**Say why, in your own words.** When you turn something off for a person, the app asks for a message for them (up to
500 characters; **No message** skips it). Only that person sees it: on Home until they tap **Got it**, then in Settings
and wherever something is off, also under "The coach is on vacation". There is one message per person: change or remove
it from the same card. It is deleted when everything is on again.

**The switches under Food (and Progress).** For finer choices, with **Food** still on: **Logging their own food**
(off: they see their food and targets, but cannot add, change or delete meals), **AI estimates from food photos**
(below), **Recipes, menus and shopping list**, **Logging for the others** and **The others logging for (name)**. A
meal from one person to another needs both sides on, and one already put into someone else's log can still be taken
back. With **Food** or **Logging their own food** off, meals from their other apps (Health Connect, Apple Health,
Build With Science) stop coming in; steps, weigh-ins and workouts keep coming, whatever is off. **Progress photos** is
under **Progress**.

**Everything off: "The coach is on vacation".** With **The whole app** off, that person's app shows only this
message and their weight: the weigh-in of the morning and its history. An app already open closes the next time it
comes back on screen, and opens again by itself once the switch is on. Nothing is deleted, the other switches stay as
they were, and steps, weigh-ins and workouts from their phone and other apps keep coming in (meals do not).

**No AI from food photos.** With **AI estimates from food photos** off, **Snap a plate** becomes **Tick foods** for that
person, and the photo buttons for a recipe's ingredients and the foods at home are gone. Barcodes, nutrition labels,
menus, dictating and typing still work. It counts for whoever takes the photo, also when they log for someone else.

**A day not all logged.** On the **Food** page, under the day's totals, **Not all logged: leave it out** marks that day
(today too): it does not count in the energy used (TDEE), the calorie target or the averages. The same place takes the
mark off. The targets in use follow at the next weekly check-in.

**Everyone sees the family.** The page (and **Your family today** on Home) is open to everyone in the family:
each person's calories, macros and meals, day by day, and with **Week** everyone's week in bars (one bar
a day, green on target, red over it; then protein, carbs and fat on average against their targets). Changing meals
others logged for themselves stays with the family coach.
With **Weight**, everyone sees how everyone's weight is moving over 12 weeks: the whole family on one chart (each
line is the change in % from that person's first week, so everyone compares whatever they weigh), then each person's
line and a few words (going down as planned, steady, going up…), never a weight. Under each line, a note puts the
direction next to their workouts in the last 4 weeks: going down without workouts could mean losing muscle, not only
fat (Weinheimer 2010); going down while training twice a week or more is likely fat. Only the family coach also sees
the kilograms: each person's week's average, the change and, with **Week by week**, every week (the server sends the
kilograms to the family coach only). Each person also has their own week in bars on the Food
page. After more than two days in a row over the target (more than 5% over), their own phone, and only theirs,
shows a cheeky nudge and three lighter days that pay it back: the calories over, spread over three days, never more
than 20% less a day and never under the safe minimum.

**Protein as real food.** To turn logging into eating differently, each person's Home and Food page may show:
what to eat now to reach today's protein (a pot of yogurt, a tin of tuna, one tap to log it); an **Upgrade** for a
meal logged the same way 3+ times in a week with too little protein (add a yogurt to that breakfast, and see the
difference); a **7-day experiment** (one "if…, then…" small step, checked every evening, with their own before and
after at the end). After 3 days in a row on protein a badge appears next to them in the family, and your Home
suggests telling them: praise from you is worth more than any app. Each person can turn the nudges off in Settings.

## 4. Steps, weight and smart scales

Forza! can read their daily **steps**, **weight** and **meals** from the phone, so they never have to type them.
On their phone, in Forza!: **Settings → Connect Health & scale**, then:

- **Android**: tap **Create sync key**, then **Download** the small *Forza! Health* app and install it
  (allow installing from Chrome when asked). Back in Forza!, tap **Connect the helper** and allow
  *Steps*, *Weight*, *Exercise* and *Nutrition*. It syncs every hour on its own: weigh-ins from the scale,
  steps, walks, and the meals logged in food apps such as Build With Science. Nothing to press, no computer
  needed.
- **iPhone**: follow the link to the **Forza Sync** shortcut ([guide](apple-shortcut.md)) and set it to
  run every day.
- **Eufy (or any smart scale)**: in the EufyLife app, turn on **Health Connect** (Android) or **Apple Health**
  (iPhone) for weight. Forza! picks the weigh-ins up from there. On Android, Bluetooth must be on and EufyLife
  allowed *Nearby devices*, or the scale never reaches the phone.
- **Past weigh-ins**: in EufyLife, **Me → Settings → Export data** gives a CSV file with the whole family. In
  Coach, open a person → **Import** → **Weigh-ins from a file**, choose the file and pick who each member is
  (people with the same name are chosen for you). Weigh-ins already in Forza! are skipped, so importing again
  adds only new ones. Any CSV with a date and a weight column works; they can also import it themselves in
  Forza! → **Weight → Import CSV**.

Once weigh-ins arrive from a scale, the **Log weight** button leaves their Home page (one less thing to do).
To weigh in by hand, the app reminds them of the rule that makes weights comparable: just woken up, after
the toilet, before drinking or eating.

## 5. Coming from Build With Science?

If they used the **Build With Science** app on an **Android** phone, Coach can bring over their history:
every workout with every set and effort, the weekly plan (days and supersets), their goal and step target.
Their weigh-ins and the meals logged in Build With Science come by themselves through Health Connect
(step 4): Build With Science writes every food diary entry there.

1. On their phone, turn on **USB debugging** (once):
   Settings → About phone → tap **Build number** seven times; then Settings → System →
   **Developer options** → **USB debugging** on.
2. Connect the phone to your computer with a USB cable and tap **Allow** on the phone.
3. In Coach, open the person → **Import** → **Check the phone**. The first time, click
   **Download Android tools** (15 MB, from Google).
4. Unlock the phone, set its screen timeout to 30 minutes, and click **Start the import**. Don't touch the
   phone while it works: Coach opens Build With Science and reads its screens like a person would.
   It takes about 30 seconds per workout (an hour for a year of training), and you can stop it any time:
   the next run continues where it stopped.
5. Later, **Only workouts not imported yet** brings over just the new ones.

**Without a computer: on their phone.** After the first import, new workouts can also be read by the phone
itself, through the *Forza! Health* helper (step 4):

1. Open Forza! Health → **Build With Science workouts** → **Turn on in Accessibility**, and turn on
   *Forza! Health: Build With Science workouts*. If the switch is greyed out (Android 13 and newer, for apps
   not installed from the Play Store): **App info** → menu ⋮ → **Allow restricted settings**, then try again.
2. From then on, in Forza! → **Settings → Connect Health & scale → Sync workouts on this phone** (or **Sync
   workouts now** in the helper). Build With Science opens and scrolls by itself for 1–3 minutes: leave the
   phone unlocked and don't touch it. A thin orange bar at the top says what is happening; tap it to stop.
3. Optional: **Daily reminder** in the helper, at a time that suits them (for example after the usual
   workout): a notification, and one tap starts the sync.

It is the same reader as Coach's, with the same rules (read-only, it never taps Start, Edit or Delete) and
the same result. On the phone it also reads the **food log** (meals with their calories, protein, carbs and
fat, and the foods in them) for the days Health Connect has not brought over, and Build With Science's daily
calorie and macro targets, which Forza! can follow (section 6). It needs Android 11 or newer.

**Automatic sync of the workouts.** In the same tab, under **Automatic sync**, click **Turn on**: from then on,
whenever that phone is connected to this computer and has been left unlocked and untouched for 3 minutes,
Coach imports the new workouts by itself (every 1–24 hours, as you choose), shows a notice on the phone while
it works and goes back to the home screen. Touching the phone stops it; it tries again later.

**Sync now.** In the same tab, **Sync now** starts an import within a minute, without waiting for the
interval or for the phone to be idle (it still has to be connected and unlocked). They can ask for it from
their phone too: Forza! → **Settings → Connect Health & scale → Sync Build With Science workouts**. The same
page has a **Sync now** button for steps, weight and meals, which does not need your computer at all.

- The phone can stay in another room: use **Wi-Fi debugging** instead of the cable (Developer options →
  **Wireless debugging**, pair it once with this computer; both must be on the same Wi-Fi).
- Coach must be running. In **Setup → Run in the background**, tick **Start Forza! Coach when I log in**:
  it then runs without a window.
- With "keep the plan in sync", Build With Science is the source of the plan: changes made there replace the
  plan in Forza! once a day. Untick it if you prefer editing the plan in Coach.

<p><img src="screenshots/coach-import.jpg" width="560" alt="Build With Science import in Forza! Coach"></p>

Coach can also save the result as a file (**Download the file**), which they can import themselves in
Forza!: **Settings → Connect Health & scale → Import a history file**.

*Not imported:* height and age (Build With Science does not show them) and progress photos. The food
diary arrives through Health Connect (step 4), or is read on their phone (below).

**On an iPhone.** An iPhone lets no app read another app's screens, so the sets of each workout, the plan and
Build With Science's targets cannot be brought over. Everything Build With Science+ shares with Apple Health does
come in, by itself, through the **Forza Sync** shortcut. Set it up once, then the person only uses BWS+:

1. Add the person as usual (section 3) and sign in their iPhone with the QR code.
2. On their iPhone, in **BWS+**: **Profile Settings → Integrations → Share Nutrition to Apple Health** on. For their
   workouts to reach Apple Health, they log them on the **Apple Watch** with BWS+ (check once in **Health → Browse →
   Activity → Workouts** that they appear there).
3. Set up the **Forza Sync** shortcut with its optional **workouts** and **meals** parts
   ([guide](apple-shortcut.md#build-the-shortcut)). Run it once and check the notification:
   *Forza! ✓ … 2 workouts, 5 meals*.
4. Add its two automations ([guide](apple-shortcut.md#make-it-automatic)): **when BWS+ is closed** and **daily**,
   both *Run Immediately*. From then on every workout and meal arrives a moment after they leave BWS+.
5. In Coach → the person → **Profile → Calorie target from → A number set by hand**: write the daily calories
   and protein shown in BWS+, so the alerts compare against their real target. Change it when BWS+ changes it
   at a check-in.

What arrives: weigh-ins and steps (BWS+ reads them from Apple Health too); every strength workout as a Forza!
workout with its date and length, named *Build With Science*, counted in the week and in the energy the body uses
(without exercises and sets); walks and runs as activities; meals as *BWS+ · 08:30* with their calories and macros,
without the foods' names (Apple Health does not pass them on).

For their past workouts with every set, Build With Science's support sends a full export on request (in-app
chat), or Coach can read them from an Android phone signed in to the same BWS+ account (steps above).

## 6. Coaching

Open Forza! Coach whenever you like:

- **Overview**: weight trend, strength gained per exercise, workouts, steps, lessons read, calorie check-ins,
  and the **daily targets** (calories, protein, carbohydrates, fat, saturated fat, fibre, salt): the middle their
  phone shows, the range around it, and what they ate today (in red past the saturated fat or salt limit). Pick
  another day with the date, **Day before** and **Day after**, or go back with **Today**. Under it, **Meal by meal**:
  the same ring as on their phone (the whole ring is the day's target, each colour a meal, grey the rest) for
  calories, protein, carbs or fat, and a table with every meal's values and their share of the target.
  The energy their body uses is worked out every day; the targets move once a week, at the **weekly check-in** on
  their phone (Home and Food), and stay still until the next one. The targets card says which check-in they come
  from and what today's numbers would give.
- **Workout plan**: change exercises, sets, repetitions, rest, days of the week, supersets. Their phone gets
  the new plan the next time they open the app. Every save keeps the previous version (**Versions** → **Restore**).
  To give someone a workout that works for another person, pick the person next to the workout and click
  **Copy to**; or bring a whole plan over with **copy the whole plan from**. A workout with the same name is
  replaced, and starting weights are left out: the app works them out from the new person's own sets.
- **Food**: their meals. **Change** fixes a portion (changing the grams changes the calories and nutrients
  with them, or **× 0.5** … **× 2** for the whole meal), removes or adds foods; **Delete** removes a meal; **Add
  a meal** logs one for them: from the built-in food table, the family's foods, a meal the family logged before
  (such as "Caffè con zucchero", with all its foods), or typed in. To give the same meals to someone who ate
  them too, tick them and pick the person next to **Copy to** (meals from Build With Science or Health Connect
  included: the copy is theirs to change). **Copy foods** copies a meal's foods (in **Change**, tick some to copy
  only those, then **Copy**): paste them as a new meal with **Paste as a new meal**, or into any meal with
  **Change** → **Paste**, the same person's or someone else's. **Meal** moves it to another part of the
  day, and **Salt** is optional (blank means not known). The app scores the changed meal again.
  Meals logged in another app (through Health Connect, or Build With Science) are changed in that app.
- **Workouts**: what they logged. **Log a workout** adds one they did without the phone (pick it from their
  plan: the sets of last time are filled in), **Change** fixes any workout (day, time, sets, effort, notes),
  **Delete** removes it. In **Workout plan**, **This week** shows their week as on the phone: **Move to…** shifts
  a planned workout to another day this time only (Wednesday's workout on Thursday), and a missed one can be
  logged afterwards. They can do all of this in the app too.
- **Check-ins**: what they logged.
- **Overview → Progress**: their weight, strength per exercise, workouts and volume a week, steps, calories and
  protein over 1 month to 1 year, or between any two days (**From** … **to**); point at the chart to read a day
  or a week. Days they said were not all logged stay out of the food charts.
- **Overview → Daily targets over time**: the calories they are asked to eat (line) and the energy their body
  uses (dots), week by week; the weeks before the app kept them are worked out again from their logs. In the
  app: Food → Your targets over time, and the Progress dashboard. In the app: **Progress → Progress
  dashboard**.
- **Profile → Pace towards the goal**: how fast to lose fat (slow, normal or fast: 0.25%, 0.5% or 0.75% of their
  weight a week, never more than a quarter of what their body uses) or to gain muscle (150, 250 or 400 kcal a day
  above). **Recompose** (lose fat and build muscle together) runs from maintenance (slow) to a small deficit:
  0.125% (normal) or 0.25% (fast) of their weight a week, about 100 or 200 kcal a day at 75 kg, with 2.0 g of
  protein per kg; it needs strength training 2–4 times a week. A new goal, pace or target weight starts the targets
  again from today's energy and weight, and drops the weekly check-in corrections made for the old one.
  Changing the goal or the pace changes the targets at once: the save message says from what to what.
- **Profile → Target weight** sets the plan: the goal's pace runs from their weight trend until it is within 0.3 kg
  of the target, then the calories go to maintenance (protein stays). The Overview's Target tile and the targets
  breakdown show the way: kg a week, weeks, and the date, worked out again at every weigh-in. Example: 65 → 63 kg
  recomposing at a normal pace is −0.08 kg a week, about 25 weeks, 90 kcal a day below what the body uses (at the
  slow pace: maintenance, and no date).
  **Fine-tune the targets**: protein in g per kg, the fat share of the calories, and how wide the calorie range
  is (empty keeps Forza!'s default). **Overview → Daily targets** shows each target as a range with its middle,
  the amount to aim for, and **How these targets are worked out** gives every step with their numbers. **Calorie adjustment** adds or
  takes away a fixed amount every day, and **Calorie target from** can follow Build With Science's daily target
  instead (read on their phone with the food log), or **A number set by hand**: write the **Daily calories**,
  and protein, carbohydrates and fat follow. **Salt and sodium** shows salt in their food log (limit 5 g a day).
  They can change the same in the app: **Food → Adjust** and **Settings**.
- **Alerts** (each person): what their app told them over the last 8 weeks, newest first: days over the target
  and the three lighter days (and which of them they kept), days short of protein or calories, runs of days on
  protein, the same meal again and again, processed foods, and their 7-day experiments. It is replayed from what
  they logged, with the app's own rules, as each card was in the morning: they may have closed a card unread.
  On your phone, as the family coach: **Family → Alerts** under each person's name shows the same.
- **People → Daily targets → Recalibrate to maintenance**: everyone's calories and macros worked out again for
  keeping their weight, from the food they log against their weight over the last 10 weeks (the formula from the
  activity level stands in until the log has 3 weeks of complete days). For each person you see the targets now and at maintenance, and
  why: what they ate on complete days, how their weight moved, the formula, and what is removed (the goal, the
  weekly check-ins, your adjustment, a number set by hand). Tick who to change and save. People who follow
  Build With Science's targets are left as they are.
- **Lessons & tips** (at the top): change any lesson's text, cards, references and quiz, hide or reorder
  lessons, write new ones, and change the tips of the day. **Ideas from a topic**: write a topic ("sleep
  habits") and the food AI drafts a lesson with its quiz and three tips of the day, in English and Italian;
  check them, then **Use this lesson** (it opens in the editor) or **Add** a tip. Every lesson and tip has a
  preview drawn by the app itself, as on their phone, that follows what you type. Quiz questions are also asked in **Gain Family
  Points**, the daily quiz that keeps earning points after every lesson is read (2 questions a day from the
  lessons read, 5 points for each right answer; the Overview shows how it goes). Everyone sees the change the next time they open Learn;
  **Back to the original** returns a lesson to the built-in version, which keeps getting the app's own updates.
- **Exercises & videos → Add from the exercise library**: describe the movement in everyday words, in any
  language ("I raise a knee and touch it with the opposite elbow"); the closest exercises of a free database
  (870+, with photos) appear with why they match. Check the photos, then **Add for the family**: it gets short
  steps in English and Italian and its photos, and everyone can pick it in their workouts. People can do the
  same in the app for themselves (adding an exercise → make your own).
- **Exercises & videos**: every exercise as the app shows it. **Edit** one to add photos, a GIF or a short
  video (from your computer, or a web address), put them in order, add a video link or your own tip; **Back to
  the built-in photos** undoes it. **+ New exercise** adds one for everyone; **Delete** removes it, or retires
  it when it is already in a plan or in past workouts (nobody can pick it any more, history keeps it).
- **Profile → Training section**: choose **Hidden** for someone who will never log workouts in the app (for
  example, they only want to eat better). The Train tab and the workout items on Home disappear; they can
  change it back in Settings.
- **Profile → What (name) can use**: the same switches as in your app (Food → What each person can use). Untick a
  section or a part of the food logging to turn it off for that person: it applies at once. After the first one, Coach
  asks for a message saying why; change or remove it there. For the family coach everything is always on.
- **Profile → Home page**: tick the parts to show and move what matters most to the top (for example the
  food buttons first and the workout last), then **Save Home page**. By default only the morning weigh-in, a
  meal that looks wrong, log food, next workout, weight, food today and (for you) your family are shown. They can
  do the same in the app: Settings → Arrange the Home page.
- **Profile → Energy and weight in detail (in the app)**: turns on a page in their app with the energy their body
  uses and their weight trend week by week, and what they say together. You always see the same on their overview:
  **Energy and weight, week by week** (16 weeks at first: eaten, used, target, weight trend, and the considerations).
  Point at (or tap) a week on either chart to read all its numbers; tap a series in the legend to hide or show it,
  and choose the time range: 4, 8 or 16 weeks, 6 months or 1 year, or type a From and To date (up to a year
  back; each week counts from its Monday). A preset clears the dates typed.
- **Compare with Build With Science+** (each person's overview): Build With Science+ does not publish how it works
  out the energy used, so Coach measures it from the same food log and weigh-ins in 32 ordinary ways (2 to 12
  weeks; complete days only or every logged day; a straight line through the weigh-ins or the smoothed trend).
  Type the number Build With Science+ shows today: the closest ways come first, and those within 50 kcal are
  highlighted. Nothing is saved or changed.
- **How the energy used (TDEE) is worked out**, in one rule: **energy at rest × activity factor**. The energy at
  rest comes from weight, height, age and sex (Mifflin-St Jeor). The activity factor says how many times that a
  day with everything they do uses; adults living ordinary lives are between 1.4 and 2.4 (FAO/WHO/UNU). Their own
  factor is measured from 10 weeks of food log and weigh-ins (the smoothed weight trend; a straight line through the weigh-ins while there are fewer than 10 weeks, from 3 on) and used when it is in that range. Under 1.4 food is
  missing from the log (an adult cannot live on that for weeks), so the factor of their activity level in the
  profile is used instead: mostly sitting 1.4, lightly active 1.55, moderately active 1.7, active 1.85, very
  active 2.1. If someone's energy looks too low, check that level in their profile, and ask them to log whole
  days (drinks, oil and snacks too) or mark the days that are not.

**What needs your computer?** Nothing they use every day. The app, their data, food photos, steps, weight,
meals and, with the helper, Build With Science workouts all work without it, so your computer can be off.
Coach is for setting up, following progress and editing plans. You don't need Docker.

## 7. Keeping Forza! up to date

When a new version of Forza! is out, download the ZIP again (step 1), replace the old folder, start
Coach and click **Setup → Update the server**. Nothing is lost: the data lives in your Supabase project.
If an older Coach is still running (for example, started at login), starting the new one closes it and takes its place.
**Setup** shows the folder Coach is running from.

**Without the computer (GitHub).** If you keep Forza! in your own GitHub repository, it can update the server by
itself. Once: make an access token at [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)
and save it in the repository under **Settings → Secrets and variables → Actions → New repository secret**, named
`SUPABASE_ACCESS_TOKEN`. The project is read from the `VITE_SUPABASE_URL` variable the app already uses (or set the
variable `SUPABASE_PROJECT_REF`). From then on, every change to the server merged into `main` updates it, and
**Actions → Update the server → Run workflow** (also in the GitHub mobile app) updates it whenever you like. From
any computer with Node.js: `SUPABASE_ACCESS_TOKEN=… node coach/update-server.mjs <project-ref>`.

## Troubleshooting

| Problem | What to do |
|---|---|
| Coach says Node.js is missing | Install the LTS version from [nodejs.org](https://nodejs.org/en/download) and start Coach again. |
| "This code has expired or was already used" | Make a new sign-in code in Coach (codes last 24 hours and work once). |
| The phone camera does not open the code | In Forza! on the phone, tap **Scan my code**; or send them the link (Coach → *Link*) in a private message. |
| Food photos say "not set up" | Add the Gemini key in Coach → **Setup** → *Food photo AI*, then **Test** it with a photo. |
| Food photos often say "The estimate did not work" | Probably every model in the order was busy or out of quota (try **Test the whole order** to see why). Add a second service (OpenRouter is free) in **Setup → Food photo AI: keys** and put one of its models in the order. |
| Build With Science import stops | Keep the phone unlocked and Build With Science in front, then start again: it continues where it stopped. |
| "Cannot read the phone screen (the phone said: no answer…)" | Some phones (a Motorola Razr, for one) never let Android's screen reader finish. Install the *Forza! Health* helper on that phone and turn on its **Build With Science workouts** in Accessibility (see *Without a computer* above): Coach then reads the screen through it. |
| Steps or weight don't arrive from their phone | Open the person in Coach → **Overview → Last health sync**: it shows, for steps, weight and meals, whether the helper may read them, how many it found and which app wrote them, with what to do (for an Eufy scale: EufyLife → Me → Health Connect → Weight, on their own EufyLife account, then a new weigh-in). On iPhone, run the *Forza Sync* shortcut: its notification says what arrived or what to fix ([guide](apple-shortcut.md#if-nothing-arrives)). |
| "Cannot find the "Progress" tab" or another *Cannot find…* | Build With Science changed its screens. Open it on its main screen and try again; if it stops again, send the message as it is: it lists what is on screen now (the tab names, the buttons), which is what the reader needs to be adjusted. |
| "No phone found" | Check the cable (some only charge), USB debugging, and tap **Allow** on the phone. |

## Privacy and safety

- Each person sees **only their own data** (enforced by the database).
- Only you can create accounts: public sign-up is closed.
- Coach's keys stay on your computer, in its password store (Keychain on Mac, Credential Manager on Windows,
  the keyring on Linux). Coach only answers this computer.
- Forza! gives general information and **does not replace medical advice**. Anyone starting to train,
  especially older people or anyone with health conditions, should talk to their doctor first.

More technical details: [advanced set-up](advanced-setup.md) · [how Forza! is designed](design.md).
