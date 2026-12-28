import { HEAD, S, clamp, pointInPoly } from './core.js';
import { FURN } from './furniture.js';
import { LEGGERI } from './cammino.js';
import { isH, wallT } from './model.js';

/* Ci sta? Geometria pura, senza scena: porte e finestre che restano nel loro muro senza sovrapporsi, e arredi che entrano in un
   muro, in un altro arredo o escono di casa. Coordinate in px della piantina (1 px = 4 cm), profondità in metri nei risultati. */

/* ---------- aperture ---------- */
const estremi = w => isH(w) ? [w.x1, w.x2] : [w.y1, w.y2];
/** i tratti del muro liberi dalle altre aperture */
function trattiLiberi(w, o){
  const [a, b] = estremi(w), out = []; let da = a;
  w.ops.filter(q => q !== o).map(q => [q.p - q.w/2, q.p + q.w/2]).sort((x, y) => x[0] - y[0]).forEach(q => { if (q[0] > da) out.push([da, q[0]]); da = Math.max(da, q[1]); });
  if (b > da) out.push([da, b]);
  return out;
}
/** il posto più vicino a p dove un'apertura larga `larga` ci sta tutta (null: nel muro non c'è spazio) */
function postoApertura(w, o, larga, p){
  let best = null;
  trattiLiberi(w, o).forEach(([a, b]) => {
    if (b - a < larga - .01) return;
    const q = clamp(p, a + larga/2, Math.max(a + larga/2, b - larga/2));
    if (best === null || Math.abs(q - p) < Math.abs(best - p)) best = q;
  });
  return best;
}
/** il tratto libero in cui sta adesso l'apertura */
function trattoDi(w, o){ return trattiLiberi(w, o).find(([a, b]) => o.p >= a - .01 && o.p <= b + .01) || estremi(w); }
/** fin dove si può accorciare un muro senza lasciare fuori le sue aperture: [massimo dell'inizio, minimo della fine] */
function limitiMuro(w){
  let a = Infinity, b = -Infinity;
  w.ops.forEach(o => { a = Math.min(a, o.p - o.w/2); b = Math.max(b, o.p + o.w/2); });
  return [a, b];
}
/** di quanto si può spostare di traverso un muro, dati i muri collegati ({ id, key, orig }) che si accorciano o allungano con lui */
function corsaMuro(plan, collegati){
  let lo = -Infinity, hi = Infinity;
  collegati.forEach(c => {
    const w = plan.walls.find(q => q.id === c.id); if (!w) return;
    const [a, b] = estremi(w), [oa, ob] = limitiMuro(w), inizio = c.key === 'x1' || c.key === 'y1';
    if (inizio) hi = Math.min(hi, Math.min(b - 4, oa) - c.orig); else lo = Math.max(lo, Math.max(a + 4, ob) - c.orig);
  });
  /* se una porta era già fuori non blocco tutto: da fermo si resta fermi */
  return [Math.min(0, lo), Math.max(0, hi)];
}

/* ---------- arredi ---------- */
const PIATTO = .06;                                      /* tappeti, strisce LED: ci si può mettere sopra di tutto */
function angoli(f, margine){
  const t = f.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t), hw = Math.max(.5, f.w/S/2 - margine), hd = Math.max(.5, f.d/S/2 - margine);
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(p => [f.x + p[0]*c - p[1]*s, f.y + p[0]*s + p[1]*c]);
}
/** di quanto bisogna spostare uno dei due rettangoli (4 vertici) perché non si tocchino più, in px (≤ 0: non si toccano) */
function sovrapposti(A, B){
  let m = Infinity;
  for (const R of [A, B]) for (let i = 0; i < 2; i++){
    const dx = R[i+1][0] - R[i][0], dy = R[i+1][1] - R[i][1], l = Math.hypot(dx, dy) || 1, ax = dx/l, ay = dy/l;
    const pr = Q => { const v = Q.map(p => p[0]*ax + p[1]*ay); return [Math.min(...v), Math.max(...v)]; };
    const a = pr(A), b = pr(B); m = Math.min(m, a[1] - b[0], b[1] - a[0]);
    if (m <= 0) return m;
  }
  return m;
}
/* sedie, piante e lampade da terra stanno anche sotto un tavolo o a ridosso di un mobile */
const morbido = t => LEGGERI.has(t) || t === 'piantana' || !!FURN[t] && FURN[t].cat === 'Piante';
const quota = f => { const z = (FURN[f.type] && FURN[f.type].z) || 0; return [z, z + f.h]; };
/** le parti piene di un muro, senza porte e varchi */
function pieni(w){
  const h = isH(w), c = h ? w.y1 : w.x1, t = wallT(w)/2, out = [];
  const [a, b] = estremi(w); let da = a;
  const metti = (p, q) => { if (q - p > .5) out.push(h ? [[p, c-t], [q, c-t], [q, c+t], [p, c+t]] : [[c-t, p], [c+t, p], [c+t, q], [c-t, q]]); };
  w.ops.filter(o => o.t !== 'win').map(o => [o.p - o.w/2, o.p + o.w/2]).sort((x, y) => x[0] - y[0]).forEach(o => { metti(da, o[0]); da = Math.max(da, o[1]); });
  metti(da, b);
  return out;
}
/** gli arredi che occupano spazio alla stessa altezza di f (non tappeti, sedie, piante) */
function ingombranti(plan, f){
  const [z0, z1] = quota(f);
  return plan.furniture.filter(o => { if (o.id === f.id || morbido(o.type) || o.h <= PIATTO || !FURN[o.type]) return false; const [a, b] = quota(o); return Math.min(z1, b) - Math.max(z0, a) >= .04; });
}
/* lo spazio che serve a una porta: dalla parte dell'anta quanto è larga, dall'altra il passo per entrare */
const PASSO = .5 / S;
function vani(w){
  const h = isH(w), c = h ? w.y1 : w.x1, t = wallT(w)/2, out = [];
  w.ops.forEach(o => {
    if (o.t !== 'door' && o.t !== 'open') return;
    /* s 1: l'anta si apre verso l'alto della pianta (muro orizzontale) o verso destra (verticale) */
    const lato = (o.s || 1) * (h ? -1 : 1), a = o.p - o.w/2, b = o.p + o.w/2;
    [-1, 1].forEach(q => {
      const anta = o.t === 'door' && q === lato, fondo = anta ? o.w * .95 : PASSO, u = c + q*t, v = u + q*fondo;
      out.push({ anta, R:h ? [[a, u], [b, u], [b, v], [a, v]] : [[u, a], [u, b], [v, b], [v, a]] });
    });
  });
  return out;
}
/** @typedef {{ tipo:'muro' | 'pilastro' | 'arredo' | 'fuori' | 'porta', cm?:number, con?:any, anta?:boolean }} Scontro */
/** cosa non va in un arredo messo lì, dal più grave; [] se ci sta
    @returns {Scontro[]} */
function scontri(plan, f){
  const d = FURN[f.type]; if (!d) return [];
  const out = [], [z0, z1] = quota(f), leggero = morbido(f.type), R = angoli(f, 0);
  if (!plan.floors.some(q => pointInPoly(f.x, f.y, q.pts))) return [{ tipo:'fuori' }];
  if (!leggero && z0 < HEAD){
    let cm = 0; plan.walls.forEach(w => pieni(w).forEach(p => { cm = Math.max(cm, sovrapposti(R, p) * S * 100); }));
    if (cm > 4) out.push({ tipo:'muro', cm:Math.round(cm) });
    else if (angoli(f, 3).some(p => !plan.floors.some(q => pointInPoly(p[0], p[1], q.pts)))) out.push({ tipo:'fuori' });
  }
  if (leggero || f.h <= PIATTO) return out;
  if (z0 < HEAD && (plan.columns || []).length){
    const cm = Math.max(...plan.columns.map(c => sovrapposti(R, [[c.x0, c.y0], [c.x1, c.y0], [c.x1, c.y1], [c.x0, c.y1]]) * S * 100));
    if (cm > 4) out.push({ tipo:'pilastro', cm:Math.round(cm) });
  }
  if (z0 < 1.9){
    const v = [].concat(...plan.walls.map(vani)).filter(q => sovrapposti(R, q.R) * S > .1);
    if (v.length) out.push({ tipo:'porta', anta:v.some(q => q.anta) });
  }
  ingombranti(plan, f).forEach(o => {
    const cm = sovrapposti(R, angoli(o, 0)) * S * 100;
    if (cm > 4) out.push({ tipo:'arredo', cm:Math.round(cm), con:o });
  });
  return out;
}
/** in parole, per la scheda e per l'avviso */
function dilloScontri(l){
  return l.map(s => s.tipo === 'muro' ? 'entra nel muro per ' + s.cm + ' cm' : s.tipo === 'pilastro' ? 'entra nel pilastro per ' + s.cm + ' cm'
    : s.tipo === 'porta' ? (s.anta ? 'non lascia aprire la porta' : 'sta davanti al passaggio di una porta') : s.tipo === 'fuori' ? 'esce dalla casa'
    : 'si sovrappone per ' + s.cm + ' cm a «' + FURN[s.con.type].n + '»').join('; ');
}

export { angoli, corsaMuro, dilloScontri, ingombranti, limitiMuro, postoApertura, scontri, sovrapposti, trattoDi };
