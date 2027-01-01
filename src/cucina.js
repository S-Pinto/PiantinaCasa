import * as THREE from 'three';
import { LEGNI, legnoMat, mat, tiled } from './materials.js';
import { baseTex, normalFromCanvas, texCanvas, toTex } from './textures.js';
import { nomeColore } from './colori.js';

/* Finiture della cucina: di che cosa sono fatti ante, piano e lavello, e il colore di maniglie e rubinetto.
   Si salvano fra le opzioni del modello (f.o: ma, mp, ml, man, zoc, rub, mon; sti = disegno delle ante, mf = forma delle maniglie), il colore in col, col2 e col3. La prima voce di ogni
   elenco è quella di sempre e non si scrive. t: il materiale si sceglie anche di colore. */

const INOX = { metalness:.6, roughness:.32 };
const legni = ks => Object.fromEntries(ks.map(k => [k, { n:LEGNI[k].n }]));
const ANTE = { '':{ n:'Opaco', t:1 }, luc:{ n:'Lucido', t:1 }, ges:{ n:'Gessato', t:1 }, ...legni(['rovere', 'frassino', 'ciliegio', 'noce', 'wenge', 'fume']), cem:{ n:'Cemento' }, acc:{ n:'Acciaio' } };
const PIANI = { '':{ n:'Tinta unita', t:1 }, gres:{ n:'Gres', t:1 }, gra:{ n:'Granito', t:1 }, ges:{ n:'Gessato', t:1 }, marmo:{ n:'Marmo bianco' }, nero:{ n:'Marmo nero' }, cem:{ n:'Cemento' }, trav:{ n:'Travertino' }, terz:{ n:'Terrazzo' }, acc:{ n:'Acciaio' }, ...legni(['rovere', 'noce', 'wenge', 'fume']) };
/* c: colore del bordo (e quello di partenza, dove si sceglie) */
const LAVELLI = { '':{ n:'Acciaio', c:'#c9ccd0' }, fuc:{ n:'Acciaio scuro', c:'#5a5d62' }, ram:{ n:'Rame', c:'#c07a52' }, gra:{ n:'Fragranite', t:1, c:'#2e3033' }, cer:{ n:'Ceramica', t:1, c:'#f6f5f1' } };
const MANIGLIE = { '':{ n:'Acciaio' }, nera:{ n:'Nera', c:'#1b1c1e', o:{ roughness:.45 } }, ottone:{ n:'Ottone', c:'#b8935a', o:INOX }, bianca:{ n:'Bianca', c:'#f4f4f2', o:{ roughness:.4 } },
  /* la gola: una scanalatura sopra ogni anta e ogni cassetto, al posto delle maniglie */
  gola:{ n:'Gola nera', c:'#17181a', o:{ roughness:.45 }, gola:1 }, golac:{ n:'Gola acciaio', c:'#c3c7cb', o:INOX, gola:1 }, no:{ n:'Senza' } };
const ZOCCOLI = { '':{ n:'Marrone' }, nero:{ n:'Nero' }, acc:{ n:'Acciaio' }, ante:{ n:'Come le ante' } };
/* disegno delle ante e dei frontali: la prima è l'anta liscia di sempre */
const STILI_ANTA = { '':{ n:'Liscia' }, tel:{ n:'A telaio' }, bug:{ n:'Classica bugnata' }, dog:{ n:'A doghe' }, can:{ n:'Cannettata' } };
const FORME = { '':{ n:'Barra' }, lun:{ n:'Barra lunga' }, pom:{ n:'Pomello' }, con:{ n:'A conchiglia' } };
const RUBINETTI = { '':{ n:'Acciaio', c:'#c9ccd0', o:INOX }, nero:{ n:'Nero', c:'#1b1c1e', o:{ roughness:.45 } }, ottone:{ n:'Ottone', c:'#b8935a', o:INOX }, rame:{ n:'Rame', c:'#c07a52', o:INOX } };

/* come si monta il lavello: appoggiato sul piano, o incassato a filo */
const MONTAGGI = { '':{ n:'Con il bordo' }, filo:{ n:'A filo del piano' } };

/* le parti di un mobile: opzione del materiale, elenco, nome */
const PARTI = { ante:{ k:'ma', voci:ANTE, n:'Ante' }, piano:{ k:'mp', voci:PIANI, n:'Piano' }, lav:{ k:'ml', voci:LAVELLI, n:'Lavello' }, str:{ k:'ma', voci:ANTE, n:'Struttura' } };
/* scelte che vanno con una parte, e si copiano con lei */
const CON = { ante:['sti', 'man', 'mf', 'zoc'], lav:['mon', 'rub'] };
const voci = (n, e, primo = '') => ({ n, fin:1, v:Object.keys(e).sort((a, b) => (b === primo ? 1 : 0) - (a === primo ? 1 : 0)).map(k => [k, e[k].n]) });
/** aggiunge le finiture a un arredo del catalogo. fin: quali parti ha e in che campo sta il colore di ognuna;
    primo: il materiale di partenza, se non è quello in tinta unita */
function conFiniture(d, fin, { maniglie = false, zoccolo = false, stile = maniglie, primo = '' } = {}){
  d.fin = fin; d.opts = d.opts || {};
  for (const p of Object.keys(fin)) d.opts[PARTI[p].k] = voci(PARTI[p].n, PARTI[p].voci, primo);
  if (stile) d.opts.sti = voci('Disegno delle ante', STILI_ANTA);
  if (maniglie){ d.opts.man = voci('Maniglie', MANIGLIE); d.opts.mf = voci('Forma delle maniglie', FORME); }
  if (zoccolo) d.opts.zoc = voci('Zoccolo', ZOCCOLI);
  if (fin.lav){ d.opts.mon = voci('Montaggio del lavello', MONTAGGI); d.opts.rub = voci('Rubinetto', RUBINETTI); }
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
/* gres in lastra: quasi unito, con nuvole larghe e qualche vena sottile appena più scura. Chiaro: il colore lo dà la tinta */
function gres(){
  const L = 512, cv = document.createElement('canvas'), r = caso(3571); cv.width = cv.height = L; const g = cv.getContext('2d');
  g.fillStyle = '#fafafa'; g.fillRect(0, 0, L, L);
  for (let i = 0; i < 44; i++){ const x = r() * L, y = r() * L, q = 50 + r() * 110, c = r() < .5 ? '255,255,255' : '150,148,144', a = (.03 + r() * .05).toFixed(3);
    intorno(L, x, y, q, (X, Y) => { const l = g.createRadialGradient(X, Y, 0, X, Y, q); l.addColorStop(0, `rgba(${c},${a})`); l.addColorStop(1, `rgba(${c},0)`); g.fillStyle = l; g.fillRect(X - q, Y - q, q * 2, q * 2); }); }
  for (let i = 0; i < 9; i++){ let x = r() * L, y = r() * L, a = -.5 + r() * .5; const P = [[0, 0]]; for (let k = 0, u = 0, v = 0; k < 9; k++){ a += (r() - .5) * .7; u += Math.cos(a) * 24; v += Math.sin(a) * 24; P.push([u, v]); }
    g.strokeStyle = `rgba(140,136,130,${(.1 + r() * .13).toFixed(2)})`; g.lineWidth = .8 + r() * 1.6; intorno(L, x, y, 230, (X, Y) => { g.beginPath(); P.forEach(p => g.lineTo(X + p[0], Y + p[1])); g.stroke(); }); }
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
/* numeri a caso ripetibili, e un disegno che continua da un bordo all'altro */
const caso = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const intorno = (L, x, y, q, fn) => { for (const dx of [-L, 0, L]) for (const dy of [-L, 0, L]) if (x + dx > -q && x + dx < L + q && y + dy > -q && y + dy < L + q) fn(x + dx, y + dy); };
/* travertino: fasce orizzontali color sabbia e forellini allungati */
function travertino(){
  const L = 512, cv = document.createElement('canvas'), r = caso(613); cv.width = cv.height = L; const g = cv.getContext('2d');
  g.fillStyle = '#ddd0bb'; g.fillRect(0, 0, L, L);
  for (let i = 0; i < 90; i++){ const y = r() * L, h = 3 + r() * 26, c = r() < .5 ? '244,235,220' : '186,163,132', a = (.05 + r() * .13).toFixed(3), on = 1 + Math.floor(r() * 3), am = 2 + r() * 5, f = r() * 6;
    g.fillStyle = `rgba(${c},${a})`; for (const dy of [-L, 0, L]){ g.beginPath(); for (let x = 0; x <= L; x += 16) g.lineTo(x, y + dy + Math.sin(x / L * Math.PI * 2 * on + f) * am); for (let x = L; x >= 0; x -= 16) g.lineTo(x, y + dy + h + Math.sin(x / L * Math.PI * 2 * on + f + .5) * am); g.fill(); } }
  for (let i = 0; i < 520; i++){ const x = r() * L, y = r() * L, w = 1 + r() * r() * 11, h = .6 + r() * 1.6; g.fillStyle = `rgba(120,98,72,${(.12 + r() * .34).toFixed(2)})`; intorno(L, x, y, 14, (X, Y) => { g.beginPath(); g.ellipse(X, Y, w, h, 0, 0, 7); g.fill(); }); }
  return cv;
}
/* terrazzo: scaglie di marmo di tanti colori in un fondo chiaro */
function terrazzo(){
  const L = 512, cv = document.createElement('canvas'), r = caso(2203), C = ['#b98a6a', '#8d9a8c', '#d9c7a8', '#6f7274', '#c9b7a6', '#a5604a', '#f8f5ee']; cv.width = cv.height = L; const g = cv.getContext('2d');
  g.fillStyle = '#ece7de'; g.fillRect(0, 0, L, L);
  for (let i = 0; i < 520; i++){ const x = r() * L, y = r() * L, q = 2.5 + r() * r() * 17, n = 4 + Math.floor(r() * 3), a0 = r() * 6, P = Array.from({ length:n }, (_, k) => { const a = a0 + k / n * 6.283, d = q * (.6 + r() * .5); return [Math.cos(a) * d, Math.sin(a) * d * .8]; });
    g.fillStyle = C[Math.floor(r() * C.length)]; intorno(L, x, y, 20, (X, Y) => { g.beginPath(); P.forEach(p => g.lineTo(X + p[0], Y + p[1])); g.fill(); }); }
  return cv;
}
/* piastrelle smaltate 7,5 × 15 posate a mattoncino, ognuna di un tono appena diverso: 60 × 60 cm. Chiare: il colore lo dà la tinta */
function piastrelle(){
  const L = 512, cv = document.createElement('canvas'), r = caso(88), w = L / 4, h = L / 8; cv.width = cv.height = L; const g = cv.getContext('2d');
  g.fillStyle = '#c9c6bf'; g.fillRect(0, 0, L, L);
  for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++){ const x = i * w + (j % 2 ? w / 2 : 0), y = j * h, v = Math.round(232 + r() * 23), k = r();
    for (const X of x + w > L ? [x, x - L] : [x]){ g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(X + 2, y + 2, w - 4, h - 4);
      const l = g.createLinearGradient(X, y, X + w, y + h); l.addColorStop(0, `rgba(255,255,255,${(.5 * k).toFixed(2)})`); l.addColorStop(1, `rgba(90,90,90,${(.14 * (1 - k)).toFixed(2)})`); g.fillStyle = l; g.fillRect(X + 2, y + 2, w - 4, h - 4); } }
  return cv;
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
const gresMat = c => uno('gres' + c, () => mat(c, { map:uno('gresmap', () => tiled(toTex(gres()), 1.3, 1.3)), roughness:.35 }));
const pietra = (k, fai, q, rug) => uno(k, () => mat('#ffffff', { map:tiled(toTex(fai()), q, q), roughness:rug }));
const piastrella = c => uno('pia' + c, () => mat(c, { map:uno('piamap', () => tiled(toTex(piastrelle()), .6, .6)), roughness:.2 }));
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
  if (k === 'trav') return { c:pietra('trav', travertino, .9, .5) };
  if (k === 'terz') return { c:pietra('terz', terrazzo, .6, .3) };
  if (k === 'gres') return { c:gresMat(C) };
  if (k === 'gra') return { c:granitoMat(C) };
  if (k === 'ges') return { c:gessatoMat(C) };
  if (k === 'acc') return { c:ACCIAIO, o:INOX };
  return { c:C, o:solito };
}
/* fra il piano e i pensili: come il piano, un altro materiale da piano, o piastrelle */
const SCHIENALI = { '0':'Senza', piano:'Come il piano', piast:'Piastrelle bianche', piasv:'Piastrelle verde salvia', piasb:'Piastrelle azzurre', rovere:'Rovere', noce:'Noce', fume:'Rovere fumé', marmo:'Marmo bianco', nero:'Marmo nero', trav:'Travertino', terz:'Terrazzo', acc:'Acciaio' };
const PIASTRELLE = { piast:'#fbf9f4', piasv:'#a9b8a0', piasb:'#8fb0bf' };
const finSchienale = (C2, k, piano) => k === 'piano' ? piano : PIASTRELLE[k] ? { c:piastrella(PIASTRELLE[k]) } : finPiano(C2, k);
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
  if (k === 'gres'){ g.drawImage(gres(), 0, 0, 300, 300, 0, 0, 72, 72); g.globalCompositeOperation = 'multiply'; g.fillStyle = c; g.fillRect(0, 0, 72, 72); return cv; }
  if (k === 'trav' || k === 'terz'){ g.drawImage(k === 'trav' ? travertino() : terrazzo(), 0, 0, 260, 260, 0, 0, 72, 72); return cv; }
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
    const sti = p === 'ante' && d.opts.sti && val(f, d, 'sti');
    return PARTI[p].n.toLowerCase() + ' ' + (sti ? STILI_ANTA[sti].n.toLowerCase().replace('classica bugnata', 'bugnate').replace('cannettata', 'cannettate') + ' ' : '') + (piatto ? '' : v.n.toLowerCase() + (v.t ? ' ' : '')) + (v.t ? nomeColore(colParte(f, d, p)) : '') + (p === 'lav' && d.opts.mon && val(f, d, 'mon') === 'filo' ? ' a filo del piano' : '');
  }).join(', ');
}

/* ---- stili pronti: una cucina intera con un tocco ----
   a: ante di basi e colonne; b: ante dei pensili, se diverse; p: piano; l: lavello; g: mobili a giorno; sch: schienale; cap: cappa.
   Il primo colore di ogni coppia è il materiale. Restano com'erano misure, posti, elettrodomestici e prezzi. */
const STILI_CUCINA = {
  moderna:{ n:'Moderna gessata', a:['ges', '#d8d2c6'], p:['', '#f4f3f0'], l:['cer', '#ffffff'], g:'ciliegio', sch:'noce', o:{ man:'gola', zoc:'nero' }, rub:'nero', cap:['', '#c3c7cb'] },
  nordica:{ n:'Nordica', a:['', '#f1efea'], p:['rovere'], l:['cer', '#ffffff'], g:'rovere', sch:'piast', o:{ man:'nera', mf:'pom', zoc:'ante' }, rub:'nero', cap:['cam', '#f1efea'] },
  inglese:{ n:'Inglese', a:['', '#5f6f62'], b:['', '#ece6d8'], p:['marmo'], l:['cer', '#f6f5f1'], vista:1, g:'rovere', sch:'piast', o:{ sti:'tel', man:'ottone', mf:'con', zoc:'ante' }, rub:'ottone', cap:['mur', '#efece5'] },
  classica:{ n:'Classica', a:['', '#e9e2d3'], p:['trav'], l:['cer', '#f6f5f1'], vista:1, g:'noce', sch:'trav', o:{ sti:'bug', man:'ottone', mf:'pom', zoc:'ante' }, rub:'ottone', cap:['mur', '#efe8da'] },
  mediterranea:{ n:'Mediterranea', a:['', '#7f9fae'], b:['', '#f4f1ea'], p:['terz'], l:['cer', '#ffffff'], g:'rovere', sch:'piasb', o:{ sti:'dog', man:'ottone', mf:'pom', zoc:'ante' }, rub:'ottone', cap:['mur', '#f6f3ec'] },
  japandi:{ n:'Giapponese', a:['rovere', '#cfa56f'], b:['', '#e6dfd2'], p:['trav'], l:['gra', '#cfc4b2'], g:'rovere', sch:'trav', o:{ sti:'can', man:'no', zoc:'nero' }, bo:{ man:'no' }, rub:'nero', cap:['inc', '#e6dfd2'] },
  industriale:{ n:'Industriale', a:['', '#34373b'], p:['acc'], l:[''], g:'noce', sch:'piast', o:{ sti:'tel', man:'nera', mf:'lun', zoc:'nero' }, rub:'nero', cap:['cam', '#26282b'] },
  scura:{ n:'Scura con marmo nero', a:['fume', '#6b5140'], b:['', '#232427'], p:['nero'], l:['gra', '#1d1d1f'], g:'fume', sch:'nero', o:{ man:'gola', zoc:'nero' }, rub:'ottone', cap:['ver', '#141416'] },
  lucida:{ n:'Bianca lucida', a:['luc', '#ffffff'], p:['gra', '#6d7176'], l:[''], g:'frassino', sch:'piano', o:{ man:'golac', zoc:'acc' }, cap:['ver', '#141416'] }
};
const ALTI = new Set(['pensile', 'pensilevetro', 'soprafrigo']);
/** mette lo stile a un mobile di cucina (d = la sua voce del catalogo); gli altri arredi non li tocca */
function mettiStile(f, d, k){
  const s = STILI_CUCINA[k]; if (!s) return false;
  const opz = (c, v) => { if (d.opts && d.opts[c]) metti(f, d, c, d.opts[c].v.some(q => q[0] === v) ? v : d.opts[c].v[0][0]); }, tinta = (campo, c) => { if (campo) f[campo] = c && c !== defCol(d, campo) ? c : undefined; };
  if (d.cappa){ opz('tipo', s.cap[0]); tinta('col', s.cap[1]); return true; }
  if (!d.fin) return false;
  const alto = ALTI.has(f.type) && s.b, a = alto || s.a, o = alto && s.bo ? s.bo : s.o;
  if (d.fin.ante){ opz('ma', a[0]); tinta(d.fin.ante, a[1]); ['sti', 'man', 'mf', 'zoc'].forEach(c => opz(c, o[c] || '')); }
  if (d.fin.str) opz('ma', s.g);
  if (d.fin.piano){ opz('mp', s.p[0]); if (s.p[1]) tinta(d.fin.piano, s.p[1]); }
  if (d.fin.lav){ opz('ml', s.l[0]); tinta(d.fin.lav, s.l[1]); opz('rub', s.rub || ''); }
  if (d.opts.sch) opz('sch', s.sch);
  /* la vasca a vista va con gli stili classici; tornando a un altro stile torna quella incassata */
  if (d.opts.lav && d.opts.lav.v.some(q => q[0] === 'v')){ const l = val(f, d, 'lav'); if (s.vista && l !== '0') opz('lav', 'v'); else if (!s.vista && l === 'v') opz('lav', '1'); }
  return true;
}
/** lo stile che hanno adesso tutti i mobili dati, o '' */
function stileDi(lista, FURN){
  const segno = f => JSON.stringify([f.col, f.col2, f.col3, Object.entries(f.o || {}).sort()]);
  return Object.keys(STILI_CUCINA).find(k => lista.length && lista.every(f => { const g = { ...f, o:{ ...f.o } }; mettiStile(g, FURN[f.type], k); return segno(g) === segno(f); })) || '';
}

export { FORME, SCHIENALI, STILI_ANTA, STILI_CUCINA, finSchienale, mettiStile, stileDi, CON, MANIGLIE, PARTI, campione, colParte, conFiniture, copiaFinitura, descriviFiniture, finAnte, finLavello, finPiano, finRubinetto, finZoccolo, metti, trama };
