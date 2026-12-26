import { $, pointInPoly, polyArea, st } from './core.js';
import { el, note } from './dom.js';
import { FURN } from './furniture.js';
import { activeVar } from './model.js';
import { flash } from './editor.js';
import { toggleMenu, toggleVar } from './variants.js';
import { roomLabel } from './casa.js';

/* Lista della spesa: per ogni versione di arredo, quanto costa, stanza per stanza e negozio per negozio.
   Ogni arredo può avere prezzo (pr, in euro), negozio (shop), link al prodotto (url) e «già ce l'ho» (own):
   si scrivono nella scheda dell'arredo in Modifica. */

const eur = v => v.toLocaleString('it-IT', { style:'currency', currency:'EUR', maximumFractionDigits:v % 1 ? 2 : 0 });
function varFurn(v){ return v.id === st.plan.active ? st.plan.furniture : (v.furniture || []); }
/* stanza di un arredo: il pavimento più piccolo che lo contiene, col nome che si legge in pianta */
function spesaRoom(x, y){
  let best = null, ba = Infinity;
  st.plan.floors.forEach(f => { if (f.name && pointInPoly(x, y, f.pts)){ const a = polyArea(f.pts); if (a < ba){ ba = a; best = f; } } });
  return best ? roomLabel(best) : 'Fuori casa';
}
/* riepilogo di una versione: totale da comprare, arredi senza prezzo, già presenti */
function spesaSum(v){
  const list = varFurn(v);
  let tot = 0, priced = 0, buy = 0, own = 0;
  list.forEach(f => { if (f.own){ own++; return; } buy++; if (f.pr > 0){ tot += f.pr; priced++; } });
  return { tot, priced, buy, own, n:list.length };
}
function spesaRows(v){
  const rooms = {};
  varFurn(v).forEach(f => {
    const r = spesaRoom(f.x, f.y);
    (rooms[r] || (rooms[r] = [])).push(f);
  });
  return Object.keys(rooms).sort((a, b) => a === 'Fuori casa' ? 1 : b === 'Fuori casa' ? -1 : a.localeCompare(b, 'it'))
    .map(r => ({ room:r, items:rooms[r].slice().sort((a, b) => (a.own ? 1 : 0) - (b.own ? 1 : 0) || (b.pr || 0) - (a.pr || 0)) }));
}
function shopTotals(v){
  const m = {};
  varFurn(v).forEach(f => { if (f.own || !(f.pr > 0)) return; const k = f.shop || 'Negozio non indicato'; m[k] = (m[k] || 0) + f.pr; });
  return Object.keys(m).sort((a, b) => m[b] - m[a]).map(k => [k, m[k]]);
}
const itemName = f => FURN[f.type] ? FURN[f.type].n : f.type;
function sumTxt(s){
  return s.buy ? (s.priced < s.buy ? (s.buy - s.priced) + ' su ' + s.buy + ' senza prezzo' : 'tutti con prezzo') : 'niente da comprare';
}

let spesaVar = null;
function openSpesa(id){
  spesaVar = id || st.plan.active;
  renderSpesa();
  $('spesa').hidden = false; toggleVar(false); toggleMenu(false);
}
function renderSpesa(){
  const body = $('spesabody'); body.textContent = '';
  const vars = st.plan.variants, v = vars.find(x => x.id === spesaVar) || activeVar(st.plan);
  spesaVar = v.id;
  /* confronto fra le versioni: un tocco ne apre il dettaglio */
  if (vars.length > 1){
    const t = el('table', 'spcmp'), hr = el('tr');
    hr.append(el('th', null, 'Versione'), el('th', null, 'Da comprare'), el('th', null, 'Prezzi'));
    t.appendChild(hr);
    vars.forEach(x => {
      const s = spesaSum(x), tr = el('tr', x.id === v.id ? 'on' : '');
      const b = el('button', 'linkbtn', x.name); b.type = 'button'; b.addEventListener('click', () => { spesaVar = x.id; renderSpesa(); });
      const c0 = el('td'); c0.appendChild(b);
      tr.append(c0, el('td', 'n', eur(s.tot)), el('td', 'w', sumTxt(s)));
      t.appendChild(tr);
    });
    body.appendChild(t);
  }
  const s = spesaSum(v);
  const h = el('h3', null, v.name + ': ' + eur(s.tot));
  body.appendChild(h);
  if (!s.n){ body.appendChild(note('In questa versione non ci sono arredi.')); }
  spesaRows(v).forEach(g => {
    const sub = g.items.reduce((a, f) => a + (!f.own && f.pr > 0 ? f.pr : 0), 0);
    const t = el('table'), hr = el('tr');
    hr.append(el('th', null, g.room), el('th', null, sub ? eur(sub) : ''), el('th', null, 'Negozio'));
    t.appendChild(hr);
    g.items.forEach(f => {
      const tr = el('tr', f.own ? 'own' : ''), c0 = el('td');
      if (f.url){ const a = el('a', null, itemName(f)); a.href = f.url; a.target = '_blank'; a.rel = 'noopener'; c0.appendChild(a); }
      else c0.textContent = itemName(f);
      tr.append(c0, el('td', 'n', f.own ? 'già c’è' : f.pr > 0 ? eur(f.pr) : '—'), el('td', 'w', f.shop || ''));
      t.appendChild(tr);
    });
    body.appendChild(t);
  });
  const shops = shopTotals(v);
  if (shops.length > 1){
    body.appendChild(el('h3', null, 'Per negozio'));
    const t = el('table');
    shops.forEach(r => { const tr = el('tr'); tr.append(el('td', null, r[0]), el('td', 'n', eur(r[1])), el('td')); t.appendChild(tr); });
    body.appendChild(t);
  }
  body.appendChild(note(s.priced < s.buy
    ? 'Per aggiungere prezzo, negozio e link: Modifica, tocca l’arredo e compila «Acquisto». Gli arredi segnati «già ce l’ho» non contano nel totale.'
    : 'Gli arredi segnati «già ce l’ho» non contano nel totale. Prezzo, negozio e link si cambiano in Modifica, nella scheda dell’arredo.'));
  $('spesat').textContent = 'Lista della spesa';
}
function spesaText(){
  const v = st.plan.variants.find(x => x.id === spesaVar) || activeVar(st.plan), s = spesaSum(v), out = [v.name.toUpperCase() + ': ' + eur(s.tot), ''];
  spesaRows(v).forEach(g => {
    out.push(g.room);
    g.items.forEach(f => out.push('- ' + itemName(f) + ': ' + (f.own ? 'già c’è' : f.pr > 0 ? eur(f.pr) : 'prezzo da trovare') + (f.shop ? ' (' + f.shop + ')' : '') + (f.url ? ' ' + f.url : '')));
    out.push('');
  });
  return out.join('\n').trim();
}
function spesaCsv(){
  const v = st.plan.variants.find(x => x.id === spesaVar) || activeVar(st.plan), rows = [['Versione','Stanza','Arredo','Prezzo (€)','Negozio','Link','Già presente','Misure (m)']];
  spesaRows(v).forEach(g => g.items.forEach(f => rows.push([v.name, g.room, itemName(f), f.pr > 0 ? f.pr.toLocaleString('it-IT', { minimumFractionDigits:2, maximumFractionDigits:2 }) : '',
    f.shop || '', f.url || '', f.own ? 'sì' : '', [f.w, f.d, f.h].map(n => n.toLocaleString('it-IT', { maximumFractionDigits:2 })).join(' × ')])));
  return '﻿' + rows.map(r => r.map(c => /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c).join(';')).join('\r\n') + '\r\n';
}
$('spesaclose').addEventListener('click', () => { $('spesa').hidden = true; });
$('spesa').addEventListener('click', e => { if (e.target === $('spesa')) $('spesa').hidden = true; });
window.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('spesa').hidden){ e.stopImmediatePropagation(); $('spesa').hidden = true; } }, true);
$('spesacopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(spesaText()); flash('Lista copiata.'); }
  catch(e){ flash('Non riesco a copiare da qui.'); }
});
$('spesacsv').addEventListener('click', () => {
  const v = st.plan.variants.find(x => x.id === spesaVar) || activeVar(st.plan);
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([spesaCsv()], { type:'text/csv' }));
  a.download = 'lista-spesa-' + v.name.toLowerCase().replace(/[^a-z0-9àèéìòù]+/g, '-').replace(/^-|-$/g, '') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
});

export { eur, openSpesa, spesaSum };
