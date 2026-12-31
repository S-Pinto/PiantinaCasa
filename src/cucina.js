import * as THREE from 'three';
import { LEGNI, legnoMat, mat, tiled } from './materials.js';
import { baseTex, normalFromCanvas, texCanvas, toTex } from './textures.js';
import { nomeColore } from './colori.js';

/* Finiture della cucina: di che cosa sono fatti ante, piano e lavello, e il colore di maniglie e rubinetto.
   Si salvano fra le opzioni del modello (f.o: ma, mp, ml, man, zoc, rub), il colore in col, col2 e col3. La prima voce di ogni
   elenco è quella di sempre e non si scrive. t: il materiale si sceglie anche di colore. */

const INOX = { metalness:.6, roughness:.32 };
const legni = ks => Object.fromEntries(ks.map(k => [k, { n:LEGNI[k].n }]));
const ANTE = { '':{ n:'Opaco', t:1 }, luc:{ n:'Lucido', t:1 }, ges:{ n:'Gessato', t:1 }, ...legni(['rovere', 'frassino', 'ciliegio', 'noce', 'wenge', 'fume']), cem:{ n:'Cemento' }, acc:{ n:'Acciaio' } };
const PIANI = { '':{ n:'Tinta unita', t:1 }, gra:{ n:'Granito', t:1 }, ges:{ n:'Gessato', t:1 }, marmo:{ n:'Marmo bianco' }, nero:{ n:'Marmo nero' }, cem:{ n:'Cemento' }, acc:{ n:'Acciaio' }, ...legni(['rovere', 'noce', 'wenge', 'fume']) };
/* c: colore del bordo (e quello di partenza, dove si sceglie) */
const LAVELLI = { '':{ n:'Acciaio', c:'#c9ccd0' }, fuc:{ n:'Acciaio scuro', c:'#5a5d62' }, ram:{ n:'Rame', c:'#c07a52' }, gra:{ n:'Granito', t:1, c:'#2e3033' }, cer:{ n:'Ceramica', t:1, c:'#f6f5f1' } };
const MANIGLIE = { '':{ n:'Acciaio' }, nera:{ n:'Nera', c:'#1b1c1e', o:{ roughness:.45 } }, ottone:{ n:'Ottone', c:'#b8935a', o:INOX }, bianca:{ n:'Bianca', c:'#f4f4f2', o:{ roughness:.4 } },
  /* la gola: una scanalatura sopra ogni anta e ogni cassetto, al posto delle maniglie */
  gola:{ n:'Gola nera', c:'#17181a', o:{ roughness:.45 }, gola:1 }, golac:{ n:'Gola acciaio', c:'#c3c7cb', o:INOX, gola:1 }, no:{ n:'Senza' } };
const ZOCCOLI = { '':{ n:'Marrone' }, nero:{ n:'Nero' }, acc:{ n:'Acciaio' }, ante:{ n:'Come le ante' } };
const RUBINETTI = { '':{ n:'Acciaio', c:'#c9ccd0', o:INOX }, nero:{ n:'Nero', c:'#1b1c1e', o:{ roughness:.45 } }, ottone:{ n:'Ottone', c:'#b8935a', o:INOX }, rame:{ n:'Rame', c:'#c07a52', o:INOX } };

/* le parti di un mobile: opzione del materiale, elenco, nome */
const PARTI = { ante:{ k:'ma', voci:ANTE, n:'Ante' }, piano:{ k:'mp', voci:PIANI, n:'Piano' }, lav:{ k:'ml', voci:LAVELLI, n:'Lavello' }, str:{ k:'ma', voci:ANTE, n:'Struttura' } };
/* scelte che vanno con una parte, e si copiano con lei */
const CON = { ante:['man', 'zoc'], lav:['rub'] };
const voci = (n, e, primo = '') => ({ n, fin:1, v:Object.keys(e).sort((a, b) => (b === primo ? 1 : 0) - (a === primo ? 1 : 0)).map(k => [k, e[k].n]) });
/** aggiunge le finiture a un arredo del catalogo. fin: quali parti ha e in che campo sta il colore di ognuna;
    primo: il materiale di partenza, se non è quello in tinta unita */
function conFiniture(d, fin, { maniglie = false, zoccolo = false, primo = '' } = {}){
  d.fin = fin; d.opts = d.opts || {};
  for (const p of Object.keys(fin)) d.opts[PARTI[p].k] = voci(PARTI[p].n, PARTI[p].voci, primo);
  if (maniglie) d.opts.man = voci('Maniglie', MANIGLIE);
  if (zoccolo) d.opts.zoc = voci('Zoccolo', ZOCCOLI);
  if (fin.lav) d.opts.rub = voci('Rubinetto', RUBINETTI);
}

/* ---- materiali ---- */
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const N = 256;
/* granito e simili: il colore scelto con granelli più chiari e più scuri; ripetibile */
function granito(c){
  const cv = document.createElement('canvas'); cv.width = cv.height = N;
  const g = cv.getContext('2d'); let s = 4711; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = c; g.fillRect(0, 0, N, N);
  const [R, G, B] = hex(c);
  for (let i = 0; i < 5200; i++){
    const q = r(), d = q < .45 ? -(18 + r() * 40) : 14 + r() * (q > .93 ? 95 : 38), a = .35 + r() * .5, x = r() * N, y = r() * N, l = .5 + r() * r() * 2.2;
    g.fillStyle = 'rgba(' + [R, G, B].map(v => Math.max(0, Math.min(255, Math.round(v + d)))).join(',') + ',' + a.toFixed(2) + ')';
    for (const dx of x + l > N ? [0, -N] : [0]) for (const dy of y + l > N ? [0, -N] : [0]) g.fillRect(x + dx, y + dy, l, l);
  }
  return cv;
}
/* effetto gessato: intonaco steso a spatola, velature larghe e appena visibili con una grana fine. Bianco: il colore lo dà la tinta */
function gessato(){
  const L = 512, cv = document.createElement('canvas'); cv.width = cv.height = L;
  const g = cv.getContext('2d'); let s = 977; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  g.fillStyle = '#f0f0f0'; g.fillRect(0, 0, L, L);
  const giro = (x, y, q, fn) => { for (const dx of [-L, 0, L]) for (const dy of [-L, 0, L]) if (x + dx > -q && x + dx < L + q && y + dy > -q && y + dy < L + q) fn(x + dx, y + dy); };
  for (let i = 0; i < 70; i++){
    const x = r() * L, y = r() * L, q = 40 + r() * 90, c = r() < .5 ? '255,255,255' : '120,120,120', a = (.03 + r() * .035).toFixed(3);
    giro(x, y, q, (X, Y) => { const l = g.createRadialGradient(X, Y, 0, X, Y, q); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(X - q, Y - q, q * 2, q * 2); });
  }
  /* passate di spatola, quasi verticali */
  for (let i = 0; i < 420; i++){
    const x = r() * L, y = r() * L, l = 14 + r() * 70, k = (r() - .5) * .9;
    g.strokeStyle = r() < .55 ? `rgba(255,255,255,${(.04 + r() * .08).toFixed(3)})` : `rgba(95,95,95,${(.015 + r() * .035).toFixed(3)})`; g.lineWidth = .6 + r() * 1.6;
    giro(x, y, l, (X, Y) => { g.beginPath(); g.moveTo(X, Y); g.quadraticCurveTo(X + k * l * .3, Y + l * .5, X + k * l, Y + l); g.stroke(); });
  }
  for (let i = 0; i < 26000; i++){ g.fillStyle = r() < .5 ? 'rgba(255,255,255,.16)' : 'rgba(80,80,80,.07)'; g.fillRect(r() * L, r() * L, 1.2, 1.2 + r() * 1.6); }
  return cv;
}
/* marmo nero con le vene chiare: il marmo bianco in negativo, scurito */
function marmoNero(){
  const src = texCanvas('marmo'), cv = document.createElement('canvas'); cv.width = src.width; cv.height = src.height;
  const g = cv.getContext('2d'); g.drawImage(src, 0, 0);
  g.globalCompositeOperation = 'difference'; g.fillStyle = '#ffffff'; g.fillRect(0, 0, cv.width, cv.height);
  g.globalCompositeOperation = 'lighter'; g.drawImage(cv, 0, 0);
  g.globalCompositeOperation = 'source-over'; return cv;
}
const cache = {};
const uno = (k, fai) => cache[k] || (cache[k] = fai());
/* una trama sola e un rilievo solo per tutte le tinte */
const gesso = () => uno('gessotela', gessato);
const gessatoMat = c => uno('ges' + c, () => mat(c, { map:uno('gessomap', () => tiled(toTex(gesso()), .9, .9)), normalMap:uno('gessonrm', () => tiled(normalFromCanvas(gesso(), .9), .9, .9)), roughness:.72 }));
const cemento = () => gessatoMat('#a3a5a6');
const marmo = () => uno('marmo', () => mat('#ffffff', { map:tiled(baseTex('marmo'), 1.6, 1.6), roughness:.18 }));
const nero = () => uno('nero', () => mat('#ffffff', { map:tiled(toTex(marmoNero()), 1.6, 1.6), roughness:.16 }));
const granitoMat = c => uno('gra' + c, () => mat('#ffffff', { map:tiled(toTex(granito(c)), .4, .4), roughness:.28 }));
const ACCIAIO = '#c3c7cb';

/** ante: { c, o } da passare a fbox (c è un colore o un materiale); base è il colore da scurire per fianchi e fondi */
function finAnte(C, k){
  if (LEGNI[k]) return { c:legnoMat(k), base:LEGNI[k].c };
  if (k === 'cem') return { c:cemento(), base:'#a3a5a6' };
  if (k === 'ges') return { c:gessatoMat(C), base:C };
  if (k === 'acc') return { c:ACCIAIO, o:INOX, base:ACCIAIO };
  return { c:C, o:{ roughness:k === 'luc' ? .08 : .5 }, base:C };
}
/** piano di lavoro; solito: com'è fatto quando è in tinta unita */
function finPiano(C, k, solito){
  if (LEGNI[k]) return { c:legnoMat(k), o:{ lungo:1 } };      /* la venatura corre lungo il piano */
  if (k === 'marmo') return { c:marmo() };
  if (k === 'nero') return { c:nero() };
  if (k === 'cem') return { c:cemento() };
  if (k === 'gra') return { c:granitoMat(C) };
  if (k === 'ges') return { c:gessatoMat(C) };
  if (k === 'acc') return { c:ACCIAIO, o:INOX };
  return { c:C, o:solito };
}
/** zoccolo, con a = finAnte */
const finZoccolo = (o, a) => o.zoc === 'nero' ? { c:'#17181a' } : o.zoc === 'acc' ? { c:ACCIAIO, o:INOX } : o.zoc === 'ante' ? a : { c:'#2b241f' };
/** bordo e vasca del lavello */
function finLavello(o){
  const k = o.ml || '', l = LAVELLI[k] || LAVELLI[''], c = l.t && o.c3 || l.c;
  if (!k) return { c, o:INOX, v:'#a9aeb3', vo:{ metalness:.55, roughness:.38 }, riga:'#9ea3a8' };
  const s = f => '#' + hex(c).map(v => Math.round(v * f).toString(16).padStart(2, '0')).join('');
  const m = l.t ? { roughness:k === 'cer' ? .12 : .65, metalness:0 } : INOX;
  return { c, o:m, v:s(.86), vo:l.t ? m : { metalness:.55, roughness:.38 }, riga:s(.8) };
}
const finRubinetto = o => RUBINETTI[o.rub] || RUBINETTI[''];

/** Coordinate della trama in metri, dal lato che la faccia guarda: la venatura ha la stessa grandezza su un cassetto e su
    un'anta alta, e cambia da un'anta all'altra. lungo: corre per la larghezza del mobile invece che in altezza */
function trama(m, lungo){
  const g = m.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, q = m.position;
  for (let i = 0; i < p.count; i++){
    const x = p.getX(i) + q.x, y = p.getY(i) + q.y, z = p.getZ(i) + q.z, ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    if (ax >= ay && ax >= az) uv.setXY(i, z, y);
    else { const a = ay >= az ? z : y; if (lungo) uv.setXY(i, a, x); else uv.setXY(i, x, a); }
  }
  uv.needsUpdate = true;
}

/* ---- scelta nella scheda ---- */
/** un quadratino del materiale (canvas), con il colore scelto dove conta */
function campione(k, c){
  const cv = document.createElement('canvas'); cv.width = cv.height = 72;
  const g = cv.getContext('2d'), sopra = (stops) => { const l = g.createLinearGradient(0, 0, 72, 72); stops.forEach(([p, q]) => l.addColorStop(p, q)); g.fillStyle = l; g.fillRect(0, 0, 72, 72); };
  if (LEGNI[k]){ g.drawImage(/** @type {any} */ (legnoMat(k).map.image), 0, 0, 512, 512, 0, 0, 72, 72); g.globalCompositeOperation = 'multiply'; g.fillStyle = LEGNI[k].c; g.fillRect(0, 0, 72, 72); return cv; }
  if (k === 'marmo' || k === 'nero'){ g.drawImage(k === 'nero' ? marmoNero() : texCanvas('marmo'), 0, 0, 300, 300, 0, 0, 72, 72); return cv; }
  if (k === 'ges' || k === 'cem'){ g.drawImage(gesso(), 0, 0, 300, 300, 0, 0, 72, 72); g.globalCompositeOperation = 'multiply'; g.fillStyle = k === 'cem' ? '#a3a5a6' : c; g.fillRect(0, 0, 72, 72); return cv; }
  if (k === 'gra'){ g.drawImage(granito(c), 0, 0, 90, 90, 0, 0, 72, 72); return cv; }
  g.fillStyle = k === 'acc' ? ACCIAIO : c; g.fillRect(0, 0, 72, 72);
  if (k === 'luc' || k === 'cer') sopra([[0, 'rgba(255,255,255,.55)'], [.42, 'rgba(255,255,255,.12)'], [.43, 'rgba(255,255,255,0)'], [1, 'rgba(0,0,0,.12)']]);
  if (k === 'acc' || k === 'inox' || k === 'fuc' || k === 'ram') sopra([[0, 'rgba(255,255,255,.35)'], [.5, 'rgba(0,0,0,.14)'], [.75, 'rgba(255,255,255,.3)'], [1, 'rgba(0,0,0,.1)']]);
  return cv;
}
const defCol = (d, campo) => campo === 'col' ? d.c : campo === 'col2' ? d.c2 : undefined;
/* il valore di un'opzione, anche quando è quello di partenza e non è scritto */
const val = (f, d, k) => (f.o || {})[k] ?? d.opts[k].v[0][0];
/** il colore di una parte: quello scelto o quello di partenza */
const colParte = (f, d, p) => f[d.fin[p]] || defCol(d, d.fin[p]) || (LAVELLI[(f.o || {}).ml || ''] || LAVELLI['']).c;
/** scrive un'opzione di un arredo; il primo valore dell'elenco non si salva */
function metti(f, d, k, v){
  const o = Object.assign({}, f.o || {}); if (v === d.opts[k].v[0][0]) delete o[k]; else o[k] = v;
  f.o = Object.keys(o).length ? o : undefined;
}
/** dà ad «a» la finitura di una parte di «da»: materiale, colore e, con le ante, maniglie e zoccolo (con il lavello, il rubinetto) */
function copiaFinitura(da, dd, a, d, p){
  if (!dd.fin || !d.fin || !dd.fin[p] || !d.fin[p]) return;
  [PARTI[p].k, ...(CON[p] || [])].forEach(k => { if (dd.opts[k] && d.opts[k]) metti(a, d, k, val(da, dd, k)); });
  const c = da[dd.fin[p]] || defCol(dd, dd.fin[p]); a[d.fin[p]] = c === defCol(d, d.fin[p]) ? undefined : c;
}
/** com'è fatta, a parole: per la lista della spesa e il foglio per il negozio ('' se non è un mobile di cucina) */
function descriviFiniture(f, d){
  if (!d || !d.fin) return '';
  return Object.keys(d.fin).filter(p => p !== 'lav' || val(f, d, 'lav') !== '0').map(p => {
    const k = val(f, d, PARTI[p].k), v = PARTI[p].voci[k] || PARTI[p].voci[''], piatto = !k && p !== 'lav';
    return PARTI[p].n.toLowerCase() + ' ' + (piatto ? '' : v.n.toLowerCase() + (v.t ? ' ' : '')) + (v.t ? nomeColore(colParte(f, d, p)) : '');
  }).join(', ');
}

export { CON, MANIGLIE, PARTI, campione, colParte, conFiniture, copiaFinitura, descriviFiniture, finAnte, finLavello, finPiano, finRubinetto, finZoccolo, metti, trama };
