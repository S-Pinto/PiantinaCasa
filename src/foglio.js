import { $, H, S, st } from './core.js';
import { el } from './dom.js';
import { FURN } from './furniture.js';
import { activeVar } from './model.js';
import { nomeDi, roomWalls } from './stanze.js';
import { cardRooms, furnIn } from './casa.js';
import { gruppi, misure3, nomeArredo } from './elenchi.js';
import { nomeColore } from './colori.js';
import { descriviFiniture } from './cucina.js';
import { latoPorta, spazzata } from './spazio.js';

/* «Foglio per il negozio»: una stanza su una pagina da stampare o salvare in PDF, con la pianta quotata, gli arredi numerati e le
   loro misure. Niente indirizzo né prezzi: è fatto per essere mostrato a un venditore. */

const K = S * 100;                                     /* da px della piantina a centimetri: il disegno è in cm */
const NS = 'http://www.w3.org/2000/svg';
const cm = v => Math.round(v * 100) + ' cm';
const APERTURA = { door:'porta', win:'finestra', pf:'porta-finestra', open:'varco', lift:'ascensore' };
function sv(tag, attr, testo){ const e = document.createElementNS(NS, tag); Object.keys(attr).forEach(k => e.setAttribute(k, String(attr[k]))); if (testo !== undefined) e.textContent = testo; return e; }

/* appeso in alto: si disegna tratteggiato */
const appeso = o => ((FURN[o.type] && FURN[o.type].z) || 0) > 1.5;
/** gli arredi della stanza numerati: quelli uguali hanno lo stesso numero */
function voci(f){ return gruppi(furnIn(f)).map((g, i) => ({ n:i + 1, g })); }

function disegna(f, lista){
  const rw = roomWalls(f), V = rw ? rw.V : f.pts, xs = V.map(p => p[0] * K), ys = V.map(p => p[1] * K);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), lato = Math.max(x1 - x0, (y1 - y0) * 1.5), t = lato / 46, m = t * 4;
  const s = sv('svg', { viewBox:[x0 - m, y0 - m, x1 - x0 + 2*m, y1 - y0 + 2*m].join(' '), role:'img', 'aria-label':'Pianta quotata di ' + nomeDi(f) });
  s.append(sv('polygon', { points:V.map(p => p[0]*K + ',' + p[1]*K).join(' '), fill:'#fff', stroke:'#16201b', 'stroke-width':t * .35, 'stroke-linejoin':'miter' }));
  const scritta = (x, y, txt, piu) => sv('text', Object.assign({ x, y, 'font-size':t, 'text-anchor':'middle', 'dominant-baseline':'central', fill:'#16201b' }, piu), txt);
  (rw ? rw.walls : []).forEach(w => {
    const fuori = -w.sgn, riga = (a, b, off, txt, piu) => {
      const c = (w.h ? w.A[1] : w.A[0]) * K + fuori * off, mid = (a + b) / 2;
      const seg = w.h ? { x1:a, x2:b, y1:c, y2:c } : { x1:c, x2:c, y1:a, y2:b };
      s.append(sv('line', Object.assign(seg, { stroke:'#16201b', 'stroke-width':t * .06 })));
      [a, b].forEach(q => s.append(sv('line', Object.assign(w.h ? { x1:q, x2:q, y1:c - t*.3, y2:c + t*.3 } : { x1:c - t*.3, x2:c + t*.3, y1:q, y2:q }, { stroke:'#16201b', 'stroke-width':t * .06 }))));
      const x = w.h ? mid : c + fuori * t * .8, y = w.h ? c + fuori * t * .8 : mid;
      s.append(scritta(x, y, txt, Object.assign(w.h ? {} : { transform:`rotate(-90 ${x} ${y})` }, piu)));
    };
    const a = (w.h ? w.A[0] : w.A[1]) * K, b = (w.h ? w.B[0] : w.B[1]) * K;
    /* aperto verso la stanza accanto: il filo del muro diventa tratteggiato */
    w.buchi.forEach(([p, q]) => { const c = (w.h ? w.A[1] : w.A[0]) * K; s.append(sv('line', Object.assign(w.h ? { x1:p*K, x2:q*K, y1:c, y2:c } : { x1:c, x2:c, y1:p*K, y2:q*K }, { stroke:'#fff', 'stroke-width':t * .5, 'stroke-dasharray':t * .5 }))); });
    w.ops.forEach(o => {
      const c = (w.h ? w.A[1] : w.A[0]) * K, lo = o.lo * K, hi = o.hi * K, vetro = o.t === 'win' || o.t === 'pf';
      const p = w.h ? { x1:lo, x2:hi, y1:c, y2:c } : { x1:c, x2:c, y1:lo, y2:hi };
      s.append(sv('line', Object.assign({}, p, { stroke:'#fff', 'stroke-width':t * .5 })));
      if (vetro) s.append(sv('line', Object.assign({}, p, { stroke:'#2f6f8f', 'stroke-width':t * .16 })));
      /* l'arco dell'anta, quando si apre in questa stanza: lì non ci può stare niente */
      if (o.t === 'door' && latoPorta(o.muro, o.op) === w.sgn) spazzata(o.muro, o.op).forEach(q => { const d = l => l.map(p => p[0]*K + ' ' + p[1]*K).join('L');
        s.append(sv('path', { d:'M' + d(q.arco) + (o.op.m === 'lib' ? '' : 'L' + d([q.poly[0]])), fill:'none', stroke:'#16201b', 'stroke-width':t * .08 })); });
      const x = w.h ? (lo + hi) / 2 : c + fuori * t * .8, y = w.h ? c + fuori * t * .8 : (lo + hi) / 2;
      s.append(scritta(x, y, APERTURA[o.t] + ' ' + Math.round(o.w * 100), Object.assign({ 'font-size':t * .72, fill:'#16201b' }, w.h ? {} : { transform:`rotate(-90 ${x} ${y})` })));
    });
    if (w.len >= .25) riga(Math.min(a, b), Math.max(a, b), t * 1.8, String(Math.round(w.len * 100)), { 'font-weight':600 });
  });
  /* prima i pezzi bassi e grandi (tappeti), poi quelli che ci stanno sopra */
  const pezzi = []; lista.forEach(v => v.g.forEach(o => pezzi.push([v.n, o])));
  pezzi.sort((a, b) => a[1].h - b[1].h || b[1].w * b[1].d - a[1].w * a[1].d);
  pezzi.forEach(([, o]) => s.append(sv('rect', { x:-o.w * 50, y:-o.d * 50, width:o.w * 100, height:o.d * 100, transform:`translate(${o.x * K} ${o.y * K}) rotate(${o.rot})`,
    fill:appeso(o) ? 'none' : o.h <= .06 ? '#f4f5f3' : '#dfe6e1', stroke:'#46564e', 'stroke-width':t * .08, 'fill-opacity':.85, 'stroke-dasharray':appeso(o) ? t * .4 : 'none' })));
  pezzi.forEach(([n, o]) => { const q = appeso(o) ? .5 : 0, x = o.x * K + o.w * 100 * q, y = o.y * K - o.d * 100 * q;      /* lampadari: il numero nell'angolo, sotto c'è di solito un altro mobile */
    s.append(sv('circle', { cx:x, cy:y, r:t * .75, fill:'#14563f' }), scritta(x, y, String(n), { fill:'#fff', 'font-size':t * .85, 'font-weight':700 })); });
  return s;
}
function riempi(f){
  const lista = voci(f), rw = roomWalls(f), box = $('fogliotesto'); box.textContent = '';
  const vuota = !lista.length;
  box.append(el('h2', null, nomeDi(f)),
    el('p', 'note', (vuota ? '' : 'Arredamento «' + activeVar(st.plan).name + '». ') + 'Misure in centimetri, tra muro e muro. Soffitto a ' + cm(H) + (rw ? ', superficie ' + rw.area.toFixed(1).replace('.', ',') + ' m²' : '') + '.'));
  const fig = el('div', 'fpianta'); fig.append(disegna(f, lista)); box.append(fig);
  if (!vuota){
    const t = el('table'), testa = el('tr'); ['N.', 'Arredo', 'L × P × A', 'Colore', 'Note'].forEach(x => testa.append(el('th', null, x))); t.append(testa);
    lista.forEach(({ n, g }) => { const o = g[0], r = el('tr'), d = FURN[o.type] || {}, note = el('td');
      const righe = [o.own ? 'già presente' : '', o.shop || ''].filter(Boolean); if (righe.length) note.append(el('span', null, righe.join(', ')));
      if (o.url){ const a = el('a', null, 'pagina del prodotto'); a.href = o.url; a.target = '_blank'; a.rel = 'noopener'; if (righe.length) note.append(', '); note.append(a); }
      r.append(el('td', null, String(n)), el('td', null, nomeArredo(o) + (g.length > 1 ? ', ' + g.length + ' pezzi' : '')), el('td', null, misure3(o)), el('td', null, descriviFiniture(o, d) || nomeColore(o.col || d.c)), note); t.append(r); });
    box.append(t);
  }
  box.append(el('p', 'note', 'Misure prese dalla piantina: da verificare in casa prima di ordinare.'));
}
function apriFoglio(id){
  const f = st.plan.floors.find(q => q.id === id) || cardRooms()[0]; if (!f) return;
  riempi(f); $('foglio').hidden = false; document.body.dataset.foglio = '1'; $('fogliostampa').focus();
}
function chiudiFoglio(){ $('foglio').hidden = true; document.body.dataset.foglio = '0'; }
$('fogliochiudi').addEventListener('click', chiudiFoglio);
$('fogliostampa').addEventListener('click', () => window.print());
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('foglio').hidden){ e.stopImmediatePropagation(); chiudiFoglio(); } }, true);
document.querySelectorAll('[data-foglio-stanza]').forEach(b => b.addEventListener('click', () => apriFoglio(st.stanza)));

export { apriFoglio, chiudiFoglio };
