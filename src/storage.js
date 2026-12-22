import { $, st } from './core.js';
import { activeVar, mergePlans, normalize, planToJson, sconosciuto } from './model.js';
import { storia } from './storia.js';
import { rebuild } from './build.js';
import { flash, pushUndo, validateSel } from './editor.js';
import { refreshProps } from './props.js';

/* Salvataggi (dispositivo, account Claude), file condiviso, file HTML da inviare, import/export. */

/* ---------- salvataggio ----------
   Un solo salvataggio sul dispositivo, che non dipende dalla piantina pubblicata: prima la chiave
   cambiava a ogni aggiornamento del sito e le modifiche sembravano sparite. Insieme alla piantina
   salvo anche la piantina pubblicata da cui è partita (base): se il sito viene aggiornato,
   unisco le novità alle tue modifiche (mergePlans) invece di buttarne via una delle due. */
const LOCAL_KEY = 'piantina-via-verona-v3';
const OLD_PREFIX = 'piantina-via-verona-v2';
/* nel file HTML scaricato ogni file ha il suo salvataggio (la piantina è dentro il file) */
const storageKey = () => LOCAL_KEY + (st.publishedTs ? '-' + st.publishedTs : '');
let dbDoc = null, saveTimer = null, userEdited = false, dirty = false;
function statusMsg(t){
  $('status').textContent = t;
  /* fuori dalla modifica la riga di stato è nascosta: il messaggio compare in basso per qualche secondo */
  if ($('status').hidden && t) flash(t, 3500);
}
function updateFileNote(){
  const gh = !st.artifactApi && ghAvailable(), sync = gh && syncOn(), tok = gh && !!ghToken();
  const same = JSON.stringify(st.plan) === st.publishedJson;
  let note, btn = 'Salva per tutti i dispositivi';
  if (sync){
    btn = tok ? 'Collega un altro dispositivo' : 'Collega questo dispositivo';
    note = tok ? 'Le modifiche fatte qui si salvano da sole su tutti i dispositivi, e quelle fatte altrove arrivano qui da sole.'
               : 'Le modifiche fatte sui dispositivi collegati arrivano qui da sole. Quelle fatte qui restano su questo dispositivo: collegalo per salvarle per tutti.';
  } else note = st.artifactApi === false && !gh
    ? 'Le modifiche si salvano da sole su questo dispositivo. Da qui non si può aggiornare la piantina del sito: usa Esporta per portarle altrove.'
    : same ? 'La piantina del sito è aggiornata: telefono, computer e chi apre il link vedono questa versione.'
           : gh ? 'Le modifiche sono salvate solo su questo dispositivo. Premi il pulsante per metterle sul sito e ritrovarle anche sugli altri.'
                : 'Ci sono modifiche non ancora nel file condiviso. Premi il pulsante per farle vedere a chi apre il link.';
  $('fileNote').textContent = note;
  $('saveFile').textContent = btn;
  $('saveFile').disabled = st.artifactApi === false && !gh;
  $('ghForget').hidden = !tok;
  $('syncNow').hidden = !sync;
  syncState();
}
/* pallino e riga in cima al riquadro: a che punto è la sincronizzazione */
function syncState(){
  const gh = !st.artifactApi && ghAvailable(), sync = gh && syncOn(), tok = gh && !!ghToken();
  $('syncState').hidden = !sync;
  if (!sync) return;
  const t = ts => new Date(ts).toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  let s = 'ok', txt;
  if (syncErr){ s = 'err'; txt = syncErr; }
  else if (ghBusy || pushWanted && tok){ s = 'wait'; txt = 'Salvataggio per tutti i dispositivi…'; }
  else if (!tok && JSON.stringify(st.plan) !== st.publishedJson){ s = 'wait'; txt = 'Modifiche solo su questo dispositivo'; }
  else txt = lastOk ? 'Uguale su tutti i dispositivi (controllato alle ' + t(lastOk) + ')' : 'Controllo le novità…';
  $('syncDot').dataset.s = s; $('syncText').textContent = txt;
}
function scheduleSave(){
  updateFileNote();
  userEdited = true; dirty = true; statusMsg('Modifiche non ancora salvate…');
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400);
  schedulePush();
}
/* prev: la piantina che il sito (GitHub Pages) mostrava all'apertura, quando quella vera su GitHub è già più nuova.
   Il sito si aggiorna qualche minuto dopo un salvataggio: finché mostra ancora quella, non va presa per una novità
   da unire, o annullerebbe le modifiche. */
let pagesJson = null;
function saveRecord(ts){
  const prev = pagesJson && pagesJson !== st.publishedJson ? pagesJson : undefined;
  return { ts:ts, json:JSON.stringify(st.plan), base:st.publishedJson, key:st.planKey, prev:prev };
}
function saveLocal(rec){
  try { localStorage.setItem(storageKey(), JSON.stringify(rec)); return true; }
  catch(e){
    /* spazio pieno: tolgo i salvataggi vecchi e riprovo */
    try { oldKeys().forEach(k => localStorage.removeItem(k)); localStorage.setItem(storageKey(), JSON.stringify(rec)); return true; } catch(_){ return false; }
  }
}
async function saveNow(){
  clearTimeout(saveTimer);
  const rec = saveRecord(Date.now());
  const local = saveLocal(rec);
  dirty = false;
  let remote = false;
  if (dbDoc){ try { await dbDoc.set(rec); remote = true; } catch(e){} }
  const t = new Date().toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  const v = activeVar(st.plan), vn = (v && st.plan.variants.length > 1) ? ' (versione «' + v.name + '»)' : '';
  statusMsg(remote ? 'Salvato alle ' + t + ' sul tuo account' + vn + '.'
          : local  ? 'Salvato alle ' + t + ' su questo dispositivo' + vn + '.'
                   : 'Non sono riuscito a salvare. Usa Esporta per conservare la piantina.');
}
/* salvataggio immediato quando la pagina va in secondo piano o si chiude (sul telefono il timer non partirebbe più) */
function flushSave(){
  if (dirty){ clearTimeout(saveTimer); saveLocal(saveRecord(Date.now())); dirty = false; if (dbDoc) dbDoc.set(saveRecord(Date.now())).catch(() => {}); }
  /* sul telefono la pagina può fermarsi appena va in secondo piano: salvo subito per tutti i dispositivi */
  if (pushWanted && !busyEditing()){ clearTimeout(pushTimer); saveToGitHub(true); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave();
  else if (Date.now() - lastPull > 5000) pullRemote();
});
window.addEventListener('pagehide', flushSave);
/* salvataggi della versione precedente, uno per ogni piantina pubblicata */
function oldKeys(){
  const out = [];
  try { for (let i = 0; i < localStorage.length; i++){ const k = localStorage.key(i); if (k && k.indexOf(OLD_PREFIX) === 0) out.push(k); } } catch(e){}
  return out;
}
/* Porta nella pagina un salvataggio: uguale alla piantina pubblicata di oggi, oppure unito alle sue novità */
function applySaved(o){
  try {
    if (!o || !o.json) return false;
    const mine = normalize(JSON.parse(o.json));
    if (!mine.walls.length) return false;
    const pub = JSON.parse(st.publishedJson);
    let n = mine, merged = false;
    if (o.prev && o.prev === st.publishedJson && o.base){
      /* salvato sul sito, ma il sito mostra ancora la versione di prima: tengo la mia e ricordo da dove viene */
      st.publishedJson = o.base;
    } else if (o.base !== st.publishedJson){
      const base = o.base ? normalize(JSON.parse(o.base)) : null;
      n = mergePlans(base, mine, pub); merged = true;
    }
    st.plan = n; rebuild(); validateSel(); st.overlayDirty = true; refreshProps();
    if (merged) setTimeout(() => flash('La piantina è stata aggiornata: ho unito le novità alle tue modifiche.', 5000), 1500);
    return true;
  } catch(e){ console.error('Salvataggio non applicato', e); return false; }
}
function readLocal(){
  let best = null;
  try { const raw = localStorage.getItem(storageKey()); if (raw) best = JSON.parse(raw); } catch(e){}
  /* nessun salvataggio nuovo: recupero il più recente fra quelli vecchi (erano legati a ogni aggiornamento del sito) */
  if (!best && !st.publishedTs) oldKeys().forEach(k => {
    try {
      const o = JSON.parse(localStorage.getItem(k));
      /* se era legato alla piantina pubblicata di oggi la base è nota, altrimenti no */
      if (o && o.json && (!best || (o.ts || 0) > (best.ts || 0))) best = { ts:o.ts || 0, json:o.json, base:k === OLD_PREFIX + '-' + st.planKey ? st.publishedJson : null };
    } catch(e){}
  });
  return best;
}
async function initStorage(){
  pagesJson = st.publishedJson;
  linkFromUrl();
  let localTs = 0;
  if (syncOn()){
    /* subito dopo l'apertura chiedo a GitHub la piantina più recente (il sito può essere indietro di qualche minuto) */
    setTimeout(pullRemote, 300);
    setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastPull > PULL_EVERY) pullRemote(); }, 20000);
    window.addEventListener('online', () => { pullRemote(); if (pushWanted) schedulePush(500); });
  }
  updateFileNote();
  const lo = readLocal();
  if (lo && (lo.ts || 0) > st.publishedTs && applySaved(lo)){
    localTs = lo.ts || 0;
    if (!lo.key) saveLocal(saveRecord(localTs || Date.now()));   /* passo al formato nuovo */
  }
  try {
    if (!window.claude || !window.claude.use) return;
    const caps = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    const db = caps[0], user = caps[1];
    if (!db || !user) return;
    const id = await user.id(); if (!id) return;
    dbDoc = db.doc('data/users/' + id + '/plan');
    const snap = await dbDoc.get();
    if (snap.exists){
      const d = snap.data();
      if (d && d.json && (d.ts || 0) > Math.max(localTs, st.publishedTs) && !userEdited && applySaved(d)) statusMsg('Piantina caricata dal tuo account.');
      else if (d && localTs > (d.ts || 0) && !userEdited) saveNow();
    } else if (localTs && !userEdited) saveNow();
  } catch(e){}
}
$('save').addEventListener('click', saveNow);

/* ---------- salvataggio dentro il file (versione condivisa) ---------- */
/* Un unico file HTML con stile, codice, three.js e piantina dentro: si apre anche senza internet.
   Lo scheletro è il file unico costruito da Vite (dist/file/index.html, vedi vite.config.js): dal sito lo scarico,
   da un file già scaricato riuso la pagina stessa. In tutti e due i casi tolgo l'interfaccia già montata e la
   vecchia piantina e ci metto quella nuova. */
const FILE_URL = 'file/index.html';
async function fileSkeleton(){
  if (document.getElementById('plan-data')) return '<!doctype html>\n' + document.documentElement.outerHTML;
  return fetchText(new URL(FILE_URL, document.baseURI).href);
}
async function buildHtml(planObj, o){
  const json = JSON.stringify({ ts:Date.now(), plan:planObj, view:(o && o.view) ? 1 : undefined }).replace(/</g, '\\u003c');
  const doc = new DOMParser().parseFromString(await fileSkeleton(), 'text/html');
  if (!doc.getElementById('body-src') || !doc.querySelector('script[type="module"]')) throw new Error('scheletro del file non valido');
  /* nel body resta solo il modello dell'interfaccia (template) e il codice */
  [...doc.body.children].forEach(e => { if (e.id !== 'body-src' && e.tagName !== 'SCRIPT') e.remove(); });
  [...doc.body.attributes].forEach(a => doc.body.removeAttribute(a.name));      /* stato della pagina (data-editing, data-card…) */
  const old = doc.getElementById('plan-data'); if (old) old.remove();
  const pd = doc.createElement('script'); pd.id = 'plan-data'; pd.type = 'application/json'; pd.textContent = json;
  doc.body.appendChild(pd);
  return '<!doctype html>\n' + doc.documentElement.outerHTML + '\n';
}
async function fetchText(url){
  const r = await fetch(url, { cache:'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' ' + url);
  return r.text();
}
async function saveToFile(){
  if (!st.artifactApi){
    if (!ghAvailable()){ statusMsg('Da qui non si può aggiornare la piantina del sito: usa Esporta per conservarla.'); return; }
    if (!ghToken()){ showGhBox(true); return; }
    return saveToGitHub();
  }
  const b = $('saveFile'); b.disabled = true;
  statusMsg('Salvataggio nel file condiviso…');
  try {
    await saveNow();
    await st.artifactApi.publish(await buildHtml(st.plan));
    statusMsg('Salvato nel file condiviso. La pagina si ricarica.');
  } catch(e){
    b.disabled = false;
    const c = e && e.code;
    statusMsg(c === 'conflict' ? 'Nel frattempo è stata pubblicata un’altra versione: la pagina si ricarica.'
      : (c === 'not_writer' || c === 'not_granted' || c === 'not_declared' || c === 'capability_disabled' || c === 'capability_removed' || c === 'consent_required')
        ? 'Da questa vista non puoi salvare nel file condiviso. Le modifiche restano su questo dispositivo: usa Esporta per conservarle.'
      : c === 'too_large' ? 'La piantina è troppo grande per essere salvata nel file.'
      : 'Salvataggio non riuscito. Riprova fra poco.');
  }
}
$('saveFile').addEventListener('click', syncButton);

/* ---------- sincronizzazione fra dispositivi (GitHub) ----------
   Il sito pubblicato su GitHub Pages legge data/plan.json dal progetto su GitHub. Ogni dispositivo:
   - legge da solo la piantina più recente direttamente da GitHub (all'apertura, quando torni sulla pagina
     e ogni paio di minuti): non serve nessuna chiave, perché il progetto è pubblico;
   - se è collegato con una chiave personale (creata da chi possiede il progetto, solo per questo progetto,
     permesso Contents: Read and write) scrive lì le modifiche da solo, qualche secondo dopo che hai smesso di
     modificare. Se nel frattempo la piantina è cambiata altrove, unisco le due versioni (mergePlans).
   Un dispositivo già collegato collega gli altri con un codice QR che porta la chiave nel link (#collega=…):
   la parte dopo # non arriva a nessun server e la tolgo subito dalla barra degli indirizzi. */
const GH_KEY = 'piantina-github';
const GH_REPO = (() => {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  if (/\.github\.io$/.test(h) && seg) return { owner:h.split('.')[0], repo:seg };
  return { owner:'S-Pinto', repo:'PiantinaCasa' };
})();
const GH_PATH = 'data/plan.json', GH_BRANCH = 'main';
const PUSH_DELAY = 8000, PULL_EVERY = 120000;
const TOKEN_RE = /^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/;
/* nel file HTML scaricato la piantina è dentro il file: lì GitHub non c'entra */
function ghAvailable(){ return !document.getElementById('plan-data') && /^https?:$/.test(location.protocol); }
/* sincronizzazione automatica solo sul sito pubblicato (in locale e nelle prove si attiva con la chiave piantina-sync) */
function syncOn(){
  if (!ghAvailable()) return false;
  if (/\.github\.io$/.test(location.hostname)) return true;
  try { return !!localStorage.getItem('piantina-sync'); } catch(e){ return false; }
}
function ghToken(){ try { return localStorage.getItem(GH_KEY) || ''; } catch(e){ return ''; } }
function busyEditing(){ return !!st.drag || document.body.dataset.dragging === '1'; }
function showGhBox(on){
  $('ghbox').hidden = !on;
  if (on){
    $('qrbox').hidden = true;
    $('ghNew').href = 'https://github.com/settings/personal-access-tokens/new?name=PiantinaCasa+' + encodeURIComponent(deviceName())
      + '&description=' + encodeURIComponent('Salva la piantina 3D su tutti i dispositivi') + '&target_name=' + encodeURIComponent(GH_REPO.owner)
      + '&expires_in=none&contents=write';
    $('ghToken').value = ''; $('ghToken').focus();
  }
}
function deviceName(){
  const u = navigator.userAgent;
  return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Mac/.test(u) ? 'Mac' : /Windows/.test(u) ? 'PC' : 'dispositivo';
}
function b64encode(text){
  const bytes = new TextEncoder().encode(text); let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}
function b64decode(b64){
  const bin = atob(b64.replace(/\s/g, '')), bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}
/* etag: per i controlli periodici GitHub risponde 304 se nulla è cambiato (e non lo conta nei limiti) */
let ghEtag = '';
async function ghFetch(method, body, conditional){
  const url = 'https://api.github.com/repos/' + GH_REPO.owner + '/' + GH_REPO.repo + '/contents/' + GH_PATH + (method === 'GET' ? '?ref=' + GH_BRANCH : '');
  const headers = { 'Accept':'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28' };
  if (ghToken()) headers.Authorization = 'Bearer ' + ghToken();
  if (conditional && ghEtag) headers['If-None-Match'] = ghEtag;
  const r = await fetch(url, { method, cache:'no-store', headers, body:body ? JSON.stringify(body) : undefined });
  if (r.status === 304) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok){ const e = Object.assign(new Error(data.message || ('HTTP ' + r.status)), { status:r.status }); throw e; }
  if (method === 'GET') ghEtag = r.headers.get('ETag') || '';
  return data;
}
/* La piantina su GitHub contiene cose che questa versione dell'app non conosce (un dispositivo rimasto aperto da prima
   di un aggiornamento). Leggerla va bene, riscriverla le cancellerebbe per tutti: da qui non salvo più sul sito finché
   la pagina non viene ricaricata. Le modifiche restano sul dispositivo e si uniscono da sole dopo l'aggiornamento. */
let appVecchia = false, avvisato = false;
const MSG_VECCHIA = 'Questa app non è aggiornata: chiudila e riaprila per salvare su tutti i dispositivi. Le tue modifiche restano qui.';
function fermoVecchia(auto){
  pushWanted = false; clearTimeout(pushTimer);
  if (!ghToken()) return;                              /* dispositivo non collegato: tanto non scrive sul sito */
  if (!avvisato || !auto) flash(MSG_VECCHIA, 7000);
  avvisato = true; syncErr = MSG_VECCHIA;
}
function readRemote(cur){
  const grezza = JSON.parse(b64decode(cur.content || '')), remote = normalize(grezza), nuovo = sconosciuto(grezza);
  if (nuovo && !appVecchia) console.warn('La piantina su GitHub è di una versione più nuova dell’app:', nuovo);
  appVecchia = !!nuovo;
  if (!remote.walls.length) throw new Error('piantina vuota su GitHub');
  return remote;
}
/* Porta nella pagina una piantina arrivata da GitHub, unendola alle modifiche fatte qui e non ancora salvate per tutti */
function adoptRemote(remote, remoteJson){
  const mine = JSON.stringify(st.plan);
  let n = remote, merged = false;
  if (mine !== st.publishedJson && mine !== remoteJson){ n = mergePlans(normalize(JSON.parse(st.publishedJson)), st.plan, remote); merged = true; }
  storia.arrivo(st.publishedJson, remoteJson);
  st.publishedJson = remoteJson;
  const changed = JSON.stringify(n) !== mine;
  if (changed){ st.plan = n; rebuild(); validateSel(); st.overlayDirty = true; refreshProps(); }
  return { merged, changed };
}

let ghBusy = false, pulling = false, lastPull = 0, lastOk = 0, syncErr = '';
let pushTimer = null, pushWanted = false;
async function pullRemote(){
  if (!syncOn() || pulling || ghBusy) return;
  if (busyEditing()){ setTimeout(pullRemote, 3000); return; }
  pulling = true; lastPull = Date.now();
  try {
    const cur = await ghFetch('GET', null, true);
    syncErr = ''; lastOk = Date.now();
    if (!cur){ if (appVecchia) fermoVecchia(true); else pushRimaste(); return; }      /* 304: niente di nuovo */
    const remote = readRemote(cur), remoteJson = JSON.stringify(remote);
    if (appVecchia) fermoVecchia(true);
    if (remoteJson === st.publishedJson){ pushRimaste(); return; }
    if (busyEditing()){ ghEtag = ''; setTimeout(pullRemote, 3000); return; }
    const r = adoptRemote(remote, remoteJson);
    saveLocal(saveRecord(Date.now()));
    if (r.changed) flash(r.merged ? 'Sono arrivate modifiche da un altro dispositivo: le ho unite alle tue.'
                                  : 'Piantina aggiornata con le modifiche fatte su un altro dispositivo.', 4500);
    if (r.merged) schedulePush(1500);
    return r.changed;
  } catch(e){
    /* senza rete o con troppe richieste riprovo al prossimo giro, senza disturbare */
    syncErr = navigator.onLine === false ? 'Senza connessione: riprovo appena torna' : '';
    if (e && e.status !== 403 && navigator.onLine !== false) console.warn('Sincronizzazione: lettura non riuscita', e);
  } finally { pulling = false; updateFileNote(); }
}
/* modifiche rimaste solo qui (fatte senza rete, o con l'app da aggiornare, e poi chiusa): le salvo per tutti adesso */
function pushRimaste(){ if (!pushWanted && JSON.stringify(st.plan) !== st.publishedJson) schedulePush(1500); }
function schedulePush(ms){
  if (!syncOn() || !ghToken() || appVecchia) return;
  pushWanted = true; clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { if (busyEditing() || ghBusy || pulling) schedulePush(3000); else saveToGitHub(true); }, ms == null ? PUSH_DELAY : ms);
  syncState();
}
async function saveToGitHub(auto){
  if (ghBusy) return;
  ghBusy = true; clearTimeout(pushTimer); syncState();
  const b = $('saveFile');
  if (!auto){ b.disabled = true; statusMsg('Salvataggio sul sito…'); }
  try {
    for (let attempt = 0; attempt < 3; attempt++){
      const cur = await ghFetch('GET');
      const remote = readRemote(cur), remoteJson = JSON.stringify(remote);
      if (appVecchia){ fermoVecchia(auto); return; }
      let mine = st.plan, merged = false;
      const inizio = JSON.stringify(st.plan);
      /* qualcuno (un altro dispositivo, o un aggiornamento del sito) ha cambiato la piantina da quando l'hai aperta */
      if (remoteJson !== st.publishedJson && remoteJson !== JSON.stringify(st.plan)){
        mine = mergePlans(normalize(JSON.parse(st.publishedJson)), st.plan, remote); merged = true;
      }
      const text = planToJson(mine);
      if (JSON.stringify(normalize(JSON.parse(text))) === remoteJson){ finishGh(mine, remoteJson, merged, false, auto, inizio, remoteJson); return; }
      try {
        await ghFetch('PUT', { message:'Piantina: modifiche salvate dall’app (' + deviceName() + ')', content:b64encode(text), sha:cur.sha, branch:GH_BRANCH });
      } catch(e){ if ((e.status === 409 || e.status === 422) && attempt < 2) continue; throw e; }   /* scritta da un altro proprio ora: riprovo */
      ghEtag = '';
      finishGh(mine, JSON.stringify(normalize(JSON.parse(text))), merged, true, auto, inizio, remoteJson);
      return;
    }
  } catch(e){
    const s = e && e.status;
    if (s === 401){
      try { localStorage.removeItem(GH_KEY); } catch(_){}
      pushWanted = false;
      syncErr = 'La chiave di GitHub non funziona più: ricollega il dispositivo';
      if (auto) flash('La chiave di GitHub è scaduta o sbagliata: apri Opzioni › Collega questo dispositivo.', 6000);
      else { showGhBox(true); statusMsg('GitHub non accetta la chiave (scaduta o sbagliata). Creane una nuova e incollala qui.'); }
    }
    else if (s === 403 || s === 404){
      pushWanted = false;
      syncErr = 'La chiave non può scrivere in ' + GH_REPO.repo;
      statusMsg('La chiave non ha il permesso di scrivere in ' + GH_REPO.repo + ': in GitHub dalle «Contents: Read and write» su questo progetto.');
    }
    else {
      syncErr = navigator.onLine === false ? 'Senza connessione: salvo appena torna' : 'Salvataggio non riuscito: riprovo fra poco';
      if (!auto) statusMsg('Salvataggio sul sito non riuscito (' + (navigator.onLine === false ? 'manca la connessione' : (e && e.message) || 'errore') + '). Le modifiche restano su questo dispositivo: riprova fra poco.');
      if (pushWanted && navigator.onLine !== false){ ghBusy = false; schedulePush(30000); }
    }
  } finally { ghBusy = false; b.disabled = false; updateFileNote(); }
}
/* inizio: com'era qui la piantina quando ho cominciato a salvare; arrivata: quella trovata su GitHub */
function finishGh(plan, newPublished, merged, wrote, auto, inizio, arrivata){
  if (merged) storia.arrivo(st.publishedJson, arrivata);
  if (plan !== st.plan){
    /* se hai modificato ancora mentre salvavo, anche quelle modifiche vanno tenute */
    st.plan = JSON.stringify(st.plan) === inizio ? plan : mergePlans(normalize(JSON.parse(inizio)), st.plan, plan); rebuild(); validateSel(); st.overlayDirty = true; refreshProps(); }
  st.publishedJson = newPublished;
  pushWanted = JSON.stringify(st.plan) !== newPublished;   /* modificata ancora mentre salvavo: salvo di nuovo */
  if (pushWanted) schedulePush(2000);
  saveLocal(saveRecord(Date.now())); dirty = false;
  syncErr = ''; lastOk = Date.now();
  const t = new Date().toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  if (merged) flash('Sono arrivate modifiche da un altro dispositivo: le ho unite alle tue.', 4500);
  const msg = !wrote ? 'Il sito aveva già questa piantina.' : 'Salvato per tutti i dispositivi alle ' + t + '.';
  if (auto) $('status').textContent = msg; else statusMsg(msg);
  updateFileNote();
}
/* il pulsante principale del riquadro: collega questo dispositivo, oppure mostra il QR per collegarne un altro */
function syncButton(){
  if (st.artifactApi) return saveToFile();
  if (!ghAvailable()){ statusMsg('Da qui non si può aggiornare la piantina del sito: usa Esporta per conservarla.'); return; }
  if (!ghToken()){ showGhBox($('ghbox').hidden); return; }
  if (syncOn()) return showQr();
  return saveToGitHub(false);
}
function linkDevice(v){
  try { localStorage.setItem(GH_KEY, v); } catch(e){ statusMsg('Non riesco a ricordare la chiave su questo dispositivo.'); return false; }
  syncErr = '';
  /* le modifiche fatte qui prima di collegarlo vanno salvate per tutti */
  if (JSON.stringify(st.plan) !== st.publishedJson) schedulePush(500);
  updateFileNote(); return true;
}
/* aperto dal codice QR: #collega=<chiave> */
function linkFromUrl(){
  const m = location.hash.match(/[#&]collega=([^&]+)/);
  if (!m) return false;
  try { history.replaceState(null, '', location.pathname + location.search); } catch(e){}
  const v = decodeURIComponent(m[1]);
  if (!TOKEN_RE.test(v)){ setTimeout(() => flash('Il codice per collegare il dispositivo non è valido: rifallo dal computer.', 5000), 1500); return; }
  if (linkDevice(v)) setTimeout(() => flash('Dispositivo collegato: le modifiche fatte qui si salvano da sole per tutti.', 5000), 1500);
  return true;
}
window.addEventListener('hashchange', () => { if (st.plan) linkFromUrl(); });
function linkUrl(){ return location.origin + location.pathname + '#collega=' + encodeURIComponent(ghToken()); }
async function showQr(){
  $('ghbox').hidden = true;
  const box = $('qrbox'); if (!box.hidden){ box.hidden = true; return; }
  box.hidden = false; $('qrImg').textContent = 'Preparo il codice…';
  try {
    const mod = await import('qrcode-generator');
    const qr = mod.default(0, 'M'); qr.addData(linkUrl()); qr.make();
    const img = new Image(); img.alt = 'Codice QR per collegare un altro dispositivo'; img.src = qr.createDataURL(6, 2);
    $('qrImg').textContent = ''; $('qrImg').appendChild(img);
  } catch(e){ $('qrImg').textContent = 'Non riesco a creare il codice QR (serve internet). Usa «Copia il link» e aprilo sull’altro dispositivo.'; }
}
$('qrCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(linkUrl()); flash('Link copiato: aprilo sull’altro dispositivo, senza inviarlo ad altri.', 4000); }
  catch(e){ flash('Non riesco a copiare il link da qui.', 3000); }
});
$('qrClose').addEventListener('click', () => { $('qrbox').hidden = true; });
$('ghLink').addEventListener('click', () => {
  const v = $('ghToken').value.trim();
  if (!TOKEN_RE.test(v)){ statusMsg('Questa non sembra una chiave di GitHub: inizia con github_pat_.'); return; }
  if (!linkDevice(v)) return;
  showGhBox(false);
  if (syncOn()){ flash('Dispositivo collegato: le modifiche si salvano da sole per tutti.', 4000); saveToGitHub(true); }
  else saveToGitHub(false);
});
$('ghCancel').addEventListener('click', () => showGhBox(false));
$('syncNow').addEventListener('click', async () => {
  if (ghToken() && pushWanted) await saveToGitHub(false);
  else { ghEtag = ''; if (!await pullRemote()) flash(syncErr || 'Fatto: hai già la piantina più recente.', 2500); }
});
$('ghForget').addEventListener('click', () => {
  try { localStorage.removeItem(GH_KEY); } catch(e){}
  pushWanted = false; clearTimeout(pushTimer); $('qrbox').hidden = true;
  flash('Dispositivo scollegato: le modifiche fatte qui restano solo qui.', 3500); updateFileNote();
});

/* ---------- scarica un file HTML da inviare ---------- */
async function downloadHtml(){
  let html;
  try { html = await buildHtml(st.plan, { view:$('optViewOnly').checked }); }
  catch(e){ console.error(e); statusMsg('Non riesco a preparare il file: serve la connessione al sito.'); return; }
  const name = 'piantina-via-verona.html';
  try {
    const dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null;
    if (dl){ await dl.save({ filename:name, data:html }); statusMsg('File pronto: allegalo a una mail.'); return; }
  } catch(e){ if (e && e.code === 'declined') return; }
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([html], { type:'text/html' })); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    statusMsg('File scaricato: allegalo a una mail.');
  } catch(e){ statusMsg('Non riesco a scaricare il file da qui.'); }
}
$('dlfile').addEventListener('click', downloadHtml);
/* Da chiamare dopo aver caricato la piantina: nel file "solo da guardare" niente strumenti */
function initFileUi(){ if (st.viewOnlyFile){ $('btnEdit').hidden = true; $('dlbox').hidden = true; } }
async function initArtifact(){
  try {
    if (!window.claude || !window.claude.use){ st.artifactApi = false; }
    else { const a = await window.claude.use('artifact'); st.artifactApi = a || false; }
  } catch(e){ st.artifactApi = false; }
  updateFileNote();
}

function openDlg(text){ $('dlgtext').value = text; $('dlg').hidden = false; $('dlgtext').focus(); }
$('dlgclose').addEventListener('click', () => { $('dlg').hidden = true; });
$('dlgcopy').addEventListener('click', async () => {
  const ta = $('dlgtext'); ta.select();
  try { await navigator.clipboard.writeText(ta.value); statusMsg('Testo copiato.'); }
  catch(e){ try { document.execCommand('copy'); statusMsg('Testo copiato.'); } catch(_){} }
});
function importText(text){
  let n = null;
  try { n = normalize(JSON.parse(text)); } catch(e){}
  if (!n || !n.walls.length){ statusMsg('Il testo non è una piantina valida.'); return false; }
  const before = JSON.stringify(st.plan);
  st.plan = n; st.sel = null; pushUndo(before); rebuild(); st.overlayDirty = true; refreshProps();
  statusMsg('Piantina importata.'); return true;
}
$('dlgapply').addEventListener('click', () => { if (importText($('dlgtext').value)) $('dlg').hidden = true; });
$('text').addEventListener('click', () => openDlg(planToJson(st.plan)));
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const r = new FileReader(); r.onload = () => importText(String(r.result)); r.readAsText(f); e.target.value = '';
});
$('export').addEventListener('click', async () => {
  const data = planToJson(st.plan);
  try {
    const dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null;
    if (dl){ await dl.save({ filename:'piantina-via-verona.json', data:data }); statusMsg('Piantina esportata.'); return; }
  } catch(e){ if (e && e.code === 'declined') return; }
  openDlg(data);
});
let resetArmed = false;
$('reset').addEventListener('click', () => {
  const b = $('reset');
  if (!resetArmed){
    resetArmed = true; b.textContent = 'Confermi?';
    setTimeout(() => { resetArmed = false; b.textContent = 'Ripristina'; }, 3500); return;
  }
  resetArmed = false; b.textContent = 'Ripristina';
  const before = JSON.stringify(st.plan);
  st.plan = normalize(JSON.parse(st.publishedJson)); st.sel = null; pushUndo(before); rebuild(); st.overlayDirty = true; refreshProps();
  statusMsg('Piantina originale ripristinata. Puoi ancora annullare.');
});

export { flushSave, initArtifact, initFileUi, initStorage, scheduleSave };
