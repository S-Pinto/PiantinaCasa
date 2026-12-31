import { el } from './dom.js';
import { FURN } from './furniture.js';
import { miniatura } from './miniature.js';

/* Le righe degli elenchi (stanze, arredi, spesa): miniatura, nome, dettaglio e valore a destra, tutte uguali. */

const eur = v => v.toLocaleString('it-IT', { style:'currency', currency:'EUR', useGrouping:'always', maximumFractionDigits:v % 1 ? 2 : 0 });
const nomeArredo = f => f.nome || (FURN[f.type] && FURN[f.type].n) || f.type;
const quanti = n => n === 0 ? 'nessun arredo' : n === 1 ? '1 arredo' : n + ' arredi';
const cm = v => Math.round(v * 100);
const misureTxt = f => cm(f.w) + ' × ' + cm(f.d) + ' cm';
/** larghezza × profondità × altezza, come le chiedono in negozio */
const misure3 = f => cm(f.w) + ' × ' + cm(f.d) + ' × ' + cm(f.h) + ' cm';
const daComprare = list => list.reduce((a, f) => a + (!f.own && f.pr > 0 ? f.pr : 0), 0);

/** arredi uguali (stesso modello, misure, colori e dati di acquisto) su una riga sola */
function gruppi(list){
  const m = new Map();
  list.forEach(f => { const k = JSON.stringify([f.type, f.w, f.d, f.h, f.col, f.col2, f.col3, f.o, f.pr, f.shop, f.url, f.own, f.nome, f.cid, f.alt]); if (m.has(k)) m.get(k).push(f); else m.set(k, [f]); });
  return [...m.values()].sort((a, b) => (a[0].own ? 1 : 0) - (b[0].own ? 1 : 0) || daComprare(b) - daComprare(a) || nomeArredo(a[0]).localeCompare(nomeArredo(b[0]), 'it'));
}
/** una riga che si preme: { mini, nome, sotto, valore, nota, freccia, fn } */
function riga(o){
  const li = el('li'), b = el('button', 'riga'); b.type = 'button';
  if (o.mini) b.append(o.mini);
  const t = el('span', 'rt'); t.append(el('b', null, o.nome)); if (o.sotto) t.append(el('small', null, o.sotto));
  b.append(t);
  if (o.valore || o.nota){ const v = el('span', 'rv'); if (o.valore) v.append(el('b', null, o.valore)); if (o.nota) v.append(el('small', o.ok ? 'ok' : null, o.nota)); b.append(v); }
  if (o.freccia) b.insertAdjacentHTML('beforeend', '<svg class="i fr" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg>');
  if (o.fn) b.addEventListener('click', o.fn);
  li.append(b); return li;
}
/** la riga di un gruppo di arredi uguali */
function rigaArredi(g, fn){
  const f = g[0], p = daComprare(g);
  return riga({ mini:miniatura(f), nome:nomeArredo(f), sotto:misureTxt(f) + (g.length > 1 ? ', ' + g.length + ' pezzi' : ''),
    valore:p ? eur(p) : '', nota:f.own ? 'Già c’è' : p ? f.shop || '' : '', ok:!!f.own, fn });
}

export { daComprare, eur, gruppi, misure3, misureTxt, nomeArredo, quanti, riga, rigaArredi };
