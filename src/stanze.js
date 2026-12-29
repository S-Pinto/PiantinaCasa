import { H, S, pointInPoly, polyArea, sopraAp, sottoAp, st } from './core.js';
import { isH, wallT } from './model.js';

/* Le stanze come forma: i muri di ogni lato, dove si interrompono, superficie netta, perimetro, metri quadri da pitturare,
   e il nome con cui chiamarle. Solo geometria: il disegno delle quote è in misure.js. */

const OUTDOOR = /balcon|veranda|terrazz/i, SKIP = /scale|ascensore/i;
const railThick = r => r.kind === 'glazed' ? 5 : r.kind === 'fence' ? 6 : 8;
/* Il nome di una stanza: quello scritto in pianta, se dice qual è. Se più stanze hanno la stessa scritta («Letto») o è
   un'abbreviazione («Rip.») vale il nome del pavimento («Camera 1»), così scheda, elenchi e lista della spesa non le confondono. */
function nomeStanza(l, f){
  const t = l && l.text ? l.text.trim() : '';
  if (!f) return t;
  if (!t || /\.$/.test(t)) return f.name || t;
  return f.name && st.plan.labels.some(q => q !== l && !q.g && q.text && q.text.trim() === t) ? f.name : t;
}

/* la scritta che dà il nome a un pavimento: quella che ci sta sopra o, se è un pezzo senza scritta (il corridoio è fatto di più
   pavimenti), la più vicina fra quelle dei pavimenti con lo stesso nome */
const sopra = l => st.plan.floors.filter(f => f.name && pointInPoly(l.x, l.y, f.pts)).sort((a, b) => polyArea(a.pts) - polyArea(b.pts))[0];
const scritte = () => st.plan.labels.filter(l => !l.g && l.text);
/** nome da mostrare per una scritta della pianta; due stanze con lo stesso nome prendono un numero, da ovest a est */
function nomeScritta(l){
  const n = nomeStanza(l, sopra(l)), pari = scritte().filter(q => nomeStanza(q, sopra(q)) === n).sort((a, b) => a.x - b.x || a.y - b.y);
  return pari.length > 1 ? n + ' ' + (pari.indexOf(l) + 1) : n;
}
/** nome di un pavimento, lo stesso negli elenchi, nella scheda e sulla pianta */
function nomeDi(f){
  let l = scritte().find(q => pointInPoly(q.x, q.y, f.pts));
  if (!l){
    const cx = f.pts.reduce((a, p) => a + p[0], 0) / f.pts.length, cy = f.pts.reduce((a, p) => a + p[1], 0) / f.pts.length;
    l = scritte().filter(q => { const s = sopra(q); return s && s.name === f.name; }).sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy))[0];
  }
  return l ? nomeScritta(l) : f.name;
}

function boundSegs(){
  const out = [];
  st.plan.walls.forEach(w => { const h = isH(w);
    out.push({ h, c:h ? w.y1 : w.x1, a:h ? w.x1 : w.y1, b:h ? w.x2 : w.y2, t:wallT(w), ops:w.ops || [], kind:'wall', muro:w }); });
  st.plan.rails.forEach(r => { for (let i = 0; i < r.pts.length - 1; i++){
    const p = r.pts[i], q = r.pts[i + 1], h = Math.abs(p[1] - q[1]) < 1e-6, v = Math.abs(p[0] - q[0]) < 1e-6;
    if (!h && !v) continue;
    const a = h ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]), b = h ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
    out.push({ h, c:h ? p[1] : p[0], a, b, t:railThick(r), ops:[], kind:r.kind || 'rail' });
  } });
  return out;
}
/* il poligono del pavimento passa per l’asse dei muri: sposto ogni lato sul filo interno del suo muro
   e ricavo i nuovi vertici. Solo per stanze con lati orizzontali e verticali (tutte, in questa casa). */
/* lunghezza di lo–hi coperta dai segmenti; un buco fino a 24 cm è l'incrocio con un altro muro o una colonna, non un passaggio */
function coperto(segs, lo, hi){
  const GIUNTO = 6; let da = lo, tot = 0;
  segs.map(s => [Math.max(lo, s.a), Math.min(hi, s.b)]).filter(s => s[1] > s[0]).sort((p, q) => p[0] - q[0]).forEach(s => {
    if (s[0] - da <= GIUNTO) s[0] = Math.min(s[0], da);
    if (s[1] <= da) return;
    tot += s[1] - Math.max(da, s[0]); da = s[1];
  });
  return tot && hi - da <= GIUNTO ? tot + hi - da : tot;
}
/* i tratti di lo–hi dove non c'è niente: si passa nella stanza accanto */
function buchi(segs, lo, hi){
  const out = []; let da = lo;
  segs.map(s => [s.a, s.b]).sort((p, q) => p[0] - q[0]).concat([[hi, hi]]).forEach(s => { const a = Math.min(s[0], hi); if (a - da > 6) out.push([da, a]); da = Math.max(da, s[1]); });
  return out;
}
function roomWalls(f, segs){
  let pts = f.pts.filter((p, i, a) => { const q = a[(i + 1) % a.length]; return Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > 0.01; });
  pts = pts.filter((p, i, a) => { const o = a[(i - 1 + a.length) % a.length], q = a[(i + 1) % a.length];
    return !((Math.abs(o[0] - p[0]) < 1e-6 && Math.abs(p[0] - q[0]) < 1e-6) || (Math.abs(o[1] - p[1]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6)); });
  const n = pts.length;
  if (n < 4 || !pts.every((p, i) => { const q = pts[(i + 1) % n]; return Math.abs(p[0] - q[0]) < 1e-6 || Math.abs(p[1] - q[1]) < 1e-6; })) return null;
  /* giro in senso orario sullo schermo, partendo dall’angolo in alto a sinistra */
  let sa = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % n]; sa += p[0] * q[1] - q[0] * p[1]; });
  if (sa < 0) pts.reverse();
  let k0 = 0; pts.forEach((p, i) => { const b = pts[k0]; if (p[1] < b[1] - 1e-6 || (Math.abs(p[1] - b[1]) < 1e-6 && p[0] < b[0])) k0 = i; });
  pts = pts.slice(k0).concat(pts.slice(0, k0));
  segs = segs || boundSegs();
  const edges = pts.map((p, i) => {
    const q = pts[(i + 1) % n], h = Math.abs(p[1] - q[1]) < 1e-6, c = h ? p[1] : p[0];
    const a = h ? Math.min(p[0], q[0]) : Math.min(p[1], q[1]), b = h ? Math.max(p[0], q[0]) : Math.max(p[1], q[1]);
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
    const sgn = h ? (pointInPoly(mx, my + 0.5, pts) ? 1 : -1) : (pointInPoly(mx + 0.5, my, pts) ? 1 : -1);
    const hits = segs.filter(s => s.h === h && Math.abs(s.c - c) <= 6 && Math.min(s.b, b) - Math.max(s.a, a) > 2);
    let inner = c, kind = 'open';
    if (hits.length){
      const best = hits.reduce((m, s) => (Math.min(s.b, b) - Math.max(s.a, a)) > (Math.min(m.b, b) - Math.max(m.a, a)) ? s : m);
      inner = best.c + sgn * best.t / 2; kind = best.kind;
    }
    return { h, c, a, b, sgn, inner, hits, kind };
  });
  const V = edges.map((e, i) => { const pe = edges[(i - 1 + n) % n]; return e.h ? [pe.inner, e.inner] : [e.inner, pe.inner]; });
  let letter = 0;
  const walls = edges.map((e, i) => {
    const A = V[i], B = V[(i + 1) % n];
    const lo = e.h ? Math.min(A[0], B[0]) : Math.min(A[1], B[1]), hi = e.h ? Math.max(A[0], B[0]) : Math.max(A[1], B[1]);
    const ops = [];
    e.hits.forEach(s => s.ops.forEach(o => { if (o.p > lo && o.p < hi) ops.push({ t:o.t, w:o.w * S, lo:o.p - o.w / 2, hi:o.p + o.w / 2, op:o, muro:s.muro }); }));
    ops.sort((p, q) => p.lo - q.lo);
    const len = (hi - lo) * S;
    /* quanto di questo lato è muro davvero: dove il muro si interrompe si passa nella stanza accanto (o c'è una vetrata) */
    const muro = coperto(e.hits.filter(s => s.kind === 'wall'), lo, hi) * S, vuoto = len - coperto(e.hits, lo, hi) * S;
    const w = { A, B, h:e.h, sgn:e.sgn, len, muro, vuoto, buchi:buchi(e.hits, lo, hi), kind:e.kind, ops, id:'' };
    if (e.kind !== 'open' && len >= 0.2) w.id = String.fromCharCode(65 + letter++);
    return w;
  });
  const area = polyArea(V) * S * S, per = walls.reduce((m, w) => m + w.len, 0);
  /* superficie delle pareti in muratura da pitturare, tolte porte e finestre */
  let paint = 0;
  walls.forEach(w => { if (w.muro < .05) return; paint += w.muro * H;
    w.ops.forEach(o => { paint -= o.w * (sopraAp(o.op) - sottoAp(o.op)); }); });
  return { V, walls, area, per, paint };
}

export { OUTDOOR, SKIP, boundSegs, nomeDi, nomeScritta, nomeStanza, railThick, roomWalls };
