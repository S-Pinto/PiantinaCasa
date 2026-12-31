import { HEAD, SILL, clamp, clone, st } from './core.js';
import { TEXDEF } from './textures.js';
import { FLOORS, LEGNI } from './materials.js';
import { FURN } from './furniture.js';
import { RUNK, SYS } from './catalogo-impianti.js';
import { alternative, cidDi, componi } from './alternative.js';

/* ------------------------- Il modello dati -------------------------
   La piantina è un oggetto JSON (vedi data/plan.json): muri con aperture, colonne, pavimenti,
   parapetti, nomi delle stanze, arredi e versioni di arredo. normalize() la ripulisce e la completa. */
let idn = 1;
const uid = () => 'i' + (idn++) + Math.random().toString(36).slice(2,5);
const isH = w => Math.abs(w.y2 - w.y1) < 1e-6;
const wallT = w => w.k === 'e' ? 8 : 4;

/* ------------------------- Incroci dei muri -------------------------
   Un’estremità di muro "si aggancia" al muro perpendicolare che le sta davanti (o in cui entra un poco)
   se il buco fra i due è al massimo JOIN_GAP (24 cm). Serve in due posti:
   - nel disegno 3D, per chiudere sempre l’incrocio (niente fessure, niente spigoli che sporgono dall’altra parte);
   - nell’editor, per portare l’estremità esattamente sull’asse dell’altro muro dopo una modifica. */
const JOIN_GAP = 6;
/* v prosegue w: stessa linea, e le due estremità si toccano (un muro diviso in tratti) */
function continua(w, v){
  if (v === w || v.id === w.id || isH(v) !== isH(w)) return false;
  const h = isH(w), dopo = h ? [v.x1 - w.x2, w.x1 - v.x2] : [v.y1 - w.y2, w.y1 - v.y2];
  return Math.abs(h ? v.y1 - w.y1 : v.x1 - w.x1) < .01 && dopo.some(d => Math.abs(d) < .5);
}
function wallJoin(walls, w, end){
  const h = isH(w), t = wallT(w), dir = end ? 1 : -1, cr = h ? w.y1 : w.x1;
  const e = end ? (h ? w.x2 : w.y2) : (h ? w.x1 : w.y1);
  let best = null;
  for (const o of walls){
    if (o.id === w.id || isH(o) === h) continue;
    const ot = wallT(o), oc = h ? o.x1 : o.y1, lo = h ? o.y1 : o.x1, hi = h ? o.y2 : o.x2;
    if (cr < lo - ot/2 - JOIN_GAP || cr > hi + ot/2 + JOIN_GAP) continue;
    const d = (oc - e) * dir;                       /* quanto manca all’asse dell’altro muro (negativo: l’ho già passato) */
    if (d < -ot/2 - 0.01 || d > ot/2 + t/2 + JOIN_GAP) continue;
    /* l’altro muro continua dai due lati: incrocio a T (anche se lì è diviso in due tratti) */
    const oltre = s => walls.some(v => v.id !== w.id && continua(o, v) && Math.abs((s > 0 ? (h ? v.y1 : v.x1) - hi : lo - (h ? v.y2 : v.x2))) < .5);
    const tee = (cr > lo + ot/2 || oltre(-1)) && (cr < hi - ot/2 || oltre(1));
    /* a pari distanza (due tratti dello stesso muro) vale quello che gli sta davvero davanti */
    const lontano = Math.max(0, lo - cr, cr - hi), piu = best ? Math.abs(d) - Math.abs(best.d) : -1;
    if (piu < -1e-6 || piu < 1e-6 && lontano < best.lontano - 1e-6) best = { o:o, oc:oc, ot:ot, d:d, tee:tee, dir:dir, lontano:lontano };
  }
  return best;
}
/* fin dove disegnare le due estremità di un muro (lungo il suo asse) */
function wallRenderEnds(walls, w){
  const h = isH(w), t = wallT(w), a = h ? w.x1 : w.y1, b = h ? w.x2 : w.y2;
  return [0, 1].map(end => {
    const j = wallJoin(walls, w, end), e = end ? b : a, dir = end ? 1 : -1;
    if (!j) return e + dir * (t/2 + 0.04);
    /* a T entro a metà dell’altro muro; ad angolo arrivo fino alla sua faccia esterna */
    return j.oc + dir * (j.tee ? j.ot/4 : j.ot/2);
  });
}
/* porta sull’asse del muro agganciato le estremità dei muri indicati; restituisce quante ne ha sistemate */
function snapWallEnds(walls, ids){
  let n = 0;
  walls.forEach(w => {
    if (ids && ids.indexOf(w.id) < 0) return;
    const h = isH(w);
    [0, 1].forEach(end => {
      const j = wallJoin(walls, w, end);
      if (!j || Math.abs(j.d) < 0.01) return;
      const k = h ? (end ? 'x2' : 'x1') : (end ? 'y2' : 'y1');
      const other = h ? (end ? w.x1 : w.x2) : (end ? w.y1 : w.y2);
      if (end ? j.oc < other + 4 : j.oc > other - 4) return;   /* il muro diventerebbe troppo corto */
      w[k] = j.oc; n++;
    });
  });
  return n;
}
const okCol = c => (typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c)) ? c.toLowerCase() : undefined;
const okTex = t => (typeof t === 'string' && TEXDEF[t]) ? t : undefined;
const normSide = o => (o && typeof o === 'object') ? { col:okCol(o.col), tx:okTex(o.tx), h:(typeof o.h === 'number' && isFinite(o.h) && o.h > 0) ? clamp(o.h, .1, 4) : undefined, tcol:okCol(o.tcol) } : undefined;
/* ------------------------- Versioni del formato -------------------------
   PLAN_V è la versione del formato di data/plan.json (il campo v). Quando il formato cambia, per esempio le
   coordinate da pixel a metri, si alza PLAN_V e si aggiunge in MIGRAZIONI la funzione che porta una piantina
   dalla versione n alla n+1: così una piantina salvata prima (sul telefono, in un file scaricato, su GitHub)
   si apre sempre e viene aggiornata da sola. Le migrazioni lavorano su una copia e vanno provate in test/. */
const PLAN_V = 1;
/** @type {Record<number, (p: any) => any>} */
const MIGRAZIONI = {
  /* 1: p => { …; p.v = 2; return p; }, */
};
/** porta una piantina grezza (anche vecchia) all'ultima versione del formato, senza toccare l'originale */
function migrate(p){
  const v0 = (typeof p.v === 'number' && isFinite(p.v) && p.v >= 1) ? Math.floor(p.v) : 1;
  if (v0 > PLAN_V){ console.warn('Piantina salvata da una versione più nuova dell’app (formato ' + v0 + ', questa legge fino al ' + PLAN_V + ')'); return p; }
  if (v0 === PLAN_V) return p;
  let q = clone(p);
  for (let v = v0; v < PLAN_V; v++){
    if (!MIGRAZIONI[v]) throw new Error('Manca la migrazione del formato ' + v + ' → ' + (v + 1));
    q = MIGRAZIONI[v](q); q.v = v + 1;
  }
  return q;
}

/* Cosa sa leggere questa versione dell'app: normalize() butta via il resto. Chi aggiunge un campo al formato lo aggiunge
   anche qui (il test «la piantina vera» se ne accorge se manca). */
const CAMPI = {
  piantina:['v','walls','columns','floors','rails','labels','furniture','sys','runs','groups','variants','active'],
  walls:['id','x1','y1','x2','y2','k','col','tx','sa','sb','ops'], ops:['id','p','w','t','s','n','col','fc','c','m','h','z','st','fn','tc','mc','mf','v','os','oc','oa'],
  columns:['id','x0','x1','y0','y1','col','tx'], floors:['id','name','m','col','pts','bud'],
  rails:['id','kind','h','col','tx','base','bcol','pw','fc','fn','sa','sb','pts'], labels:['id','text','x','y','w','g'],
  furniture:['id','type','x','y','rot','w','d','h','col','col2','col3','o','pr','shop','url','own','nome','cid','alt'],
  alt:['id','type','w','d','h','col','col2','col3','o','nome','pr','shop','url','own'],
  sys:['id','t','x','y','z','rot','circ'], runs:['id','k','h','circ','pts'], groups:['id','name','m'], variants:['id','name','furniture','fin']
};
/* modo di aprirsi e modello di una porta; senza, è a battente e liscia */
const MODI = ['scorr','bin','due','lib','vas','fis'];
/* Come è fatta una porta o una finestra: modello, essenza, colore del telaio, maniglia (finitura e forma), vetro, oscuranti con il
   loro colore e quanto sono chiusi. Cambia da una versione di arredo all'altra, come i colori: nelle versioni che non si guardano
   sta in fin.ops, per «muro/apertura». */
const STILE = { st:['pan','vet','ing','dog','tra'], fn:Object.keys(LEGNI), tc:'col', mc:['nera','ottone','bianca'], mf:['pomo','lunga'], v:['tra','sat','fum'], os:['tap','per'], oc:'col', oa:'%' };
const STILI = Object.keys(STILE);
function normStile(o){
  const out = {};
  STILI.forEach(k => { const d = STILE[k], v = o[k], q = d === 'col' ? okCol(v) : d === '%' ? (typeof v === 'number' && v > 0 ? clamp(Math.round(v), 1, 100) : undefined) : d.includes(v) ? v : undefined; if (q !== undefined) out[k] = q; });
  return out;
}
/* il primo valore di stile che questa app non conosce, o '' */
const stileIgnoto = o => { const k = STILI.find(k => Array.isArray(STILE[k]) && o[k] && !STILE[k].includes(o[k])); return k ? String(o[k]) : ''; };
const APERTURE = ['door','win','pf','open','lift'], PARAPETTI = ['rail','glazed','fence'];
/** La piantina grezza contiene qualcosa che questa versione dell'app non conosce (l'ha salvata un'app più nuova)?
    In quel caso non va riscritta: si perderebbe. Restituisce la prima cosa sconosciuta, o '' se si legge tutta. */
function sconosciuto(p){
  if (!p || typeof p !== 'object') return '';
  if (typeof p.v === 'number' && p.v > PLAN_V) return 'formato ' + p.v;
  const extra = (o, k) => Object.keys(o || {}).find(c => !CAMPI[k].includes(c));
  /* anche i valori contano: una trama, un tipo di porta o un'opzione nuova diventerebbero quelli predefiniti */
  const trama = o => o && o.tx && !TEXDEF[o.tx] ? String(o.tx) : '';
  const lati = o => trama(o) || trama(o.sa) || trama(o.sb);
  const pavim = f => !f.m || FLOORS[f.m] || f.m === 'colore' ? '' : String(f.m);
  const finiture = fin => {
    for (const k of Object.keys(fin || {})){
      if (k === 'ops'){ for (const e of Object.values(fin.ops || {})){ const c = Object.keys(e || {}).find(c => !STILE[c]) || stileIgnoto(e || {}); if (c) return 'fin.ops «' + c + '»'; } continue; }
      if (!FIN_KEYS[k]) return 'fin.' + k;
      for (const e of Object.values(fin[k] || {})){ const t = k === 'floors' ? pavim(e) : lati(e); if (t) return 'fin.' + k + ' «' + t + '»'; }
    }
    return '';
  };
  const lista = (l, k, tipo) => {
    for (const o of Array.isArray(l) ? l : []){
      const c = extra(o, k); if (c) return k + '.' + c;
      const t = tipo && tipo(o); if (t) return k + ' «' + t + '»';
      const s = k === 'walls' ? lista(o.ops, 'ops', q => q.t && !APERTURE.includes(q.t) ? String(q.t) : q.m && !MODI.includes(q.m) ? String(q.m) : stileIgnoto(q))
        : k === 'variants' ? lista(o.furniture, 'furniture', arredo) || finiture(o.fin) : ''; if (s) return s;
    }
    return '';
  };
  const arredo = f => {
    const d = FURN[f.type]; if (!d) return String(f.type);
    for (const k of Object.keys(f.o || {})) if (!d.opts || !d.opts[k] || !d.opts[k].v.some(q => q[0] === f.o[k])) return f.type + '.' + k;
    for (const a of Array.isArray(f.alt) ? f.alt : []){ const c = extra(a, 'alt') || arredo(a); if (c) return 'alt.' + c; }
    return '';
  };
  const c = extra(p, 'piantina'); if (c) return c;
  return lista(p.walls, 'walls', lati) || lista(p.columns, 'columns', trama)
    || lista(p.rails, 'rails', o => o.kind && !PARAPETTI.includes(o.kind) ? String(o.kind) : o.fn && !LEGNI[o.fn] ? String(o.fn) : lati(o)) || lista(p.labels, 'labels') || lista(p.groups, 'groups')
    || lista(p.floors, 'floors', pavim)
    || lista(p.furniture, 'furniture', arredo) || lista(p.sys, 'sys', o => SYS[o.t] ? '' : String(o.t))
    || lista(p.runs, 'runs', r => RUNK[r.k] ? '' : String(r.k)) || lista(p.variants, 'variants');
}

/* Ogni apertura ha un codice, unico nel suo muro: serve a riconoscerla quando si uniscono due salvataggi e a darle il suo
   colore in ogni versione. Nelle piantine salvate prima manca: lo ricavo dalla posizione nell'elenco, così due dispositivi
   che partono dallo stesso file danno gli stessi codici. */
function codiciAperture(ops){
  const usati = new Set();
  const dati = ops.map(o => { const id = typeof o.id === 'string' && o.id && !usati.has(o.id) ? o.id : ''; if (id) usati.add(id); return id; });
  return ops.map((o, i) => {
    let id = dati[i];
    if (!id){ let n = i; while (usati.has('a' + n)) n++; id = 'a' + n; usati.add(id); }
    return Object.assign({}, o, { id });
  });
}
/* un muro accorciato o spostato non lascia porte e finestre a mezz'aria: rientrano nel muro, e se non ci stanno si stringono */
function apertureDentro(w){
  const h = isH(w), a = h ? w.x1 : w.y1, b = h ? w.x2 : w.y2;
  w.ops.forEach(o => {
    if (o.p - o.w/2 >= a - .01 && o.p + o.w/2 <= b + .01) return;
    o.w = Math.max(6, Math.min(o.w, b - a));
    o.p = o.w > b - a ? (a + b) / 2 : clamp(o.p, a + o.w/2, b - o.w/2);
  });
}

/* altezza del bordo di sopra e, per le finestre, di quello di sotto: solo se diverse da quelle di sempre */
function altezze(o){
  const n = v => typeof v === 'number' && isFinite(v), win = o.t === 'win', out = {}; if (o.t === 'lift') return out;
  const h = n(o.h) ? clamp(o.h, win ? .6 : 1.6, 2.85) : HEAD; if (Math.abs(h - HEAD) > .001) out.h = h;
  if (win){ const z = clamp(n(o.z) ? o.z : SILL, .1, h - .3); if (Math.abs(z - SILL) > .001) out.z = z; }
  return out;
}
/** pulisce e completa una piantina grezza (JSON) dopo averla portata all'ultimo formato
    @returns {import('./piantina').Piantina} */
function normalize(p){
  const num = v => (typeof v === 'number' && isFinite(v));
  p = migrate(p);
  /** @type {import('./piantina').Piantina} */
  const out = { v:PLAN_V, walls:[], columns:[], floors:[], rails:[], labels:[], furniture:[], sys:[], runs:[], groups:[], variants:[], active:'' };
  (p.walls || []).forEach(w => {
    if (![w.x1,w.y1,w.x2,w.y2].every(num)) return;
    let x1 = w.x1, y1 = w.y1, x2 = w.x2, y2 = w.y2;
    if (Math.abs(x2-x1) >= Math.abs(y2-y1)) y2 = y1; else x2 = x1;
    if (Math.abs(x2-x1) + Math.abs(y2-y1) < 0.5) return;
    out.walls.push({ id:w.id || uid(), x1:Math.min(x1,x2), y1:Math.min(y1,y2), x2:Math.max(x1,x2), y2:Math.max(y1,y2),
      k:w.k === 'e' ? 'e' : 'i', col:okCol(w.col), tx:okTex(w.tx), sa:normSide(w.sa), sb:normSide(w.sb),
      ops:codiciAperture(w.ops || []).filter(o => num(o.p) && num(o.w)).map(o => Object.assign({ id:o.id, p:o.p, w:Math.max(6,o.w), col:okCol(o.col),
        t:APERTURE.indexOf(o.t) >= 0 ? o.t : 'door', s:o.s === -1 ? -1 : 1,
        n:num(o.n) && o.n >= 1 ? clamp(Math.round(o.n), 1, 24) : undefined, fc:okCol(o.fc),
        c:o.c === -1 ? -1 : undefined, m:MODI.includes(o.m) ? o.m : undefined }, altezze(o), normStile(o))) });
    apertureDentro(out.walls[out.walls.length - 1]);
  });
  (p.columns || []).forEach(c => {
    if (![c.x0,c.x1,c.y0,c.y1].every(num)) return;
    out.columns.push({ col:okCol(c.col), tx:okTex(c.tx), id:c.id || uid(), x0:Math.min(c.x0,c.x1), x1:Math.max(c.x0,c.x1), y0:Math.min(c.y0,c.y1), y1:Math.max(c.y0,c.y1) });
  });
  (p.floors || []).forEach(f => {
    if (!Array.isArray(f.pts) || f.pts.length < 3 || !f.pts.every(q => Array.isArray(q) && num(q[0]) && num(q[1]))) return;
    out.floors.push({ id:f.id || uid(), name:String(f.name || ''), m:(FLOORS[f.m] || f.m === 'colore') ? f.m : 'parquet', col:okCol(f.col), pts:f.pts.map(q => [q[0],q[1]]),
      bud:num(f.bud) && f.bud > 0 ? Math.round(Math.min(f.bud, 1e7)) : undefined });
  });
  (p.rails || []).forEach(r => {
    if (!Array.isArray(r.pts) || r.pts.length < 2 || !r.pts.every(q => Array.isArray(q) && num(q[0]) && num(q[1]))) return;
    out.rails.push({ id:r.id || uid(), kind:(r.kind === 'glazed' || r.kind === 'fence') ? r.kind : 'rail', h:(typeof r.h === 'number' && isFinite(r.h)) ? clamp(r.h, .3, 2) : undefined, col:okCol(r.col), tx:okTex(r.tx), base:(typeof r.base === 'number' && isFinite(r.base)) ? clamp(r.base, 0, 1.2) : undefined, bcol:okCol(r.bcol), pw:num(r.pw) ? clamp(r.pw, .2, 4) : undefined, fc:okCol(r.fc), fn:LEGNI[r.fn] ? r.fn : undefined, sa:normSide(r.sa), sb:normSide(r.sb), pts:r.pts.map(q => [q[0],q[1]]) });
  });
  (p.labels || []).forEach(l => {
    if (!num(l.x) || !num(l.y)) return;
    out.labels.push({ id:l.id || uid(), text:String(l.text || ''), x:l.x, y:l.y, w:clamp(num(l.w) ? l.w : 1.2, .3, 8), g:l.g ? 1 : 0 });
  });
  out.furniture = normFurn(p.furniture);
  /* impianti: comuni a tutte le versioni di arredo */
  const note = v => (typeof v === 'string' && v.trim()) ? v.trim().slice(0, 80) : undefined;
  (p.sys || []).forEach(o => {
    if (!o || !SYS[o.t] || !num(o.x) || !num(o.y)) return;
    out.sys.push({ id:o.id || uid(), t:o.t, x:o.x, y:o.y, z:clamp(num(o.z) ? o.z : SYS[o.t].z, 0, 4),
      rot:num(o.rot) ? ((o.rot % 360) + 360) % 360 : 0, circ:note(o.circ) });
  });
  (p.runs || []).forEach(r => {
    if (!r || !RUNK[r.k] || !Array.isArray(r.pts) || r.pts.length < 2 || !r.pts.every(q => Array.isArray(q) && num(q[0]) && num(q[1]))) return;
    out.runs.push({ id:r.id || uid(), k:r.k, h:clamp(num(r.h) ? r.h : RUNK[r.k].h, 0, 4), circ:note(r.circ), pts:r.pts.map(q => [q[0],q[1]]) });
  });
  /* gruppi di pareti (lati di muri) da cambiare insieme: comuni a tutte le versioni */
  const wids = new Set([...out.walls, ...out.rails].map(w => w.id));
  (Array.isArray(p.groups) ? p.groups : []).forEach(g => {
    if (!g || !Array.isArray(g.m)) return;
    const m = g.m.filter(x => Array.isArray(x) && wids.has(x[0]) && (x[1] === 'a' || x[1] === 'b')).map(x => [x[0], x[1]]);
    out.groups.push({ id:(typeof g.id === 'string' && g.id) ? g.id : uid(), name:String(g.name || '').trim().slice(0,40) || 'Gruppo', m:m });
  });
  (Array.isArray(p.variants) ? p.variants : []).forEach(v => {
    if (!v || typeof v !== 'object') return;
    const id = (typeof v.id === 'string' && v.id) ? v.id : uid();
    if (out.variants.some(x => x.id === id)) return;
    out.variants.push({ id:id, name:String(v.name || '').trim().slice(0,40) || ('Versione ' + (out.variants.length + 1)),
      furniture:normFurn(v.furniture), fin:normFin(v.fin, p.walls) });
  });
  if (!out.variants.length) out.variants.push({ id:'v1', name:'Versione 1' });
  out.active = out.variants.some(v => v.id === p.active) ? p.active : out.variants[0].id;
  /* i dati della versione attiva sono quelli della piantina stessa */
  const a = out.variants.find(v => v.id === out.active); delete a.furniture; delete a.fin;
  completaFin(out);
  return out;
}
/* opzioni del modello (es. tipo di lavello): si tengono solo quelle previste dal catalogo e diverse dal predefinito */
function normFurnOpts(d, o){
  if (!d.opts || !o || typeof o !== 'object') return undefined;
  const out = {};
  Object.keys(d.opts).forEach(k => { const v = d.opts[k].v; if (v.some(q => q[0] === o[k]) && o[k] !== v[0][0]) out[k] = o[k]; });
  return Object.keys(out).length ? out : undefined;
}
function normFurn(list){
  const num = v => (typeof v === 'number' && isFinite(v)), out = [];
  (Array.isArray(list) ? list : []).forEach(f => {
    if (!f || !FURN[f.type] || !num(f.x) || !num(f.y)) return;
    /** @type {any} */ const o = { id:f.id || uid(), type:f.type, x:f.x, y:f.y, rot:num(f.rot) ? ((f.rot % 360) + 360) % 360 : 0, ...normPezzo(f) };
    /* le altre alternative per lo stesso posto (alternative.js) */
    const visti = new Set([cidDi(f)]), alt = (Array.isArray(f.alt) ? f.alt : []).filter(a => a && FURN[a.type] && typeof a.id === 'string' && a.id && !visti.has(a.id) && visti.add(a.id));
    if (typeof f.cid === 'string' && f.cid && f.cid !== '0') o.cid = f.cid;
    if (alt.length) componi(o, [{ id:cidDi(o), ...normPezzo(f), type:f.type }, ...alt.map(a => ({ id:a.id, type:a.type, ...normPezzo(a) }))], cidDi(o));
    out.push(o);
  });
  return out;
}
/* misure, aspetto e acquisto di un arredo o di una sua alternativa */
function normPezzo(f){
  const num = v => (typeof v === 'number' && isFinite(v)), d = FURN[f.type];
  return { w:clamp(num(f.w) ? f.w : d.w, .1, 8), d:clamp(num(f.d) ? f.d : d.d, .1, 8), h:clamp(num(f.h) ? f.h : d.h, .01, 4), col:okCol(f.col),
      col2:d.c2 ? okCol(f.col2) : undefined, col3:d.fin && d.fin.lav ? okCol(f.col3) : undefined, o:normFurnOpts(d, f.o),
      /* acquisto (lista della spesa): prezzo in euro, negozio, link al prodotto, già presente */
      pr:num(f.pr) && f.pr > 0 ? Math.round(Math.min(f.pr, 1e6) * 100) / 100 : undefined,
      shop:(typeof f.shop === 'string' && f.shop.trim()) ? f.shop.trim().slice(0, 40) : undefined,
      url:(typeof f.url === 'string' && /^https?:\/\/\S+$/.test(f.url.trim())) ? f.url.trim().slice(0, 600) : undefined,
      own:f.own ? 1 : undefined,
      nome:(typeof f.nome === 'string' && f.nome.trim()) ? f.nome.trim().slice(0, 40) : undefined };
}

/* ------------------------- Versioni di arredo -------------------------
   Muri, porte, finestre, forma delle stanze, colonne, parapetti e nomi sono comuni a tutte le versioni.
   Ogni versione ha i suoi arredi e le sue finiture: materiale dei pavimenti, colori e rivestimenti
   di muri, colonne e parapetti, colore delle porte.
   La versione attiva vive direttamente nella piantina (st.plan.furniture, f.m, w.col…);
   le altre sono conservate in st.plan.variants come { id, name, furniture, fin }. */
const FIN_KEYS = { walls:['col','tx','sa','sb'], columns:['col','tx'], rails:['col','tx','bcol','sa','sb'], floors:['m','col'] };
const jc = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
function normFin(fin, muri){
  const out = {};
  if (!fin || typeof fin !== 'object') return out;
  Object.keys(FIN_KEYS).forEach(k => {
    const src = fin[k]; if (!src || typeof src !== 'object') return;
    const m = out[k] = {};
    Object.keys(src).forEach(id => {
      const e = src[id]; if (!e || typeof e !== 'object') return;
      const o = {};
      FIN_KEYS[k].forEach(f => {
        const v = f === 'm' ? ((FLOORS[e.m] || e.m === 'colore') ? e.m : 'parquet')
                : f === 'tx' ? okTex(e.tx) : (f === 'sa' || f === 'sb') ? normSide(e[f]) : okCol(e[f]);
        if (v !== undefined) o[f] = v;
      });
      if (k === 'walls' && e.dc && typeof e.dc === 'object'){
        /* colori delle porte per codice; nelle piantine salvate prima erano in ordine di posizione */
        const dc = {}, w = Array.isArray(e.dc) && (muri || []).find(q => q.id === id), cod = w ? codiciAperture(w.ops || []) : [];
        if (Array.isArray(e.dc)) e.dc.forEach((c, i) => { if (okCol(c) && cod[i]) dc[cod[i].id] = okCol(c); });
        else Object.keys(e.dc).forEach(q => { if (okCol(e.dc[q])) dc[q] = okCol(e.dc[q]); });
        if (Object.keys(dc).length) o.dc = dc;
      }
      m[id] = o;
    });
  });
  const so = {}; Object.keys(fin.ops && typeof fin.ops === 'object' ? fin.ops : {}).forEach(k => { const e = normStile(fin.ops[k] || {}); if (Object.keys(e).length) so[k] = e; });
  if (Object.keys(so).length) out.ops = so;
  return out;
}
const ogniApertura = (p, fn) => p.walls.forEach(w => w.ops.forEach(o => fn(o, w.id + '/' + o.id, w)));
function takeFinishes(p){
  const fin = {};
  Object.keys(FIN_KEYS).forEach(k => {
    const m = fin[k] = {};
    p[k].forEach(o => {
      const e = {};
      FIN_KEYS[k].forEach(f => { if (o[f] !== undefined) e[f] = jc(o[f]); });
      if (k === 'walls' && o.ops.some(op => op.col)){ e.dc = {}; o.ops.forEach(op => { if (op.col) e.dc[op.id] = op.col; }); }
      m[o.id] = e;
    });
  });
  const so = {}; ogniApertura(p, (op, k) => { const e = normStile(op); if (Object.keys(e).length) so[k] = e; });
  if (Object.keys(so).length) fin.ops = so;
  return fin;
}
function putFinishes(p, fin){
  Object.keys(FIN_KEYS).forEach(k => {
    const m = (fin && fin[k]) || {};
    p[k].forEach(o => {
      const e = m[o.id]; if (!e) return;        /* elemento aggiunto dopo: tiene le finiture attuali */
      FIN_KEYS[k].forEach(f => { if (f !== 'm') o[f] = jc(e[f]); });
      if (k === 'floors' && e.m) o.m = e.m;
      if (k === 'walls') o.ops.forEach(op => { op.col = (e.dc && e.dc[op.id]) || undefined; });
    });
  });
  ogniApertura(p, (op, k, w) => { if (!fin || !fin.walls || !fin.walls[w.id]) return; STILI.forEach(c => { delete op[c]; }); Object.assign(op, jc((fin.ops && fin.ops[k]) || {})); });
}
/* Un muro o un pavimento aggiunto mentre guardi una versione prende le stesse finiture anche nelle altre; quelle di elementi
   eliminati si tolgono. Così ogni versione è completa e cambiare quella che si guarda non modifica i dati. */
function completaFin(p){
  let ora = null;
  p.variants.forEach(v => {
    if (v.id === p.active) return;
    if (!ora) ora = takeFinishes(p);
    const fin = v.fin || {}; v.fin = {};
    Object.keys(FIN_KEYS).forEach(k => {
      const m = v.fin[k] = {}, f = fin[k] || {};
      p[k].forEach(o => { m[o.id] = f[o.id] || jc(ora[k][o.id]); });
    });
    const so = {}; ogniApertura(p, (op, k, w) => { const e = ((fin.walls && fin.walls[w.id] ? fin.ops : ora.ops) || {})[k]; if (e) so[k] = jc(e); });
    if (Object.keys(so).length) v.fin.ops = so;
  });
}
const activeVar = p => p.variants.find(v => v.id === p.active);
/* conserva nella lista i dati della versione attiva */
function storeActive(p){ completaFin(p); const a = activeVar(p); a.furniture = jc(p.furniture); a.fin = takeFinishes(p); }
/* porta nella piantina i dati di un’altra versione (dopo storeActive) */
function loadVariant(p, id){
  const v = p.variants.find(x => x.id === id); if (!v) return;
  p.furniture = jc(v.furniture || []); putFinishes(p, v.fin);
  delete v.furniture; delete v.fin; p.active = id;
}
/* una copia della piantina con la versione indicata attiva (per il confronto) */
function variantPlan(id){
  if (id === st.plan.active) return st.plan;
  const c = jc(st.plan); storeActive(c); loadVariant(c, id); return c;
}

/* ------------------------- Unione dei salvataggi -------------------------
   Il salvataggio sul dispositivo nasce da una certa piantina pubblicata (base). Se nel frattempo
   ne è stata pubblicata una nuova, unisco le due cose campo per campo: di ogni muro, apertura, arredo…
   quello che hai cambiato tu resta com'è, quello che non hai toccato prende il valore nuovo. Se tu sposti il
   divano e l'altro dispositivo ne scrive il prezzo, restano spostamento e prezzo.
   Gli elementi aggiunti da una parte o dall'altra ci sono tutti; quelli eliminati spariscono, a meno che l'altra
   parte non li abbia cambiati: nel dubbio il lavoro resta. Se è cambiato lo stesso campo, vale il tuo.
   Le versioni di arredo si uniscono allo stesso modo (nome, arredi e finiture di ciascuna). */

/* testo che non dipende dall'ordine in cui i campi sono stati scritti, e ignora quelli vuoti */
function testo(o){
  if (Array.isArray(o)) return '[' + o.map(testo).join(',') + ']';
  if (o && typeof o === 'object') return '{' + Object.keys(o).filter(k => o[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + testo(o[k])).join(',') + '}';
  return o === undefined ? 'null' : JSON.stringify(o);
}
const uguali = (a, b) => a === b || testo(a) === testo(b);
/* copia con tutte le versioni complete (anche quella attiva) e senza finiture sugli elementi comuni */
function expandPlan(p){
  const c = jc(p); storeActive(c);
  Object.keys(FIN_KEYS).forEach(k => c[k].forEach(o => {
    FIN_KEYS[k].forEach(f => { if (f !== 'm') delete o[f]; });
    if (k === 'floors') delete o.m;
    if (k === 'walls') o.ops.forEach(op => { delete op.col; });
  }));
  ogniApertura(c, op => STILI.forEach(k => { delete op[k]; }));
  delete c.furniture;
  return c;
}
/* Il contenuto di una piantina, come testo: uguale per due piantine con gli stessi dati, anche se l'ordine di campi ed elementi
   è diverso o se si sta guardando un'altra versione di arredo. Serve a sapere se c'è davvero qualcosa da salvare. */
function contenuto(p){
  const c = expandPlan(p), ord = l => l.sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  delete c.active;
  ['walls','columns','floors','rails','labels','sys','runs','groups'].forEach(k => ord(c[k] || (c[k] = [])));
  c.walls.forEach(w => ord(w.ops)); c.variants.forEach(v => ord(v.furniture));
  return testo(c);
}
/* la stessa piantina, guardando la versione indicata (se c'è ancora): quale versione si guarda resta di ogni dispositivo */
function conVersione(p, id){
  if (!id || id === p.active || !p.variants.some(v => v.id === id)) return p;
  const c = jc(p); storeActive(c); loadVariant(c, id); return normalize(c);
}

/* campi che hanno senso solo insieme: la posizione di un arredo (x, y e verso), i due estremi di un muro… */
const INSIEME = {
  walls:[['x1','y1','x2','y2']], columns:[['x0','y0','x1','y1']], labels:[['x','y']],
  furniture:[['x','y','rot']], sys:[['x','y','rot']],
  'fin.walls':[['col','tx']], 'fin.columns':[['col','tx']], 'fin.rails':[['col','tx']], 'fin.floors':[['m','col']]
};
const ARREDO_NUOVO = [['x','y','rot'], ['type','w','d','h','o','col','col2','col3']];      /* cambiato il tipo: le misure sono le sue */
/** unisce i campi di un elemento che c'è da tutte e due le parti
    @param {any} b com'era (può mancare) @param {any} m il mio @param {any} u l'altro */
function mergeCampi(b, m, u, tipo){
  if (tipo === 'furniture' && [b, m, u].some(o => o && (o.alt || o.cid))) return mergeAlternative(b, m, u);
  const out = {}, fatti = new Set();
  const gruppi = (tipo === 'furniture' || tipo === 'alt') && b && (m.type !== b.type || u.type !== b.type) ? ARREDO_NUOVO : INSIEME[tipo] || [];
  const scegli = ks => {
    const mio = !b || ks.some(k => !uguali(m[k], b[k])), da = mio ? m : u;
    ks.forEach(k => { fatti.add(k); if (da[k] !== undefined) out[k] = da[k]; });
  };
  Object.keys(m).concat(Object.keys(u)).forEach(k => {
    if (fatti.has(k)) return;
    if (k === 'ops'){ fatti.add(k); out.ops = mergeList(b && b.ops, m.ops || [], u.ops || [], 'ops'); return; }
    if (k === 'dc'){ fatti.add(k); const d = mergeCampi(b && (b.dc || {}), m.dc || {}, u.dc || {}, 'dc'); if (Object.keys(d).length) out.dc = d; return; }
    scegli(gruppi.find(g => g.includes(k)) || [k]);
  });
  return out;
}
/* un arredo con più alternative: si uniscono una per una, per id. Se da una parte si cambia quella montata e dall'altra si scrive
   il prezzo di quella di prima, il prezzo resta alla sua */
function mergeAlternative(b, m, u){
  const posto = f => f && { id:f.id, x:f.x, y:f.y, rot:f.rot }, lista = f => f && alternative(f);
  const out = mergeCampi(posto(b), posto(m), posto(u), 'furniture'), cb = b && cidDi(b);
  return componi(out, mergeList(lista(b), lista(m), lista(u), 'alt'), cidDi(m) !== cb ? cidDi(m) : cidDi(u));
}
/** @param {(b: any, m: any, u: any) => any} [unisci] */
function mergeList(base, mine, pub, tipo, unisci){
  const mappa = l => new Map((l || []).map(o => [o.id, o])), B = mappa(base), M = mappa(mine), U = mappa(pub), out = [];
  mine.forEach(o => {
    const b = B.get(o.id), u = U.get(o.id);
    if (u) out.push(unisci ? unisci(b, o, u) : mergeCampi(b, o, u, tipo));
    else if (!b || !uguali(o, b)) out.push(o);                 /* aggiunto da te, o tolto dall'altro mentre tu lo cambiavi */
  });
  pub.forEach(o => { if (!M.has(o.id) && (!B.has(o.id) || !uguali(o, B.get(o.id)))) out.push(o); });
  return out;
}
function mergeMap(base, mine, pub, tipo){
  const out = {}, b = base || {}, m = mine || {}, u = pub || {};
  new Set(Object.keys(m).concat(Object.keys(u))).forEach(id => {
    if (m[id] && u[id]) out[id] = mergeCampi(b[id], m[id], u[id], tipo);
    else out[id] = m[id] || u[id];                              /* se l'elemento non c'è più, normalize() la toglie */
  });
  return out;
}
/* base può mancare (salvataggi della versione precedente dell'app): allora muri, pavimenti, colonne e parapetti
   vengono dalla piantina nuova, e del mio salvataggio tengo arredi, finiture, nomi e impianti */
function mergePlans(baseP, mineP, pubP){
  const m = expandPlan(mineP), u = expandPlan(pubP), b = baseP ? expandPlan(baseP) : null;
  const out = m;
  ['walls','columns','floors','rails'].forEach(k => { out[k] = b ? mergeList(b[k], m[k], u[k], k) : u[k]; });
  ['labels','sys','runs','groups'].forEach(k => { out[k] = mergeList(b && b[k], m[k] || [], u[k] || [], k); });
  out.variants = mergeList(b && b.variants, m.variants, u.variants, 'variants', (bv, mv, uv) => {
    const fin = {};
    Object.keys(FIN_KEYS).forEach(k => { fin[k] = mergeMap(bv && bv.fin[k], mv.fin[k], uv.fin[k], 'fin.' + k); });
    const so = {}, bo = bv && (bv.fin.ops || {}), mo = mv.fin.ops || {}, uo = uv.fin.ops || {};      /* chi non ha voce è senza stile: anche toglierlo è un cambiamento */
    new Set(Object.keys(mo).concat(Object.keys(uo))).forEach(id => { const e = mergeCampi(bo && (bo[id] || {}), mo[id] || {}, uo[id] || {}, 'fin.ops'); if (Object.keys(e).length) so[id] = e; });
    if (Object.keys(so).length) fin.ops = so;
    return { id:mv.id, name:(!bv || mv.name !== bv.name) ? mv.name : uv.name,
      furniture:bv ? mergeList(bv.furniture, mv.furniture, uv.furniture, 'furniture') : mv.furniture, fin:fin };
  });
  if (!out.variants.length) return normalize(mineP);
  const act = out.variants.some(v => v.id === m.active) ? m.active : out.variants[0].id;
  const a = out.variants.find(v => v.id === act);
  out.furniture = a.furniture || []; out.active = act;
  putFinishes(out, a.fin);
  return normalize(out);
}

/* Testo JSON leggibile e adatto a git: un elemento per riga dentro ogni elenco. Il giro a zero non lo scrivo (normFurn lo
   rimette): meno il file pesa, più è facile che l'ultimo salvataggio parta mentre la pagina si chiude (vedi ghFetch) */
const corto = f => { if (f.rot !== 0) return f; const { rot, ...q } = f; return q; };
function planToJson(p0){
  const p = Object.assign({}, p0, p0.furniture && { furniture:p0.furniture.map(corto) },
    p0.variants && { variants:p0.variants.map(v => v.furniture ? Object.assign({}, v, { furniture:v.furniture.map(corto) }) : v) });
  const keys = Object.keys(p), out = ['{'];
  keys.forEach((k, i) => {
    const v = p[k], comma = i < keys.length - 1 ? ',' : '';
    if (Array.isArray(v) && v.length && v[0] && typeof v[0] === 'object')
      out.push('  ' + JSON.stringify(k) + ': [\n' + v.map(o => JSON.stringify(o)).join(',\n') + '\n  ]' + comma);
    else out.push('  ' + JSON.stringify(k) + ': ' + JSON.stringify(v) + comma);
  });
  out.push('}');
  return out.join('\n') + '\n';
}

export { PLAN_V, STILI, activeVar, continua, conVersione, contenuto, isH, loadVariant, mergePlans, migrate, normalize, planToJson, sconosciuto, snapWallEnds, storeActive, uid, variantPlan, wallJoin, wallRenderEnds, wallT };
