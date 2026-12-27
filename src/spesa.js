import { $, pointInPoly, polyArea, st } from './core.js';
import { el, note, numerico, numero, txtIn } from './dom.js';
import { activeVar } from './model.js';
import { flash, mutate } from './editor.js';
import { roomLabel } from './casa.js';
import { eur, gruppi, misureTxt, nomeArredo as itemName, quanti } from './elenchi.js';
import { miniatura } from './miniature.js';
import { registra } from './pannello.js';

/* Lista della spesa: per ogni versione di arredo, quanto costa, stanza per stanza e negozio per negozio.
   Ogni arredo può avere prezzo (pr, in euro), negozio (shop), link al prodotto (url) e «già ce l'ho» (own):
   si scrivono qui, direttamente nella riga, o nella scheda dell'arredo. */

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
function sumTxt(s){
  return s.buy ? (s.priced < s.buy ? (s.buy - s.priced) + ' su ' + s.buy + ' senza prezzo' : 'tutti con prezzo') : 'niente da comprare';
}

let spesaVar = null, aperta = '', visto = -1;
const versione = () => st.plan.variants.find(x => x.id === spesaVar) || activeVar(st.plan);
const chiave = g => g.map(f => f.id).join();
/* cambia gli stessi dati in tutti i pezzi del gruppo */
function scrivi(g, fn){ mutate(() => { const ids = new Set(g.map(f => f.id)); varFurn(versione()).filter(f => ids.has(f.id)).forEach(fn); }); renderSpesa(); }
function campo(nome, i){ const l = el('label', 'campo'); l.append(el('span', null, nome), i); return l; }

function rigaSpesa(g){
  const f = g[0], k = chiave(g), li = el('li', 'sp' + (f.own ? ' own' : '')), apri = aperta === k;
  const b = el('button', 'riga'); b.type = 'button'; b.setAttribute('aria-expanded', String(apri));
  const t = el('span', 'rt'); t.append(el('b', null, itemName(f)), el('small', null, misureTxt(f) + (g.length > 1 ? ', ' + g.length + ' pezzi' : '') + (f.shop ? ' · ' + f.shop : '')));
  b.append(miniatura(f), t);
  b.addEventListener('click', () => { aperta = apri ? '' : k; renderSpesa(); });
  li.append(b);
  if (f.own) li.append(el('span', 'pz gia', 'Già c’è'));
  else if (st.viewOnlyFile) li.append(el('span', 'pz gia', f.pr > 0 ? eur(f.pr * g.length) : '–'));
  else {
    const w = el('label', 'pz'), i = document.createElement('input'), testo = f.pr > 0 ? f.pr.toLocaleString('it-IT', { maximumFractionDigits:2 }) : '';
    numerico(i); i.placeholder = 'Prezzo'; i.value = testo; i.dataset.k = k;
    i.setAttribute('aria-label', 'Prezzo di ' + itemName(f) + (g.length > 1 ? ', al pezzo' : ''));
    i.addEventListener('change', () => {
      const v = numero(i.value); if (i.value.trim() && !(v >= 0)){ i.value = testo; return; }
      scrivi(g, x => { x.pr = v > 0 ? Math.round(v * 100) / 100 : undefined; });
    });
    w.append(i, el('span', null, g.length > 1 ? '€ l’uno' : '€')); li.append(w);
  }
  if (apri){
    const d = el('div', 'spdet');
    if (st.viewOnlyFile){ if (f.url) d.append(link(f.url)); else d.append(note('Nessun altro dato.')); }
    else {
      const sh = txtIn(f.shop || '', v => scrivi(g, x => { x.shop = v || undefined; })); sh.placeholder = 'es. IKEA';
      const u = document.createElement('input'); u.type = 'url'; u.inputMode = 'url'; u.placeholder = 'https://…'; u.value = f.url || '';
      u.addEventListener('change', () => { let v = u.value.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
        if (v && !/^https?:\/\/\S+$/.test(v)){ u.value = f.url || ''; return; } scrivi(g, x => { x.url = v ? v.slice(0, 600) : undefined; }); });
      const own = el('label', 'mrow'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!f.own;
      cb.addEventListener('change', () => { aperta = ''; scrivi(g, x => { x.own = cb.checked ? 1 : undefined; }); });
      own.append(el('span', null, 'Già ce l’ho'), cb);
      d.append(campo('Negozio', sh), campo('Link al prodotto', u)); if (f.url) d.append(link(f.url)); d.append(own);
    }
    li.append(d);
  }
  return li;
}
function link(url){ const a = el('a', 'btn largo', 'Apri la pagina del prodotto'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }

function renderSpesa(){
  if (!st.plan) return;
  visto = st.rev;
  const body = $('spesabody'), scroll = body.parentElement.scrollTop, fuoco = document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement) ? document.activeElement.dataset.k : '';
  body.textContent = '';
  const vars = st.plan.variants, v = versione(), s = spesaSum(v);
  spesaVar = v.id;
  $('spesat').textContent = s.tot ? eur(s.tot) : 'Spesa';
  $('spesasub').textContent = (vars.length > 1 ? 'Versione «' + v.name + '», ' : '') + (s.n ? sumTxt(s) : 'nessun arredo');
  /* confronto fra le versioni: un tocco ne apre il dettaglio */
  if (vars.length > 1){
    const r = el('div', 'rcvars');
    vars.forEach(x => { const q = spesaSum(x), b = el('button', 'rcvar'); b.type = 'button'; b.setAttribute('aria-pressed', String(x.id === v.id));
      b.append(el('span', 'vn', x.name), el('small', null, q.tot ? eur(q.tot) : 'Senza prezzi')); b.addEventListener('click', () => { spesaVar = x.id; aperta = ''; renderSpesa(); }); r.append(b); });
    body.append(r);
  }
  if (!st.viewOnlyFile) body.append(note('Scrivi il prezzo nella riga. Se il dispositivo è collegato si salva nel progetto su GitHub, che è pubblico.'));
  spesaRows(v).forEach(g => {
    const sub = g.items.reduce((a, f) => a + (!f.own && f.pr > 0 ? f.pr : 0), 0), h = el('h3', 'spst');
    h.append(el('span', null, g.room), el('b', null, sub ? eur(sub) : quanti(g.items.length)));
    const ul = el('ul', 'righe'); gruppi(g.items).forEach(x => ul.append(rigaSpesa(x)));
    body.append(h, ul);
  });
  const shops = shopTotals(v);
  if (shops.length > 1){
    const h = el('h3', 'spst'); h.append(el('span', null, 'Per negozio')); body.append(h);
    const ul = el('ul', 'mlist'); shops.forEach(r => { const li = el('li'); li.append(el('span', 'mn', r[0]), el('span', 'ma', eur(r[1]))); ul.append(li); }); body.append(ul);
  }
  body.parentElement.scrollTop = scroll;
  if (fuoco){ const i = [...body.querySelectorAll('input')].find(x => x.dataset.k === fuoco); if (i) i.focus(); }
}
registra('spesa', { apri(){ spesaVar = st.plan ? st.plan.active : null; aperta = ''; renderSpesa(); } });
/* la piantina è cambiata mentre la lista è aperta (Annulla, un altro dispositivo) */
function spesaFrame(){ if (visto !== st.rev && !$('spesa').hidden && !(document.activeElement instanceof HTMLInputElement)) renderSpesa(); }
function spesaText(){
  const v = versione(), s = spesaSum(v), out = [v.name.toUpperCase() + ': ' + eur(s.tot), ''];
  spesaRows(v).forEach(g => {
    out.push(g.room);
    g.items.forEach(f => out.push('- ' + itemName(f) + ': ' + (f.own ? 'già c’è' : f.pr > 0 ? eur(f.pr) : 'prezzo da trovare') + (f.shop ? ' (' + f.shop + ')' : '') + (f.url ? ' ' + f.url : '')));
    out.push('');
  });
  return out.join('\n').trim();
}
function spesaCsv(){
  const v = versione(), rows = [['Versione','Stanza','Arredo','Prezzo (€)','Negozio','Link','Già presente','Misure (m)']];
  spesaRows(v).forEach(g => g.items.forEach(f => rows.push([v.name, g.room, itemName(f), f.pr > 0 ? f.pr.toLocaleString('it-IT', { minimumFractionDigits:2, maximumFractionDigits:2 }) : '',
    f.shop || '', f.url || '', f.own ? 'sì' : '', [f.w, f.d, f.h].map(n => n.toLocaleString('it-IT', { maximumFractionDigits:2 })).join(' × ')])));
  return '﻿' + rows.map(r => r.map(c => /[;"\n]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c).join(';')).join('\r\n') + '\r\n';
}
$('spesacopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(spesaText()); flash('Lista copiata.'); }
  catch(e){ flash('Non riesco a copiare da qui.'); }
});
$('spesacsv').addEventListener('click', () => {
  const v = versione();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([spesaCsv()], { type:'text/csv' }));
  a.download = 'lista-spesa-' + v.name.toLowerCase().replace(/[^a-z0-9àèéìòù]+/g, '-').replace(/^-|-$/g, '') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
});

export { spesaFrame, spesaSum };
