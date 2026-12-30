import { pointInPoly } from './core.js';
import { continua, isH, uid, wallT } from './model.js';

/* I tratti di un muro. Un muro può passare da un ambiente all'altro: comincia in corridoio, incrocia un altro muro e continua sul
   balcone. Qui si trova dove cambia ambiente, lo si divide in due muri sulla stessa linea (ognuno con colori, tipo e posizione
   suoi) e lo si riunisce. Geometria e dati soltanto, senza scena. Nel formato della piantina non c'è niente di nuovo. */
const MINIMO = 4, CORTO = 9, VICINI = 6;                  /* px: 16 cm il pezzo più corto; sotto i 36 cm un cambio d'ambiente è solo l'angolo di un altro muro */
const lungo = w => isH(w) ? [w.x1, w.x2] : [w.y1, w.y2];
const asse = w => isH(w) ? w.y1 : w.x1;

/** si può tagliare il muro in v? Non troppo vicino alle estremità e non dentro una porta o una finestra */
function tagliabile(w, v){
  const [a, b] = lungo(w);
  return v - a >= MINIMO && b - v >= MINIMO && !w.ops.some(o => v > o.p - o.w/2 - .01 && v < o.p + o.w/2 + .01);
}
/** dove muri, parapetti e vetrate arrivano contro il muro o lo attraversano */
function incroci(plan, w){
  const h = isH(w), c = asse(w), t = wallT(w), out = [];
  const prova = (vh, vc, lo, hi) => { if (vh !== h && c >= lo - t/2 - 6 && c <= hi + t/2 + 6 && tagliabile(w, vc)) out.push(vc); };
  plan.walls.forEach(v => { if (v.id !== w.id) prova(isH(v), asse(v), ...lungo(v)); });
  plan.rails.forEach(r => { for (let i = 0; i < r.pts.length - 1; i++){
    const p = r.pts[i], q = r.pts[i + 1], vh = Math.abs(q[1] - p[1]) <= Math.abs(q[0] - p[0]), k = vh ? 0 : 1;
    prova(vh, p[1 - k], Math.min(p[k], q[k]), Math.max(p[k], q[k]));
  } });
  return out.sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > .01);
}
/** il pavimento che un tratto (da lo a hi) ha davanti da un lato, null se guarda fuori */
function davanti(plan, w, lato, lo, hi){
  const h = isH(w), u = asse(w) + (lato === 'a' ? -1 : 1) * (wallT(w)/2 + 1.5), conta = new Map(), N = 9;
  for (let i = 0; i < N; i++){
    const v = lo + (hi - lo) * (i + .5) / N, f = plan.floors.find(q => pointInPoly(h ? v : u, h ? u : v, q.pts)) || null;
    conta.set(f, (conta.get(f) || 0) + 1);
  }
  return [...conta].sort((p, q) => q[1] - p[1])[0][0];
}
/** tutto quello che si colora come una parete: i muri, e i parapetti e le vetrate di un tratto solo (il muretto sotto i vetri),
    visti come muri. Per cambiarne i colori serve l'originale, non questa copia. */
const pareti = plan => plan.walls.concat(plan.rails.filter(r => r.kind !== 'fence' && r.pts.length === 2).map(r => { const [p, q] = r.pts;
  const h = Math.abs(q[1] - p[1]) <= Math.abs(q[0] - p[0]);
  return { id:r.id, k:'i', ops:[], x1:Math.min(p[0], q[0]), x2:h ? Math.max(p[0], q[0]) : Math.min(p[0], q[0]), y1:Math.min(p[1], q[1]), y2:h ? Math.min(p[1], q[1]) : Math.max(p[1], q[1]) }; }));
const stesso = (f, g) => f === g || !!f && !!g && !!f.name && f.name.trim() === g.name.trim();
/** @typedef {{ id:string, lo:number, hi:number, a:any, b:any }} Tratto */
/** i tratti di un muro solo: si dividono agli incroci dove da un lato o dall'altro cambia l'ambiente
    @returns {Tratto[]} */
function trattiMuro(plan, w){
  const [a, b] = lungo(w), fai = (lo, hi) => ({ id:w.id, lo, hi, a:davanti(plan, w, 'a', lo, hi), b:davanti(plan, w, 'b', lo, hi) });
  const punti = [a, ...incroci(plan, w), b], out = [];
  for (let i = 0; i < punti.length - 1; i++){
    const t = fai(punti[i], punti[i + 1]), p = out[out.length - 1];
    if (p && (stesso(p.a, t.a) && stesso(p.b, t.b) || Math.min(t.hi - t.lo, p.hi - p.lo) < CORTO)) out[out.length - 1] = fai(p.lo, t.hi); else out.push(t);
  }
  return out;
}
/** i muri che continuano w sulla stessa linea, dello stesso tipo, w compreso, in ordine */
function fila(plan, w){
  const tutti = plan.walls.filter(v => v.k === w.k), out = [w];
  for (let i = 0; i < out.length; i++) tutti.forEach(v => { if (!out.includes(v) && continua(out[i], v)) out.push(v); });
  return out.sort((p, q) => lungo(p)[0] - lungo(q)[0]);
}
const tratti = (plan, w) => fila(plan, w).flatMap(v => trattiMuro(plan, v));

/* le finiture delle versioni che non si stanno guardando: sono scritte per codice del muro e per «muro/apertura» */
const altreFin = (plan, fn) => plan.variants.forEach(v => { if (v.fin) fn(v.fin); });
function spostaFinApertura(fin, da, oda, a, oa){
  if (fin.ops && fin.ops[da + '/' + oda]){ fin.ops[a + '/' + oa] = fin.ops[da + '/' + oda]; delete fin.ops[da + '/' + oda]; }
  const m = fin.walls || {}, dc = m[da] && m[da].dc;
  if (dc && dc[oda]){ if (m[a]) (m[a].dc = m[a].dc || {})[oa] = dc[oda]; delete dc[oda]; if (!Object.keys(dc).length) delete m[da].dc; }
}
/** divide il muro in v: il primo pezzo tiene il codice, il secondo è un muro nuovo uguale. Restituisce quello nuovo, null se non si può */
function dividi(plan, w, v){
  if (!tagliabile(w, v)) return null;
  const h = isH(w), n = JSON.parse(JSON.stringify(w)); n.id = uid();
  w[h ? 'x2' : 'y2'] = v; n[h ? 'x1' : 'y1'] = v;
  const oltre = w.ops.filter(o => o.p > v);
  n.ops = n.ops.filter(o => o.p > v); w.ops = w.ops.filter(o => o.p < v);
  altreFin(plan, fin => {
    if (fin.walls && fin.walls[w.id]){ const c = JSON.parse(JSON.stringify(fin.walls[w.id])); delete c.dc; fin.walls[n.id] = c; }
    oltre.forEach(o => spostaFinApertura(fin, w.id, o.id, n.id, o.id));
  });
  plan.groups.forEach(g => { g.m.filter(m => m[0] === w.id).forEach(m => g.m.push([n.id, m[1]])); });
  plan.walls.splice(plan.walls.indexOf(w) + 1, 0, n);
  return n;
}
/** porta un tratto a essere un muro a sé e lo restituisce */
function isola(plan, t){
  let w = plan.walls.find(q => q.id === t.id); if (!w) return null;
  const [a, b] = lungo(w);
  if (t.hi < b - .01) dividi(plan, w, t.hi);
  if (t.lo > a + .01) w = dividi(plan, w, t.lo) || w;
  return w;
}
/** tutta la fila torna un muro solo, con le finiture di w */
function riunisci(plan, w){
  const f = fila(plan, w), h = isH(w), via = f.filter(v => v !== w), usati = new Set(w.ops.map(o => o.id));
  w[h ? 'x1' : 'y1'] = Math.min(...f.map(v => lungo(v)[0])); w[h ? 'x2' : 'y2'] = Math.max(...f.map(v => lungo(v)[1]));
  via.forEach(v => {
    v.ops.forEach(o => { const id = usati.has(o.id) ? uid() : o.id; usati.add(id); altreFin(plan, fin => spostaFinApertura(fin, v.id, o.id, w.id, id)); w.ops.push(Object.assign({}, o, { id })); });
    altreFin(plan, fin => { if (fin.walls) delete fin.walls[v.id]; });
    plan.groups.forEach(g => { g.m.forEach(m => { if (m[0] === v.id) m[0] = w.id; }); g.m = g.m.filter((m, i) => g.m.findIndex(q => q[0] === m[0] && q[1] === m[1]) === i); });
  });
  plan.walls = plan.walls.filter(v => !via.includes(v));
}
/** Spostato di traverso un tratto, dove continuava resta uno scalino aperto: se lì non c'è già un muro, lo chiude.
    vicini: i muri che lo continuavano; prima: dov'era il suo asse */
function chiudiScalini(plan, w, vicini, prima){
  const h = isH(w), c = asse(w), [a, b] = lungo(w); if (Math.abs(c - prima) < .5) return;
  vicini.forEach(v => {
    const q = Math.abs(lungo(v)[0] - b) < 1 ? b : a, lo = Math.min(c, prima), hi = Math.max(c, prima);
    if (plan.walls.some(o => isH(o) !== h && Math.abs(asse(o) - q) <= VICINI && lungo(o)[0] <= lo + .5 && lungo(o)[1] >= hi - .5)) return;
    const n = { id:uid(), k:w.k, col:w.col, tx:w.tx, ops:[] };
    plan.walls.push(Object.assign(n, h ? { x1:q, x2:q, y1:lo, y2:hi } : { x1:lo, x2:hi, y1:q, y2:q }));
  });
}

export { chiudiScalini, davanti, dividi, fila, incroci, isola, lungo, pareti, riunisci, stesso, tagliabile, tratti, trattiMuro };
