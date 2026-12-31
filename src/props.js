import { dilloLuce } from './luci.js';
import { $, S, clamp, pointInPoly, sopraAp, sottoAp, st } from './core.js';
import { btn, el, fld, note, numIn, numerico, numero, prezzo, section, selIn, txtIn } from './dom.js';
import { PALETTE, nomeColore } from './colori.js';
import { fotoUrl } from './pbr.js';
import { TEXDEF, cherryBase, gresBase, makeHerringbone, makeMosaicParquet, makeTerracotta, pietraPav, texCanvas } from './textures.js';
import { FLOORS, LEGNI, legnoMat } from './materials.js';
import { CATS, FURN, furnOptions } from './furniture.js';
import { CON, PARTI, STILI_CUCINA, campione, colParte, copiaFinitura, metti, mettiStile, stileDi } from './cucina.js';
import { STILI, activeVar, isH } from './model.js';
import { labelWpx, paneCount } from './build.js';
import { dirPianta, setHint } from './views.js';
import { dilloScontri, limitiMuro, postoApertura, scontri, CORTO, spazzata, trattoDi, urtiPorta } from './spazio.js';
import { eAperta, giraPorta, provino, versoDentro } from './porte.js';
import { annullaPosa, cambiaTipo, giraAnteprima, posaAnteprima, scegliTipo, clearTxt, controllaPosto, deleteSel, flash, misuraArredo, duplicateSel, fmtLen, mutate, opGaps, rightAngle, selItem, selectStacked, setSel, setTool, spazioAttorno, splitRail, wallGaps } from './editor.js';
import { RUNK, SYS } from './catalogo-impianti.js';
import { buildRunCatalog, buildSysCatalog, runKind, setCatLayer, sysProps, sysType } from './impianti.js';
import { buildGroupPanel, comeLaStanza, indietroPareti, nomiLati, trattiCard, wallGroupLinks } from './gruppi.js';
import { spesaSum } from './spesa.js';
import { eur, nomeArredo } from './elenchi.js';
import { confrontoCard } from './confronto.js';
import { figuraGrande, miniTipo, miniatura } from './miniature.js';
import { aggiorna, altezza, narrowUI } from './pannello.js';

/* ---------- scheda delle proprietà ---------- */
const propsEl = $('props'), actsEl = $('sacts'), stackEl = $('sstack');

/* Sul telefono la scheda sta nel foglio in basso: quando scegli qualcosa resta bassa (nome e pulsanti principali),
   così l'arredo si vede e si trascina; le altre opzioni si aprono tirandola su o toccando il titolo. */
const setSheetCollapsed = c => altezza(c ? 'basso' : 'meta');
let sheetKey = '';

const thumbCache = {};
/* materiali che nella scena usano la foto (pbr.js): la miniatura è la stessa foto */
const THUMB_FOTO = { 'f:gres':'gres', 'f:pietra':'pietra', 'f:cotto':'cotto', 't:pietra':'blocchi', 't:spacco':'spacco', 't:mattoni':'mattoni', 't:mosaico':'mosaico' };
function thumb(id){
  const foto = THUMB_FOTO[id] && fotoUrl(THUMB_FOTO[id]);
  if (foto) return foto;
  if (thumbCache[id]) return thumbCache[id];
  if (id.indexOf('k:') === 0){ const [, k, c] = id.split(':'); return (thumbCache[id] = campione(k, c).toDataURL('image/png')); }
  const cv = document.createElement('canvas'); cv.width = cv.height = 72;
  const g = cv.getContext('2d');
  let src = null, flat = null;
  if (id.indexOf('l:') === 0){ const k = id.slice(2); src = legnoMat(k).map.image; flat = LEGNI[k].c; }
  else if (id.indexOf('t:') === 0) src = texCanvas(id.slice(2));
  else if (id === 'f:parquet') src = cherryBase.image;
  else if (id === 'f:gres') src = gresBase.image;
  else if (id === 'f:pietra') src = pietraPav().image;
  else if (id === 'f:marmo') src = texCanvas('marmo');
  else if (id === 'f:parquet2') src = makeMosaicParquet();
  else if (id === 'f:spina') src = makeHerringbone();
  else if (id === 'f:cotto') src = makeTerracotta();
  else if (id === 'f:cemento') flat = '#c3c6ca';
  else if (id === 'f:balcone') flat = '#b7a595';
  else if (id === 'f:ascensore') flat = '#3a424b';
  if (src){ const q = Math.min(src.width, src.height); g.drawImage(src, 0, 0, q, q, 0, 0, 72, 72); if (flat){ g.globalCompositeOperation = 'multiply'; g.fillStyle = flat; g.fillRect(0, 0, 72, 72); } }
  else { g.fillStyle = flat || '#cccccc'; g.fillRect(0, 0, 72, 72); }
  return (thumbCache[id] = cv.toDataURL('image/png'));
}
/* ---------- aspetto di porte, finestre e vetrate ---------- */
const selConNome = (nome, voci, val, fn) => { const s = selIn(voci, val, fn); s.setAttribute('aria-label', nome); return s; };
/* legno o colore: scegliere l'uno toglie l'altro */
function finitura(add, titolo, o, colore){
  add(section(titolo));
  add(tileRow(Object.keys(LEGNI).map(k => ({ id:k, label:LEGNI[k].n, thumb:'l:' + k })), o.fn, v => mutate(() => { o.fn = v; }), false));
  add(colorRow(o.fn ? '#legno' : colore, v => mutate(() => { delete o.fn; delete o.fc; if (o.pts) o.fc = v || undefined; else o.col = v || undefined; }), true));
}
const MANIGLIE = [['', 'Acciaio'], ['nera', 'Nera'], ['ottone', 'Ottone'], ['bianca', 'Bianca']], VETRI = { tra:'Trasparente', sat:'Satinato', fum:'Fumé' };
const vetri = solito => [['', VETRI[solito]], ...Object.keys(VETRI).filter(k => k !== solito).map(k => [k, VETRI[k]])];
function aspetto(w, o, add){
  const porta = o.t === 'door', set = k => v => mutate(() => { if (v) o[k] = v; else delete o[k]; }), campo = (nome, voci, k) => add(fld(nome, selIn(voci, o[k] || '', set(k))));
  add(section('Aspetto'));
  if (porta) campo('Modello', [['', 'Liscia'], ['pan', 'A pannelli'], ['dog', 'A doghe'], ['vet', 'Con vetro'], ['ing', 'Vetro a riquadri']], 'st');
  else campo('Divisioni', [['', 'Vetro intero'], ['ing', 'A riquadri'], ['tra', 'Un traverso']], 'st');
  if (!porta || o.st === 'vet' || o.st === 'ing') campo('Vetro', vetri(porta ? 'sat' : 'tra'), 'v');
  if (o.m !== 'fis') campo('Maniglia', MANIGLIE, 'mc');
  if (porta && !['scorr', 'bin', 'lib'].includes(o.m)) campo('Forma della maniglia', [['', 'A leva'], ['pomo', 'Pomello'], ['lunga', 'Maniglione']], 'mf');
  finitura(add, porta ? 'Legno o colore' : 'Legno o colore dell’infisso', o, o.col || (porta ? null : o.fc));
  if (porta){ add(section('Telaio (se diverso dalla porta)')); add(colorRow(o.tc, set('tc'), true)); }
  else {
    add(section('Tapparelle o persiane'));
    add(scelta([['', 'Nessuna'], ['tap', 'Tapparella'], ['per', 'Persiane']], o.os || '', v => mutate(() => { if (!v){ delete o.os; delete o.oa; delete o.oc; } else { o.os = v; o.oa = v === 'tap' ? 40 : undefined; } })));
    if (o.os){
      add(scelta(o.os === 'tap' ? [[0, 'Su'], [40, 'A metà'], [80, 'Quasi giù'], [100, 'Giù']] : [[0, 'Aperte'], [50, 'Di traverso'], [100, 'Chiuse']], o.oa || 0, v => mutate(() => { o.oa = v || undefined; })));
      add(colorRow(o.oc, set('oc'), true));
    }
  }
  add(btn(porta ? 'Usa questo aspetto per tutte le porte interne' : 'Usa questo aspetto per tutti gli infissi', () => perTutte(w, o)));
  if (st.plan.variants.length > 1) add(note('L’aspetto vale per la versione «' + activeVar(st.plan).name + '»: nelle altre resta com’è.'));
}
/* che cosa c'è dalle due parti di un'apertura */
const accanto = (w, o) => [-1, 1].map(q => { const h = isH(w), x = h ? o.p : w.x1 + q * 9, y = h ? w.y1 + q * 9 : o.p, f = st.plan.floors.find(f => pointInPoly(x, y, f.pts)); return f ? f.name : ''; });
/* dà l'aspetto di o alle altre: le porte interne (non quella d'ingresso), o tutti gli infissi, vetrate comprese. Misure e modo di aprirsi restano */
function perTutte(w, o){
  const porta = o.t === 'door'; let n = 0;
  mutate(() => {
    st.plan.walls.forEach(v => v.ops.forEach(q => {
      if (q === o || (porta ? q.t !== 'door' || accanto(v, q).some(s => !s || /scale|ascensore/i.test(s)) : q.t !== 'win' && q.t !== 'pf')) return;
      const dentro = !porta && versoDentro(isH(v), isH(v) ? v.y1 : v.x1, q.p) === null;      /* fra due stanze niente tapparelle */
      ['col', ...(porta ? [] : ['fc']), ...STILI].forEach(k => { if (dentro && ['os', 'oc', 'oa'].includes(k)) return; if (o[k] === undefined) delete q[k]; else q[k] = o[k]; }); n++;
    }));
    if (!porta) st.plan.rails.forEach(r => { if (r.kind === 'glazed'){ r.fc = o.col || o.fc; r.fn = o.fn; n++; } });
  });
  flash(n ? (porta ? (n === 1 ? 'Cambiata un’altra porta' : 'Cambiate altre ' + n + ' porte') + ', non quella d’ingresso.' : 'Cambiati altri ' + n + ' infissi.') + ' Se non ti piace, tocca Annulla.' : 'Non ce ne sono altre.', 4000);
}
function colorRow(cur, onPick, allowNone){
  const row = el('div','sws'), lc = cur ? cur.toLowerCase() : null;
  if (allowNone){
    const b = el('button','swb'); b.type = 'button'; b.title = 'Colore predefinito'; b.setAttribute('aria-label','Colore predefinito');
    b.style.background = 'linear-gradient(135deg,#fff 44%,#d33 44%,#d33 56%,#fff 56%)';
    b.setAttribute('aria-pressed', String(!lc)); b.addEventListener('click', () => onPick(null)); row.appendChild(b);
  }
  PALETTE.forEach(c => {
    const b = el('button','swb'); b.type = 'button'; b.style.background = c; b.title = nomeColore(c); b.setAttribute('aria-label','Colore ' + nomeColore(c));
    b.setAttribute('aria-pressed', String(lc === c)); b.addEventListener('click', () => onPick(c)); row.appendChild(b);
  });
  const cu = el('label','swb custom'); cu.title = 'Scegli un altro colore';
  const inp = document.createElement('input'); inp.type = 'color'; inp.value = lc || '#cccccc'; inp.setAttribute('aria-label','Scegli un altro colore');
  inp.addEventListener('change', () => onPick(inp.value)); cu.appendChild(inp);
  if (lc && PALETTE.indexOf(lc) < 0 && lc !== '#mixed') cu.setAttribute('aria-pressed','true');   /* #mixed: pareti con colori diversi */
  row.appendChild(cu);
  return row;
}
function tileRow(items, cur, onPick, allowNone){
  const row = el('div','tex');
  if (allowNone){
    const b = el('button','tx none','Nessuna'); b.type = 'button'; b.setAttribute('aria-pressed', String(!cur));
    b.addEventListener('click', () => onPick(null)); row.appendChild(b);
  }
  items.forEach(it => {
    const b = el('button','tx'); b.type = 'button'; b.style.backgroundImage = 'url(' + thumb(it.thumb) + ')';
    b.appendChild(el('span', null, it.label)); b.setAttribute('aria-pressed', String(cur === it.id));
    b.addEventListener('click', () => onPick(it.id)); row.appendChild(b);
  });
  return row;
}
function wallFinish(o){
  propsEl.appendChild(section('Colore'));
  propsEl.appendChild(colorRow(o.col, v => mutate(() => { o.col = v || undefined; }), true));
  propsEl.appendChild(section('Texture'));
  propsEl.appendChild(tileRow(Object.keys(TEXDEF).map(k => ({ id:k, label:TEXDEF[k].name, thumb:'t:' + k })), o.tx,
    v => mutate(() => { o.tx = v || undefined; }), true));
  if (o.tx) propsEl.appendChild(note('Con una texture il colore diventa una tinta. Scegli il colore predefinito per vedere la texture al naturale.'));
}

function wallFinishSides(w, h){
  /* h: true = muro orizzontale, false = verticale, null = parapetto / vetrata (più segmenti) */
  const names = h === null ? ['Entrambi','Nord / Ovest','Sud / Est'] : ['Entrambi', ...nomiLati(w)];
  propsEl.appendChild(section('Lato da colorare'));
  const seg = el('div','segs');
  [['both',names[0]],['a',names[1]],['b',names[2]]].forEach(p => {
    const b = el('button', null, p[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(st.finishSide === p[0]));
    b.addEventListener('click', () => { st.finishSide = p[0]; st.overlayDirty = true; refreshProps(); });
    seg.appendChild(b);
  });
  propsEl.appendChild(seg);
  if (st.finishSide !== 'both') propsEl.appendChild(note('Il lato scelto è evidenziato in arancione sulla pianta: ' + (st.finishSide === 'a'
    ? (h === null ? 'quello verso nord o ovest (in alto o a sinistra).' : h ? 'quello verso nord, in alto.' : 'quello verso ovest, a sinistra.')
    : (h === null ? 'quello verso sud o est (in basso o a destra).' : h ? 'quello verso sud, in basso.' : 'quello verso est, a destra.'))));
  const base = { col:w.col, tx:w.tx };
  const cur = st.finishSide === 'a' ? (w.sa || base) : st.finishSide === 'b' ? (w.sb || base) : ((w.sa || w.sb) ? {} : base);
  const set = (k, v) => mutate(() => {
    if (st.finishSide === 'both'){ w[k] = v || undefined; delete w.sa; delete w.sb; }
    else { const key = st.finishSide === 'a' ? 'sa' : 'sb'; if (!w[key]) w[key] = { col:w.col, tx:w.tx }; w[key][k] = v || undefined; }
  });
  propsEl.appendChild(section('Colore'));
  propsEl.appendChild(colorRow(cur.col, v => set('col', v), true));
  propsEl.appendChild(section('Texture'));
  propsEl.appendChild(tileRow(Object.keys(TEXDEF).map(k => ({ id:k, label:TEXDEF[k].name, thumb:'t:' + k })), cur.tx, v => set('tx', v), true));
  if (cur.tx) propsEl.appendChild(note('Con una texture il colore diventa una tinta. Scegli il colore predefinito per vedere la texture al naturale.'));
  if (st.finishSide !== 'both' && h !== null){
    propsEl.appendChild(section('Altezza del rivestimento'));
    propsEl.appendChild(fld('Altezza (m, 0 = tutta)', numIn(cur.h || 0, .05, 0, v => set('h', v > 0 ? clamp(v, .1, 4) : undefined))));
    if (cur.h){
      propsEl.appendChild(section('Colore sopra la fascia'));
      propsEl.appendChild(colorRow(cur.tcol, v => set('tcol', v), true));
    }
  }
}

/* Catalogo arredi: categorie per tipo di arredo (CATS), con ricerca.
   I filtri lavorano sul posto, senza ridisegnare la scheda, così la tastiera resta aperta. */
let furnCat = null, furnQuery = '';
const norm = t => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
/* oggetti piccoli e doppioni (il WC sospeso è anche un'opzione del WC): non affollano le categorie, si trovano scrivendone il nome */
const SOLO_CERCA = new Set(['tostapane', 'bollitore', 'planetaria', 'friggitrice', 'console', 'tastiera', 'portatile', 'ciotole', 'wcsosp', 'bidetsosp']);
function buildCatalog(){
  const cats = {};
  Object.keys(FURN).forEach(k => { (cats[FURN[k].cat] = cats[FURN[k].cat] || []).push(k); });
  const order = CATS.filter(c => cats[c]).concat(Object.keys(cats).filter(c => !CATS.includes(c)));
  if (!cats[furnCat]) furnCat = (FURN[st.furnType] && FURN[st.furnType].cat) || order[0];
  const q = el('input','fsearch'); q.type = 'search'; q.placeholder = 'Cerca un arredo (es. lavatrice, pianta…)';
  q.setAttribute('aria-label','Cerca un arredo'); q.value = furnQuery;
  const chips = el('div','fcats'), secs = {};
  order.forEach(c => {
    const b = el('button', null, c); b.type = 'button'; b.dataset.cat = c;
    b.appendChild(el('small', null, String(cats[c].filter(k => !SOLO_CERCA.has(k)).length)));
    b.addEventListener('click', () => { furnCat = c; furnQuery = ''; q.value = ''; apply(); });
    chips.appendChild(b);
  });
  propsEl.append(q, chips);
  order.forEach(c => {
    const head = section(c), row = el('div','griglia');
    cats[c].forEach(k => {
      const b = el('button','cat'); b.type = 'button'; b.append(miniTipo(k), el('span', null, FURN[k].n)); b.dataset.k = norm(FURN[k].n + ' ' + k); b.dataset.c = norm(c); if (SOLO_CERCA.has(k)) b.dataset.cerca = '1';
      b.setAttribute('aria-pressed', String(k === st.furnType));
      b.addEventListener('click', () => { scegliTipo(k); furnCat = c; furnQuery = ''; refreshProps(); if (narrowUI()) setSheetCollapsed(true); });
      row.appendChild(b);
    });
    secs[c] = { head, row }; propsEl.append(head, row);
  });
  const empty = note('Nessun arredo trovato.');
  propsEl.appendChild(empty);
  function apply(){
    /* ogni parola deve comparire; senza vocale finale, così «pianta» trova anche «Piante» */
    const t = norm(furnQuery.trim()), words = t.split(/\s+/).filter(Boolean).map(w => w.length > 3 ? w.replace(/[aeiou]$/, '') : w);
    const hit = k => words.every(w => k.includes(w)), tutti = [...propsEl.querySelectorAll('.cat')]; let any = false;
    /* prima i nomi degli arredi; la categoria («sedute», «bagno») solo se nessun nome corrisponde */
    const campo = t && !tutti.some((/** @type {HTMLElement} */ b) => hit(b.dataset.k)) ? 'c' : 'k';
    order.forEach(c => {
      let n = 0;
      secs[c].row.querySelectorAll('button').forEach(b => { const ok = t ? hit(b.dataset[campo]) : !b.dataset.cerca; b.hidden = !ok; if (ok) n++; });
      const show = t ? n > 0 : c === furnCat;
      secs[c].head.hidden = secs[c].row.hidden = !show; if (show) any = true;
    });
    secs[furnCat].head.hidden = !t || secs[furnCat].row.hidden;   /* il titolo serve solo nei risultati di ricerca */
    chips.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(!t && b.dataset.cat === furnCat)));
    empty.hidden = any;
    const on = chips.querySelector('[aria-pressed="true"]');   /* su telefono la fila scorre: tieni in vista la categoria scelta */
    if (on && chips.scrollWidth > chips.clientWidth) chips.scrollLeft = on.offsetLeft - chips.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2;
  }
  q.addEventListener('input', () => { furnQuery = q.value; apply(); });
  apply();
  propsEl.appendChild(note('Scegli un arredo: nella stanza si vede dove finirebbe, prima di posarlo. Gli oggetti piccoli, come un tostapane, si trovano con la ricerca.'));
}
/* Scrivendo in un campo della scheda e passando al successivo (Tab, o toccando un pulsante) la scheda va rifatta con i valori nuovi:
   lo faccio appena finito il gesto, e rimetto il cursore dov'era arrivato. Rifarla subito toglierebbe da sotto il campo o il pulsante.
   Se nel campo nuovo si sta già scrivendo aspetto che si finisca: rifacendola le cifre andrebbero perse. */
let sporco = /** @type {EventTarget | null} */ (null);
propsEl.addEventListener('input', e => { sporco = e.target; }, true);
propsEl.addEventListener('focusout', () => { sporco = null; if (daRifare) setTimeout(rifaiScheda); });
let inCampo = false, premuto = false, daRifare = false;
propsEl.addEventListener('change', e => { if (e.target instanceof HTMLInputElement && /^(text|url)$/.test(e.target.type)){ inCampo = true; setTimeout(() => { inCampo = false; }); } }, true);
window.addEventListener('pointerdown', () => { premuto = true; }, true);
['pointerup', 'pointercancel'].forEach(t => window.addEventListener(t, () => { premuto = false; if (daRifare) setTimeout(rifaiScheda, 60); }, true));
const fuochi = () => /** @type {HTMLElement[]} */ ([...$('sheet').querySelectorAll('input,select,button,a[href]')]);
function rifaiScheda(){
  if (!daRifare || premuto || sporco && sporco === document.activeElement) return;
  const i = fuochi().indexOf(/** @type {HTMLElement} */ (document.activeElement));
  refreshProps();
  if (i >= 0 && fuochi()[i]) fuochi()[i].focus({ preventScroll:true });
}
function refreshProps(){
  if (inCampo){ daRifare = true; setTimeout(rifaiScheda); return; }
  daRifare = false;
  delete $('stitle').dataset.nonsta;
  propsEl.textContent = ''; actsEl.textContent = ''; stackEl.textContent = ''; stackEl.hidden = true;
  const it = (st.editing && st.tool === 'select') ? selItem() : null;
  const cat = st.editing && st.tool === 'furn', gcat = st.editing && st.tool === 'groups' && !!st.wset, scat = st.editing && st.tool === 'sys', rcat = st.editing && st.tool === 'run';
  st.scheda = !!(it || cat || gcat || scat || rcat);
  const key = it ? it.type + ':' + st.sel.id + ':' + (st.sel.i || 0) : cat ? 'cat' : gcat ? 'gcat' : scat ? 'scat' : rcat ? 'rcat' : '';
  const nuova = key !== sheetKey; sheetKey = key;
  if (nuova && key) st.extra = null;
  aggiorna();
  if (nuova && key){ propsEl.scrollTop = 0; if (narrowUI()) setSheetCollapsed(!!it); }
  $('storna').textContent = st.area === 'progetta' ? 'Strumenti' : st.stanza ? 'Arredi della stanza' : 'Le stanze';
  setHint();
  if (cat){ $('stitle').textContent = FURN[st.furnType] ? 'Metti: ' + FURN[st.furnType].n : 'Arredi'; buildCatalog();
    /* col dito il mobile si sistema e poi si posa da qui, dove stanno i comandi di un arredo scelto */
    if (st.anteprima && st.colDito){ const a = el('div','acts'); a.append(btn('Metti qui', posaAnteprima, 'primary'), btn('Ruota 90°', giraAnteprima), btn('Annulla', annullaPosa)); actsEl.append(a); }
    return; }
  if (gcat){ buildGroupPanel(); return; }
  if (scat){ setCatLayer(SYS[sysType].l); $('stitle').textContent = 'Impianti: ' + SYS[sysType].n; buildSysCatalog(); return; }
  if (rcat){ $('stitle').textContent = 'Tracciati: ' + RUNK[runKind].n; buildRunCatalog(); return; }
  if (!it) return;
  const add = n => propsEl.appendChild(n);
  const acts = el('div','acts');
  const title = $('stitle');

  if (it.type === 'wall'){
    const w = it.obj, h = isH(w), len = (h ? w.x2 - w.x1 : w.y2 - w.y1) * S;
    title.textContent = w.k === 'e' ? 'Muro esterno' : 'Muro interno';
    trattiCard(w, add); comeLaStanza(w, add);
    add(fld('Tipo', selIn([['e','Muro esterno'],['i','Muro interno']], w.k, v => mutate(() => { w.k = v; }))));
    add(fld('Lunghezza (m)', numIn(len, .05, .2, v => mutate(() => { const L = Math.max(4, v/S), k = h ? 'x2' : 'y2', fine = (h ? w.x1 : w.y1) + L, min = limitiMuro(w)[1];
      w[k] = Math.max(fine, min); if (min > fine) flash('Più corto di così lascerebbe fuori una porta o una finestra: prima spostala.', 4000); }))));
    const gp = clearTxt(wallGaps(w), h ? ['n','s'] : ['w','e']);
    if (gp) add(note('Spazio libero fino ai muri paralleli: ' + gp + '. Trascina il muro per spostarlo: i muri collegati si allungano con lui.'));
    wallGroupLinks(w, add);
    wallFinishSides(w, isH(w));
    acts.append(btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'op'){
    const w = it.wall, o = it.op;
    title.textContent = { door:'Porta', win:'Finestra', pf:'Porta-finestra', open:'Varco', lift:'Porta ascensore' }[o.t];
    const vera = o.t === 'door' || o.t === 'win' || o.t === 'pf';
    if (vera) add(figuraGrande('ap|' + w.k + JSON.stringify(Object.assign({}, o, { id:0, p:0, s:0 })), () => provino(w, o, paneCount(o))));
    add(fld('Tipo', selIn([['door','Porta'],['win','Finestra'],['pf','Porta-finestra'],['open','Varco'],['lift','Porta ascensore']], o.t, v => mutate(() => { o.t = v; ['m', 'col', 'z', ...STILI].forEach(k => { delete o[k]; }); }))));
    if (o.t === 'door') comeSiApre(w, o, add);
    misureApertura(w, o, add);
    if (o.t === 'win' || o.t === 'pf'){
      const n = Math.round(o.n || 2), wm = o.w * S;
      add(section('Come si apre'));
      add(selConNome('Come si apre', o.t === 'win' ? [['', 'A battente'], ['vas', 'A vasistas, dall’alto'], ['scorr', 'Scorrevole'], ['fis', 'Fissa, non si apre']] : [['', 'A battente'], ['scorr', 'Scorrevole'], ['fis', 'Fissa, non si apre']],
        o.m === 'fis' || o.m === 'vas' && o.t === 'win' ? o.m : o.t === 'pf' && o.n > 2 || o.m === 'scorr' ? 'scorr' : '', v => mutate(() => { o.m = v || undefined; if (!v && o.t === 'pf' && o.n > 2) o.n = 2; })));
      add(section('Ante'));
      const ni = numIn(n, 1, 1, v => mutate(() => { o.n = clamp(Math.round(v), 1, 24); })); ni.value = String(n); ni.inputMode = 'numeric';
      add(fld('Numero di ante', ni));
      const seg = el('div','segs');
      [[1,'1'],[2,'2'],[3,'3'],[4,'4'],[0,'2 al metro']].forEach(q => {
        const target = q[0] || clamp(Math.round(wm * 2), 1, 24);
        const b = el('button', null, q[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(q[0] ? n === q[0] : false));
        b.addEventListener('click', () => mutate(() => { o.n = target; }));
        seg.appendChild(b);
      });
      add(seg);
      add(note('Ogni anta è larga ' + fmtLen(o.w / n) + '.'));
    }
    if (vera) aspetto(w, o, add);
    if (vera && o.m !== 'fis'){
      const b = btn(eAperta(w, o) ? 'Chiudi' : 'Apri', () => { giraPorta(w, o); b.textContent = eAperta(w, o) ? 'Chiudi' : 'Apri'; }); acts.append(b);
    }
    if (o.t === 'door') acts.append(btn('Cambia verso', () => mutate(() => { const l = versi(o), i = l.findIndex(q => q.s === o.s && q.c === (o.c || 1)), q = l[(i + 1) % l.length]; o.s = q.s; o.c = q.c === -1 ? -1 : undefined; })));
    acts.append(btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'column'){
    const c = it.obj; title.textContent = 'Colonna';
    add(fld('Larghezza (m)', numIn((c.x1 - c.x0)*S, .05, .1, v => mutate(() => { c.x1 = c.x0 + Math.max(2, v/S); }))));
    add(fld('Profondità (m)', numIn((c.y1 - c.y0)*S, .05, .1, v => mutate(() => { c.y1 = c.y0 + Math.max(2, v/S); }))));
    wallFinish(c);
    acts.append(btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'floor'){
    const f = it.obj; title.textContent = 'Pavimento';
    add(fld('Nome', txtIn(f.name, v => mutate(() => { f.name = v; }))));
    add(section('Materiale'));
    const keys = Object.keys(FLOORS).filter(k => k !== 'ascensore' || f.m === 'ascensore');
    add(tileRow(keys.map(k => ({ id:k, label:FLOORS[k].name, thumb:'f:' + k })), f.m === 'colore' ? null : f.m, v => mutate(() => { f.m = v; }), false));
    add(section('Colore unico'));
    add(colorRow(f.m === 'colore' ? f.col : null, v => mutate(() => { f.m = 'colore'; f.col = v; }), false));
    acts.append(btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'rail'){
    const r = it.obj; title.textContent = { rail:'Parapetto', glazed:'Vetrata', fence:'Ringhiera' }[r.kind];
    add(fld('Tipo', selIn([['rail','Parapetto pieno'],['glazed','Vetrata'],['fence','Ringhiera']], r.kind, v => mutate(() => { r.kind = v; }))));
    if (r.kind !== 'glazed') add(fld('Altezza (m)', numIn(r.h || 1, .05, .3, v => mutate(() => { r.h = clamp(v, .3, 2); }))));
    if (r.kind === 'fence') add(fld('Muretto alla base (m)', numIn(r.base || 0, .05, 0, v => mutate(() => { r.base = clamp(v, 0, 1.2); }))));
    if (r.kind === 'glazed'){
      const pw = r.pw || 1.6;
      let len = 0; for (let i=0; i<r.pts.length-1; i++) len += Math.hypot(r.pts[i+1][0]-r.pts[i][0], r.pts[i+1][1]-r.pts[i][1]);
      add(section('Finestre nella vetrata'));
      add(fld('Larghezza di ogni vetro (m)', numIn(pw, .05, .2, v => mutate(() => { r.pw = clamp(v, .2, 4); }))));
      const seg = el('div','segs');
      [[1.6,'Grandi'],[1,'1 al metro'],[.5,'2 al metro'],[.33,'3 al metro']].forEach(q => {
        const b = el('button', null, q[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(Math.abs(pw - /** @type {number} */ (q[0])) < .01));
        b.addEventListener('click', () => mutate(() => { r.pw = q[0]; }));
        seg.appendChild(b);
      });
      add(seg);
      add(note('Circa ' + Math.max(1, Math.round(len * S / pw)) + ' finestre su ' + fmtLen(len) + '. Colore e texture qui sotto riguardano il muretto sotto la vetrata; il lato interno della veranda è quello verso sud o est.'));
      finitura(add, 'Legno o colore dell’infisso', r, r.fc);
    }
    if (r.kind === 'fence'){
      add(section('Colore della ringhiera'));
      add(colorRow(r.col, v => mutate(() => { r.col = v || undefined; }), true));
      if (r.base > 0){
        add(section('Colore del muretto'));
        add(colorRow(r.bcol, v => mutate(() => { r.bcol = v || undefined; }), true));
      }
    } else wallFinishSides(r, null);
    if (r.pts.length > 2) acts.append(btn('Separa i tratti', splitRail));
    acts.append(btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'furn'){
    const f = it.obj; title.textContent = nomeArredo(f);
    stackPicker(f);
    const nonSta = scontri(st.plan, f);
    if (nonSta.length) title.dataset.nonsta = '1';      /* con la scheda ridotta (telefono) resta scritto nel titolo */
    if (nonSta.length) add(el('p', 'note attento', 'Così non ci sta: ' + dilloScontri(nonSta) + '.'));
    add(section('Misure (cm)'));
    add(dims([['Larghezza', f.w, 10, v => misuraArredo(f, 'w', clamp(v, .1, 8))],
              ['Profondità', f.d, 10, v => misuraArredo(f, 'd', clamp(v, .1, 8))],
              ['Altezza', f.h, 1, v => misuraArredo(f, 'h', clamp(v, .01, 4))]]));
    const attorno = spazioAttorno(f);
    if (attorno) add(note('Spazio attorno: ' + attorno.replace(/ {3}/g, ', ') + '.'));
    const d = FURN[f.type];
    if (d.fin || d.cappa) stiliCucina(add);
    if (d.fin){ const i = propsEl.childElementCount; finitureCucina(f, d, add); if (propsEl.children[i]) propsEl.children[i].id = 'pcolore'; }
    confrontoCard(f, add);
    buyFields(f, add);
    /* rotazione: i quattro versi con un tocco; gli angoli storti (dal cerchio) si correggono a mano */
    add(section('Rotazione'));
    const rs = el('div','segs');
    [0, 90, 180, 270].forEach(a => {
      const b = el('button', null, a + '°'); b.type = 'button'; b.setAttribute('aria-pressed', String(f.rot === a));
      b.addEventListener('click', () => { mutate(() => { f.rot = a; }); controllaPosto(); }); rs.appendChild(b);
    });
    add(rs);
    if (!rightAngle(f.rot)) add(fld('Angolo (°)', numIn(f.rot, 5, 0, v => mutate(() => { f.rot = ((v % 360) + 360) % 360; }))));
    add(titolo('ptipo', 'Tipo'));
    const simili = Object.keys(FURN).filter(k => k === f.type || FURN[k].cat === d.cat && !SOLO_CERCA.has(k)).sort((a, b) => (b === f.type ? 1 : 0) - (a === f.type ? 1 : 0) || FURN[a].n.localeCompare(FURN[b].n, 'it'));
    add(tipi(f, simili));
    furnOptFields(f, d, add);
    lampadinaFields(f, d, add);
    if (!d.fin){
      add(titolo('pcolore', d.n1 ? 'Colore ' + d.n1 : 'Colore'));
      add(colorRow(f.col, v => mutate(() => { f.col = v || undefined; }), true));
    }
    if (d.c2 && !d.fin){
      add(section('Colore ' + d.n2));
      add(colorRow(f.col2, v => mutate(() => { f.col2 = v || undefined; }), true));
    }
    /* sul telefono la scheda si apre bassa: le tre cose che si cambiano di più stanno già lì, e portano al punto giusto */
    const presto = el('div', 'acts presto');
    presto.append(btn('Sostituisci', () => { tuttiTipi = f.id; refreshProps(); vaiA('ptipo'); }), btn('Colore', () => vaiA('pcolore')), btn('Prezzo', () => vaiA('pprezzo', true)));
    actsEl.append(presto);
    acts.append(btn('Ruota 90°', () => { mutate(() => { f.rot = (f.rot + 90) % 360; }); controllaPosto(); }), btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  } else if (it.type === 'sys' || it.type === 'run'){
    sysProps(it, add, acts, title);
  } else if (it.type === 'label'){
    const l = it.obj; title.textContent = 'Nome sul pavimento';
    add(fld('Testo', txtIn(l.text, v => mutate(() => { l.text = v; }))));
    add(fld('Larghezza (m)', numIn(labelWpx(l)*S, .1, .3, v => mutate(() => { l.w = clamp(v/S*0.03, .3, 8); }))));
    acts.append(btn('Duplica', duplicateSel), btn('Elimina', deleteSel, 'danger'));
  }
  actsEl.appendChild(acts);
}
const titolo = (id, t) => { const s = section(t); s.id = id; return s; };
/* apre la scheda con quella parte in cima; per il prezzo tutta aperta, perché sotto arriva la tastiera */
function vaiA(id, scrivi){
  const e = $(id); if (!e) return;
  altezza(scrivi ? 'pieno' : 'meta');
  propsEl.scrollTop += e.getBoundingClientRect().top - propsEl.getBoundingClientRect().top - 4;
  if (scrivi){ const i = e.nextElementSibling && e.nextElementSibling.querySelector('input'); if (i) i.focus({ preventScroll:true }); }
}
/* i tipi simili con la figura, come nel catalogo: i primi, e tutti con un tocco */
let tuttiTipi = '';
const POCHI = 6;
function tipi(f, simili){
  const box = el('div'), g = el('div', 'griglia'), tutti = tuttiTipi === f.id || simili.length <= POCHI + 1;
  g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Cambia tipo di arredo');
  (tutti ? simili : simili.slice(0, POCHI)).forEach(k => {
    const b = el('button', 'cat'); b.type = 'button'; b.append(miniTipo(k), el('span', null, FURN[k].n)); b.setAttribute('aria-pressed', String(k === f.type));
    b.addEventListener('click', () => cambiaTipo(f, k)); g.append(b);
  });
  box.append(g);
  if (!tutti){ const b = btn('Mostra tutti (' + simili.length + ')', () => { tuttiTipi = f.id; box.replaceWith(tipi(f, simili)); }, 'largo'); b.style.marginTop = '8px'; box.append(b); }
  return box;
}
/* un gruppo di pulsanti di cui uno è premuto */
function scelta(voci, val, fn){
  const s = el('div', 'segs');
  voci.forEach(([v, t]) => { const b = el('button', null, t); b.type = 'button'; b.setAttribute('aria-pressed', String(v === val)); b.addEventListener('click', () => fn(v)); s.append(b); });
  return s;
}
/* Porta: a battente, scorrevole… e da che parte. I versi si scelgono dalla figura, disegnata come si vede la porta sulla pianta. */
const APRE = [['', 'A battente'], ['due', 'A due ante'], ['scorr', 'Scorrevole nel muro'], ['bin', 'Scorrevole davanti al muro'], ['lib', 'A libro']];
/* i versi possibili: con due ante la cerniera non conta, una scorrevole nel muro non ha un davanti */
const versi = o => o.m === 'due' ? [{ s:1, c:1 }, { s:-1, c:1 }] : o.m === 'scorr' ? [{ s:o.s, c:1 }, { s:o.s, c:-1 }] : [{ s:1, c:1 }, { s:1, c:-1 }, { s:-1, c:-1 }, { s:-1, c:1 }];
/* di quanto è girata la pianta sullo schermo (sul telefono è in verticale), in gradi */
const girata = () => { const d = dirPianta(); return Math.round(Math.atan2(d.x, d.z) * 2 / Math.PI) * 90; };
function figura(w, o){
  const r = girata(), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  /* un muro finto con la porta al centro, largo 40: la geometria è quella vera (spazio.js) */
  const h = isH(w), m = h ? { x1:4, x2:44, y1:24, y2:24, k:'i' } : { x1:24, x2:24, y1:4, y2:44, k:'i' }, q = Object.assign({}, o, { p:24, w:20, c:o.c === -1 ? -1 : undefined }), muro = (a, b) => h ? `M${a} 24H${b}` : `M24 ${a}V${b}`;
  let p = `<path d="${muro(2, 14)}${muro(34, 46)}" stroke-width="4"/>`;
  const pt = l => l.map(v => v.map(n => n.toFixed(1)).join(' ')).join('L');
  spazzata(m, q).forEach(z => { const fine = z.arco[z.arco.length - 1]; p += `<path d="M${pt(z.arco)}" stroke-width="1.5" opacity=".55"/>`; if (o.m !== 'lib') p += `<path d="M${pt([z.poly[0], fine])}" stroke-width="2.5"/>`; });
  if (o.m === 'scorr' || o.m === 'bin'){ const v = 24 + (o.m === 'bin' ? 5 * (o.s || 1) * (h ? -1 : 1) : 0), a = o.c === -1 ? 29 : 3, b = a + 16, f = o.c === -1 ? 1 : -1, t = 24 - f * 2, z = 24 + f * 7;
    const L = (x, y) => h ? `${x} ${y}` : `${y} ${x}`; p += `<path d="M${L(a, v)}L${L(b, v)}" stroke-width="2.5" opacity=".55"/><path d="M${L(t, 34)}L${L(z, 34)}M${L(z - f * 4, 31)}L${L(z, 34)}L${L(z - f * 4, 37)}" stroke-width="2"/>`; }
  svg.setAttribute('viewBox', '0 0 48 48'); svg.setAttribute('aria-hidden', 'true'); svg.innerHTML = `<g transform="rotate(${r} 24 24)" fill="none" stroke="currentColor" stroke-linecap="butt">${p}</g>`;
  return svg;
}
function comeSiApre(w, o, add){
  const urti = urtiPorta(st.plan, w, o), elenco = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' e ' + l[l.length - 1] : l[0];
  if (urti.length){
    $('stitle').dataset.nonsta = 'urta';
    const cose = urti.filter(u => u !== CORTO);
    add(el('p', 'note attento', (cose.length ? 'Aprendosi urta ' + elenco(cose) + '. ' : '') + (cose.length < urti.length ? 'Accanto non c’è abbastanza muro: aperta non rientra tutta.' : '')));
  }
  add(section('Come si apre'));
  const modo = selIn(APRE, o.m || '', v => mutate(() => { o.m = v || undefined; })); modo.setAttribute('aria-label', 'Come si apre'); add(modo);
  const g = el('div', 'versi'); g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Verso di apertura');
  versi(o).forEach((q, i) => {
    const prova = Object.assign({}, o, { s:q.s, c:q.c === -1 ? -1 : undefined }), male = urtiPorta(st.plan, w, prova), b = el('button'); b.type = 'button';
    b.setAttribute('aria-pressed', String(q.s === o.s && (o.m === 'due' || q.c === (o.c || 1))));
    b.setAttribute('aria-label', 'Verso ' + (i + 1) + (male.length ? ', non va: ' + elenco(male) : ', libero')); b.title = male.length ? 'Non va: ' + elenco(male) : 'Libero';
    if (male.length) b.dataset.urta = '1';
    b.append(figura(w, prova)); b.addEventListener('click', () => mutate(() => { o.s = prova.s; o.c = prova.c; })); g.append(b);
  });
  add(g);
  if (g.querySelector('[data-urta]')) add(note('Il punto rosso segna i versi in cui l’anta urta qualcosa o non rientra.'));
}
/* larghezza e distanze dai muri accanto, in centimetri */
function misureApertura(w, o, add){
  const h = isH(w), g = opGaps(w, o), freccia = i => '→↓←↑'[(i + girata() / 90 + 4) % 4], largo = v => mutate(() => { const t = trattoDi(w, o), nw = clamp(v / S, 6, t[1] - t[0]); o.w = nw; o.p = clamp(o.p, t[0] + nw/2, t[1] - nw/2); });
  const vai = p => mutate(() => { const q = postoApertura(w, o, o.w, p); if (q !== null) o.p = q; });
  add(section('Misure (cm)'));
  add(dims([['Larghezza', o.w * S, 5, largo], [freccia(h ? 2 : 3) + ' spazio', Math.max(0, o.p - o.w/2 - g.a) * S, 1, v => vai(g.a + v / S + o.w/2)], [freccia(h ? 0 : 1) + ' spazio', Math.max(0, g.b - o.p - o.w/2) * S, 1, v => vai(g.b - v / S - o.w/2)]]));
  if (o.t === 'door') add(scelta([60, 70, 80, 90, 120].map(v => [v, String(v)]), Math.round(o.w * S * 100), v => largo(v / 100)));
  if (o.t !== 'lift'){
    const giu = sottoAp(o), su = sopraAp(o), alte = [['Altezza', su - giu, 40, v => mutate(() => { o.h = clamp(giu + v, o.t === 'win' ? giu + .3 : 1.6, 2.85); })]];
    if (o.t === 'win') alte.push(['Da terra', giu, 10, v => mutate(() => { const z = clamp(v, .1, 2.4), l = Math.min(su - giu, 2.85 - z); o.h = z + l; o.z = z; })]);
    add(dims(alte));
  }
}
/* Lampadina: interruttore, tono e potenza di tutto ciò che fa luce, e in parole quanto illumina */
const LAMPADINA = ['acc', 'lk', 'lm'];
function lampadinaFields(f, d, add){
  const cur = furnOptions(f), chiavi = d.luce ? LAMPADINA.filter(k => d.opts[k]) : [];
  if (!chiavi.length || cur.led === '0' || cur.luce === '0') return;
  add(titolo('pluce', d.luce.lampada ? 'Lampadina' : 'Luce LED'));
  chiavi.forEach(k => { const o = d.opts[k]; add(fld(o.n, selIn(o.v, cur[k], v => mutate(() => metti(f, d, k, v))))); });
  const detto = dilloLuce(f, d, cur); if (detto) add(note(detto));
}
/* Opzioni del modello (tipo di lavello, piano cottura, sanitari a terra o sospesi…): una tendina per ciascuna */
function furnOptFields(f, d, add){
  const chiavi = Object.keys(d.opts || {}).filter(k => !d.opts[k].fin && !LAMPADINA.includes(k));      /* le finiture hanno i loro campioni (finitureCucina) */
  if (!chiavi.length) return;
  add(section('Modello'));
  const cur = furnOptions(f);
  chiavi.forEach(k => {
    const o = d.opts[k];
    add(fld(o.n, selIn(o.v, cur[k], v => mutate(() => metti(f, d, k, v)))));
  });
}
/* Cucina: materiale e colore di ante, piano e lavello, con maniglie e rubinetto. Il colore c'è solo dove il materiale lo prevede */
const PENSILI = ['pensile', 'pensilevetro'];
/* stili pronti: con un tocco tutta la cucina della versione cambia ante, piano, lavello, maniglie, schienale e cappa */
const provaStile = {};
function provaDi(k){
  if (!provaStile[k]){ const f = { type:'cucina', w:1.8, d:.6, h:.9, o:{ fr:'mix', nc:'2' } }; mettiStile(f, FURN.cucina, k); provaStile[k] = f; }
  return provaStile[k];
}
function stiliCucina(add){
  const lista = st.plan.furniture.filter(o => FURN[o.type].fin || FURN[o.type].cappa), ora = stileDi(lista, FURN), g = el('div', 'griglia');
  add(titolo('pstile', 'Stile di tutta la cucina'));
  g.setAttribute('role', 'group'); g.setAttribute('aria-label', 'Stile di tutta la cucina');
  Object.keys(STILI_CUCINA).forEach(k => {
    const b = el('button', 'cat'); b.type = 'button'; b.dataset.stile = k; b.append(miniatura(provaDi(k)), el('span', null, STILI_CUCINA[k].n)); b.setAttribute('aria-pressed', String(k === ora));
    b.addEventListener('click', () => { mutate(() => lista.forEach(o => mettiStile(o, FURN[o.type], k))); flash('Stile «' + STILI_CUCINA[k].n + '» su ' + (lista.length === 1 ? 'un mobile' : lista.length + ' mobili') + ' della cucina. Se non ti piace, tocca Annulla.', 4000); });
    g.append(b);
  });
  add(g); add(note('Misure, posti ed elettrodomestici restano come sono. Poi puoi cambiare ogni materiale qui sotto.'));
}
function finitureCucina(f, d, add){
  const cur = furnOptions(f);
  Object.keys(d.fin).forEach(p => {
    if (p === 'lav' && cur.lav === '0') return;
    const { k, voci, n } = PARTI[p], campo = d.fin[p], c = colParte(f, d, p), scelta = voci[cur[k]] || voci[''];
    add(section(n + ': materiale'));
    /* nei campioni che si tingono si vede il colore di adesso; il lavello in acciaio ha il suo */
    add(tileRow(Object.keys(voci).map(q => ({ id:q, label:voci[q].n, thumb:'k:' + (p === 'lav' && !q ? 'inox' : q) + ':' + (voci[q].t && (p !== 'lav' || f[campo]) ? c : voci[q].c || c) })), cur[k], v => mutate(() => metti(f, d, k, v)), false));
    if (scelta.t){ add(section(n + ': colore')); add(colorRow(f[campo], v => mutate(() => { f[campo] = v || undefined; }), true)); }
    (CON[p] || []).filter(k => d.opts[k]).forEach(extra => add(fld(d.opts[extra].n, selIn(d.opts[extra].v, cur[extra], v => mutate(() => metti(f, d, extra, v))))));
    if (p === 'lav') return;
    /* la stessa scelta sugli altri mobili della cucina: prima quelli dello stesso genere, poi tutti */
    const altri = st.plan.furniture.filter(o => o !== f && FURN[o.type].fin && FURN[o.type].fin[p]), alto = PENSILI.includes(f.type), simili = altri.filter(o => PENSILI.includes(o.type) === alto);
    const su = (l, testo) => add(btn(testo, () => { mutate(() => l.forEach(o => copiaFinitura(f, d, o, FURN[o.type], p))); flash((l.length === 1 ? 'Cambiato un altro mobile.' : 'Cambiati altri ' + l.length + ' mobili.') + ' Se non ti piace, tocca Annulla.', 4000); }, 'largo'));
    if (p === 'ante' && simili.length && simili.length < altri.length) su(simili, alto ? 'Stesse ante su tutti i pensili' : 'Stesse ante su basi e colonne');
    if (altri.length) su(altri, p === 'ante' ? 'Stesse ante su tutta la cucina' : p === 'piano' ? 'Stesso piano su tutta la cucina' : 'Uguale sugli altri pensili a giorno');
  });
}
/* Acquisto: prezzo, negozio e link del prodotto, per la lista della spesa di ogni versione */
function buyFields(f, add){
  add(titolo('pprezzo', 'Acquisto'));
  const pr = document.createElement('input'), scritto = () => f.pr > 0 ? f.pr.toLocaleString('it-IT', { useGrouping:'always', maximumFractionDigits:2 }) : ''; numerico(pr);
  pr.placeholder = 'da trovare'; pr.value = scritto();
  pr.addEventListener('change', () => { const v = prezzo(pr.value); if (pr.value.trim() && !isFinite(v)){ pr.value = scritto(); return; } mutate(() => { f.pr = isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : undefined; }); });
  add(fld('Prezzo (€)', pr));
  const nm = txtIn(f.nome || '', v => mutate(() => { f.nome = v || undefined; })); nm.placeholder = 'es. Kivik';
  add(fld('Nome del prodotto', nm));
  const sh = txtIn(f.shop || '', v => mutate(() => { f.shop = v || undefined; }));
  sh.placeholder = 'es. IKEA, Maisons du Monde…';
  add(fld('Negozio', sh));
  const u = document.createElement('input'); u.type = 'url'; u.inputMode = 'url'; u.placeholder = 'https://…'; u.value = f.url || '';
  u.addEventListener('change', () => {
    let v = u.value.trim();
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    if (v && !/^https?:\/\/\S+$/.test(v)){ u.value = f.url || ''; return; }
    mutate(() => { f.url = v ? v.slice(0, 600) : undefined; });
  });
  const row = el('div', 'urlrow'); row.appendChild(u);
  if (f.url){ const a = el('a', 'btn', 'Apri'); a.href = f.url; a.target = '_blank'; a.rel = 'noopener'; row.appendChild(a); }
  add(fld('Link al prodotto', row));
  const own = el('label', 'fchk'), cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = !!f.own;
  cb.addEventListener('change', () => mutate(() => { f.own = cb.checked ? 1 : undefined; }));
  own.append(cb, el('span', null, 'Già ce l’ho (non conta nella spesa)'));
  add(own);
  const s = spesaSum(activeVar(st.plan));
  add(note('Versione «' + activeVar(st.plan).name + '»: ' + eur(s.tot) + ' da comprare. L’elenco completo è in Spesa.'));
}
/* larghezza, profondità e altezza affiancate, in centimetri come sui siti dei negozi; chi scrive «2,40» intende metri */
function dims(list){
  const row = el('div','dims');
  list.forEach(q => { const lb = el('label','dim'); lb.append(el('span', null, q[0]), numIn(Math.round(q[1] * 100), 5, q[2], q[3], t => { const v = numero(t); return v < 10 && /[,.]/.test(t) ? v * 100 : v; }, v => v / 100)); row.appendChild(lb); });
  return row;
}
/* arredi uno sopra l'altro nel punto toccato (es. tavolo e sedie sotto la pergola): si sceglie dall'elenco */
function stackPicker(f){
  const ids = (st.stack || []).filter(id => st.plan.furniture.some(o => o.id === id));
  if (ids.length < 2 || ids.indexOf(f.id) < 0) return;
  stackEl.appendChild(el('span', 'sl0', 'Uno sull’altro:'));
  ids.forEach(id => {
    const o = st.plan.furniture.find(q => q.id === id);
    const b = el('button', 'chip', nomeArredo(o)); b.type = 'button'; b.setAttribute('aria-pressed', String(id === f.id));
    b.addEventListener('click', () => { if (id !== f.id) selectStacked(id); });
    stackEl.appendChild(b);
  });
  stackEl.hidden = false;
}
$('sclose').addEventListener('click', () => { if (st.tool === 'groups'){ indietroPareti(); return; } if (st.tool !== 'select') setTool('select'); setSel(null); });

export { colorRow, propsEl, refreshProps, setSheetCollapsed, thumb, tileRow };
