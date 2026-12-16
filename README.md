# PiantinaCasa

Piantina 3D dell’appartamento di Via Verona: vista in prospettiva, pianta dall’alto, passeggiata in prima persona, editor di muri, aperture, pavimenti e arredi, versioni di arredo da confrontare affiancate, impianti elettrico, idraulico e domotico con elenco quantità. Luce del giorno, del tramonto e della notte con il sole nella posizione vera, misure delle stanze, metro, tetto da mostrare o nascondere, e un Panorama 3D a tutto schermo con il palazzo e il quartiere attorno.

## Come aprirla

Il sito è statico: basta un qualsiasi server web nella cartella del progetto.

```sh
python3 -m http.server 8000     # oppure: npm start
```

e poi apri <http://localhost:8000>. Aprire `index.html` con doppio clic non funziona: i moduli JavaScript e `data/plan.json` vanno caricati da un server.

### Pubblicazione su GitHub Pages

Una volta sola: nel repository vai su **Settings → Pages**, in *Build and deployment* scegli **Deploy from a branch**, branch `main`, cartella `/ (root)`, e salva. Dopo un minuto la piantina è su `https://s-pinto.github.io/PiantinaCasa/` e si aggiorna da sola a ogni modifica di `main`.

### Come app (PWA)

Dal sito pubblicato la piantina si installa come un’app, con la sua icona:

- **Android / Chrome / Edge**: menu **⋯ → Installa come app** dentro la piantina, oppure *Installa* nel menu del browser.
- **iPhone / iPad**: in Safari **Condividi → Aggiungi alla schermata Home**.
- **Computer**: l’icona di installazione nella barra degli indirizzi di Chrome o Edge.

Dopo la prima apertura con internet funziona anche offline: `sw.js` (service worker) salva pagina, moduli, `data/plan.json`, three.js e il font. I file del sito sono presi prima dalla rete, così ogni modifica pubblicata su `main` arriva da sola; se la rete manca si usa la copia salvata. Le modifiche fatte nell’editor restano salvate sul dispositivo come nel browser.

## Prova automatica

`npm run prova` apre la piantina in un browser senza finestra, su computer e su telefono, e prova le cose principali: le tre viste, la pagina Casa, la scheda di una stanza, la mappa del sole, le misure, la modifica con il catalogo degli arredi, la lista della spesa e il file HTML scaricabile. Se qualcosa dà errore lo scrive e termina con un codice d’errore; le foto di ogni passo vanno in `prova-risultati/`.

```sh
npm install
npx playwright install chromium   # la prima volta
npm run prova                     # tutto; oppure: npm run prova -- computer | telefono | file
```

Su GitHub la stessa prova parte da sola a ogni pull request e su `main` (Actions › *Prova della piantina*).

## Collaudo prima di ogni rilascio

`npm run collaudo` fa quattro controlli più severi; `npm run rilascio` fa prova e collaudo insieme. Si può lanciarne uno solo: `npm run collaudo -- dati | grafica | interfaccia | prestazioni` (per l’interfaccia anche uno schermo: `npm run collaudo -- interfaccia telefono`).

| Controllo | Cosa guarda | Blocca il rilascio se |
| --- | --- | --- |
| **dati** | `data/plan.json`: codici unici, porte e finestre dentro il loro muro e non sovrapposte, stanze con forma e nome, arredi di un tipo che esiste e con misure sensate, versioni complete | un dato è incoerente |
| **grafica** | il *farfallio*: cerca in tutta la scena le facce di colore diverso nello stesso piano (meno di 0,5 mm), visibili, e dice in che stanza e vicino a quale arredo; poi disegna la vista d’insieme, la pianta e ogni stanza due volte spostando la camera di 0,1 mm e conta i pixel che cambiano di colpo | compare un punto nuovo con facce sovrapposte, o troppi pixel instabili |
| **interfaccia** | su computer, portatile piccolo, telefono, telefono piccolo e telefono in orizzontale, in 17 stati (viste, menu, Casa, scheda stanza, luce, mappa del sole, misure, versioni, impianti, quantità, modifica, catalogo, scheda arredo, panorama): testi tagliati o con «…», scritte che escono dal loro riquadro, pulsanti coperti da altri pulsanti, cose fuori dallo schermo | c’è un testo tagliato, un pulsante coperto o fuori schermo (pulsanti piccoli e pannelli sopra altri pulsanti sono solo avvisi) |
| **prestazioni** | con la qualità che ognuno trova alla prima apertura (computer *alta*, telefono *media*): chiamate di disegno e triangoli per vista, geometrie e texture in memoria, memoria JavaScript, dati scaricati, e se la memoria cresce aprendo e chiudendo viste e modifica | si supera una soglia (i tempi di avvio e di fotogramma sono solo avvisi: senza scheda video cambiano troppo da una macchina all’altra) |

Il resoconto, con le foto dei problemi segnati in rosso, è in `prova-risultati/collaudo/index.html`; su GitHub si scarica da Actions › *Prova della piantina* › *collaudo-resoconto*.

- **Soglie**: `tools/collaudo/soglie.json`. Se una modifica fa salire di proposito le chiamate di disegno o i triangoli, si alza lì la soglia, nello stesso commit.
- **Farfallio già noto**: `tools/collaudo/farfallio-noti.json` elenca i punti che c’erano quando il collaudo è nato; non bloccano, ma sono nel resoconto da sistemare. Un punto nuovo blocca. Dopo averne sistemati o accettati: `npm run collaudo -- grafica --aggiorna-noti`.
- **Browser già installato**: `CHROMIUM=/percorso/di/chrome npm run collaudo` invece di `npx playwright install chromium`.

Perché il collaudo fermi davvero un rilascio: in GitHub › Settings › Branches aggiungi una regola per `main` con *Require status checks to pass* e scegli **collaudo** e **prova**; così una pull request non si unisce finché non sono verdi.

## Com’è fatta

```
index.html          la pagina: interfaccia (dentro un <template>) e mappa degli import di three.js
manifest.webmanifest, sw.js, icons/   app installabile: nome, icone, copia offline
css/style.css       lo stile
data/plan.json      il modello della casa (muri, aperture, pavimenti, parapetti, nomi, arredi, versioni, impianti)
src/                il codice, in moduli ES senza passaggi di build
tools/              strumenti per chi sviluppa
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
| `model.js` | il modello dati: normalizzazione, versioni di arredo, formato di `plan.json` |
| `build.js` | costruzione della scena 3D dal modello, collisioni |
| `views.js` | tema, camera, modalità Prospettiva / Pianta / Passeggiata |
| `walk.js` | passeggiata: movimento, joystick, minimappa |
| `editor.js` | editor: strumenti, selezione, trascinamento, annulla/ripeti |
| `overlay.js` | evidenziazioni 3D dell’editor |
| `props.js` | scheda delle proprietà dell’elemento selezionato |
| `variants.js` | menu opzioni e pannello delle versioni di arredo |
| `spesa.js` | lista della spesa: prezzo, negozio e link di ogni arredo, totali per stanza, negozio e versione, CSV |
| `impianti.js` | impianti elettrico, idraulico e domotica: catalogo, livelli, aggancio ai muri, elenco quantità |
| `storage.js` | salvataggi, import/export, file HTML da inviare |
| `ambiente.js` | ora del giorno (sole, cielo, stelle, luci di casa), qualità grafica, post-produzione |
| `contesto.js` | il palazzo sotto l’attico, le unità vicine, strade, alberi e palazzine del quartiere |
| `tetto.js` | il tetto dell’attico (solaio a quadrotti, muretto, vano scala), da mostrare o nascondere |
| `misure.js` | quote interne delle stanze, superfici, ingombro totale, metro a due punti |
| `pwa.js` | app installabile: registra il service worker, pulsante «Installa come app» nel menu |
| `panorama.js` | Panorama 3D: vista cinematografica a tutto schermo, foto in PNG |

three.js (r187) arriva dalla CDN jsDelivr tramite la *import map* in `index.html`.

### Luce e qualità

Il pulsante **Luce** (a destra) sceglie giorno, tramonto o notte, oppure un’ora precisa con il cursore, e la stagione. Il sole segue il percorso vero per la latitudine di Brindisi. Il nord è a +32° rispetto all’alto della piantina, misurato su Google Earth (il balcone su Via Mantova guarda a sud-sud-est); si può correggere con **Orientamento del nord**. Di notte si accendono le luci delle stanze e le finestre del quartiere.

Colori e luci sono fisicamente corretti (gestione del colore attiva, tone mapping *Khronos PBR Neutral*, che non altera i colori di pavimenti e finiture). La **qualità grafica** ha tre livelli: *Alta* aggiunge occlusione ambientale (GTAO), bagliore delle luci e ombre delle lampade; *Media* (predefinita sul telefono) tiene le ombre del sole; *Leggera* abbassa la risoluzione. Le ombre si ricalcolano solo quando la scena cambia, quindi da ferma la piantina non consuma batteria per le ombre.

### Stessa piantina su computer e telefono

Ogni dispositivo legge da solo la piantina più recente direttamente da GitHub: all'apertura, quando torni sulla pagina e ogni due minuti. Per leggere non serve nulla, perché il progetto è pubblico.

Per **salvare** da un dispositivo serve collegarlo, una volta sola: **⋯ → Collega questo dispositivo**, poi una chiave di GitHub (il link apre la pagina già compilata: basta scegliere il progetto *PiantinaCasa* e premere *Generate token*). Da lì in poi ogni modifica si salva da sola per tutti, qualche secondo dopo che hai smesso di modificare; se nel frattempo è cambiata altrove, le due versioni si uniscono. Gli altri dispositivi si collegano con **Collega un altro dispositivo**, che mostra un codice QR da inquadrare col telefono: niente chiave da ricopiare. Il codice contiene la chiave, quindi non va mostrato ad altri.

Ogni salvataggio è un commit di `data/plan.json` su `main` (la prova automatica non riparte per questi). In locale la sincronizzazione automatica si accende con `localStorage.setItem('piantina-sync', '1')`.

### Lista della spesa

Ogni arredo ha, nella sua scheda in **Modifica** (sezione *Acquisto*), prezzo, negozio, link al prodotto e «già ce l’ho». **Versioni → Lista della spesa** mostra quanto costa ogni versione, stanza per stanza e negozio per negozio, quanti arredi non hanno ancora un prezzo, e si copia o si scarica in CSV per Excel. Il totale compare anche accanto a ogni versione nel pannello.

### Il modello della casa

`data/plan.json` è quello che vede chi apre il sito. Le modifiche fatte nell’editor restano salvate nel browser e, sui dispositivi collegati, finiscono da sole in `data/plan.json` (vedi sopra). In alternativa **Opzioni → Esporta file** (in modalità Modifica) crea il file da mettere al posto di `data/plan.json`. Il formato è lo stesso, con un elemento per riga, così le differenze in git sono leggibili.

Coordinate in pixel della piantina originale: x verso destra (est), y verso il basso (sud), 1 px = 4 cm.

### Il file HTML da inviare

**Opzioni → Scarica il file HTML** crea un unico file con stile, codice e piantina dentro, da allegare a una mail: chi lo riceve lo apre col browser (serve internet per three.js). Per crearlo il browser scarica i moduli di `src/` e li unisce in un solo script, quindi i moduli seguono tre regole:

1. gli `import` sono su una riga sola, in cima;
2. gli `export` sono una sola riga `export { … };` in fondo;
3. i nomi globali (funzioni, costanti) sono diversi in tutti i moduli.

Non serve scrivere a mano import ed export: dopo aver modificato il codice esegui

```sh
npm install
npm run imports
```

che li rigenera e segnala i nomi duplicati.
