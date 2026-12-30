import { $, S, byId, clamp, pointInPoly, polyArea, st } from './core.js';
import { btn, el, fld, note, numIn, section, txtIn } from './dom.js';
import { TEXDEF } from './textures.js';
import { isH, uid, wallT } from './model.js';
import { flash, fmtLen, hitTest, hitTol, mutate, setLevel, setSel, setTool } from './editor.js';
import { OUTDOOR, SKIP, nomeDi } from './stanze.js';
import { fila, isola, lungo, pareti, riunisci, stesso, tratti, trattiMuro } from './tratti.js';
import { colorRow, propsEl, refreshProps, thumb, tileRow } from './props.js';
import { pareteSotto, suPiano, vistaPerStanza } from './vista3.js';
import { controls, updateLow } from './views.js';
import { camera } from './scene.js';
import { focusRoom } from './casa.js';
import { vaiArea } from './aree.js';

/* =========================================================================
   COLORA PARETI
   Una "parete" è un lato di un muro: [id del muro, 'a' | 'b'] ('a' = nord o ovest, 'b' = sud o est).
   Si sceglie una stanza e si colorano tutte le sue pareti; toccandone una si cambia solo quella (o quelle toccate).
   - Le pareti di una stanza si trovano da sole dal pavimento. Se non sono quelle giuste si aggiungono o si tolgono: la scelta
     resta in st.plan.groups con il codice «stanza:» + id del pavimento, come un gruppo qualsiasi (il formato non cambia).
   - Un gruppo con un nome tiene insieme pareti di stanze diverse: st.plan.groups = [{ id, name, m:[[id, lato], ...] }].
   Ogni parete resta un elemento a sé, quindi se ne possono avere tre uguali e una diversa.
   st.wset è quello che si sta facendo:
     nome, gid  la stanza aperta o il gruppo aperto (nessuno dei due: si sceglie da dove cominciare)
     tutte, m   le pareti della stanza o del gruppo, e quelle che si colorano adesso; parte: m è solo una parte
     membri     si sta decidendo quali pareti ne fanno parte; da: 'casa' se si è arrivati dalla scheda della stanza
   ========================================================================= */
const faceKey = m => m[0] + ':' + m[1];
const geo = id => pareti(st.plan).find(w => w.id === id);                      /* la forma: anche di un parapetto o di una vetrata */
const cosa = id => byId(st.plan.walls, id) || byId(st.plan.rails, id);         /* l'originale, da colorare */
const sideKey = s => s === 'a' ? 'sa' : 'sb';

/* pareti che guardano dentro un pavimento: campiono la faccia del muro poco dentro la stanza */
function floorFaces(f){
  const out = [];
  pareti(st.plan).forEach(w => {
    const h = isH(w), t = wallT(w), c = h ? w.y1 : w.x1, lo = h ? w.x1 : w.y1, hi = h ? w.x2 : w.y2, L = hi - lo;
    const N = Math.max(1, Math.ceil(L / 2));
    ['a','b'].forEach(s => {
      const off = c + (s === 'a' ? -1 : 1) * (t/2 + 1.5);
      let n = 0;
      for (let i = 0; i < N; i++){
        const v = lo + L * (i + .5) / N;
        if (pointInPoly(h ? v : off, h ? off : v, f.pts)) n++;
      }
      /* conta solo se la stanza ne tocca un bel pezzo: i muri che arrivano di testa da fuori non entrano */
      if (n * L / N >= Math.min(12, L * .6)) out.push([w.id, s]);
    });
  });
  return out;
}
const STANZA = 'stanza:';
/* Un pavimento senza un nome scritto in pianta, dello stesso materiale di una stanza e aperto su di lei per almeno un metro, è un
   suo pezzo: la veranda chiusa davanti alla cucina. */
function pezzoDi(f){
  if (st.plan.labels.some(l => !l.g && l.text && st.plan.floors.some(q => stesso(q, f) && pointInPoly(l.x, l.y, q.pts)))) return null;
  const muri = pareti(st.plan), chiuso = (x, y) => muri.some(w => { const g = wallT(w) / 2 + 1; return x > w.x1 - g && x < w.x2 + g && y > w.y1 - g && y < w.y2 + g; });
  const conta = new Map();
  f.pts.forEach((p, i) => { const q = f.pts[(i + 1) % f.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L < 1) return;
    const nx = (q[1] - p[1]) / L, ny = (p[0] - q[0]) / L;
    for (let d = .5; d < L; d++){ const x = p[0] + (q[0] - p[0]) * d / L, y = p[1] + (q[1] - p[1]) * d / L; if (chiuso(x, y)) continue;
      const v = st.plan.floors.find(o => !stesso(o, f) && o.m === f.m && o.col === f.col && [1, -1].some(k => pointInPoly(x + nx * k * 2, y + ny * k * 2, o.pts)));
      if (v) conta.set(v, (conta.get(v) || 0) + 1); } });
  const piu = [...conta].sort((a, b) => b[1] - a[1])[0];
  return piu && piu[1] >= 25 ? piu[0] : null;
}
/* stanze per nome (i pavimenti con lo stesso nome, es. i pezzi del disimpegno, sono una stanza sola; i balconi no),
   più le facciate esterne: i lati dei muri esterni che non guardano in nessuna stanza */
function roomSets(){
  const rooms = [], inside = new Set();
  const nomeR = f => (OUTDOOR.test(f.name || '') ? nomeDi(f) : (f.name || '').trim()) || 'Stanza', annessi = new Map(st.plan.floors.map(f => [f, pezzoDi(f)]));
  st.plan.floors.slice().sort((a, b) => +!!annessi.get(a) - +!!annessi.get(b)).forEach(f => {
    const madre = annessi.get(f), name = nomeR(madre && !annessi.get(madre) ? madre : f), m = floorFaces(f);
    m.forEach(x => inside.add(faceKey(x)));
    let r = rooms.find(q => q.name === name);
    if (!r){ r = { name, m:[], floors:[], gid:STANZA + f.id, ext:false, cambiata:false }; rooms.push(r); }
    r.floors.push(f);
    m.forEach(x => { if (!has(r.m, x)) r.m.push(x); });
  });
  const ext = [];
  st.plan.walls.forEach(w => { if (w.k === 'e') ['a','b'].forEach(s => { if (!inside.has(w.id + ':' + s)) ext.push([w.id, s]); }); });
  const out = rooms.filter(r => r.m.length);
  if (ext.length) out.push({ name:'Facciate esterne', m:ext, floors:[], gid:STANZA + 'facciate', ext:true, cambiata:false });
  out.forEach(r => { const g = byId(st.plan.groups, r.gid); if (g){ r.m = liveFaces(g.m); r.cambiata = true; } });
  const peso = r => r.ext ? 3 : SKIP.test(r.name) ? 2 : OUTDOOR.test(r.name) ? 1 : 0;
  return out.sort((a, b) => peso(a) - peso(b));
}
const has = (m, x) => m.some(y => faceKey(y) === faceKey(x));
const copia = m => m.map(x => [x[0], x[1]]);
const liveFaces = m => copia(m.filter(x => cosa(x[0])));
/* i gruppi con un nome, senza le scelte fatte sulle stanze */
const gruppiVeri = () => st.plan.groups.filter(g => g.id.indexOf(STANZA) !== 0);
const stanzaAperta = () => { const ws = st.wset; return ws && ws.nome ? roomSets().find(r => r.name === ws.nome) || null : null; };

/* ---------- cosa si sta colorando ---------- */
const vuota = () => ({ nome:'', gid:null, tutte:[], m:[], floors:[], parte:false, membri:false, da:'', ext:false });
/* rilegge dalla piantina le pareti della stanza o del gruppo: possono essere cambiate, anche con Annulla */
function rileggi(){
  const ws = st.wset; if (!ws) return;
  const r = stanzaAperta(), g = ws.gid ? byId(st.plan.groups, ws.gid) : null;
  if (ws.nome && !r) ws.nome = '';
  if (ws.gid && !g) ws.gid = null;
  ws.tutte = r ? copia(r.m) : g ? liveFaces(g.m) : []; ws.ext = !!r && r.ext; ws.floors = r ? r.floors : [];
  if (ws.parte){ ws.m = ws.m.filter(x => has(ws.tutte, x)); if (!ws.m.length) ws.parte = false; }
  if (!ws.parte) ws.m = copia(ws.tutte);
}
function mostra(){ rileggi(); st.overlayDirty = true; refreshProps(); }
/* la vista adatta: dentro la stanza in 3D, così si vede il colore che si mette; dall'alto quando si decide quali pareti ne fanno parte */
function guarda(){
  const ws = st.wset, r = stanzaAperta(), f = r && r.floors.slice().sort((a, b) => polyArea(b.pts) - polyArea(a.pts))[0];
  if (!r || !r.floors.some(q => q.id === st.stanza)) st.stanza = f ? f.id : null;
  vistaPerStanza(st.stanza, !ws.membri && !!(ws.nome || ws.gid)); updateLow();
}
function apri(nome, gid, parete){
  const da = st.wset ? st.wset.da : '';
  st.wset = Object.assign(vuota(), { nome:nome || '', gid:gid || null, da }, parete ? { m:[parete], parte:true } : {});
  rileggi(); guarda(); mostra();
}
/** colora le pareti della stanza del pavimento f; da: 'casa' se ci si torna con Indietro */
function coloraStanza(f, da){
  if (!st.editing || st.level !== 'pareti'){ st.livello = 'pareti'; if (st.editing) setLevel('pareti'); else vaiArea('progetta'); }
  st.stanza = f.id; setTool('groups'); if (st.wset) st.wset.da = da || '';
  refreshProps();
}
/** lo strumento si accende (editor.js): se c'è già una stanza scelta si comincia da quella */
function iniziaPareti(){
  st.wset = vuota();
  const r = st.stanza && roomSets().find(q => q.floors.some(f => f.id === st.stanza));
  if (r){ st.wset.nome = r.name; rileggi(); guarda(); }
}
/** Indietro: un passo alla volta */
function indietroPareti(){
  const ws = st.wset;
  if (ws && ws.membri) fineMembri(); else if (ws && ws.da === 'casa') vaiArea('casa'); else if (ws && (ws.nome || ws.gid)) apri(''); else { st.stanza = null; setTool('select'); }
}

/** le pareti come si vedono: i pezzi in fila sulla stessa linea, con la stessa finitura, sono una parete sola (il muro dietro può
    essere diviso perché di là cambia stanza) */
function fronti(m){
  const out = [], fin = x => JSON.stringify(['col','tx','h','tcol'].map(k => faceFin(x)[k] || null));
  const uniti = (x, y) => { const a = geo(x[0]), b = geo(y[0]); if (x[1] !== y[1] || isH(a) !== isH(b) || wallT(a) !== wallT(b)) return false;
    const c = isH(a) ? a.y1 - b.y1 : a.x1 - b.x1, [p, q] = [lungo(a), lungo(b)]; return Math.abs(c) < .5 && Math.max(p[0], q[0]) - Math.min(p[1], q[1]) < 1 && fin(x) === fin(y); };
  m.forEach(x => { const vicini = out.filter(l => l.some(y => uniti(x, y))); if (!vicini.length){ out.push([x]); return; }
    vicini[0].push(x, ...vicini.slice(1).flat()); vicini.slice(1).forEach(l => out.splice(out.indexOf(l), 1)); });
  return out;
}
/* un tocco: in una stanza aperta sceglie le pareti da cambiare da sole, altrimenti apre la stanza toccata */
function toccaParete(x){
  const ws = st.wset, suoi = fronti(ws.tutte).find(l => has(l, x)) || [x], dentro = ws.parte && suoi.every(y => has(ws.m, y));
  ws.m = dentro ? ws.m.filter(y => !has(suoi, y)) : ws.parte ? ws.m.concat(suoi.filter(y => !has(ws.m, y))) : suoi;
  ws.parte = ws.m.length > 0; if (ws.parte && !dentro) giraVerso(x); mostra();
}
/* la parete scelta si guarda di fronte: se dà le spalle a chi guarda, la vista le gira attorno */
function giraVerso(x){
  const w = geo(x[0]), f = st.stanza && byId(st.plan.floors, st.stanza); if (!st.vista3 || !f || st.wset.ext) return;
  const verso = x[1] === 'b' ? 1 : -1, az = isH(w) ? (verso > 0 ? 0 : Math.PI) : verso * Math.PI / 2, d = scarto(az);
  if (Math.abs(d) > 1) focusRoom(f, az + (d > 0 ? 1 : -1) * .45);
}
/** quanto manca alla vista per guardare dall'angolo az */
function scarto(az){ const c = camera.position, t = controls.target, d = Math.atan2(c.x - t.x, c.z - t.z) - az; return Math.atan2(Math.sin(d), Math.cos(d)); }
function pickFaces(p, e){
  const ws = st.wset; if (!ws) return;
  const aperta = !!(ws.nome || ws.gid) && !ws.membri;
  if (st.vista3){
    const q = (aperta || ws.membri) && pareteSotto(e, hitTol(), (id, s) => ws.membri || has(ws.tutte, [id, s])); if (q){ if (ws.membri) cambiaMembri([[q.id, q.lato]]); else toccaParete([q.id, q.lato]); return; }
    p = suPiano(e, 0) || p;
  }
  const hw = !st.vista3 && hitTest(p[0], p[1], ['wall', 'rail']), wt = hw && geo(hw.id);
  if (wt){
    const w = wt, h = isH(w), s = (h ? p[1] < w.y1 : p[0] < w.x1) ? 'a' : 'b';
    if (ws.membri){ cambiaMembri([[w.id, s]]); return; }
    /* con una stanza aperta conta il lato che le appartiene, anche toccando un po' più in là */
    const suo = aperta && [[w.id, s], [w.id, s === 'a' ? 'b' : 'a']].find(x => has(ws.tutte, x));
    if (suo){ toccaParete(suo); return; }
    const r = roomSets().find(q => has(q.m, [w.id, s]));
    if (r) apri(r.name, null, [w.id, s]);
    return;
  }
  const f = st.plan.floors.filter(q => pointInPoly(p[0], p[1], q.pts)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts))[0];
  const r = f && roomSets().find(q => q.floors.includes(f));
  if (ws.membri){ if (r) cambiaMembri(floorsFaces(r)); else flash('Tocca una parete, dal lato che vuoi colorare.'); return; }
  if (!r){ if (!aperta) flash('Tocca una stanza o una delle sue pareti.'); return; }
  if (r.name === ws.nome){ ws.parte = false; mostra(); }      /* il pavimento della stanza: di nuovo tutte le pareti */
  else { st.stanza = f.id; apri(r.name); }
}
const floorsFaces = r => r.floors.flatMap(floorFaces).filter((x, i, l) => l.findIndex(y => faceKey(y) === faceKey(x)) === i);

/* ---------- quali pareti fanno parte della stanza o del gruppo: si salva a ogni tocco ---------- */
function cambiaMembri(l){
  if (l.length === 1) l = fronti(st.wset.tutte).find(q => has(q, l[0])) || l;
  const ws = st.wset, r = stanzaAperta(), via = l.every(x => has(ws.tutte, x));
  const m = via ? ws.tutte.filter(x => !has(l, x)) : ws.tutte.concat(l.filter(x => !has(ws.tutte, x)));
  mutate(() => {
    const id = r ? r.gid : ws.gid, g = id && byId(st.plan.groups, id);
    if (g) g.m = m;
    else { const n = { id:r ? r.gid : uid(), name:r ? r.name.slice(0, 40) : nomeNuovo(), m }; st.plan.groups.push(n); if (!r) ws.gid = n.id; }
  });
  mostra();
}
function nomeNuovo(){ let i = 1; while (st.plan.groups.some(g => g.name === 'Gruppo ' + i)) i++; return 'Gruppo ' + i; }
function apriMembri(){ st.wset.membri = true; st.wset.parte = false; guarda(); mostra(); }
function fineMembri(){ st.wset.membri = false; guarda(); mostra(); }

/* finitura di un lato: quella propria se c'è, altrimenti quella di tutto il muro */
function faceFin(m){ const w = cosa(m[0]); return w ? (w[sideKey(m[1])] || { col:w.col, tx:w.tx }) : {}; }
const MIX = '#mixed';
function common(m, k){
  const vs = m.map(x => faceFin(x)[k]);
  return vs.every(v => v === vs[0]) ? vs[0] : MIX;
}
/* Una parete che continua in un altro ambiente si divide dove cambia stanza, così si colora solo il pezzo che si vede da qui.
   Da chiamare dentro mutate: aggiorna la scelta in corso. */
function soloQui(){
  const ws = st.wset, r = stanzaAperta(); if (!r || !r.floors.length) return;
  const nuove = [], fuori = [], sua = f => !!f && r.floors.some(q => stesso(q, f)), scelte = copia(ws.m);
  [...new Set(scelte.map(x => x[0]))].forEach(id => {
    const w = byId(st.plan.walls, id), lati = ['a','b'].filter(s => has(scelte, [id, s])); if (!w){ lati.forEach(s => nuove.push([id, s])); return; }
    const t = trattiMuro(st.plan, w), taglia = lati.some(s => t.some(q => sua(q[s])) && t.some(q => !sua(q[s])));
    if (!taglia){ lati.forEach(s => nuove.push([id, s])); return; }
    t.slice().reverse().forEach(q => { const n = isola(st.plan, q); if (n) lati.forEach(s => (sua(q[s]) ? nuove : fuori).push([n.id, s])); });
  });
  ws.m = nuove.filter((x, i) => nuove.findIndex(y => faceKey(y) === faceKey(x)) === i);
  const g = byId(st.plan.groups, r.gid); if (g) g.m = g.m.filter(x => !has(fuori, x) || has(ws.m, x));
}
function setFaces(k, v){
  mutate(() => { soloQui(); st.wset.m.forEach(x => {
    const w = cosa(x[0]); if (!w) return;
    const key = sideKey(x[1]);
    if (!w[key]) w[key] = { col:w.col, tx:w.tx };
    w[key][k] = v || undefined;
  }); });
}

/* ---------- i tratti di un muro che passa da un ambiente all'altro ---------- */
const nomeLato = f => f ? nomeDi(f) || 'Stanza' : 'fuori';
/* i lati in cui i tratti danno su ambienti diversi */
const latiDiversi = l => ['a','b'].filter(s => l.some(t => !stesso(t[s], l[0][s])));
/** nella scheda di un muro: scegliere un tratto lo rende un muro a sé, e da lì si modifica solo quello */
function trattiCard(w, add){
  const l = tratti(st.plan, w), divisi = fila(st.plan, w).length > 1; if (l.length < 2) return;
  const lati = latiDiversi(l), nome = t => (lati.length ? lati : ['a']).map(s => nomeLato(t[s])).filter((n, i, q) => q.indexOf(n) === i).join(' / ');
  const intero = l.filter(t => t.id === w.id).length > 1;
  add(section('Tratti del muro'));
  add(note(intero ? 'Questo muro passa da un ambiente all’altro. Scegli il tratto da modificare: gli altri restano come sono.' : 'Stai modificando solo il tratto acceso. Tocca un altro tratto per passare a quello.'));
  const riga = chipRow(l.map(t => ({ label:nome(t), n:fmtLen(t.hi - t.lo), on:t.id === w.id && !intero, title:'Modifica solo questo tratto',
    fn:() => { let n = null; mutate(() => { n = isola(st.plan, t); }); if (!n) return;
      const s = lati.length === 1 ? lati[0] : st.finishSide; setSel({ type:'wall', id:n.id }); st.finishSide = s; st.overlayDirty = true; refreshProps(); } })));
  riga.classList.add('tratti'); add(riga);
  if (divisi){ const a = el('div','acts gacts');
    a.appendChild(btn('Riunisci in un muro solo', () => { mutate(() => riunisci(st.plan, w)); flash('Di nuovo un muro solo, con i colori del tratto che avevi scelto.', 3200); })); add(a); }
}
/** la finitura più usata dalle altre pareti dell'ambiente davanti a un lato del muro, con il nome dell'ambiente */
function finituraStanza(w, s){
  const l = trattiMuro(st.plan, w); if (l.length > 1 && latiDiversi(l).includes(s)) return null;
  const f = l[0][s]; if (!f) return null;
  const conta = new Map(), pulita = o => JSON.stringify(['col','tx','h','tcol'].map(k => o[k] || null));
  st.plan.floors.filter(q => stesso(q, f)).flatMap(floorFaces).forEach(m => {
    if (faceKey(m) === w.id + ':' + s) return;
    const v = geo(m[0]), k = pulita(faceFin(m)); conta.set(k, (conta.get(k) || 0) + (isH(v) ? v.x2 - v.x1 : v.y2 - v.y1));
  });
  const piu = [...conta].sort((a, b) => b[1] - a[1])[0];
  if (!piu || piu[0] === pulita(faceFin([w.id, s]))) return null;
  const [col, tx, h, tcol] = JSON.parse(piu[0]).map(v => v || undefined);
  return { nome:nomeLato(f), fin:{ col, tx, h, tcol } };
}
/** «come le altre pareti della stanza», per il lato scelto */
function comeLaStanza(w, add){
  if (st.finishSide === 'both') return;
  const s = st.finishSide, r = finituraStanza(w, s); if (!r) return;
  const a = el('div','acts gacts');
  a.appendChild(btn('Come le altre pareti: ' + r.nome, () => mutate(() => { w[sideKey(s)] = r.fin; }), 'primary')); add(a);
}
/** @param {{ label:string, n?:number|string, on?:boolean, title?:string, fn:() => void }[]} items */
function chipRow(items){
  const row = el('div','gchips');
  items.forEach(it => {
    const b = el('button','chip', it.label); b.type = 'button';
    if (it.n) b.appendChild(el('small', null, ' ' + it.n));
    b.setAttribute('aria-pressed', String(!!it.on)); b.title = it.title || '';
    b.addEventListener('click', it.fn); row.appendChild(b);
  });
  return row;
}

/* una fila che scorre di lato, con la voce accesa in vista */
function filaChip(items, nome){
  const row = chipRow(items); row.classList.add('fila'); row.setAttribute('role', 'group'); row.setAttribute('aria-label', nome); propsEl.appendChild(row);
  const on = /** @type {HTMLElement | null} */ (row.querySelector('[aria-pressed="true"]'));
  if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - row.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  return row;
}
/** i pezzi [da, a] di una parete che si colorano da qui: quelli nella stanza aperta, o tutta se non ce ne sono */
function pezziQui(x){
  const ws = st.wset, w = geo(x[0]); if (!w) return [];
  const t = ws && !ws.ext ? trattiMuro(st.plan, w).filter(q => q[x[1]] && ws.floors.some(f => stesso(f, q[x[1]]))) : [];
  return t.length ? t.map(q => [q.lo, q.hi]) : [lungo(w)];
}
/* una parete nell'elenco: da che parte della stanza sta, quanto è lunga e il suo colore */
function vocePareti(l, r){
  const x = l[0];
  const w = geo(x[0]), h = isH(w), dentro = !!r && !r.ext;
  const L = l.flatMap(pezziQui).reduce((s, q) => s + q[1] - q[0], 0);
  const lato = dentro === (x[1] === 'b') ? (h ? 'Nord' : 'Ovest') : (h ? 'Sud' : 'Est');
  return { nome:r ? lato : nomeLato(trattiMuro(st.plan, w)[0][x[1]]), lungo:(L * S).toFixed(1).replace('.', ',') + ' m' };
}
/* scheda dello strumento: prima la stanza, poi (se serve) una parete sola, e subito i colori */
function buildGroupPanel(){
  const ws = st.wset; if (!ws) return;
  rileggi();
  const r = stanzaAperta(), g = !r && ws.gid ? byId(st.plan.groups, ws.gid) : null, add = x => propsEl.appendChild(x), rooms = roomSets(), veri = gruppiVeri();
  const nome = r ? r.name : g ? g.name : '', viste = fronti(ws.tutte), tot = viste.length, n = fronti(ws.m).length;
  if (ws.membri){ schedaMembri(r, g, nome, add); return; }
  const scelte = rooms.map(q => ({ label:q.name, on:q === r || !!r && q.name === r.name, fn:() => apri(q.name) }))
    .concat(veri.map(q => ({ label:q.name, on:q === g, fn:() => apri('', q.id) })));
  if (!r && !g){
    $('stitle').textContent = 'Colora le pareti';
    add(note('Quale stanza? Toccala qui o sulla pianta.')); add(chipRow(scelte));
    add(section('Pareti di stanze diverse'));
    add(note('Un gruppo tiene insieme le pareti che vuoi cambiare sempre in un colpo solo.'));
    const a = el('div','acts gacts'); a.appendChild(btn('Crea un gruppo', apriMembri)); add(a);
    return;
  }
  $('stitle').textContent = nome;
  $('storna').textContent = ws.da === 'casa' ? 'Scheda della stanza' : 'Stanze';
  if (tot){
    const riga = filaChip([{ label:'Tutte', n:/** @type {number | string} */ (tot), title:'', on:!ws.parte, fn:() => { ws.parte = false; mostra(); } }]
      .concat(viste.map(l => { const v = vocePareti(l, r); return { label:v.nome, n:v.lungo, on:ws.parte && has(ws.m, l[0]), title:'Cambia solo questa parete', fn:() => toccaParete(l[0]) }; })), 'Pareti da colorare');
    riga.classList.add('pareti');
    [...riga.children].slice(1).forEach((b, i) => { const c = faceFin(viste[i][0]), p = el('i'); if (c.tx) p.style.backgroundImage = 'url(' + thumb('t:' + c.tx) + ')'; else p.style.background = c.col || 'var(--carta)'; b.prepend(p); });
  }
  const link = el('button', 'linkbtn', 'Aggiungi o togli pareti'); link.type = 'button'; link.id = 'pmembri'; link.addEventListener('click', apriMembri);
  const riga2 = el('div', 'riga2'); riga2.append(link); add(riga2);
  if (!tot) return;

  if (ws.parte){
    /* di nuovo come il resto della stanza, con un tocco */
    const simili = ws.m.map(x => [x, finituraStanza(geo(x[0]), x[1])]).filter(q => q[1]);
    if (r && !r.ext && simili.length){ const b = el('button', 'linkbtn', 'Falla come le altre'); b.type = 'button'; b.id = 'pcome'; riga2.append(b);
      b.addEventListener('click', () => mutate(() => simili.forEach(([x, q]) => { cosa(x[0])[sideKey(x[1])] = Object.assign({}, q.fin); }))); }
  }
  /* finiture delle pareti scelte */
  const col = common(ws.m, 'col'), tx = common(ws.m, 'tx'), hh = common(ws.m, 'h'), tcol = common(ws.m, 'tcol');
  add(colorRow(col, v => setFaces('col', v), true));
  if ([col, tx, hh, tcol].some(v => v === MIX)) add(note('Adesso non sono tutte uguali. Quello che scegli vale per ' + (ws.parte ? 'le ' + n + ' scelte' : 'tutte') + '; per una sola, prima toccala.'));
  add(section('Rivestimento'));
  add(tileRow(Object.keys(TEXDEF).map(k => ({ id:k, label:TEXDEF[k].name, thumb:'t:' + k })), tx, v => setFaces('tx', v), true));
  add(fld('Altezza (m, 0 = tutta)', numIn(hh === MIX ? 0 : (hh || 0), .05, 0, v => setFaces('h', v > 0 ? clamp(v, .1, 4) : undefined))));
  if (hh && hh !== MIX){
    add(section('Colore sopra il rivestimento'));
    add(colorRow(tcol, v => setFaces('tcol', v), true));
  }
  if (g){
    add(section('Gruppo'));
    add(fld('Nome', txtIn(g.name, v => mutate(() => { g.name = v || g.name; }))));
    const a = el('div','acts gacts'); a.appendChild(btn('Elimina il gruppo', () => { ws.gid = null; mutate(() => { st.plan.groups = st.plan.groups.filter(q => q.id !== g.id); }); apri(''); flash('Gruppo eliminato. I colori delle pareti restano.', 3200); }, 'danger')); add(a);
  }
}
function schedaMembri(r, g, nome, add){
  const n = fronti(st.wset.tutte).length;
  $('storna').textContent = nome || 'Indietro';
  $('stitle').textContent = nome ? 'Pareti di ' + nome : 'Nuovo gruppo';
  add(note('Tocca sulla pianta le pareti da aggiungere o da togliere, dal lato che vuoi colorare. Si salva da solo.'));
  add(el('p', 'conta', n ? (n === 1 ? 'Una parete' : n + ' pareti') : 'Nessuna parete'));
  const a = el('div','acts gacts'); a.appendChild(btn('Fatto', fineMembri, 'primary'));
  if (r && r.cambiata) a.appendChild(btn('Come in origine', () => { mutate(() => { st.plan.groups = st.plan.groups.filter(q => q.id !== r.gid); }); mostra(); }));
  add(a);
}

/* nella scheda di un muro: da qui si passa a tutte le pareti della stanza o del gruppo di cui fa parte */
function wallGroupLinks(w, add){
  const sue = m => m.some(x => x[0] === w.id), rooms = roomSets().filter(r => !SKIP.test(r.name) && sue(r.m)), groups = gruppiVeri().filter(g => sue(g.m));
  if (!rooms.length && !groups.length) return;
  add(section('Colora tutta la stanza'));
  const row = el('div','acts gacts'), vai = (nome, gid) => () => { st.stanza = null; setTool('groups'); apri(nome, gid); };
  rooms.forEach(r => row.appendChild(btn(r.name, vai(r.name))));
  groups.forEach(g => row.appendChild(btn('Gruppo: ' + g.name, vai('', g.id))));
  add(row);
}
/** come chiamare i due lati di un muro: la stanza su cui danno, o il punto cardinale se è la stessa o se cambia lungo il muro */
function nomiLati(w){
  const t = trattiMuro(st.plan, w), d = latiDiversi(t), n = ['a','b'].map(s => d.includes(s) ? '' : t[0][s] ? nomeLato(t[0][s]) : 'Fuori'), c = isH(w) ? ['Nord','Sud'] : ['Ovest','Est'];
  return n[0] === n[1] ? c : n.map((q, i) => q || c[i]);
}

export { buildGroupPanel, coloraStanza, comeLaStanza, geo, indietroPareti, iniziaPareti, nomiLati, pezziQui, pickFaces, trattiCard, wallGroupLinks };
