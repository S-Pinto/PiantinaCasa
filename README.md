# PiantinaCasa

Piantina 3D dell’appartamento di Via Verona: vista in prospettiva, pianta dall’alto, passeggiata in prima persona, editor di muri, aperture, pavimenti e arredi, versioni di arredo da confrontare affiancate, impianti elettrico, idraulico e domotico con elenco quantità. Luce del giorno, del tramonto e della notte con il sole nella posizione vera, misure delle stanze, metro, tetto e quartiere da mostrare o nascondere.

## Le quattro aree

- **Casa**: si guarda. Vista in 3D, pianta o passeggiata; l'elenco delle stanze, e per ognuna una scheda con gli arredi di ogni versione. Accanto alla vista: **Luce** (ora, stagione, atmosfera della sera, mappa del sole), **Misure**, **Mostra** (nomi, arredi, pareti basse, tetto, quartiere, modellino bianco, impianti, immagine da salvare).
- **Arreda**: si scelgono e si spostano i mobili, stanza per stanza, con il catalogo a miniature 3D. Scelta una stanza si lavora **in 3D** (o **Dall’alto**): i muri verso chi guarda si abbassano, il mobile nuovo si vede prima di posarlo e si aggancia a quello con cui sta (comodino e letto, sedia e tavolo, tavolino e divano, TV in asse con il divano, lampadario sul tavolo). **Aggancio** o il tasto Alt lo staccano. Nella scheda di un mobile di cucina si scelgono materiale e colore di ante, piano e lavello, il disegno delle ante, maniglie o gola, zoccolo e rubinetto, e con un tocco si portano su tutti i pensili o su tutta la cucina. Nella base cucina **Moduli › Misure di serie** mette lavello, lavastoviglie e piano cottura nelle larghezze che si comprano (90 o 60, 60 e 60 cm), e il lavello si monta anche a filo del piano. **Stile di tutta la cucina** la veste intera in uno di nove stili pronti (nordica, inglese, japandi, industriale…). Molti altri arredi hanno forma, finitura in legno e disegno delle ante a scelta. Con **Confronta con un altro** si provano fino a sei mobili nello stesso punto, ognuno con tipo, misure, nome e prezzo suoi, e si passa dall'uno all'altro con un tocco (i pezzi uguali, come sei sedie, cambiano insieme). La scheda di un arredo dice se ci sta (muri, pilastri, porte da aprire, altri mobili) e quanto spazio resta attorno. Nella scheda di una lampada (e dei mobili con i LED) si accende o si spegne la lampada e si scelgono tono e potenza. **Foglio per il negozio** fa una pagina da stampare con la stanza quotata e le misure degli arredi.
- **Spesa**: gli arredi da comprare, con il prezzo da scrivere nella riga, il totale di ogni versione e un budget per ogni stanza, uguale per tutte le versioni.
- **Progetta**: muri, porte e finestre, pavimenti, impianti. Un muro che passa da un ambiente all'altro (dal corridoio al balcone) si modifica un tratto alla volta: nella sua scheda, **Tratti del muro**; con **Dividi** lo si taglia dove si vuole. **Colora pareti** (anche da **Pareti** nella scheda di una stanza) cambia insieme tutte le pareti della stanza, in 3D; toccandone una cambia solo quella, e con **Aggiungi o togli pareti** si decide quali ne fanno parte.

In alto: annulla e ripeti, stato del salvataggio, versione di arredo (con il confronto affiancato) e **Impostazioni** (dispositivi collegati, file da inviare, copie, **Torna a com'era** con i salvataggi precedenti, e in *Avanzate* qualità grafica, nord e prova di velocità). Il pannello è uno solo: a destra sul computer, un foglio che si tira su dal basso sul telefono.

## Come aprirla

La sorgente si apre così com'è con un qualsiasi server web nella cartella del progetto (three.js arriva dalla CDN tramite la *import map* in `index.html`):

```sh
python3 -m http.server 8000     # oppure: npm start
```

e poi apri <http://localhost:8000>. Aprire `index.html` con doppio clic non funziona: i moduli JavaScript e `data/plan.json` vanno caricati da un server.

### Sviluppo con Vite

```sh
npm install
npm run dev          # server di sviluppo: la pagina si aggiorna da sola a ogni modifica
npm run build        # costruisce il sito in dist/ (e il file unico in dist/file/)
npm run anteprima    # apre il sito costruito
npm run tipi         # controllo dei tipi (TypeScript) su tutto src/
npm test             # test veloci della logica (Vitest, in test/)
```

`npm run build` fa due cose (vedi `vite.config.js`):

- **il sito**, in `dist/`: codice unito e ridotto in pochi file con l'impronta nel nome, three.js preso da npm (non più dalla CDN), `data/plan.json`, icone e manifest copiati così come sono, e `sw.js` con l'elenco esatto dei file da tenere offline;
- **il file unico**, in `dist/file/index.html`: tutto in un solo HTML, three.js compreso, senza la piantina. È lo scheletro di *Scarica la casa in un file da inviare* (vedi sotto).

### Pubblicazione su GitHub Pages

Il sito pubblicato è quello costruito. Una volta sola: nel repository vai su **Settings → Pages**, in *Build and deployment* scegli come *Source* **GitHub Actions**. Da lì in poi il workflow *Pubblica il sito* (`.github/workflows/pubblica.yml`) costruisce e pubblica a ogni modifica di `main`, compresi i salvataggi della piantina fatti dall'app; dopo un minuto o due è su `https://s-pinto.github.io/PiantinaCasa/`.

### Come app (PWA)

Dal sito pubblicato la piantina si installa come un’app, con la sua icona:

- **Android / Chrome / Edge**: menu **Impostazioni → Installa come app** dentro la piantina, oppure *Installa* nel menu del browser.
- **iPhone / iPad**: in Safari **Condividi → Aggiungi alla schermata Home**.
- **Computer**: l’icona di installazione nella barra degli indirizzi di Chrome o Edge.

Dopo la prima apertura con internet funziona anche offline: `sw.js` (service worker) salva pagina, moduli, `data/plan.json`, three.js e il font. I file del sito sono presi prima dalla rete, così ogni modifica pubblicata su `main` arriva da sola; se la rete manca si usa la copia salvata. Le modifiche fatte nell’editor restano salvate sul dispositivo come nel browser.

## Prova automatica

`npm run prova` apre il sito costruito (prima `npm run build`) in un browser senza finestra, su computer e su telefono, e prova le cose principali: le tre viste, le quattro aree (la scheda di una stanza, il catalogo degli arredi, un prezzo nella spesa, gli strumenti dei muri), la mappa del sole, le misure, l'immagine da salvare e il file HTML scaricabile. Se qualcosa dà errore lo scrive e termina con un codice d’errore; le foto di ogni passo vanno in `prova-risultati/`.

```sh
npm install
npx playwright install chromium   # la prima volta
npm run build
npm run prova                     # tutto; oppure: npm run prova -- computer | telefono | file
```

Su GitHub la stessa prova parte da sola a ogni pull request e su `main` (Actions › *Prova della piantina*).

## Collaudo prima di ogni rilascio

`npm run collaudo` fa sei controlli più severi sulla sorgente; `npm run rilascio` fa tutto: tipi, test, costruzione, prova e collaudo. Si può lanciarne uno solo: `npm run collaudo -- dati | grafica | interfaccia | passeggiata | vista | prestazioni` (per l’interfaccia anche uno schermo: `npm run collaudo -- interfaccia telefono`).

| Controllo | Cosa guarda | Blocca il rilascio se |
| --- | --- | --- |
| **dati** | `data/plan.json`: codici unici, porte e finestre dentro il loro muro e non sovrapposte, stanze con forma e nome, arredi di un tipo che esiste e con misure sensate, versioni complete | un dato è incoerente |
| **grafica** | il *farfallio*: cerca in tutta la scena le facce di colore diverso nello stesso piano (meno di 0,5 mm), visibili, e dice in che stanza e vicino a quale arredo; poi disegna la vista d’insieme, la pianta e ogni stanza due volte spostando la camera di 0,1 mm e conta i pixel che cambiano di colpo | compare un punto nuovo con facce sovrapposte, o troppi pixel instabili |
| **interfaccia** | su computer, portatile piccolo, telefono, telefono piccolo e telefono in orizzontale, in 30 stati (viste, aree, scheda stanza, luce, mappa del sole, misure, mostra, versioni, confronto, impostazioni, catalogo, scheda arredo, dettagli della spesa, livelli di Progetta, pareti di una stanza, quantità): testi tagliati o con «…», scritte che escono dal loro riquadro, pulsanti coperti da altri pulsanti, cose fuori dallo schermo | c’è un testo tagliato, un pulsante coperto o fuori schermo (pulsanti piccoli e pannelli sopra altri pulsanti sono solo avvisi) |
| **passeggiata** | dal corridoio si arriva a piedi in ogni stanza e balcone, e si passa da ogni porta con il joystick anche partendo di lato o storti | una stanza non si raggiunge o ci si incastra troppo spesso |
| **vista** | cammina in passeggiata con l’orologio fermato a mano: attraversa ogni porta nei due versi e misura di quanto cambia la luce da un fotogramma all’altro; poi in ogni stanza, guardando in quattro direzioni, conta i pixel che sfarfallano; controlla anche che dopo una sosta i riflessi di tutte le stanze siano pronti | la luce salta su una soglia, troppi pixel sfarfallano, o i riflessi di una stanza si preparano mentre si cammina |
| **prestazioni** | con la qualità che ognuno trova alla prima apertura (computer *alta*, telefono *media*): chiamate di disegno e triangoli per vista, geometrie e texture in memoria, memoria JavaScript, dati scaricati, e se la memoria cresce aprendo e chiudendo viste e modifica | si supera una soglia (i tempi di avvio e di fotogramma sono solo avvisi: senza scheda video cambiano troppo da una macchina all’altra) |

Il resoconto, con le foto dei problemi segnati in rosso, è in `prova-risultati/collaudo/index.html`; su GitHub si scarica da Actions › *Prova della piantina* › *collaudo-resoconto* (uno per ogni parte del collaudo).

- **Soglie**: `tools/collaudo/soglie.json`. Se una modifica fa salire di proposito le chiamate di disegno o i triangoli, si alza lì la soglia, nello stesso commit.
- **Farfallio già noto**: `tools/collaudo/farfallio-noti.json` elenca i punti che c’erano quando il collaudo è nato; non bloccano, ma sono nel resoconto da sistemare. Un punto nuovo blocca. Dopo averne sistemati o accettati: `npm run collaudo -- grafica --aggiorna-noti`.
- **Browser già installato**: `CHROMIUM=/percorso/di/chrome npm run collaudo` invece di `npx playwright install chromium`.

Perché il collaudo fermi davvero un rilascio: in GitHub › Settings › Branches aggiungi una regola per `main` con *Require status checks to pass* e scegli **collaudo** e **prova**; così una pull request non si unisce finché non sono verdi.

## Com’è fatta

```
index.html          la pagina: interfaccia (dentro un <template>) e mappa degli import (per la sorgente non costruita)
manifest.webmanifest, sw.js, icons/   app installabile: nome, icone, copia offline
css/style.css       lo stile
data/plan.json      il modello della casa (muri, aperture, pavimenti, parapetti, nomi, arredi, versioni, impianti)
data/modifiche.json le modifiche salvate dall'app, rispetto a plan.json
src/                il codice, in moduli ES (JavaScript controllato da TypeScript)
test/               test veloci della logica (Vitest)
tools/              prova e collaudo nel browser, preparazione delle texture (texture.py)
textures/           foto dei materiali (WebP) e indice.json con le loro misure
vite.config.js      costruzione del sito e del file unico
tsconfig.json       controllo dei tipi
```

| Modulo | Cosa fa |
| --- | --- |
| `main.js` | avvio: carica la piantina, collega il puntatore, ciclo di render, confronto affiancato |
| `core.js` | misure (1 px della piantina = 4 cm), stato condiviso `st`, geometria 2D |
| `dom.js` | piccoli aiuti per costruire l’interfaccia |
| `scene.js` | renderer, scena, camera, luci, gruppi di oggetti |
| `textures.js` | texture disegnate al volo (parquet, gres, pietra, marmo, mattoni…) |
| `materials.js` | materiali di muri e pavimenti |
| `furniture.js` | catalogo degli arredi e loro forma 3D |
| `arredi-base.js` | gli arredi di sempre: divani, sedie, tavoli, letti, contenitori, frigoriferi, bagno, tappeti |
| `arredi-casa.js` | le forme tonde (contorni, profili, cuscini) e gli arredi della versione «Salvia e ciliegio» |
| `arredi-cucina.js` | mobili di cucina in più, cappe e piccoli elettrodomestici da appoggio |
| `arredi-nuovi.js` | arredi in più: componibili, legno e paglia, cabina armadio, camino, separé, salotto da esterno |
| `cucina.js` | finiture della cucina: materiali, disegno delle ante, maniglie, zoccolo, rubinetto e stili pronti |
| `colori.js` | colori pronti e il loro nome |
| `foglio.js` | foglio per il negozio: una stanza quotata, da stampare |
| `model.js` | il modello dati: normalizzazione, versioni di arredo, formato di `plan.json` |
| `delta.js` | le sole modifiche da salvare online, e la casa che ne viene fuori |
| `build.js` | costruzione della scena 3D dal modello, collisioni |
| `views.js` | tema, camera, modalità Prospettiva / Pianta / Passeggiata |
| `walk.js` | passeggiata: joystick, tastiera, tocco per andare in un punto, minimappa |
| `cammino.js` | collisioni, aggirare gli ostacoli, trovare la strada: solo geometria |
| `fluidita.js` | sul telefono: quanta risoluzione usare mentre ci si muove, secondo quanto è veloce |
| `editor.js` | editor: strumenti, selezione, trascinamento, annulla/ripeti |
| `overlay.js` | evidenziazioni 3D dell’editor |
| `link.js` | il link solo da guardare: cosa c'è scritto dentro e come si rilegge |
| `condividi.js` | «Fai vedere la casa»: prepara e manda il link, e la pagina di chi guarda |
| `pannello.js` | il pannello: quale sezione si vede, altezza del foglio sul telefono |
| `aree.js` | le quattro aree e cosa succede passando dall'una all'altra |
| `casa.js` | elenco delle stanze, scheda di una stanza, bussola |
| `arreda.js` | arredi della stanza scelta |
| `vista3.js` | Arreda in 3D: vista della stanza, muri davanti bassi, cosa c’è sotto il puntatore |
| `alternative.js` | più mobili candidati per lo stesso posto: i dati e lo scambio (geometria e interfaccia no, `test/alternative.test.js`) |
| `confronto.js` | il confronto nella scheda di un arredo |
| `posto.js` | riaprendo si torna nell'area e nella stanza dov'eri |
| `ripristina.js` | «Torna a com'era»: l'elenco dei salvataggi precedenti |
| `agganci.js` | i posti che un mobile offre a un altro (geometria pura, `test/agganci.test.js`) |
| `porte.js` | porte, finestre e porte-finestre: telaio, ante, maniglie, vetri, tapparelle e persiane; come si aprono e la figura della scheda |
| `quote.js` | contorno, distanze e anteprima del mobile su cui si lavora |
| `elenchi.js` | le righe degli elenchi di arredi: nome, misure, prezzo, pezzi uguali raggruppati |
| `miniature.js` | miniature 3D degli arredi |
| `immagine.js` | salva la vista in PNG |
| `nomi.js` | nomi delle stanze |
| `props.js` | scheda delle proprietà dell’elemento selezionato |
| `variants.js` | pannello delle versioni di arredo |
| `spesa.js` | lista della spesa: prezzo, negozio e link di ogni arredo, totali per stanza, negozio e versione, CSV |
| `catalogo-impianti.js` | catalogo degli impianti (tipi di punti e tracciati, livelli): solo dati |
| `impianti.js` | impianti elettrico, idraulico e domotica: disegno 3D, livelli, aggancio ai muri, editor, elenco quantità |
| `piantina.d.ts` | i tipi del formato della piantina |
| `globali.d.ts` | nomi del browser che TypeScript non conosce (API degli artifact di Claude, Safari) |
| `storage.js` | salvataggi, import/export, file HTML da inviare |
| `spazio.js` | ci sta?: porte dentro i muri, arredi che si toccano o entrano in un muro (solo conti) |
| `stanze.js` | forma delle stanze: lati, dove il muro si interrompe, superfici, nomi (solo conti) |
| `indietro.js` | tasto Indietro: chiude un livello per volta |
| `velocita.js` | prova velocità sul dispositivo vero |
| `luci.js` | che luce fa ogni lampada (toni, potenze, atmosfere, sorgenti di ogni tipo) e le voci Luce, Tono e Potenza nella scheda |
| `arredi-luci.js` | lampade in più: lineari, faretti, profili e strisce LED, luci da esterno |
| `volumeluce.js` | conti della griglia di luce: chi vede chi, sfumature, rimbalzo (senza three.js, provati in `test/luci.test.js`) |
| `volume.js` | la griglia di luce in 3D: texture, shader e ricalcolo a pezzi |
| `ambiente.js` | ora del giorno (sole, cielo, stelle, luci di casa), qualità grafica, post-produzione |
| `contesto.js` | il palazzo sotto l’attico, le unità vicine, strade, alberi e palazzine del quartiere |
| `tetto.js` | il tetto dell’attico (solaio a quadrotti, muretto, vano scala), da mostrare o nascondere |
| `misure.js` | quote interne delle stanze, superfici, ingombro totale, metro a due punti |
| `pwa.js` | app installabile: registra il service worker, pulsante «Installa come app» nelle impostazioni |
| `pbr.js` | materiali fotografici: mette le foto di `textures/` sui materiali, secondo la qualità |
| `riflessi.js` | passeggiata: pavimento che riflette, luce rimbalzata e riflessi presi dalla stanza (che sfumano da una stanza all’altra), ombre sfumate |
| `stile.js` | modellino bianco |

three.js (r187) viene da npm nel sito costruito e dalla CDN jsDelivr (tramite la *import map* in `index.html`) quando si apre la sorgente senza costruire.

### Tipi e test

Il codice resta JavaScript, ma TypeScript lo controlla (`npm run tipi`, `checkJs` in `tsconfig.json`): nomi che non esistono, argomenti sbagliati, proprietà di three.js scritte male. Il formato della piantina è descritto in `src/piantina.d.ts` (muri, aperture, stanze, arredi, impianti, versioni) e `normalize()` restituisce quel tipo. Dove serve un tipo si usa un commento JSDoc, per esempio `/** @type {THREE.Mesh} */`.

`npm test` (Vitest, cartella `test/`) prova in meno di un secondo la geometria, la pulizia della piantina vera, il salvataggio e la rilettura, le versioni del formato e l'unione di modifiche fatte su due dispositivi. Gira in Node con una pagina finta (happy-dom), senza browser: per questo i moduli di dati (`core.js`, `model.js`, `catalogo-impianti.js`, `furniture.js`) non devono creare la scena 3D quando vengono importati.

### Versioni del formato

`data/plan.json` ha un campo `v`, la versione del formato (`PLAN_V` in `model.js`). Se il formato cambia, si alza `PLAN_V` e si aggiunge in `MIGRAZIONI` la funzione che porta una piantina dalla versione precedente: le piantine salvate prima, sul telefono, in un file scaricato o su GitHub, si aggiornano da sole all'apertura. Ogni migrazione va provata in `test/piantina.test.js`.

### Luce e qualità

Il pulsante **Luce** sceglie giorno, tramonto o notte, oppure un’ora precisa con il cursore, e la stagione. Il sole segue il percorso vero per la latitudine di Brindisi. Il nord è a +32° rispetto all’alto della piantina, misurato su Google Earth (il balcone su Via Mantova guarda a sud-sud-est); si può correggere con **Orientamento del nord**. Di notte si accendono le luci delle stanze e le finestre del quartiere.

Ogni lampada illumina quello che ha intorno: lampadari, applique, lampade da tavolo e da terra, strisce LED nei mobili, luci da esterno. Di ognuna si sceglie se è accesa, il **tono** (bianco da 2200 K a 6500 K, o un colore) e la **potenza**, con i lumen e i watt da cercare in negozio. **Atmosfera** (Tutte, Cena, Relax, Notte) accende solo una parte delle lampade su questo dispositivo, senza cambiare la piantina.

Le lampade non sono luci di three.js, che sul telefono ne regge poche: la loro luce si calcola una volta in una griglia 3D (`volume.js`), a pezzi tra un fotogramma e l'altro, e ogni materiale la legge con due letture qualunque sia il numero delle lampade. I muri la fermano, porte e finestre la fanno passare. Si ricalcola solo quando cambiano lampade, muri o atmosfera. Con la qualità *Alta* i lampadari restano luci vere, con le loro ombre.

Colori e luci sono fisicamente corretti (gestione del colore attiva, tone mapping *Khronos PBR Neutral*, che non altera i colori di pavimenti e finiture). La **qualità grafica** ha tre livelli: *Alta* aggiunge occlusione ambientale (GTAO), bagliore delle luci e ombre delle lampade; *Media* (predefinita sul telefono) tiene le ombre del sole; *Leggera* abbassa la risoluzione. Le ombre si ricalcolano solo quando la scena cambia, quindi da ferma la piantina non consuma batteria per le ombre.

### Materiali fotografici

Pavimenti, muri e tessuti usano foto vere di materiali (texture gratuite CC0 di [Poly Haven](https://polyhaven.com)): colore, rilievo (normal map) e ruvidità. Sono in `textures/` in WebP, con la misura reale di ogni foto in `textures/indice.json`, e si scaricano solo quelle dei materiali usati. Le prepara `tools/texture.py` (Python con Pillow e numpy): scarica da Poly Haven, rimpicciolisce, porta i colori dove servono (il cotto del terrazzo schiarito, intonaco, cemento e mattoni grigi chiari così il colore scelto nell'editor fa da tinta).

`src/pbr.js` mette le foto sui materiali che già esistono, appena scaricate: la piantina si vede subito e, dove le foto non ci sono (il file HTML scaricato), restano le trame disegnate a codice. Con la qualità *Alta* colore, rilievo e ruvidità; con *Media* (telefono) solo il colore; con *Leggera* niente foto. I parquet restano disegnati a codice, perché il ciliegio a spina è fatto su misura come quello di casa; il loro rilievo (fughe e venature) è ricavato dal disegno stesso (`normalFromCanvas` in `textures.js`).

### Modellino bianco

In **Mostra**, *Modellino bianco* rende tutto bianco opaco come il plastico di un architetto (vetri e luci restano come sono) e schiarisce le ombre: utile per leggere spazi e volumi. Vedi `src/stile.js`.

### Stessa piantina su computer e telefono

Ogni dispositivo legge da solo la piantina più recente direttamente da GitHub: all'apertura, quando torni sulla pagina e ogni due minuti. Per leggere non serve nulla, perché il progetto è pubblico.

Per **salvare** da un dispositivo serve collegarlo, una volta sola: **Impostazioni → Collega questo dispositivo**, poi una chiave di GitHub (il link apre la pagina già compilata: basta scegliere il progetto *PiantinaCasa* e premere *Generate token*). Da lì in poi ogni modifica si salva da sola per tutti, qualche secondo dopo che hai smesso di modificare; se nel frattempo è cambiata altrove, le due versioni si uniscono. Gli altri dispositivi si collegano con **Collega un altro dispositivo**, che mostra un codice QR da inquadrare col telefono: niente chiave da ricopiare. Il codice contiene la chiave, quindi non va mostrato ad altri.

A ogni salvataggio parte **solo quello che è cambiato**, non tutta la casa (`src/delta.js`):

- `data/plan.json` è la casa intera; `data/modifiche.json` contiene i pezzi diversi, con il codice git del `plan.json` da cui partono. La casa di adesso è la somma dei due.
- Quando le modifiche superano 16.000 caratteri, chi salva riscrive prima `plan.json` con la casa com'è già online e poi manda le sue. Se si ferma a metà non cambia niente per nessuno.
- Se `plan.json` viene cambiato dal progetto, le modifiche salvate prima si uniscono da sole; sullo stesso campo vale `plan.json`.
- L'invio che parte mentre l'app si chiude può pesare al massimo 64 KB: contano solo le modifiche, non quanto è grande la casa.

**Prima di cambiare `data/plan.json` a mano o dal codice**: `npm run piantina` ci porta dentro le modifiche salvate dall'app e svuota `modifiche.json`. Se poi `modifiche.json` va in conflitto con `main`, si tiene quello di `main` e si rilancia il comando.

Ogni salvataggio è un commit su `main` (la prova automatica non riparte per questi). In locale la sincronizzazione automatica si accende con `localStorage.setItem('piantina-sync', '1')`.

### Far vedere la casa a chi non la modifica

**Impostazioni → Crea un link da mandare**: chi lo riceve lo apre col telefono e guarda, senza collegare niente e senza poter cambiare nulla. Il link non contiene mai la chiave di GitHub.

- Se quello che vedi è già sul sito (dispositivo collegato), il link è corto (`#guarda`) e mostra sempre la casa aggiornata: chi guarda controlla le novità ogni cinque minuti.
- Se le modifiche sono solo su questo dispositivo, la casa com'è in quel momento viaggia dentro il link (`#guarda&casa=…`): solo i pezzi diversi dalla casa online, compressi, con il codice git da cui ritrovarla. Vedi `src/link.js`.

Prezzi e negozi non si vedono, a meno di spuntare la casella. Nel link con la casa dentro vengono proprio tolti; quelli salvati in `data/plan.json` e `data/modifiche.json` restano comunque leggibili nel progetto, che è pubblico.

### Lista della spesa

Ogni arredo ha, nella sua riga in **Spesa** e nella scheda in **Arreda**, prezzo, negozio, link al prodotto e «già ce l’ho». **Spesa** mostra quanto costa ogni versione, stanza per stanza e negozio per negozio, quanti arredi non hanno ancora un prezzo, e si copia o si scarica in CSV per Excel. Il totale compare anche accanto a ogni versione nel pannello.

### Il modello della casa

`data/plan.json`, più le modifiche in `data/modifiche.json`, è quello che vede chi apre il sito. Le modifiche fatte nell’editor restano salvate nel browser e, sui dispositivi collegati, finiscono da sole in `data/modifiche.json` (vedi sopra). In alternativa **Impostazioni → Scarica una copia** crea il file da mettere al posto di `data/plan.json`; in quel caso `data/modifiche.json` torna a `{"v":1,"b":"","r":[]}`. Il formato è lo stesso, con un elemento per riga, così le differenze in git sono leggibili.

Coordinate in pixel della piantina originale: x verso destra (est), y verso il basso (sud), 1 px = 4 cm.

### Il file HTML da inviare

**Impostazioni → Scarica la casa in un file da inviare** crea un unico file con stile, codice, three.js e piantina dentro, da allegare a una mail: chi lo riceve lo apre col browser, anche senza internet. Il sito scarica lo scheletro costruito da Vite (`file/index.html`) e ci mette dentro la piantina; da un file già scaricato si riusa il file stesso. Dalla sorgente non costruita (`npm start`) lo scheletro non c'è: per provarlo serve `npm run build` e `npm run anteprima`.
