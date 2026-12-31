import { $, st } from './core.js';
import { avviso, chiedi } from './dom.js';
import { activeVar, conVersione, contenuto, mergePlans, normalize, planToJson, sconosciuto } from './model.js';
import { TANTE, componi, leggiModifiche, scriviModifiche } from './delta.js';
import { ricomponi } from './link.js';
import { storia } from './storia.js';
import { rebuild } from './build.js';
import { flash, pushUndo, validateSel } from './editor.js';
import { refreshProps } from './props.js';
import { apri } from './pannello.js';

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
/* quieto: messaggi di routine (salvato alle…), si leggono nel menu e non compaiono sulla casa */
function statusMsg(t, quieto){
  $('status').textContent = t;
  /* la riga di stato sta nelle Impostazioni: se sono chiuse il messaggio compare in basso per qualche secondo */
  if (!quieto && t && ($('status').hidden || $('menu').hidden)) flash(t, 3500);
}
/* La piantina pubblicata, come contenuto: i confronti non dipendono dall'ordine dei campi né dalla versione che si guarda */
let pubTesto = '', pubCont = '';
function contPub(){ if (pubTesto !== st.publishedJson || !pubCont){ pubTesto = st.publishedJson; pubCont = contenuto(leggi(pubTesto)); } return pubCont; }
const leggi = json => normalize(JSON.parse(json));
const daSalvare = () => contenuto(st.plan) !== contPub();
/* cambia la piantina in uso con una arrivata da fuori (salvataggio, altro dispositivo, altra scheda) */
function mostra(n){ st.plan = n; rebuild(); validateSel(); st.overlayDirty = true; refreshProps(); }
function updateFileNote(){
  const gh = !st.artifactApi && ghAvailable(), sync = gh && syncOn(), tok = gh && !!ghToken();
  const same = !daSalvare();
  let note, btn = 'Salva per tutti i dispositivi';
  if (sync){
    btn = tok ? 'Collega un altro tuo dispositivo' : 'Collega questo dispositivo';
    note = tok ? 'Le modifiche fatte qui si salvano da sole su tutti i dispositivi, e quelle fatte altrove arrivano qui da sole.'
               : 'Serve solo sui dispositivi da cui modifichi tu, una volta sola. Finché non lo colleghi, le modifiche fatte qui restano qui; quelle dei dispositivi collegati arrivano lo stesso.';
  } else note = st.artifactApi === false && !gh
    ? 'Le modifiche si salvano da sole su questo dispositivo. Da qui non si può aggiornare la piantina del sito: usa «Scarica una copia» per portarle altrove.'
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
  if (!sync){ segno('ok', 'Salvato qui'); return; }
  const t = ts => new Date(ts).toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  let s = 'ok', txt;
  if (syncErr){ s = 'err'; txt = syncErr; }
  else if (ghBusy || pushWanted && tok){ s = 'wait'; txt = 'Salvataggio per tutti i dispositivi…'; }
  else if (!tok && daSalvare()){ s = 'wait'; txt = 'Modifiche solo su questo dispositivo'; }
  else txt = lastOk ? 'Uguale su tutti i dispositivi (controllato alle ' + t(lastOk) + ')' : 'Controllo le novità…';
  $('syncDot').dataset.s = s; $('syncText').textContent = txt;
  segno(s, syncErr ? 'Non salvato' : s === 'ok' ? 'Salvato' : tok ? 'Salvo…' : 'Solo su questo dispositivo', txt);
}
/* lo stesso, in breve, nella barra in alto */
function segno(s, breve, lungo){ $('btnSalv').dataset.s = s; $('salvTxt').textContent = breve; $('btnSalv').title = lungo || 'Le modifiche si salvano da sole'; }
function scheduleSave(){
  if (st.ospite) return;                                 /* si guarda e basta: niente si salva, né qui né sul sito */
  updateFileNote();
  userEdited = true; dirty = true; statusMsg('Modifiche non ancora salvate…', true);
  clearTimeout(saveTimer); saveTimer = setTimeout(saveNow, 400);
  schedulePush();
}
/* prev: la piantina che il sito (GitHub Pages) mostrava all'apertura, quando quella vera su GitHub è già più nuova.
   Il sito si aggiorna qualche minuto dopo un salvataggio: finché mostra ancora quella, non va presa per una novità
   da unire, o annullerebbe le modifiche. */
let pagesJson = null;
let pubTs = 0;                                           /* quando ho saputo della piantina pubblicata (per le altre schede) */
function pubblicata(json, dove){ st.publishedJson = json; online = dove || null; pubTs = Date.now(); }
function saveRecord(ts){
  const prev = pagesJson && pagesJson !== st.publishedJson ? pagesJson : undefined;
  return { ts:ts, json:JSON.stringify(st.plan), base:st.publishedJson, key:st.planKey, prev:prev, pts:pubTs || undefined, onl:online || undefined };
}
/* ---------- due schede aperte ----------
   Tutte le schede dello stesso browser usano lo stesso salvataggio. Se nel frattempo ne ha scritto uno un'altra scheda, prima
   di scrivere il mio unisco le sue modifiche alle mie. ultimo: il salvataggio che questa scheda conosce già. */
let ultimo = { raw:'', json:'' };
function altraScheda(){
  let raw = null; try { raw = localStorage.getItem(storageKey()); } catch(e){}
  if (!raw || raw === ultimo.raw) return null;
  try {
    const o = JSON.parse(raw), loro = leggi(o.json), base = leggi(ultimo.json || st.publishedJson);
    return loro.walls.length ? { raw, o, loro, base } : null;
  } catch(e){ return null; }
}
/* restituisce true se anche qui c'erano modifiche, e quindi il risultato va salvato */
function unisciScheda(a){
  const mie = contenuto(st.plan), cb = contenuto(a.base), cl = contenuto(a.loro), mia = mie !== cb && mie !== cl;
  if (cl !== cb){
    storia.arrivo(JSON.stringify(a.base), JSON.stringify(a.loro));
    if (cl !== mie) mostra(mia ? mergePlans(a.base, st.plan, a.loro) : conVersione(a.loro, st.plan.active));
  }
  if (a.o.base && (a.o.pts || 0) > pubTs){ st.publishedJson = a.o.base; online = a.o.onl || null; pubTs = a.o.pts; ghEtag = ''; }
  ultimo = { raw:a.raw, json:a.o.json };
  return mia;
}
function guardaAltraScheda(){
  if (busyEditing()){ setTimeout(guardaAltraScheda, 500); return; }
  const a = altraScheda(); if (!a) return;
  if (unisciScheda(a)) saveNow();
  updateFileNote();
}
window.addEventListener('storage', e => {
  if (!st.plan) return;
  if (st.ospite) return;
  if (e.key === storageKey()) guardaAltraScheda();
  else if (e.key === GH_KEY){ if (ghToken()) chiaveBuona(); updateFileNote(); }
});
function saveLocal(ts){
  if (st.ospite) return null;                            /* sullo stesso dispositivo possono esserci modifiche vere: non le tocco */
  const a = altraScheda(), preso = busyEditing();
  if (a && !preso) unisciScheda(a);
  const rec = saveRecord(ts);
  /* a metà di un trascinamento non cambio la piantina sotto il dito: unisco solo quello che scrivo */
  if (a && preso) rec.json = JSON.stringify(mergePlans(a.base, st.plan, a.loro));
  const raw = JSON.stringify(rec);
  let ok = false;
  try { localStorage.setItem(storageKey(), raw); ok = true; }
  catch(e){
    /* spazio pieno: tolgo i salvataggi vecchi e riprovo */
    try { oldKeys().forEach(k => localStorage.removeItem(k)); localStorage.setItem(storageKey(), raw); ok = true; } catch(_){}
  }
  if (ok){ if (!(a && preso)) ultimo = { raw, json:rec.json }; avviso('locale', ''); }
  else avviso('locale', 'Questo dispositivo non riesce a salvare le modifiche: la memoria del browser è piena o bloccata. Scarica una copia per non perderle.', 'Scarica una copia', esporta);
  return ok ? rec : null;
}
let durevole = false;
async function saveNow(){
  clearTimeout(saveTimer);
  if (busyEditing()){ saveTimer = setTimeout(saveNow, 400); return; }      /* a gesto finito */
  /* chiedo al browser di non cancellare i salvataggi quando gli serve spazio */
  if (!durevole && userEdited){ durevole = true; try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch(e){} }
  const local = saveLocal(Date.now());
  dirty = false;
  let remote = false;
  if (dbDoc){ try { await dbDoc.set(saveRecord(Date.now())); remote = true; } catch(e){} }
  const t = new Date().toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  const v = activeVar(st.plan), vn = (v && st.plan.variants.length > 1) ? ' (versione «' + v.name + '»)' : '';
  statusMsg(remote ? 'Salvato alle ' + t + ' sul tuo account' + vn + '.'
          : local  ? 'Salvato alle ' + t + ' su questo dispositivo' + vn + '.'
                   : 'Non sono riuscito a salvare. Usa «Scarica una copia» per conservare la piantina.', true);
}
/* salvataggio immediato quando la pagina va in secondo piano o si chiude (sul telefono il timer non partirebbe più) */
/* esco: la pagina sta per chiudersi o andare in secondo piano */
function flushSave(esco){
  if (dirty){ clearTimeout(saveTimer); saveLocal(Date.now()); dirty = false; if (dbDoc) dbDoc.set(saveRecord(Date.now())).catch(() => {}); }
  /* sul telefono la pagina può fermarsi appena va in secondo piano: salvo subito per tutti i dispositivi */
  if (pushWanted && !busyEditing()){ clearTimeout(pushTimer); saveToGitHub(true, esco === true); }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushSave(true);
  else if (Date.now() - lastPull > 5000) pullRemote();
});
window.addEventListener('pagehide', () => flushSave(true));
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
    const mine = leggi(o.json);
    if (!mine.walls.length) return false;
    const stessa = json => json === st.publishedJson || contenuto(leggi(json)) === contPub();
    let n = mine, merged = false;
    if (o.base && (st.pubIncerta || o.prev && stessa(o.prev))){
      /* salvato sul sito, ma il sito mostra ancora la versione di prima (o non sono riuscito a leggere le ultime modifiche):
         tengo la mia e ricordo da dove viene */
      st.publishedJson = o.base; online = o.onl || null; pubTs = o.pts || 0;
    } else if (!o.base || !stessa(o.base)){
      n = mergePlans(o.base ? leggi(o.base) : null, mine, leggi(st.publishedJson)); merged = contenuto(n) !== contenuto(mine);
    }
    mostra(n);
    if (merged) setTimeout(() => flash('La piantina è stata aggiornata: ho unito le novità alle tue modifiche.', 5000), 1500);
    return true;
  } catch(e){ console.error('Salvataggio non applicato', e); return false; }
}
function readLocal(){
  let best = null;
  try { const raw = localStorage.getItem(storageKey()); if (raw){ best = JSON.parse(raw); ultimo = { raw, json:(best && best.json) || '' }; } } catch(e){}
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
  if (!st.ospite) linkFromUrl();
  let localTs = 0;
  if (syncOn()){
    /* subito dopo l'apertura chiedo a GitHub la piantina più recente (il sito può essere indietro di qualche minuto) */
    setTimeout(pullRemote, 300);
    setInterval(() => { if (document.visibilityState === 'visible' && Date.now() - lastPull > (st.ospite ? PULL_OSPITE : PULL_EVERY)) pullRemote(); }, 20000);
    window.addEventListener('online', () => { pullRemote(); if (pushWanted) schedulePush(500); });
  }
  updateFileNote();
  if (st.ospite) return;
  const lo = readLocal();
  if (lo && (lo.ts || 0) > st.publishedTs && applySaved(lo)){
    localTs = lo.ts || 0;
    if (!lo.key) saveLocal(localTs || Date.now());   /* passo al formato nuovo */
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
    if (!ghAvailable()){ statusMsg('Da qui non si può aggiornare la piantina del sito: usa «Scarica una copia» per conservarla.'); return; }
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
        ? 'Da questa vista non puoi salvare nel file condiviso. Le modifiche restano su questo dispositivo: usa «Scarica una copia» per conservarle.'
      : c === 'too_large' ? 'La piantina è troppo grande per essere salvata nel file.'
      : 'Salvataggio non riuscito. Riprova fra poco.');
  }
}
$('saveFile').addEventListener('click', syncButton);

/* ---------- sincronizzazione fra dispositivi (GitHub) ----------
   Il sito pubblicato su GitHub Pages legge la casa dal progetto su GitHub: data/plan.json più data/modifiche.json (delta.js).
   Ogni dispositivo:
   - legge da solo la piantina più recente direttamente da GitHub (all'apertura, quando torni sulla pagina
     e ogni paio di minuti): non serve nessuna chiave, perché il progetto è pubblico;
   - se è collegato con una chiave personale (creata da chi possiede il progetto, solo per questo progetto,
     permesso Contents: Read and write) scrive da solo in modifiche.json quello che è cambiato, qualche secondo dopo che hai smesso di
     modificare. Se nel frattempo la piantina è cambiata altrove, unisco le due versioni (mergePlans).
   Un dispositivo già collegato collega gli altri con un codice QR che porta la chiave nel link (#collega=…):
   la parte dopo # non arriva a nessun server e la tolgo subito dalla barra degli indirizzi. */
const GH_KEY = 'piantina-github';
const GH_REPO = (() => {
  const h = location.hostname, seg = location.pathname.split('/').filter(Boolean)[0];
  if (/\.github\.io$/.test(h) && seg) return { owner:h.split('.')[0], repo:seg };
  return { owner:'S-Pinto', repo:'PiantinaCasa' };
})();
const GH_DIR = 'data', PIANO = 'plan.json', MODIFICHE = 'modifiche.json', GH_BRANCH = 'main';
const PUSH_DELAY = 8000, PULL_EVERY = 120000;
/* chi guarda non ha una chiave: GitHub gli concede 60 richieste l'ora, da dividere con tutti i telefoni della stessa casa */
const PULL_OSPITE = 300000;
const TOKEN_RE = /^(github_pat_|ghp_|gho_)[A-Za-z0-9_]{20,}$/;
/* nel file HTML scaricato la piantina è dentro il file: lì GitHub non c'entra */
function ghAvailable(){ return !document.getElementById('plan-data') && /^https?:$/.test(location.protocol); }
/* sincronizzazione automatica solo sul sito pubblicato (in locale e nelle prove si attiva con la chiave piantina-sync) */
function syncOn(){
  if (!ghAvailable() || st.ospite && !st.ospite.viva) return false;
  if (/\.github\.io$/.test(location.hostname)) return true;
  try { return !!localStorage.getItem('piantina-sync'); } catch(e){ return false; }
}
function ghToken(){ if (st.ospite) return ''; try { return localStorage.getItem(GH_KEY) || ''; } catch(e){ return ''; } }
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
/** i codici git di plan.json (p) e modifiche.json (m, vuoto se non c'è) che insieme danno st.publishedJson
    @type {{ p:string, m:string } | null} */
let online = null;
/* i file già letti, per codice git: il contenuto legato a un codice non cambia mai */
const testi = new Map();
function ricordaTesto(sha, testo){ testi.delete(sha); testi.set(sha, testo); if (testi.size > 6) testi.delete(testi.keys().next().value); }
/** @param {string} dove la parte dell'indirizzo dopo il nome del progetto
    @param {{ body?:any, conditional?:boolean, esco?:boolean }} [o] */
async function ghFetch(method, dove, o = {}){
  const { body, conditional, esco } = o;
  const url = 'https://api.github.com/repos/' + GH_REPO.owner + '/' + GH_REPO.repo + '/' + dove;
  const headers = { 'Accept':'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28' };
  const tok = ghToken(); if (tok) headers.Authorization = 'Bearer ' + tok;
  if (conditional && ghEtag) headers['If-None-Match'] = ghEtag;
  /* keepalive: la richiesta arriva in fondo anche se la pagina si chiude (il browser la accetta fino a 64 KB) */
  const r = await fetch(url, { method, cache:'no-store', headers, body:body ? JSON.stringify(body) : undefined, keepalive:!!esco });
  if (r.status === 304) return null;
  const data = await r.json().catch(() => ({}));
  if (!r.ok){
    /* 403 vuol dire sia «troppe richieste» sia «non hai il permesso»: li distinguono le intestazioni */
    const limite = r.status === 429 || r.status === 403 && (r.headers.get('X-RateLimit-Remaining') === '0' || r.headers.has('Retry-After') || /rate limit|abuse/i.test(data.message || ''));
    const reset = Number(r.headers.get('X-RateLimit-Reset')) * 1000 - Date.now(), dopo = Number(r.headers.get('Retry-After')) * 1000;
    throw Object.assign(new Error(data.message || ('HTTP ' + r.status)), { status:r.status, limite, attesa:Math.min(3600000, Math.max(60000, dopo || reset || 0)), tok });
  }
  if (conditional) ghEtag = r.headers.get('ETag') || '';
  return data;
}
/* il file che aveva quel codice, anche se nel frattempo è cambiato */
async function fileCon(sha){
  if (!testi.has(sha)){
    const d = await ghFetch('GET', 'git/blobs/' + sha).catch(e => { throw e.status === 404 ? new Error('manca il file ' + sha) : e; });
    ricordaTesto(sha, b64decode(d.content || ''));
  }
  const t = testi.get(sha); ricordaTesto(sha, t);      /* usato adesso: è l'ultimo da dimenticare */
  return t;
}
/* I codici dei due file, con una richiesta sola: poi si scaricano solo quelli cambiati. null: niente di nuovo */
async function codiciOnline(conditional, ref = GH_BRANCH){
  const l = await ghFetch('GET', 'contents/' + GH_DIR + '?ref=' + ref, { conditional }); if (!l) return null;
  const sha = n => { const f = Array.isArray(l) && l.find(f => f.name === n); return f ? f.sha : ''; }, p = sha(PIANO);
  if (!p) throw new Error('piantina assente su GitHub');
  return { p, m:sha(MODIFICHE) };
}
const casaOnline = async c => componi({ sha:c.p, testo:await fileCon(c.p) }, c.m ? await fileCon(c.m) : '', fileCon);
async function scriviFile(nome, testo, sha, messaggio, esco){
  const content = b64encode(testo);
  const r = await ghFetch('PUT', 'contents/' + GH_DIR + '/' + nome,
    { body:{ message:'Piantina: ' + messaggio + ' (' + deviceName() + ')', content, sha:sha || undefined, branch:GH_BRANCH }, esco:esco && content.length < 64000 });
  const nuovo = r && r.content && r.content.sha || '';
  if (nuovo) ricordaTesto(nuovo, testo);
  return nuovo;
}
/* La piantina su GitHub contiene cose che questa versione dell'app non conosce (un dispositivo rimasto aperto da prima
   di un aggiornamento). Leggerla va bene, riscriverla le cancellerebbe per tutti: da qui non salvo più sul sito finché
   la pagina non viene ricaricata. Le modifiche restano sul dispositivo e si uniscono da sole dopo l'aggiornamento. */
let appVecchia = false, avvisato = false;
const MSG_VECCHIA = 'Questa app non è aggiornata: chiudila e riaprila per salvare su tutti i dispositivi. Le tue modifiche restano qui.';
function fermoVecchia(auto){
  pushWanted = false; clearTimeout(pushTimer);
  if (!ghToken()) return;                              /* dispositivo non collegato: tanto non scrive sul sito */
  if (avvisato && !auto) flash(MSG_VECCHIA, 7000);
  avvisato = true; syncErr = MSG_VECCHIA;
  avviso('sync', MSG_VECCHIA, 'Ricarica', () => location.reload());
}
async function readRemote(c){
  const casa = await casaOnline(c);
  if (casa.ignoto && !appVecchia) console.warn('La piantina su GitHub è di una versione più nuova dell’app:', casa.ignoto);
  appVecchia = !!casa.ignoto;
  let remote = normalize(casa.pianta);
  if (st.ospite && !st.ospite.prezzi) remote = normalize(senzaPrezzi(remote));
  if (!remote.walls.length) throw new Error('piantina vuota su GitHub');
  return remote;
}
/* Porta nella pagina una piantina arrivata da GitHub, unendola alle modifiche fatte qui e non ancora salvate per tutti.
   La versione di arredo che si sta guardando resta quella di questo dispositivo. */
function adoptRemote(remote, dove){
  const mine = contenuto(st.plan), loro = contenuto(remote), merged = mine !== contPub() && mine !== loro;
  const n = merged ? mergePlans(leggi(st.publishedJson), st.plan, remote) : conVersione(remote, st.plan.active);
  const remoteJson = JSON.stringify(remote);
  storia.arrivo(st.publishedJson, remoteJson);
  pubblicata(remoteJson, dove);
  const changed = contenuto(n) !== mine;
  if (changed) mostra(n);
  return { merged, changed };
}

let ghBusy = false, pulling = false, lastPull = 0, lastOk = 0, syncErr = '', chiaveKo = '', pausaFino = 0;
let pushTimer = null, pushWanted = false;
const tuttoBene = () => { syncErr = chiaveKo; lastOk = Date.now(); };
function chiaveBuona(){ chiaveKo = syncErr = ''; avviso('sync', ''); }
/* La chiave non va più: il dispositivo continua a ricevere le modifiche degli altri, ma deve dire chiaro che le sue non partono */
function chiavePersa(testo){
  pushWanted = false; clearTimeout(pushTimer);
  syncErr = chiaveKo = testo;
  avviso('sync', testo + ' Le modifiche fatte qui restano solo su questo dispositivo.', 'Ricollega', () => { apri('menu'); showGhBox(true); });
}
/* cosa dire e quando riprovare dopo un errore di GitHub, uguale per letture e scritture */
function erroreGh(e, scrivo){
  const s = e && e.status;
  if (e && e.vecchia){ appVecchia = true; fermoVecchia(true); return; }
  if (s === 401 && e.tok){
    try { if (ghToken() === e.tok) localStorage.removeItem(GH_KEY); } catch(_){}
    chiavePersa('La chiave di GitHub non funziona più (scaduta o eliminata).');
  }
  else if (e && e.limite){ syncErr = 'GitHub chiede di aspettare un po’: riprovo da solo'; pausaFino = Date.now() + e.attesa; }
  else if (scrivo && (s === 403 || s === 404)) chiavePersa('La chiave non ha il permesso di scrivere in ' + GH_REPO.repo + ' (serve «Contents: Read and write»).');
  else syncErr = navigator.onLine === false ? (scrivo ? 'Senza connessione: salvo appena torna' : 'Senza connessione: riprovo appena torna')
    : scrivo ? 'Salvataggio non riuscito: riprovo fra poco' : 'GitHub non risponde: riprovo da solo';
}
/* ---------- per il link solo da guardare (condividi.js) ---------- */
/* il sito ha già tutto quello che si vede qui? Se il dispositivo è collegato, prima ci salvo le ultime modifiche */
async function inPari(){
  if (!syncOn()) return false;
  for (let i = 0; i < 60 && (ghBusy || pulling || busyEditing()); i++) await new Promise(r => setTimeout(r, 250));
  await pullRemote();
  if (ghToken() && daSalvare() && !appVecchia) await saveToGitHub(true);
  return !syncErr && !appVecchia && !daSalvare();
}
/** la casa su GitHub com'è adesso, come testo, con il codice da cui ritrovarla; null se non riesco a leggerla (il link allora porta tutta la casa) */
async function fileOnline(){
  if (Date.now() < pausaFino) return null;
  try {
    const c = await codiciOnline(), casa = await casaOnline(c);
    return casa.testo ? { sha:c.m && leggiModifiche(await fileCon(c.m)) ? c.m : c.p, testo:casa.testo } : { sha:c.p, testo:await fileCon(c.p) };
  } catch(e){ return null; }
}
/* il testo legato a un codice; se è un elenco di modifiche, la casa che ne viene fuori */
async function blobOnline(sha){
  const t = await fileCon(sha), o = JSON.parse(t);
  return o && o.b && Array.isArray(o.r) ? ricomponi(await fileCon(o.b), o.r) : t;
}
/* ---------- la storia: ogni salvataggio è un commit ---------- */
/** @returns {Promise<{ id:string, quando:number, dispositivo:string, app:boolean }[]>} dal più recente, 30 per pagina; app: false se viene dal codice */
async function elencoSalvataggi(pagina = 1){
  const l = await ghFetch('GET', 'commits?path=' + GH_DIR + '&sha=' + GH_BRANCH + '&per_page=30&page=' + pagina);
  return l.map(c => {
    const m = /^Piantina: .*\((.+)\)$/.exec(c.commit.message.split('\n')[0]);
    return { id:c.sha, quando:Date.parse(c.commit.committer.date), dispositivo:m ? m[1] : '', app:!!m };
  });
}
/** la casa com'era dopo quel salvataggio */
async function piantinaDel(id){
  const p = normalize((await casaOnline(await codiciOnline(false, id))).pianta);
  return st.ospite && !st.ospite.prezzi ? normalize(senzaPrezzi(p)) : p;
}
/* 'novita' se è arrivato qualcosa, 'ok' se era già tutto uguale, '' se non sono riuscito a controllare */
async function pullRemote(){
  if (!syncOn() || pulling || ghBusy) return '';
  if (busyEditing()){ setTimeout(pullRemote, 3000); return ''; }
  if (Date.now() < pausaFino) return '';
  pulling = true; lastPull = Date.now();
  let ancora = false;
  try {
    const cur = await codiciOnline(true);
    tuttoBene();
    if (!cur){ if (appVecchia) fermoVecchia(true); else pushRimaste(); return 'ok'; }      /* 304: niente di nuovo */
    const remote = await readRemote(cur);
    if (appVecchia) fermoVecchia(true);
    if (contenuto(remote) === contPub()){ online = cur; pushRimaste(); return 'ok'; }
    if (busyEditing()){ ghEtag = ''; setTimeout(pullRemote, 3000); return ''; }
    const r = adoptRemote(remote, cur);
    saveLocal(Date.now());
    if (r.changed) flash(st.ospite ? 'La casa è appena stata aggiornata.' : r.merged ? 'Sono arrivate modifiche da un altro dispositivo: le ho unite alle tue.'
                                  : 'Piantina aggiornata con le modifiche fatte su un altro dispositivo.', 4500);
    if (r.merged) schedulePush(1500);
    return r.changed ? 'novita' : 'ok';
  } catch(e){
    ghEtag = '';      /* l'elenco può essere arrivato e i file no: il prossimo controllo non deve rispondere «già visto» */
    /* senza rete o con troppe richieste riprovo al prossimo giro, senza disturbare */
    erroreGh(e, false);
    ancora = !!(e && e.status === 401 && e.tok);          /* il progetto si legge anche senza chiave: riprovo subito così */
    if (e && !e.status && navigator.onLine !== false) console.warn('Sincronizzazione: lettura non riuscita', e);
    return '';
  } finally { pulling = false; updateFileNote(); if (ancora) setTimeout(pullRemote, 100); }
}
/* modifiche rimaste solo qui (fatte senza rete, o con l'app da aggiornare, e poi chiusa): le salvo per tutti adesso */
function pushRimaste(){ if (!pushWanted && daSalvare()) schedulePush(1500); }
function schedulePush(ms){
  if (!syncOn() || !ghToken() || appVecchia) return;
  clearTimeout(pushTimer);
  /* niente da salvare: hai solo guardato un'altra versione, o annullato quello che avevi fatto */
  if (!ghBusy && !daSalvare()){ pushWanted = false; syncState(); return; }
  pushWanted = true;
  if (Date.now() + (ms == null ? PUSH_DELAY : ms) < pausaFino) ms = pausaFino - Date.now();
  pushTimer = setTimeout(() => { if (busyEditing() || ghBusy || pulling) schedulePush(3000); else saveToGitHub(true); }, ms == null ? PUSH_DELAY : ms);
  syncState();
}
/* aspetta la fine del trascinamento: una piantina arrivata a metà gesto cambierebbe sotto il dito, e Annulla la cancellerebbe */
async function gestoFinito(){ while (busyEditing()) await new Promise(r => setTimeout(r, 120)); }
/* esco: la pagina si sta chiudendo. Non c'è tempo per leggere prima e scrivere poi: scrivo subito sopra l'ultima versione che
   conosco. Se nel frattempo è cambiata GitHub rifiuta, e le modifiche partono alla prossima apertura. */
async function saveToGitHub(auto, esco){
  if (ghBusy) return;
  ghBusy = true; clearTimeout(pushTimer); syncState();
  const b = $('saveFile');
  if (!auto){ b.disabled = true; statusMsg('Salvataggio sul sito…'); }
  try {
    for (let attempt = 0; attempt < 3; attempt++){
      let dove = online, remote = null;
      const diretto = esco && !attempt && !!dove && testi.has(dove.p) && !appVecchia;
      if (diretto) remote = leggi(st.publishedJson);
      else { dove = await codiciOnline(); remote = await readRemote(dove); if (appVecchia){ fermoVecchia(auto); return; } }
      let mine = st.plan, merged = false;
      const inizio = JSON.stringify(st.plan), arrivata = JSON.stringify(remote), cr = contenuto(remote), cm = contenuto(mine);
      /* qualcuno (un altro dispositivo, o un aggiornamento del sito) ha cambiato la piantina da quando l'hai aperta */
      if (cr !== contPub() && cr !== cm){ mine = mergePlans(leggi(st.publishedJson), mine, remote); merged = true; }
      if (contenuto(mine) === cr){ await gestoFinito(); finishGh(mine, arrivata, merged, false, auto, inizio, arrivata, dove); return; }
      /* nel file condiviso la versione attiva resta quella che c'era: io posso guardarne un'altra */
      const scritta = conVersione(normalize(mine), remote.active), testo = planToJson(scritta);
      let { p, m } = dove, mod = scriviModifiche({ sha:p, testo:testi.get(p) }, testo);
      try {
        /* le modifiche sono diventate tante: metto quelle già online dentro plan.json, e mando solo le mie (vedi delta.js) */
        if (mod.length > TANTE && !diretto){
          const intera = planToJson(remote);
          if (intera !== testi.get(p)){ p = await scriviFile(PIANO, intera, p, 'casa intera'); mod = scriviModifiche({ sha:p, testo:intera }, testo); }
        }
        m = await scriviFile(MODIFICHE, mod, m, 'modifiche salvate dall’app', diretto);
      } catch(e){ if ((e.status === 409 || e.status === 422) && attempt < 2) continue; throw e; }   /* scritta da un altro proprio ora: riprovo */
      ghEtag = '';
      await gestoFinito();
      finishGh(mine, JSON.stringify(scritta), merged, true, auto, inizio, arrivata, { p, m });
      return;
    }
  } catch(e){
    erroreGh(e, true);
    if (chiaveKo){ if (!auto) showGhBox(true); }
    else {
      if (!auto) statusMsg(syncErr + '. Le modifiche restano su questo dispositivo.');
      if (pushWanted && navigator.onLine !== false){ ghBusy = false; schedulePush(30000); }
    }
  } finally { ghBusy = false; b.disabled = false; updateFileNote(); }
}
/* inizio: com'era qui la piantina quando ho cominciato a salvare; arrivata: quella trovata su GitHub; dove: i codici dei file che ci sono ora */
function finishGh(plan, newPublished, merged, wrote, auto, inizio, arrivata, dove){
  if (merged){
    storia.arrivo(st.publishedJson, arrivata);
    /* se hai modificato ancora mentre salvavo, anche quelle modifiche vanno tenute */
    mostra(JSON.stringify(st.plan) === inizio ? plan : mergePlans(leggi(inizio), st.plan, plan));
  }
  pubblicata(newPublished, dove);
  saveLocal(Date.now()); dirty = false;
  chiaveBuona(); tuttoBene();
  pushWanted = daSalvare();   /* modificata ancora mentre salvavo: salvo di nuovo */
  ghBusy = false;
  if (pushWanted) schedulePush(2000);
  const t = new Date().toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });
  if (merged) flash('Sono arrivate modifiche da un altro dispositivo: le ho unite alle tue.', 4500);
  statusMsg(!wrote ? 'Il sito aveva già questa piantina.' : 'Salvato per tutti i dispositivi alle ' + t + '.', auto);
  updateFileNote();
}
/* il pulsante principale del riquadro: collega questo dispositivo, oppure mostra il QR per collegarne un altro */
function syncButton(){
  if (st.artifactApi) return saveToFile();
  if (!ghAvailable()){ statusMsg('Da qui non si può aggiornare la piantina del sito: usa «Scarica una copia» per conservarla.'); return; }
  if (!ghToken()){ showGhBox($('ghbox').hidden); return; }
  if (syncOn()) return showQr();
  return saveToGitHub(false);
}
function linkDevice(v){
  try { localStorage.setItem(GH_KEY, v); } catch(e){ statusMsg('Non riesco a ricordare la chiave su questo dispositivo.'); return false; }
  chiaveBuona(); pausaFino = 0;
  /* le modifiche fatte qui prima di collegarlo vanno salvate per tutti */
  if (daSalvare()) schedulePush(500);
  updateFileNote(); return true;
}
/* la chiave da quello che si incolla: la chiave stessa, o il link «Copia il link» che la contiene */
function chiaveDa(t){
  const m = t.match(/[#&]collega=([^&\s]+)/); let v = m ? m[1] : t.trim();
  try { v = decodeURIComponent(v); } catch(e){}
  return TOKEN_RE.test(v) ? v : '';
}
/* aperto dal codice QR: #collega=<chiave> */
function linkFromUrl(){
  if (!/[#&]collega=/.test(location.hash)) return;
  const v = chiaveDa(location.hash), ora = ghToken();
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch(e){}
  if (!v){ setTimeout(() => flash('Il codice per collegare il dispositivo non è valido: rifallo dal computer.', 5000), 1500); return; }
  if (v === ora) return;
  const collega = () => { if (linkDevice(v)) setTimeout(() => flash('Dispositivo collegato: le modifiche fatte qui si salvano da sole per tutti.', 5000), 1500); };
  if (!ora){ collega(); return; }
  chiedi('Cambiare la chiave di questo dispositivo?', 'Il link che hai aperto contiene una chiave diversa da quella già in uso qui. Continua solo se lo hai creato tu.', 'Usa la chiave nuova')
    .then(si => { if (si) collega(); });
}
window.addEventListener('hashchange', () => { if (st.plan && !st.ospite) linkFromUrl(); });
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
  const v = chiaveDa($('ghToken').value);
  if (!v){ flash('Questa non sembra una chiave di GitHub: inizia con github_pat_. Va bene anche il link copiato da un dispositivo collegato.', 5000); return; }
  if (!linkDevice(v)) return;
  showGhBox(false);
  if (syncOn()){ flash('Dispositivo collegato: le modifiche si salvano da sole per tutti.', 4000); saveToGitHub(true); }
  else saveToGitHub(false);
});
$('ghCancel').addEventListener('click', () => showGhBox(false));
$('syncNow').addEventListener('click', async () => {
  if (ghToken() && pushWanted) await saveToGitHub(false);
  else {
    ghEtag = ''; const r = await pullRemote();
    if (syncErr) flash(syncErr + '.', 4000);
    else if (r === 'ok') flash('Fatto: hai già la piantina più recente.', 2500);
    else if (!r) flash('Sto già controllando, un attimo…', 2500);
  }
});
$('ghForget').addEventListener('click', () => {
  try { localStorage.removeItem(GH_KEY); } catch(e){}
  pushWanted = false; clearTimeout(pushTimer); $('qrbox').hidden = true;
  flash('Dispositivo scollegato: le modifiche fatte qui restano solo qui.', 3500); updateFileNote();
});

/* ---------- scarica un file HTML da inviare ---------- */
/* una copia senza prezzi, negozi e link, da dare a chi non deve vederli */
function senzaPrezzi(p){
  const q = JSON.parse(JSON.stringify(p));
  [q.furniture].concat(q.variants.map(v => v.furniture || [])).forEach(l => l.forEach(f => [f].concat(f.alt || []).forEach(a => { delete a.pr; delete a.shop; delete a.url; })));
  q.floors.forEach(f => { delete f.bud; });
  return q;
}
async function downloadHtml(){
  let html;
  try { html = await buildHtml($('optSenzaPrezzi').checked ? senzaPrezzi(st.plan) : st.plan, { view:$('optViewOnly').checked }); }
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
function initFileUi(){
  if (!st.viewOnlyFile) return;
  ['syncbox', 'dlsez', 'dlbox', 'avmod', 'copie', 'rcarreda', 'btnSalv'].forEach(id => { $(id).hidden = true; });
  document.querySelectorAll('[data-area=arreda], [data-area=progetta]').forEach((/** @type {HTMLElement} */ b) => { b.hidden = true; });
}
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
/* quanto c'è in una piantina, in parole: per capire cosa si sta per sostituire */
function riassunto(p){
  const n = (q, uno, tanti) => q + ' ' + (q === 1 ? uno : tanti);
  const arredi = p.variants.reduce((a, v) => a + (v.id === p.active ? p.furniture : v.furniture || []).length, 0);
  return n(p.walls.length, 'muro', 'muri') + ', ' + n(p.floors.length, 'stanza', 'stanze') + ' e ' + n(arredi, 'arredo', 'arredi') + ' in ' + n(p.variants.length, 'versione', 'versioni');
}
async function importText(text){
  let n = null, raw = null;
  try { raw = JSON.parse(text); if (raw && raw.plan) raw = raw.plan; n = normalize(raw); } catch(e){}
  if (!n || !n.walls.length){ statusMsg('Questo file non contiene una piantina valida: non ho cambiato niente.'); return false; }
  if (contenuto(n) === contenuto(st.plan)){ statusMsg('È già la piantina che stai usando.'); return true; }
  const ignoto = sconosciuto(raw);
  const testi = ['Nel file: ' + riassunto(n) + '.', 'Adesso qui: ' + riassunto(st.plan) + '.',
    ignoto ? 'Attenzione: il file viene da una versione più nuova dell’app e una parte andrebbe persa. Meglio aggiornare prima l’app.' : '',
    'La piantina del file prende il posto di quella che vedi' + (syncOn() && ghToken() ? ', su tutti i dispositivi' : '') + '. Subito dopo puoi ancora annullare.'];
  if (!await chiedi('Sostituire la piantina con quella del file?', testi.filter(Boolean).join('\n'), 'Sostituisci', true)) return false;
  const before = JSON.stringify(st.plan);
  st.sel = null; mostra(conVersione(n, st.plan.active)); pushUndo(before);
  statusMsg('Piantina importata: ' + riassunto(n) + '.'); return true;
}
$('dlgapply').addEventListener('click', async () => { if (await importText($('dlgtext').value)) $('dlg').hidden = true; });
$('import').addEventListener('click', () => $('file').click());
$('file').addEventListener('change', e => {
  const f = e.target.files && e.target.files[0]; if (!f) return;
  const r = new FileReader(); r.onload = () => importText(String(r.result)); r.readAsText(f); e.target.value = '';
});
async function esporta(){
  const data = planToJson(normalize(JSON.parse(JSON.stringify(st.plan)))), d = new Date(), due = x => String(x).padStart(2, '0');
  const nome = 'piantina-via-verona-' + d.getFullYear() + '-' + due(d.getMonth() + 1) + '-' + due(d.getDate()) + '.json';
  try {
    const dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null;
    if (dl){ await dl.save({ filename:nome, data:data }); statusMsg('Piantina esportata.'); return; }
  } catch(e){ if (e && e.code === 'declined') return; }
  try {
    const a = document.createElement('a'), url = URL.createObjectURL(new Blob([data], { type:'application/json' }));
    a.href = url; a.download = nome; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    statusMsg('Copia scaricata: ' + riassunto(st.plan) + '.');
  } catch(e){ openDlg(data); }
}
$('export').addEventListener('click', esporta);
$('reset').addEventListener('click', async () => {
  if (!daSalvare()){ statusMsg('Qui hai già la versione del sito: non c’è niente da ripristinare.'); return; }
  const pub = leggi(st.publishedJson);
  if (!await chiedi('Tornare alla versione del sito?', 'Le modifiche fatte su questo dispositivo e non ancora salvate per tutti vengono tolte. Subito dopo puoi ancora annullare.', 'Torna alla versione del sito', true)) return;
  const before = JSON.stringify(st.plan);
  st.sel = null; mostra(conVersione(pub, st.plan.active)); pushUndo(before);
  statusMsg('Versione del sito ripristinata. Puoi ancora annullare.');
});

export { blobOnline, elencoSalvataggi, fileOnline, flushSave, ghAvailable, inPari, initArtifact, initFileUi, initStorage, piantinaDel, ricordaTesto, scheduleSave, senzaPrezzi };
