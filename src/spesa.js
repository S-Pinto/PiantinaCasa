import { $, pointInPoly, polyArea, st } from './core.js';
import { btn, el, note, numerico, prezzo, txtIn } from './dom.js';
import { activeVar } from './model.js';
import { flash, mutate } from './editor.js';
import { vediArredi } from './casa.js';
import { nomeColore } from './colori.js';
import { FURN } from './furniture.js';
import { descriviFiniture } from './cucina.js';
import { nomeDi } from './stanze.js';
import { daComprare, eur, gruppi, misure3, misureTxt, nomeArredo as itemName, quanti } from './elenchi.js';
import { miniatura } from './miniature.js';
import { registra } from './pannello.js';

/* Lista della spesa: per ogni versione di arredo, quanto costa, stanza per stanza e negozio per negozio.
   Ogni arredo può avere prezzo (pr, in euro), negozio (shop), link al prodotto (url) e «già ce l'ho» (own):
   si scrivono qui, direttamente nella riga, o nella scheda dell'arredo. */

function varFurn(v){ return v.id === st.plan.active ? st.plan.furniture : (v.furniture || []); }
/* stanza di un arredo: il pavimento più piccolo che lo contiene, col nome che si legge in pianta */
function pavimentoDi(x, y){
  let best = null, ba = Infinity;
  st.plan.floors.forEach(f => { if (f.name && pointInPoly(x, y, f.pts)){ const a = polyArea(f.pts); if (a < ba){ ba = a; best = f; } } });
  return best;
}
/* ---------- budget di una stanza ----------
   Sta nel pavimento della stanza (bud), quindi vale per tutte le versioni: si confrontano con lo stesso metro. */
const speso = f => daComprare(st.plan.furniture.filter(o => pavimentoDi(o.x, o.y) === f));
function budgetTxt(f){
  if (!(f.bud > 0)) return '';
  const s = speso(f), r = f.bud - s;
  return eur(s) + ' su ' + eur(f.bud) + (r >= 0 ? ', restano ' + eur(r) : ', ' + eur(-r) + ' in più');
}
function rigaBudget(f){
  const d = el('label', 'budget'), i = document.createElement('input'), t = el('span'), barra = el('i'), scritto = () => f.bud > 0 ? f.bud.toLocaleString('it-IT', { useGrouping:'always' }) : '';
  numerico(i); i.placeholder = 'Budget'; i.value = scritto(); i.setAttribute('aria-label', 'Budget per ' + nomeDi(f));
  const dillo = () => { const s = speso(f); t.textContent = budgetTxt(f) || 'Quanto vuoi spendere qui?'; d.dataset.oltre = f.bud > 0 && s > f.bud ? '1' : '0'; barra.hidden = !(f.bud > 0); barra.style.setProperty('--q', String(f.bud > 0 ? Math.min(1, s / f.bud) : 0)); };
  i.addEventListener('change', () => { const v = prezzo(i.value); if (i.value.trim() && !(v >= 0)){ i.value = scritto(); return; }
    const id = f.id, pulita = visto === st.rev; mutate(() => { st.plan.floors.find(q => q.id === id).bud = v > 0 ? Math.round(v) : undefined; }); i.value = scritto(); if (pulita) visto = st.rev; totali(); });
  const w = el('span', 'pz'); w.append(i, el('span', null, '€')); d.append(t, w, barra); dillo(); parti.budget.push(dillo);
  return d;
}
/* riepilogo di una versione: totale da comprare, arredi senza prezzo, già presenti */
function spesaSum(v){
  const list = varFurn(v);
  let tot = 0, priced = 0, buy = 0, own = 0;
  list.forEach(f => { if (f.own){ own++; return; } buy++; if (f.pr > 0){ tot += f.pr; priced++; } });
  return { tot, priced, buy, own, n:list.length };
}
function spesaRows(v){
  const rooms = {}, piani = {};
  varFurn(v).forEach(f => {
    const p = pavimentoDi(f.x, f.y), r = p ? nomeDi(p) : 'Fuori casa'; if (p) piani[r] = p;
    (rooms[r] || (rooms[r] = [])).push(f);
  });
  return Object.keys(rooms).sort((a, b) => a === 'Fuori casa' ? 1 : b === 'Fuori casa' ? -1 : a.localeCompare(b, 'it'))
    .map(r => ({ room:r, items:rooms[r], piano:piani[r] }));
}
function shopTotals(v){
  const m = {};
  varFurn(v).forEach(f => { if (f.own || !(f.pr > 0)) return; const k = f.shop || 'Negozio non indicato'; m[k] = (m[k] || 0) + f.pr; });
  return Object.keys(m).sort((a, b) => m[b] - m[a]).map(k => [k, m[k]]);
}
function sumTxt(s){
  return s.buy ? (s.priced < s.buy ? (s.buy - s.priced) + ' su ' + s.buy + ' senza prezzo' : 'tutti con prezzo') : 'niente da comprare';
}

let aperta = '', visto = -1;
/* l'ordine delle righe si decide aprendo la lista: mentre si scrivono i prezzi niente cambia posto */
let ordine = new Map(), parti = null;
const versione = () => activeVar(st.plan);
const chiave = g => g.map(f => f.id).join();
/* cambia gli stessi dati in tutti i pezzi del gruppo. I campi restano quelli: dopo un prezzo si passa al successivo senza perdere il posto */
function scrivi(g, fn, rifai){
  const pulita = visto === st.rev, ids = new Set(g.map(f => f.id));
  mutate(() => st.plan.furniture.filter(f => ids.has(f.id)).forEach(fn));
  if (rifai) renderSpesa(); else { totali(); if (pulita) visto = st.rev; }
}
function campo(nome, i){ const l = el('label', 'campo'); l.append(el('span', null, nome), i); return l; }

function rigaSpesa(g){
  const f = g[0], k = chiave(g), li = el('li', 'sp' + (f.own ? ' own' : '')), apri = aperta === k;
  const b = el('button', 'riga'); b.type = 'button'; b.setAttribute('aria-expanded', String(apri));
  const sotto = el('small'), dettagli = shop => { sotto.textContent = misureTxt(f) + (g.length > 1 ? ', ' + g.length + ' pezzi' : '') + (shop ? ' · ' + shop : ''); };
  dettagli(f.shop);
  const t = el('span', 'rt'); t.append(el('b', null, itemName(f)), sotto);
  b.append(miniatura(f), t);
  b.addEventListener('click', () => { aperta = apri ? '' : k; renderSpesa(); });
  li.append(b);
  if (f.own) li.append(el('span', 'pz gia', 'Già c’è'));
  else if (st.viewOnlyFile) li.append(el('span', 'pz gia', f.pr > 0 ? eur(f.pr * g.length) : '–'));
  else {
    const w = el('label', 'pz'), i = document.createElement('input'), scritto = v => v > 0 ? v.toLocaleString('it-IT', { useGrouping:'always', maximumFractionDigits:2 }) : '';
    let testo = scritto(f.pr);
    numerico(i); i.placeholder = 'Prezzo'; i.value = testo; i.dataset.k = k; i.enterKeyHint = 'next';
    /* Invio: al prezzo della riga dopo */
    i.addEventListener('keydown', e => { if (e.key !== 'Enter') return; const l = [...$('spesabody').querySelectorAll('.pz input[data-k]')], p = /** @type {HTMLElement} */ (l[l.indexOf(i) + 1]); if (p) p.focus(); });
    i.setAttribute('aria-label', 'Prezzo di ' + itemName(f) + (g.length > 1 ? ', al pezzo' : ''));
    i.addEventListener('change', () => {
      const v = prezzo(i.value); if (i.value.trim() && !(v >= 0)){ i.value = testo; return; }
      const p = v > 0 ? Math.round(v * 100) / 100 : undefined;
      i.value = testo = scritto(p); scrivi(g, x => { x.pr = p; });
    });
    w.append(i, el('span', null, g.length > 1 ? '€ l’uno' : '€')); li.append(w);
  }
  if (apri){
    const d = el('div', 'spdet'), vedi = btn('Mostra nella stanza', () => vediArredi(g), 'largo');
    if (st.viewOnlyFile){ if (f.url) d.append(link(f.url)); d.append(vedi); }
    else {
      const sh = txtIn(f.shop || '', v => { dettagli(v); scrivi(g, x => { x.shop = v || undefined; }); }); sh.placeholder = 'es. IKEA';
      const u = document.createElement('input'), pagina = link(f.url || ''); pagina.hidden = !f.url;
      u.type = 'url'; u.inputMode = 'url'; u.placeholder = 'https://…'; u.value = f.url || '';
      u.addEventListener('change', () => { let v = u.value.trim(); if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
        if (v && !/^https?:\/\/\S+$/.test(v)){ u.value = pagina.hidden ? '' : pagina.href; return; }
        v = v.slice(0, 600); pagina.href = v; pagina.hidden = !v; scrivi(g, x => { x.url = v || undefined; }); });
      const own = el('label', 'mrow'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!f.own;
      cb.addEventListener('change', () => { aperta = ''; scrivi(g, x => { x.own = cb.checked ? 1 : undefined; }, true); });
      own.append(el('span', null, 'Già ce l’ho'), cb);
      d.append(campo('Negozio', sh), campo('Link al prodotto', u), pagina, vedi, own);
    }
    li.append(d);
  }
  return li;
}
function link(url){ const a = el('a', 'btn largo', 'Apri la pagina del prodotto'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; return a; }

/* i numeri in cima, per stanza e per negozio: si aggiornano sul posto a ogni prezzo scritto */
function totali(){
  const vars = st.plan.variants, v = versione(), s = spesaSum(v);
  $('spesat').textContent = s.tot ? eur(s.tot) : 'Spesa';
  $('spesasub').textContent = (vars.length > 1 ? 'Versione «' + v.name + '», ' : '') + (s.n ? sumTxt(s) : 'nessun arredo');
  parti.budget.forEach(fn => fn());
  parti.versioni.forEach(([id, e]) => { const q = spesaSum(vars.find(x => x.id === id)); e.textContent = q.tot ? eur(q.tot) : 'Senza prezzi'; });
  parti.stanze.forEach(([ids, e]) => {
    const l = st.plan.furniture.filter(f => ids.has(f.id)), sub = daComprare(l); e.textContent = sub ? eur(sub) : quanti(l.length); });
  const shops = shopTotals(v); parti.negozi.textContent = ''; parti.negozi.hidden = shops.length < 2;
  const ul = el('ul', 'mlist'); shops.forEach(r => { const li = el('li'); li.append(el('span', 'mn', r[0]), el('span', 'ma', eur(r[1]))); ul.append(li); });
  parti.negozi.append(el('h3', 'spst', 'Per negozio'), ul);
}
function renderSpesa(){
  if (!st.plan) return;
  visto = st.rev;
  const body = $('spesabody'), scroll = body.parentElement.scrollTop, fuoco = document.activeElement instanceof HTMLInputElement && body.contains(document.activeElement) ? document.activeElement.dataset.k : '';
  body.textContent = '';
  const vars = st.plan.variants, v = versione(), rank = g => ordine.has(g[0].id) ? ordine.get(g[0].id) : 1e6;
  parti = { versioni:[], stanze:[], budget:[], negozi:el('div') };
  /* le versioni con il loro costo: un tocco cambia quella attiva, qui e in tutta l'app */
  if (vars.length > 1){
    const r = el('div', 'rcvars');
    vars.forEach(x => { const b = el('button', 'rcvar'), e = el('small'); b.type = 'button'; b.setAttribute('aria-pressed', String(x.id === v.id));
      b.append(el('span', 'vn', x.name), e); parti.versioni.push([x.id, e]);
      b.addEventListener('click', () => { document.dispatchEvent(new CustomEvent('piantina:versione', { detail:x.id })); apriSpesa(); }); r.append(b); });
    body.append(r);
  }
  if (!st.viewOnlyFile) body.append(note('Scrivi il prezzo nella riga. Se il dispositivo è collegato si salva nel progetto su GitHub, che è pubblico.'));
  spesaRows(v).forEach(g => {
    const h = el('h3', 'spst'), e = el('b'); h.append(el('span', null, g.room), e); parti.stanze.push([new Set(g.items.map(f => f.id)), e]);
    const ul = el('ul', 'righe'); gruppi(g.items).map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).forEach(({ x }) => ul.append(rigaSpesa(x)));
    body.append(h); if (g.piano && !st.viewOnlyFile) body.append(rigaBudget(g.piano));
    body.append(ul);
  });
  body.append(parti.negozi);
  totali();
  body.parentElement.scrollTop = scroll;
  if (fuoco){ const i = [...body.querySelectorAll('input')].find(x => x.dataset.k === fuoco); if (i) i.focus(); }
}
function apriSpesa(){
  aperta = ''; ordine = new Map(); if (!st.plan) return;
  spesaRows(versione()).forEach(g => gruppi(g.items).forEach(x => x.forEach(f => ordine.set(f.id, ordine.size))));
  renderSpesa();
}
registra('spesa', { apri:apriSpesa });
/* la piantina è cambiata mentre la lista è aperta (Annulla, un altro dispositivo) */
function spesaFrame(){ if (visto !== st.rev && !$('spesa').hidden && !(document.activeElement instanceof HTMLInputElement)) renderSpesa(); }
/* dopo Annulla e Ripeti subito, senza aspettare che la casa sia ridisegnata: su un dispositivo lento ci vuole più di un secondo */
document.addEventListener('piantina:storia', spesaFrame);
/* di che cosa è fatto un mobile di cucina */
const modello = f => descriviFiniture(f, FURN[f.type]);
function spesaText(){
  const v = versione(), s = spesaSum(v), out = [v.name.toUpperCase() + ': ' + eur(s.tot), ''];
  spesaRows(v).forEach(g => {
    out.push(g.room);
    gruppi(g.items).forEach(x => { const f = x[0], n = x.length;
      out.push('- ' + (n > 1 ? n + ' × ' : '') + itemName(f) + ', ' + misure3(f) + (modello(f) ? ', ' + modello(f) : f.col ? ', ' + nomeColore(f.col) : '') + ': '
        + (f.own ? 'già c’è' : f.pr > 0 ? eur(f.pr) + (n > 1 ? ' l’uno, ' + eur(f.pr * n) + ' in tutto' : '') : 'prezzo da trovare') + (f.shop ? ' (' + f.shop + ')' : '') + (f.url ? ' ' + f.url : '')); });
    out.push('');
  });
  return out.join('\n').trim();
}
function spesaCsv(){
  const n2 = n => n.toLocaleString('it-IT', { minimumFractionDigits:2, maximumFractionDigits:2, useGrouping:false }), cm = n => String(Math.round(n * 100));
  const v = versione(), rows = [['Versione','Stanza','Arredo','Quantità','Prezzo l’uno (€)','Totale (€)','Negozio','Link','Già presente','Larghezza (cm)','Profondità (cm)','Altezza (cm)','Colore']];
  spesaRows(v).forEach(g => gruppi(g.items).forEach(x => { const f = x[0], p = f.pr > 0;
    rows.push([v.name, g.room, itemName(f), String(x.length), p ? n2(f.pr) : '', p && !f.own ? n2(f.pr * x.length) : '', f.shop || '', f.url || '', f.own ? 'sì' : '', cm(f.w), cm(f.d), cm(f.h), nomeColore(f.col)]); }));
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

export { budgetTxt, spesaFrame, spesaSum };
