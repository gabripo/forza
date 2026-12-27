# Guida per il coach: configura Forza! per una persona cara

*🇬🇧 [Read in English](coach-guide.md)*

Questa guida è per te se stai configurando Forza! per un genitore, un nonno o un altro parente.
Ti chiamiamo **coach**: prepari tutto sul tuo computer, la persona usa solo l'app sul suo telefono.

Non servono competenze tecniche. La prima volta calcola **circa 30 minuti**, con il suo telefono accanto.

**Cosa serve**

- Un computer: Mac, Windows o Linux.
- Il suo telefono: Android o iPhone, con internet.
- Un tuo indirizzo email (per creare due account gratuiti: Supabase e, se vuoi, Google).

**Quanto costa**: niente. Ogni parte usa piani gratuiti più che sufficienti per una famiglia.

---

## 1. Forza! Coach sul tuo computer

Forza! Coach è una piccola app che funziona **solo sul tuo computer**. Crea gli account, mostra i
progressi di tutti e ti permette di cambiare la scheda di allenamento da casa.

1. **Installa Node.js** (gratuito, serve a Forza! Coach): apri [nodejs.org](https://nodejs.org/it/download),
   scarica la versione **LTS** per il tuo computer e installala come qualsiasi programma.
2. **Scarica Forza!**: nella [pagina di Forza! su GitHub](https://github.com/gabripo/forza) clicca il pulsante
   verde **Code** → **Download ZIP**. Decomprimi il file (doppio clic) e sposta la cartella `forza` in un
   posto dove la ritrovi, per esempio *Documenti*.
3. **Avvia Forza! Coach** dalla cartella `forza`:

   | Computer | Cosa fare |
   |---|---|
   | **Mac** | Doppio clic su **Forza Coach (Mac).command**. La prima volta macOS può dire che non riesce a verificare lo sviluppatore: clic destro sul file → **Apri** → **Apri**. |
   | **Windows** | Doppio clic su **Forza Coach (Windows).bat**. Se compare "Windows ha protetto il PC", clicca **Ulteriori informazioni** → **Esegui comunque**. |
   | **Linux** | Esegui `./forza-coach-linux.sh` in un terminale (oppure clic destro → *Esegui come programma*). |

   Si apre una finestra con del testo (lasciala aperta mentre usi Coach) e, dopo qualche secondo,
   Forza! Coach compare nel browser. Il primo avvio richiede un minuto in più.

> Per riaprire Coach in seguito, doppio clic sullo stesso file. Chiudi la finestra di testo per fermarlo.

## 2. Prima configurazione (una volta sola)

La prima volta Forza! Coach mostra una breve configurazione in quattro passi.

### Passo 1: un account Supabase gratuito

[Supabase](https://supabase.com) conserva online i dati di Forza! (è un'azienda di database; il piano
gratuito basta). I dati appartengono a te: nessun altro, nemmeno gli autori di Forza!, può vederli.

1. Apri [supabase.com/dashboard/sign-up](https://supabase.com/dashboard/sign-up) e crea un account.
2. Apri [Account → Access Tokens](https://supabase.com/dashboard/account/tokens) → **Generate new token**,
   chiamalo "Forza Coach" e copialo.
3. Incollalo in Forza! Coach e clicca **Save token**.

### Passo 2: dove vive Forza!

Clicca **Create a new free project** (lascia il nome "forza" e la tua regione) e aspetta circa due minuti.
Se hai già un progetto Supabase da usare, sceglilo dalla lista.

### Passo 3: foto del cibo (facoltativo)

Forza! può stimare le calorie di un pasto da una foto con l'intelligenza artificiale Gemini di Google.
Il piano gratuito basta per una famiglia.

1. Apri [Google AI Studio → API keys](https://aistudio.google.com/apikey) ed entra con un account Google.
2. Clicca **Create API key**, copia la chiave e incollala in Forza! Coach.

Puoi saltare questo passo e aggiungere la chiave più tardi da **Setup**. Senza chiave si possono comunque
registrare i pasti a mano o con il codice a barre.

**Più chiavi, e cosa succede quando una è occupata.** I piani gratuiti hanno limiti giornalieri. In
**Setup → Food photo AI: keys** puoi aggiungere chiavi di altri servizi (OpenRouter ha molti modelli gratuiti,
Groq e Mistral hanno piani gratuiti, OpenAI è a pagamento); ogni riga ha un link **Get a key ↗** e mostra se
la chiave c'è. Poi, in **Food photo AI: model use order**, metti i modelli in ordine, dalla prima scelta
all'ultima: se uno è occupato, ha finito la quota o è lento (30 secondi), la foto passa al successivo. I
modelli di un servizio senza chiave vengono saltati. Clicca **Save order**, scegli una foto di prova e clicca
**Test the whole order**: Coach mostra quale modello ha risposto, in quanto tempo e quali sono stati saltati e
perché. Ogni riga ha anche il suo **Test**.

### Passo 4: installazione

Clicca **Install Forza!**. In circa un minuto Coach prepara il database, le funzioni del server e le
impostazioni di accesso. Quando compare **Forza! is ready**, la configurazione è finita.

## 3. Aggiungi una persona e collega il suo telefono

1. In **People → Add a person** scrivi il nome, scegli la lingua e clicca **Create account**.
   L'email non serve.
2. Coach apre **Sign in a phone**. Clicca **Make a sign-in code**: compare un codice QR.
3. Dai il telefono alla persona e chiedile di aprire la **fotocamera** e inquadrare il codice sullo schermo,
   poi di toccare il link che compare. (Oppure stampa un **biglietto di benvenuto** con codice e istruzioni.)
   - **Android**: Forza! si apre in Chrome. Tocca **Inizia**, poi aggiungi l'app alla schermata Home:
     menu ⋮ → **Installa app** (o *Aggiungi a schermata Home*).
   - **iPhone**: Forza! si apre in Safari. Prima di toccare Inizia, tocca Condividi →
     **Aggiungi alla schermata Home**. Apri Forza! dalla nuova icona, tocca **Inquadra il mio codice**,
     inquadra di nuovo lo stesso codice QR e tocca **Inizia**. (Su iPhone l'app nella schermata Home ha un
     accesso separato da Safari.)
4. La persona risponde a poche domande semplici (oppure compila prima il suo **Profile** in Coach: andrà
   direttamente alla schermata principale).

<p><img src="screenshots/coach-signin.jpg" width="480" alt="Un codice di accesso in Forza! Coach"> <img src="screenshots/welcome.jpg" width="200" alt="La schermata di benvenuto sul telefono"></p>

Ogni codice funziona **una sola volta**, per **24 ore**. Creane uno nuovo quando serve (telefono nuovo,
reset). L'accesso resta attivo: nessuna password da ricordare.

**Vedere la sua app come la vede la persona.** In Coach, **People → (la persona) → Their app** mostra Forza! con
l'accesso di quella persona, in un riquadro grande come un telefono (oppure **Open in a new tab**): le stesse
schermate, e funziona, quindi quello che registri o cambi lì è nella sua app, anche sul suo telefono. L'app di ogni
persona ha un indirizzo suo su questo computer, così il tuo Forza! e quello di tutti gli altri restano collegati come
sono. La prima volta tocca **Inizia** nell'app: conta come un accesso di quella persona, e un codice di accesso creato
per lei e non ancora usato smette di funzionare (creane uno nuovo se le serve ancora). Poi l'accesso resta; se un
giorno chiede un codice, clicca **Asks for a code? Sign in again**.

**Registrare per un'altra persona.** Tutti in famiglia possono registrare un pasto per gli altri nell'app: chi cucina,
o chi è a tavola con una persona che non registra i pasti. Quando si aggiunge un pasto (foto, voce o a mano), l'app
chiede **Di chi è questo pasto?**: un pasto per un'altra persona va nel suo diario alimentare, segnato "Registrato
da …", e la sua app calcola il punteggio sul suo obiettivo. Subito dopo il salvataggio, **Annulla** lo toglie. Nella
pagina della famiglia, **+ Pasto** sotto una persona ne registra uno per lei nel giorno mostrato, e un pasto aperto lì
ha **Cambia i cibi** per chi lo ha registrato. Anche la persona può modificarlo o eliminarlo, come ogni suo pasto.
Serve il server aggiornato (Setup → Update the server); fino ad allora può farlo solo il coach di famiglia.

**Copiare e incollare un pasto.** Anche questo per tutti: si apre un pasto nella pagina della famiglia, e **Copia questo
pasto** lo tiene intero (tutte le sue parti) sul telefono. **Incolla** sotto una persona (nel giorno mostrato, anche un
altro giorno) lo mette nel suo diario, come lo stesso pasto o un altro e in una porzione (50–150%); poi **Cambia le
quantità** imposta quello che ha mangiato davvero, e **Annulla** lo toglie. Un pasto incollato è un normale pasto
registrato a mano, segnato "Registrato da …" se è di un'altra persona: nessuna sincronizzazione lo sostituisce o lo
cancella, e un pasto sincronizzato da un'altra app non si incolla mai di nuovo nel diario della sua stessa persona.

**Coach di famiglia.** Una persona può fare di più: si sceglie in **People → Family coach** (oppure **Nobody**). Nella
pagina della famiglia può aprire il pasto di chiunque e usare **Cambia i cibi**, non solo in quelli che ha registrato;
poi l'app di quella persona ricalcola il punteggio. I
pasti che arrivano da un'altra app (Build With Science) si modificano lì.

**Cosa può usare ogni persona.** In fondo alla pagina **Cibo** del coach di famiglia, tocca una persona per vedere i
suoi interruttori: **Tutta l'app**, **Allenamenti**, **Cibo**, **Peso**, **Passi e app per la salute**, **Progressi**,
**Lezioni e consigli**, **Punti e sfida di famiglia** e **Pagina della famiglia**. Una sezione disattivata sparisce
dall'app di quella persona: la scheda in basso, i riquadri in Home e le impostazioni; un vecchio link dice che l'ha
disattivata il coach. Così qualcuno può tenere gli allenamenti senza il cibo. Non si cancella nulla, si può riattivare
tutto, e il coach di famiglia ha sempre tutto attivo. Serve il server aggiornato.

**Spiega il motivo, con parole tue.** Quando disattivi qualcosa per una persona, l'app ti chiede un messaggio per lei
(fino a 500 caratteri; **Nessun messaggio** per saltarlo). Lo vede solo quella persona: in Home finché non tocca **Ho
capito**, poi nelle Impostazioni e dove qualcosa è disattivato, anche sotto «Il coach è in vacanza». Il messaggio è uno
per persona: lo cambi o lo togli dallo stesso riquadro. Si cancella quando torna tutto attivo.

**Gli interruttori sotto Cibo (e Progressi).** Per scelte più precise, con **Cibo** ancora attivo: **Registrare il
proprio cibo** (disattivato: si vedono il cibo e gli obiettivi, ma non si possono aggiungere, modificare o eliminare
pasti), **Stime AI dalle foto del cibo** (sotto), **Ricette, menù e lista della spesa**, **Registrare per gli altri**
e **Gli altri registrano per (nome)**. Un pasto da una persona a un'altra richiede che entrambe le parti siano attive,
e uno già messo nel diario di un'altra persona si può ancora togliere. Con **Cibo** o **Registrare il proprio cibo**
disattivato, i pasti dalle altre app (Connessione Salute, Apple Salute, Build With Science) non arrivano più; passi,
pesate e allenamenti continuano ad arrivare in ogni caso. **Foto dei progressi** è sotto **Progressi**.

**Tutto disattivato: "Il coach è in vacanza".** Con **Tutta l'app** disattivato, l'app di quella persona mostra
solo questo messaggio e il peso: la pesata del mattino e il suo andamento. Un'app già aperta si chiude quando torna
sullo schermo, e si riapre da sola quando riattivi l'interruttore. Non si cancella nulla, gli altri interruttori
restano com'erano, e passi, pesate e allenamenti dal telefono e dalle altre app continuano ad arrivare (i pasti no).

**Niente AI dalle foto del cibo.** Con **Stime AI dalle foto del cibo** disattivato, per quella persona **Fotografa il
piatto** diventa **Spunta i cibi**, e spariscono i pulsanti per fotografare gli ingredienti di una ricetta e i cibi in
casa. Codici a barre, etichette nutrizionali, menù, dettatura e inserimento a mano funzionano comunque. Vale per chi
scatta la foto, anche quando registra per un'altra persona.

**Una giornata non registrata per intero.** Nella pagina **Cibo**, sotto i totali del giorno, **Non registrata per
intero: lasciala fuori** segna quella giornata (anche oggi): non conta nell'energia usata (TDEE), nell'obiettivo di
calorie e nelle medie. Dallo stesso punto si toglie il segno. Gli obiettivi in uso si adeguano al prossimo check-in
settimanale.

**Tutti vedono la famiglia.** La pagina (e **La tua famiglia oggi** in Home) è aperta a tutti in famiglia:
calorie, macronutrienti e pasti di ognuno, giorno per giorno, e con **Settimana** la settimana di tutti a
barre (una barra al giorno, verde nell'obiettivo, rossa sopra; poi proteine, carboidrati e grassi in media rispetto
agli obiettivi). Modificare i pasti che gli altri hanno registrato per sé resta al coach di famiglia.
Con **Peso** tutti vedono come si muove il peso di ognuno in 12 settimane: la forma della linea e poche parole (in
discesa come previsto, stabile, in salita…), mai un peso. Ognuno ha anche la sua
settimana a barre nella pagina Cibo. Dopo più di due giorni di fila sopra l'obiettivo (oltre il 5%), il suo
telefono, e solo il suo, mostra una provocazione bonaria e tre giorni più leggeri per rimettersi in pari: le calorie
in più, divise su tre giorni, mai più del 20% in meno al giorno e mai sotto il minimo sicuro.

**Le proteine come cibo vero.** Per passare dal registrare al mangiare diversamente, la Home e la pagina Cibo di
ognuno possono mostrare: cosa mangiare adesso per arrivare alle proteine di oggi (un vasetto di yogurt, una
scatoletta di tonno, un tocco per registrarlo); un **Potenzia il solito** per un pasto registrato uguale 3 o più
volte in una settimana con poche proteine (aggiungi uno yogurt a quella colazione e guarda la differenza); un
**esperimento di 7 giorni** (un piccolo passo "se…, allora…", controllato ogni sera, con i propri numeri prima e
dopo alla fine). Dopo 3 giorni di fila con le proteine giuste compare un badge accanto alla persona in famiglia, e
la tua Home ti suggerisce di dirglielo: un complimento da te vale più di qualsiasi app. Ognuno può spegnere questi
promemoria nelle Impostazioni.

## 4. Passi, peso e bilance smart

Forza! può leggere **passi**, **peso** e **pasti** dal telefono, così non bisogna mai scriverli.
Sul suo telefono, in Forza!: **Impostazioni → Collega Salute e bilancia**, poi:

- **Android**: tocca **Crea chiave**, poi **Scarica** la piccola app *Forza! Health* e
  installala (consenti l'installazione da Chrome quando richiesto). Tornati in Forza!, tocca
  **Collega l’app di supporto** e consenti *Passi*, *Peso*, *Allenamento* e *Alimentazione*. Si sincronizza da
  sola ogni ora: le pesate della bilancia, i passi, le camminate e i pasti registrati in app come Build With
  Science. Niente da premere, nessun computer necessario.
- **iPhone**: segui il link al comando rapido **Forza Sync** ([guida](apple-shortcut.md)) e impostalo
  perché parta ogni giorno.
- **Eufy (o qualsiasi bilancia smart)**: nell'app EufyLife attiva **Connessione Salute** (Android) o
  **Apple Salute** (iPhone) per il peso. Forza! prende le pesate da lì. Su Android il Bluetooth deve essere
  acceso ed EufyLife deve poter usare i *Dispositivi nelle vicinanze*, altrimenti la bilancia non arriva al
  telefono.
- **Pesate passate**: in EufyLife, **Io → Impostazioni → Esporta dati** dà un file CSV con tutta la famiglia.
  In Coach apri una persona → **Import** → **Weigh-ins from a file**, scegli il file e indica chi è ogni membro
  (le persone con lo stesso nome sono già scelte). Le pesate già in Forza! vengono saltate, quindi importando di
  nuovo arrivano solo quelle nuove. Va bene qualsiasi CSV con una colonna per la data e una per il peso; si può
  anche importare dall'app: Forza! → **Peso → Importa CSV**.

Quando le pesate arrivano dalla bilancia, il pulsante **Registra peso** sparisce dalla Home (una cosa in
meno da fare). Per pesarsi a mano, l'app ricorda la regola che rende i pesi confrontabili: appena svegli,
dopo il bagno, prima di bere o mangiare.

## 5. Arriva da Build With Science?

Se usava l'app **Build With Science** su un telefono **Android**, Coach può portare lo storico in Forza!:
ogni allenamento con tutte le serie e lo sforzo, la scheda settimanale (giorni e superset), l'obiettivo e
i passi giornalieri. Le pesate e i pasti registrati in Build With Science arrivano da soli tramite Connessione
Salute (punto 4): Build With Science vi scrive ogni voce del diario alimentare.

1. Sul suo telefono attiva il **debug USB** (una volta):
   Impostazioni → Info telefono → tocca **Numero build** sette volte; poi Impostazioni → Sistema →
   **Opzioni sviluppatore** → **Debug USB** attivo.
2. Collega il telefono al computer con un cavo USB e tocca **Consenti** sul telefono.
3. In Coach apri la persona → **Import** → **Check the phone**. La prima volta clicca
   **Download Android tools** (15 MB, da Google).
4. Sblocca il telefono, imposta lo spegnimento dello schermo a 30 minuti e clicca **Start the import**.
   Non toccare il telefono mentre lavora: Coach apre Build With Science e ne legge le schermate come farebbe
   una persona. Servono circa 30 secondi per allenamento (un'ora per un anno di allenamenti); puoi fermarlo
   quando vuoi: la volta dopo riprende da dove si era fermato.
5. In seguito, **Only workouts not imported yet** importa solo quelli nuovi.

**Senza computer: dal suo telefono.** Dopo la prima importazione, i nuovi allenamenti può leggerli anche il
telefono stesso, con l'app di supporto *Forza! Health* (punto 4):

1. Apri Forza! Health → **Allenamenti di Build With Science** → **Attiva in Accessibilità** e attiva
   *Forza! Health: allenamenti di Build With Science*. Se l'interruttore è grigio (Android 13 e successivi, per
   le app non installate dal Play Store): **Info app** → menu ⋮ → **Consenti impostazioni con restrizioni**,
   poi riprova.
2. Da quel momento, in Forza! → **Impostazioni → Collega Salute e bilancia → Sincronizza gli allenamenti da
   questo telefono** (oppure **Sincronizza gli allenamenti** nell'app di supporto). Build With Science si apre e
   scorre da sola per 1–3 minuti: lascia il telefono sbloccato senza toccarlo. Una sottile barra arancione in
   alto dice cosa sta succedendo; toccala per fermare.
3. Facoltativo: **Promemoria giornaliero** nell'app di supporto, all'ora che preferisce (per esempio dopo
   l'allenamento di solito): una notifica, e con un tocco parte la sincronizzazione.

È lo stesso lettore di Coach, con le stesse regole (sola lettura, non tocca mai Start, Edit o Delete) e lo
stesso risultato. Dal telefono legge anche il **diario alimentare** (i pasti con calorie, proteine, carboidrati
e grassi, e i cibi che contengono) per i giorni che Connessione Salute non ha portato, e gli obiettivi
giornalieri di calorie e macro di Build With Science, che Forza! può seguire (sezione 6). Serve Android 11 o
successivo.

**Sincronizzazione automatica degli allenamenti.** Nella stessa scheda, sotto **Automatic sync**, clicca
**Turn on**: da quel momento, ogni volta che quel telefono è collegato a questo computer ed è rimasto sbloccato e
inutilizzato per 3 minuti, Coach importa da solo i nuovi allenamenti (ogni 1–24 ore, come preferisci), mostra un
avviso sul telefono mentre lavora e poi torna alla schermata Home. Se si tocca il telefono si ferma e riprova
più tardi.

**Sync now.** Nella stessa scheda, **Sync now** avvia un'importazione entro un minuto, senza aspettare
l'intervallo né che il telefono resti inutilizzato (deve comunque essere collegato e sbloccato). Si può
chiedere anche dal telefono: Forza! → **Impostazioni → Collega Salute e bilancia → Sincronizza gli
allenamenti di Build With Science**. La stessa pagina ha un pulsante **Sincronizza ora** per passi, peso e
pasti, che non ha bisogno del tuo computer.

- Il telefono può restare in un'altra stanza: usa il **debug wireless** invece del cavo (Opzioni sviluppatore →
  **Debug wireless**, abbinalo una volta a questo computer; devono essere sulla stessa rete Wi-Fi).
- Coach deve essere in funzione. In **Setup → Run in the background** spunta **Start Forza! Coach when I log
  in**: così funziona senza finestra.
- Con "keep the plan in sync" la scheda viene da Build With Science: le modifiche fatte lì sostituiscono la
  scheda in Forza! una volta al giorno. Togli la spunta se preferisci modificare la scheda in Coach.

<p><img src="screenshots/coach-import.jpg" width="560" alt="Importazione da Build With Science in Forza! Coach"></p>

Coach può anche salvare il risultato come file (**Download the file**), che la persona può importare da
sola in Forza!: **Impostazioni → Collega Salute e bilancia → Importa un file di storico**.

*Non viene importato:* altezza ed età (Build With Science non le mostra) e le foto dei progressi. Il diario
alimentare arriva tramite Connessione Salute (punto 4), oppure viene letto dal suo telefono (sotto).

**Su iPhone.** Su iPhone nessuna app può leggere le schermate di un'altra, quindi le serie di ogni allenamento,
la scheda e gli obiettivi di Build With Science non si possono portare. Tutto quello che Build With Science+
condivide con Apple Salute arriva invece da solo, tramite il comando rapido **Forza Sync**. Si prepara una volta,
poi la persona usa soltanto BWS+:

1. Aggiungi la persona come al solito (sezione 3) e collega il suo iPhone con il codice QR.
2. Sul suo iPhone, in **BWS+**: attiva **Profile Settings → Integrations → Share Nutrition to Apple Health**. Perché
   gli allenamenti arrivino ad Apple Salute, vanno registrati con BWS+ sull'**Apple Watch** (controlla una volta in
   **Salute → Sfoglia → Attività → Allenamenti** che compaiano lì).
3. Prepara il comando rapido **Forza Sync** con le parti facoltative degli **allenamenti** e dei **pasti**
   ([guida](apple-shortcut.md#build-the-shortcut)). Eseguilo una volta e controlla la notifica:
   *Forza! ✓ … 2 allenamenti, 5 pasti*.
4. Aggiungi le sue due automazioni ([guida](apple-shortcut.md#make-it-automatic)): **quando BWS+ viene chiusa** e
   **ogni giorno**, entrambe con *Esegui immediatamente*. Da quel momento ogni allenamento e pasto arriva poco dopo
   essere usciti da BWS+.
5. In Coach → la persona → **Profile → Calorie target from → A number set by hand**: scrivi le calorie e le
   proteine giornaliere che mostra BWS+, così gli avvisi confrontano con il suo vero obiettivo. Cambiale quando
   BWS+ le cambia a un check-in.

Cosa arriva: pesate e passi (anche BWS+ li legge da Apple Salute); ogni allenamento di forza come allenamento di
Forza! con data e durata, chiamato *Build With Science*, contato nella settimana e nell'energia che il corpo usa
(senza esercizi e serie); camminate e corse come attività; i pasti come *BWS+ · 08:30* con calorie e macro, senza
i nomi dei cibi (Apple Salute non li passa).

Per gli allenamenti passati con tutte le serie, l'assistenza di Build With Science invia un'esportazione completa
su richiesta (chat nell'app), oppure Coach li legge da un telefono Android collegato allo stesso account BWS+
(passi sopra).

## 6. Fare da coach

Apri Forza! Coach quando vuoi:

- **Overview**: andamento del peso, forza guadagnata per esercizio, allenamenti, passi, lezioni lette,
  check-in delle calorie e gli **obiettivi del giorno** (calorie, proteine, carboidrati, grassi, grassi saturi,
  fibre, sale): il centro che vede sul telefono, l'intervallo attorno e quello che ha mangiato oggi (in rosso oltre
  il limite di grassi saturi o di sale). Scegli un altro giorno con la data, **Day before** e **Day after**, o torna a
  oggi con **Today**. L'energia che il corpo usa è calcolata ogni giorno; gli obiettivi si spostano una volta a
  settimana, al **check-in settimanale** sul suo telefono (Home e Cibo), e restano fermi fino al successivo: la
  scheda degli obiettivi dice da quale check-in vengono e cosa darebbero i numeri di oggi. Sotto, **Meal by meal**: lo stesso anello del telefono (l'anello intero è l'obiettivo del
  giorno, ogni colore un pasto, il grigio quello che manca) per calorie, proteine, carboidrati o grassi, e una tabella
  con i valori di ogni pasto e la loro quota dell'obiettivo.
- **Workout plan**: cambia esercizi, serie, ripetizioni, recupero, giorni della settimana, superset. Il
  telefono riceve la nuova scheda alla prossima apertura dell'app. Ogni salvataggio conserva la versione
  precedente (**Versions** → **Restore**).
  Per dare a qualcuno un allenamento che funziona per un'altra persona, scegli la persona accanto
  all'allenamento e clicca **Copy to**; oppure porta una scheda intera con **copy the whole plan from**. Un
  allenamento con lo stesso nome viene sostituito, e i carichi di partenza non vengono copiati: l'app li calcola
  dalle serie della nuova persona.
- **Food**: i suoi pasti. **Change** corregge una porzione (cambiando i grammi cambiano anche calorie e
  nutrienti, oppure **× 0.5** … **× 2** per tutto il pasto), toglie o aggiunge alimenti; **Delete** elimina un
  pasto; **Add a meal** ne registra uno al suo posto: dalla tabella degli alimenti, dagli alimenti della famiglia,
  da un pasto già registrato in famiglia (come "Caffè con zucchero", con tutti i suoi alimenti) o scritto a mano.
  Per dare gli stessi pasti a chi li ha mangiati, spuntali e scegli la persona accanto a **Copy to** (anche i
  pasti da Build With Science o Connessione Salute: la copia è sua, e la può cambiare).
  **Copy foods** copia gli alimenti di un pasto (in **Change** se ne possono spuntare alcuni per copiare solo
  quelli, poi **Copy**): incollali come nuovo pasto con **Paste as a new meal**, o in qualsiasi pasto con
  **Change** → **Paste**, della stessa persona o di un'altra.
  **Meal** lo
  sposta in un altro momento della giornata, e **Salt** è facoltativo (vuoto vuol dire non noto). L'app
  ricalcola il punteggio del pasto cambiato. I pasti registrati in un'altra app (tramite Connessione Salute, o
  Build With Science) si cambiano in quell'app.
- **Workouts**: quello che ha registrato. **Log a workout** aggiunge un allenamento fatto senza telefono (si
  sceglie dalla sua scheda: le serie dell'ultima volta sono già compilate), **Change** corregge qualsiasi
  allenamento (giorno, ora, serie, fatica, note), **Delete** lo elimina. In **Workout plan**, **This week** mostra
  la sua settimana come sul telefono: **Move to…** sposta un allenamento previsto a un altro giorno solo questa
  volta (quello del mercoledì al giovedì), e uno saltato si può registrare dopo. Si può fare tutto questo anche
  dall'app.
- **Check-ins**: quello che ha registrato.
- **Overview → Progress**: peso, forza per esercizio, allenamenti e volume a settimana, passi, calorie e proteine
  da 1 mese a 1 anno, o tra due giorni qualsiasi (**From** … **to**); punta il grafico per leggere un giorno o una
  settimana. Nell'app: **Progressi → Cruscotto dei progressi**. Le giornate che ha detto di non aver registrato
  per intero restano fuori dai grafici del cibo.
- **Overview → Daily targets over time**: le calorie che deve mangiare (linea) e l'energia che il corpo consuma
  (punti), settimana per settimana; le settimane prima che l'app le conservasse sono ricalcolate dai suoi dati.
  Nell'app: Cibo → I tuoi obiettivi nel tempo, e il Cruscotto dei progressi.
- **Profile → Pace towards the goal**: quanto in fretta perdere grasso (lento, normale o veloce: lo 0,25%, 0,5%
  o 0,75% del peso a settimana, mai più di un quarto di quello che il corpo consuma) o mettere muscolo (150, 250 o
  400 kcal al giorno sopra). **Recompose** (perdere grasso e mettere muscolo insieme) va dal mantenimento (lento)
  a poche calorie in meno: lo 0,125% (normale) o lo 0,25% (veloce) del peso a settimana, circa 100 o 200 kcal al
  giorno a 75 kg, con 2,0 g di proteine per kg; serve allenarsi con i pesi 2–4 volte a settimana. Un nuovo
  obiettivo, ritmo o peso obiettivo fa ripartire gli obiettivi dall'energia e dal peso di oggi, e toglie le
  correzioni dei controlli settimanali fatte per quello vecchio. Cambiando l'obiettivo o il ritmo gli obiettivi cambiano subito: il messaggio di
  salvataggio dice da quanto a quanto.
- **Profile → Target weight** imposta il piano: il ritmo dell'obiettivo vale dall'andamento del peso finché è a
  0,3 kg dal peso obiettivo, poi le calorie passano al mantenimento (le proteine restano). Il riquadro Target
  dell'Overview e il dettaglio degli obiettivi mostrano la strada: kg a settimana, settimane e data, ricalcolati a
  ogni pesata. Esempio: da 65 a 63 kg in ricomposizione a ritmo normale sono −0,08 kg a settimana, circa 25
  settimane, 90 kcal al giorno sotto quello che il corpo consuma (a ritmo lento: mantenimento, e nessuna data). **Fine-tune the targets**: proteine in g per kg, la quota di grassi delle
  calorie e quanto è ampio l'intervallo delle calorie (vuoto = il valore di Forza!). **Overview → Daily targets**
  mostra ogni obiettivo come intervallo con il suo centro, la quantità a cui mirare, e **How these targets are
  worked out** spiega ogni passaggio con i suoi numeri.
  **Calorie adjustment** aggiunge o toglie una quantità fissa ogni giorno, e **Calorie target from** può seguire
  invece l'obiettivo giornaliero di Build With Science (letto dal telefono insieme al diario alimentare), oppure
  **A number set by hand**: scrivi le **Daily calories** e proteine, carboidrati e grassi le seguono. **Salt and
  sodium** mostra il sale nel diario alimentare (limite 5 g al giorno). Si può cambiare anche dall'app: **Cibo →
  Modifica** e **Impostazioni**.
- **Alerts** (per ogni persona): cosa le ha detto l'app nelle ultime 8 settimane, dal più recente: giorni sopra
  l'obiettivo e i tre giorni più leggeri (e quali ha rispettato), giorni con poche proteine o poche calorie,
  giorni di fila con le proteine giuste, lo stesso pasto ripetuto, i cibi processati e gli esperimenti di 7 giorni.
  È ricostruito da quello che ha registrato, con le stesse regole dell'app, com'era ogni scheda al mattino: può
  aver chiuso una scheda senza leggerla.
  Sul telefono, come coach di famiglia: **Famiglia → Avvisi** sotto il nome di ognuno mostra lo stesso.
- **People → Daily targets → Recalibrate to maintenance**: calorie e macronutrienti di tutti ricalcolati per
  mantenere il peso, dal cibo che registrano rispetto al peso delle ultime 10 settimane (la formula dal livello
  di attività fa da stima finché il diario non ha 3 settimane di giornate complete). Per ognuno vedi gli obiettivi di ora e quelli di mantenimento, e
  il perché: quanto ha mangiato nei giorni completi, come si è mosso il peso, la formula e cosa viene tolto
  (l'obiettivo, i check-in settimanali, la tua correzione, un numero impostato a mano). Spunta chi cambiare e
  salva. Chi segue gli obiettivi di Build With Science resta com'è.
- **Lessons & tips** (in alto): cambia testo, schede, riferimenti e quiz di qualsiasi lezione, nascondi o
  riordina le lezioni, scrivine di nuove e cambia i consigli del giorno. **Ideas from a topic**: scrivi un
  argomento ("abitudini del sonno") e l'AI del cibo prepara una lezione con il suo quiz e tre consigli del
  giorno, in inglese e italiano; controllali, poi **Use this lesson** (si apre nell'editor) o **Add** per un
  consiglio. Ogni lezione e consiglio ha un'anteprima disegnata dall'app stessa, come sul telefono, che segue
  quello che scrivi. Le domande dei quiz tornano anche in
  **Guadagna punti famiglia**, il quiz del giorno che fa guadagnare punti anche dopo aver letto tutte le lezioni
  (2 domande al giorno dalle lezioni lette, 5 punti per ogni risposta giusta; l'Overview mostra come va). Tutti vedono la modifica alla prossima apertura di
  Impara; **Back to the original** riporta una lezione alla versione originale, che continua a ricevere gli
  aggiornamenti dell'app.
- **Exercises & videos → Add from the exercise library**: descrivi il movimento con parole tue, in qualsiasi lingua
  ("alzo un ginocchio e lo tocco con il gomito opposto"); compaiono gli esercizi più vicini di un archivio gratuito
  (oltre 870, con foto) con il motivo. Guarda le foto, poi **Add for the family**: riceve passi brevi in inglese e
  italiano e le sue foto, e tutti possono sceglierlo negli allenamenti. Dall'app si può fare lo stesso per sé
  (aggiungendo un esercizio → crealo tu).
- **Exercises & videos**: ogni esercizio come lo mostra l'app. **Edit** per aggiungere foto, una GIF o un breve
  video (dal computer o da un indirizzo web), metterli in ordine, aggiungere un link video o un tuo consiglio;
  **Back to the built-in photos** torna alle foto originali. **+ New exercise** ne aggiunge uno per tutti;
  **Delete** lo elimina, oppure lo ritira se è già in una scheda o in allenamenti passati (nessuno può più
  sceglierlo, lo storico lo conserva).
- **Profile → Training section**: scegli **Hidden** per chi non registrerà mai gli allenamenti nell'app (per
  esempio vuole solo mangiare meglio). La scheda Allenati e le voci sugli allenamenti in Home spariscono; si
  può riattivarla in Impostazioni.
- **Profile → What (nome) can use**: gli stessi interruttori della tua app (Cibo → Cosa può usare ogni persona).
  Togli la spunta a una sezione, o a una parte della registrazione del cibo, per disattivarla per quella persona: vale
  subito. Dopo la prima, Coach ti chiede un messaggio che spieghi il motivo; lo cambi o lo togli lì. Per il coach di
  famiglia è sempre tutto attivo.
- **Profile → Home page**: spunta le parti da mostrare e porta in alto quello che conta di più per la persona
  (per esempio i pulsanti del cibo per primi e l'allenamento in fondo), poi **Save Home page**. Di base si vedono
  solo la pesata del mattino, un pasto che sembra sbagliato, registra il cibo, prossimo allenamento, peso, cibo di
  oggi e (per te) la tua famiglia. Si può fare anche dall'app: Impostazioni → Sistema la Home.
- **Profile → Energy and weight in detail (in the app)**: attiva nella sua app una pagina con l'energia che usa il
  corpo e l'andamento del peso settimana per settimana, e cosa dicono insieme. Tu vedi sempre lo stesso nella sua
  panoramica: **Energy and weight, week by week** (16 settimane all'inizio: mangiato, usato, obiettivo, andamento del peso e
  le considerazioni). Punta (o tocca) una settimana su uno dei grafici per leggerne tutti i numeri; tocca una serie
  nella legenda per nasconderla o mostrarla, e scegli il periodo: 4, 8 o 16 settimane, 6 mesi o 1 anno, oppure
  scrivi una data From e To (fino a un anno fa; ogni settimana conta dal lunedì). Un periodo predefinito
  cancella le date scritte.
- **Compare with Build With Science+** (panoramica di ognuno): Build With Science+ non pubblica come calcola
  l'energia usata, quindi Coach la misura dallo stesso diario e dalle stesse pesate in 32 modi comuni (da 2 a 12
  settimane; solo giornate complete o ogni giorno registrato; una retta attraverso le pesate o l'andamento
  smussato). Scrivi il numero che Build With Science+ mostra oggi: i modi più vicini vengono prima, e quelli entro
  50 kcal sono evidenziati. Non si salva né si cambia nulla.
- **Come si calcola l'energia usata (TDEE)**, in una regola: **energia a riposo × fattore di attività**. L'energia
  a riposo viene da peso, altezza, età e sesso (Mifflin-St Jeor). Il fattore di attività dice quante volte tanto
  consuma una giornata con tutto ciò che si fa; gli adulti con una vita ordinaria stanno tra 1,4 e 2,4
  (FAO/OMS/UNU). Il fattore di ognuno si misura da 10 settimane di diario e pesate (l'andamento smussato del peso; una retta attraverso le pesate finché ci sono meno di 10 settimane, da 3 in su) e si usa quando è in quel
  intervallo. Sotto 1,4 manca del cibo nel diario (un adulto non può vivere così per settimane), quindi si usa il
  fattore del livello di attività del profilo: per lo più seduti 1,4, poco attivi 1,55, moderatamente attivi
  1,7, attivi 1,85, molto attivi 2,1. Se l'energia di qualcuno sembra troppo bassa, controlla quel livello nel
  profilo e chiedi di registrare giornate intere (anche bevande, olio e spuntini) o di segnalare quelle che non lo
  sono.

**Cosa ha bisogno del tuo computer?** Niente di quello che si usa ogni giorno. L'app, i dati, le foto del
cibo, passi, peso, pasti e, con l'app di supporto, gli allenamenti di Build With Science funzionano senza, quindi
il tuo computer può restare spento. Coach serve per configurare, seguire i progressi e modificare le schede.
Docker non serve.

## 7. Aggiornare Forza!

Quando esce una nuova versione, scarica di nuovo lo ZIP (punto 1), sostituisci la vecchia cartella, avvia
Coach e clicca **Setup → Update the server**. Non si perde nulla: i dati sono nel tuo progetto Supabase.
Se una versione precedente di Coach è ancora attiva (per esempio avviata all'accesso), avviare quella nuova la chiude e ne
prende il posto. **Setup** mostra la cartella da cui Coach è in esecuzione.

**Senza il computer (GitHub).** Se tieni Forza! in un tuo repository GitHub, può aggiornare il server da solo. Una
volta sola: crea un token di accesso su [supabase.com/dashboard/account/tokens](https://supabase.com/dashboard/account/tokens)
e salvalo nel repository in **Settings → Secrets and variables → Actions → New repository secret**, con il nome
`SUPABASE_ACCESS_TOKEN`. Il progetto si legge dalla variabile `VITE_SUPABASE_URL` che l'app usa già (oppure imposta
la variabile `SUPABASE_PROJECT_REF`). Da lì in poi, ogni modifica al server unita in `main` lo aggiorna, e
**Actions → Update the server → Run workflow** (anche dall'app GitHub sul telefono) lo aggiorna quando vuoi. Da
qualsiasi computer con Node.js: `SUPABASE_ACCESS_TOKEN=… node coach/update-server.mjs <project-ref>`.

## Problemi frequenti

| Problema | Cosa fare |
|---|---|
| Coach dice che manca Node.js | Installa la versione LTS da [nodejs.org](https://nodejs.org/it/download) e riavvia Coach. |
| "Questo codice è scaduto o è già stato usato" | Crea un nuovo codice in Coach (valgono 24 ore e funzionano una volta). |
| La fotocamera non apre il codice | In Forza! sul telefono tocca **Inquadra il mio codice**; oppure manda il link (Coach → *Link*) in un messaggio privato. |
| Le foto del cibo dicono "non configurato" | Aggiungi la chiave Gemini in Coach → **Setup** → *Food photo AI* e provala con **Test**. |
| Le foto del cibo dicono spesso "La stima non ha funzionato" | Probabilmente tutti i modelli dell'ordine erano occupati o senza quota (prova **Test the whole order** per vedere perché). Aggiungi un secondo servizio (OpenRouter è gratuito) in **Setup → Food photo AI: keys** e metti un suo modello nell'ordine. |
| L'importazione da Build With Science si ferma | Tieni il telefono sbloccato con Build With Science in primo piano e riavvia: riprende da dove si era fermata. |
| "Cannot read the phone screen (the phone said: no answer…)" | Su alcuni telefoni (per esempio un Motorola Razr) il lettore dello schermo di Android non finisce mai. Installa l'app di supporto *Forza! Health* su quel telefono e attiva i suoi **Allenamenti di Build With Science** in Accessibilità (vedi *Senza computer* sopra): Coach legge allora lo schermo attraverso di essa. |
| "Cannot find the "Progress" tab" o un altro *Cannot find…* | Build With Science ha cambiato le sue schermate. Aprila sulla schermata principale e riprova; se si ferma di nuovo, invia il messaggio così com'è: elenca cosa c'è ora sullo schermo (i nomi delle schede, i pulsanti), ed è ciò che serve per adattare la lettura. |
| Passi o peso non arrivano dal telefono | Apri la persona in Coach → **Overview → Last health sync**: per passi, peso e pasti mostra se l'app di supporto può leggerli, quanti ne ha trovati e quale app li ha scritti, con cosa fare (bilancia Eufy: EufyLife → Io → Connessione Salute → Peso, sul suo account EufyLife, poi una nuova pesata). Su iPhone esegui il comando rapido *Forza Sync*: la notifica dice cosa è arrivato o cosa sistemare ([guida](apple-shortcut.md#if-nothing-arrives)). |
| "No phone found" | Controlla il cavo (alcuni servono solo a caricare), il debug USB, e tocca **Consenti** sul telefono. |

## Privacy e sicurezza

- Ognuno vede **solo i propri dati** (lo garantisce il database).
- Solo tu puoi creare account: la registrazione pubblica è chiusa.
- Le chiavi di Coach restano sul tuo computer, nel suo archivio password (Portachiavi su Mac, Gestione
  credenziali su Windows, il portachiavi di sistema su Linux). Coach risponde solo a questo computer.
- Forza! offre informazioni generali e **non sostituisce il parere medico**. Chi inizia ad allenarsi,
  soprattutto se anziano o con problemi di salute, deve prima parlarne con il proprio medico.

Dettagli tecnici: [configurazione avanzata](advanced-setup.md) · [come è progettata Forza!](design.md).
