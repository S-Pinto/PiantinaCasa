// Quello che si vede camminando: la luce non deve saltare passando da una stanza all'altra, e niente deve sfarfallare.
//  luce         attraverso ogni porta un passo di 4 cm e poi resto fermo 2 secondi: fra un fotogramma e il successivo la
//               luminosità media può cambiare solo di poco (il passaggio si scioglie in poco più di un secondo)
//  sfarfallio   da dentro ogni stanza, nelle quattro direzioni, mi sposto di mezzo millimetro per volta: conto i pixel che si
//               accendono e si spengono (chiaro, scuro, chiaro). Una riga larga una frazione di pixel si riconosce così.
//  riflessi     stando fermi i riflessi di tutte le stanze si preparano da soli, così attraversando le porte non si prepara più
//               niente: è il lavoro che bloccava la passeggiata a ogni cambio di stanza
// I fotogrammi li fa partire questo controllo, uno alla volta, con un orologio finto: il risultato non dipende dalla velocità della macchina.
import fs from 'node:fs';
import path from 'node:path';
import { OUT, avvia, apri, pronta, esito } from './comune.mjs';

function orologioFinto(){
  const vero = window.requestAnimationFrame.bind(window), ora = performance.now.bind(performance);
  let coda = [], amano = false, t = 0;
  window.requestAnimationFrame = f => amano ? coda.push(f) : vero(f);
  performance.now = () => amano ? t : ora();
  /* l'ultimo fotogramma chiesto al browser arriva ancora da lui: finché non è passato (su una macchina lenta ci vuole) il ciclo
     dell'app non è in mano nostra e i fotogrammi finti andrebbero a vuoto */
  window.__fermaTempo = async () => { t = ora(); amano = true; while (!coda.length) await new Promise(f => setTimeout(f, 20)); };
  window.__fotogramma = (ms = 16) => { t += ms; const c = coda; coda = []; c.forEach(f => f(t)); };
}
/* attrezzi comuni, dentro la pagina */
async function prepara(){
  const { camera, renderer } = await import('./src/scene.js'), core = await import('./src/core.js'), { applyLook } = await import('./src/views.js');
  const gl = renderer.getContext(), st = core.st;
  window.__vista = {
    core,
    vai(x, z, yaw, pitch){ camera.position.x = x; camera.position.z = z; st.yaw = yaw; st.pitch = pitch; applyLook(); },
    /* un fotogramma e la luminosità di ogni pixel */
    foto(n = 1, ms = 16){ for (let i = 0; i < n; i++){ st.redraw = Math.max(st.redraw, 2); window.__fotogramma(ms); }
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, p = new Uint8Array(w * h * 4), L = new Float32Array(w * h);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      for (let i = 0; i < L.length; i++) L[i] = p[i * 4] * .3 + p[i * 4 + 1] * .59 + p[i * 4 + 2] * .11;
      return { w, h, p, L }; }
  };
  await window.__fermaTempo();
}
/* fermo finché le stanze sono pronte: serve anche a non doverle aspettare una per una nei controlli dopo */
async function preparaStanze(){
  const { statoRiflessi } = await import('./src/riflessi.js'), { st } = window.__vista.core;
  window.__vista.stato = statoRiflessi;
  let n = 0, quiete = 0, prima = -1;
  while (n < 900 && quiete < 30){ window.__fotogramma(33); n++; const s = statoRiflessi(); quiete = s.inCorso || s.pronte !== prima || st.redraw ? 0 : quiete + 1; prima = s.pronte; }
  return { pronte:statoRiflessi().pronte, stanze:st.plan.floors.filter(f => !/ascensore|scale|balcon|terrazz/i.test(f.name)).length, fotogrammi:n };
}
function porte(){
  const { st } = window.__vista.core, out = [];
  st.plan.walls.forEach(w => (w.ops || []).forEach((o, i) => { if (o.t === 'door' || o.t === 'pf') out.push([w.id, i]); }));
  return out;
}
/* i due versi di una porta; della portafinestra uso il centro di un'anta, non il montante */
function attraversa([id, i]){
  const { core:{ st, X, Z, S, CX, CY, pointInPoly }, vai, foto } = window.__vista;
  const w = st.plan.walls.find(w => w.id === id), o = w.ops[i], h = Math.abs(w.y2 - w.y1) < 1e-6, lato = o.t === 'pf' ? o.w / 4 : 0;
  const cx = X(h ? o.p + lato : w.x1), cz = Z(h ? w.y1 : o.p + lato);
  const nome = (x, z) => (st.plan.floors.find(f => pointInPoly(x / S + CX, z / S + CY, f.pts)) || {}).name || 'fuori';
  const media = f => f.L.reduce((a, b) => a + b, 0) / f.L.length;
  let peggio = 0, preparati = 0;
  for (const v of [1, -1]){
    const yaw = h ? (v > 0 ? Math.PI : 0) : (v > 0 ? -Math.PI / 2 : Math.PI / 2), a = t => h ? [cx, cz + t * v] : [cx + t * v, cz];
    vai(...a(-.02), yaw, 0); foto(v > 0 ? 48 : 4, 33);      /* tornando indietro la stanza è già quella di adesso */
    let prima = media(foto(1, 33));
    vai(...a(.02), yaw, 0);
    for (let k = 0; k < 50; k++){ preparati += window.__vista.stato().inCorso; const m = media(foto(1, 33)); peggio = Math.max(peggio, Math.abs(m - prima)); prima = m; }
  }
  const [x0, z0] = h ? [cx, cz - .5] : [cx - .5, cz], [x1, z1] = h ? [cx, cz + .5] : [cx + .5, cz];
  return { nome:nome(x0, z0) + ' ↔ ' + nome(x1, z1), salto:+peggio.toFixed(1), preparati };
}
function stanze(){
  const { st, S, X, Z, polyArea, pointInPoly } = window.__vista.core;
  return st.plan.floors.filter(f => f.name && !/ascensore|scale/i.test(f.name) && polyArea(f.pts) * S * S > 2.5).map(f => {
    const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let c = null, d = Infinity;
    for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++){ const x = x0 + (x1 - x0) * i / 20, y = y0 + (y1 - y0) * j / 20, q = Math.hypot(x - (x0 + x1) / 2, y - (y0 + y1) / 2);
      if (q < d && pointInPoly(x, y, f.pts)){ d = q; c = [x, y]; } }
    /* mai quasi sul filo della faccia di una parete: vista così di taglio è larga un pixel o meno, e solo da quel punto. Se succede mi scosto di 5 cm */
    const scosta = (v, a, b) => { for (const w of st.plan.walls) if (w[a + 1] === w[a + 2]) for (const l of [-1, 1]){
      const d = (v - (w[a + 1] + l * (w.k === 'e' ? 4 : 2))) * S; if (Math.abs(d) < .06 && (c[b] < Math.min(w[(b ? 'y' : 'x') + 1], w[(b ? 'y' : 'x') + 2]) || c[b] > Math.max(w[(b ? 'y' : 'x') + 1], w[(b ? 'y' : 'x') + 2]))) return d < 0 ? -.05 : .05; } return 0; };
    return { nome:f.name, x:X(c[0]) + scosta(c[0], 'x', 1), z:Z(c[1]) + scosta(c[1], 'y', 0) };
  });
}
function sfarfallio({ x, z, salto }){
  const { vai, foto } = window.__vista;
  let peggio = { n:-1 };
  for (let k = 0; k < 4; k++){
    const yaw = k * Math.PI / 2; vai(x, z, yaw, -.1); foto(k ? 3 : 40, k ? 16 : 40);
    const F = []; for (let i = 0; i < 6; i++){ vai(x + i * .0006, z + i * .0006, yaw + i * .0002, -.1); F.push(foto()); }
    const { w, h, p } = F[2], segna = new Uint8Array(w * h); let n = 0;
    for (let i = 0; i < w * h; i++) for (let j = 1; j < 5; j++){ const a = F[j - 1].L[i] - F[j].L[i], b = F[j + 1].L[i] - F[j].L[i];
      if (a * b > 0 && Math.min(Math.abs(a), Math.abs(b)) > salto){ segna[i] = 1; n++; break; } }
    if (n <= peggio.n) continue;
    /* foto: a sinistra la vista, a destra in rosso i pixel che sfarfallano */
    const cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h; const cx = cv.getContext('2d'), im = cx.createImageData(w * 2, h);
    for (let y = 0; y < h; y++) for (let q = 0; q < w; q++){ const i = y * w + q, o = ((h - 1 - y) * w * 2 + q) * 4, r = o + w * 4;
      for (let c = 0; c < 3; c++){ im.data[o + c] = p[i * 4 + c]; im.data[r + c] = segna[i] ? (c ? 0 : 255) : F[2].L[i] * .4; } im.data[o + 3] = im.data[r + 3] = 255; }
    cx.putImageData(im, 0, 0);
    peggio = { n, verso:['nord', 'ovest', 'sud', 'est'][k], perMille:+(n / (w * h) * 1000).toFixed(2), foto:cv.toDataURL('image/jpeg', .85) };
  }
  return peggio;
}

export async function controlloVista(_, soglie, parte){      /* parte: 'luce' o 'sfarfallio'; senza, tutte e due */
  const r = esito('Vista in passeggiata'), s = soglie.vista;
  /* tre browser insieme (un browser disegna una pagina per volta): luce e sfarfallio non dipendono l'una dall'altro */
  const pagina = async (schermo, fai) => {
    const suo = await avvia(), errori = [], { page } = await apri(suo, { ...schermo, hasTouch:true, isMobile:true }, { qualita:'media', errori });
    try {
      await page.addInitScript(orologioFinto);
      await page.goto(suo.base, { waitUntil:'load' }); await pronta(page);
      /* l'orologio finto parte prima di entrare in passeggiata: su una macchina lenta l'app avrebbe abbassato la risoluzione e
         spento il pavimento lucido, e il risultato sarebbe cambiato da una macchina all'altra */
      await page.evaluate(prepara); await page.evaluate(() => { document.querySelector('[data-mode=walk]').click(); for (let i = 0; i < 90; i++) window.__fotogramma(16); }); await fai(page, await page.evaluate(preparaStanze));
    } catch(e){ r.problemi.push('controllo interrotto: ' + e.message.split('\n')[0]); }
    errori.forEach(e => r.problemi.push(e));
    await suo.chiudi();
  };
  const salti = []; let pronte = /** @type {any} */ (null);
  const luce = parte => pagina({ viewport:{ width:120, height:200 }, deviceScaleFactor:1 }, async (page, pr) => {
    pronte = pr;
    for (const p of (await page.evaluate(porte)).filter((p, i) => i % 2 === parte)) salti.push(await page.evaluate(attraversa, p));
  });
  await Promise.all([
    parte !== 'sfarfallio' && Promise.all([luce(0), luce(1)]).then(() => {
      if (!salti.length) return;
      salti.sort((a, b) => b.salto - a.salto); r.dettagli.luce = salti;
      r.misure.push({ nome:'salto di luce attraversando una porta, caso peggiore', valore:salti[0].salto + ' (' + salti[0].nome + ')', soglia:s.saltoLuce, ok:salti[0].salto <= s.saltoLuce });
      const incamm = salti.filter(x => x.preparati);
      r.dettagli.riflessi = pronte;
      r.misure.push({ nome:'stanze con i riflessi pronti dopo una sosta', valore:pronte.pronte + ' su ' + pronte.stanze, soglia:'tutte', ok:pronte.pronte >= pronte.stanze });
      if (pronte.pronte < pronte.stanze) r.problemi.push(`stando fermi si preparano i riflessi di ${pronte.pronte} stanze su ${pronte.stanze}: le altre pesano mentre si cammina`);
      if (incamm.length) r.problemi.push('riflessi preparati camminando, con la casa già pronta: ' + incamm.map(x => x.nome).join(', '));
      salti.filter(x => x.salto > s.saltoLuce).forEach(x => r.problemi.push(`${x.nome}: la luce salta di ${x.salto} su 255 da un fotogramma all'altro (massimo ${s.saltoLuce})`));
    }),
    parte !== 'luce' && pagina({ viewport:{ width:390, height:640 }, deviceScaleFactor:1 }, async page => {
      const tutte = [];
      for (const q of await page.evaluate(stanze)){
        const x = await page.evaluate(sfarfallio, { ...q, salto:s.saltoPixel }); tutte.push({ nome:q.nome, ...x });
        if (x.perMille <= s.pixelPerMille) continue;
        const f = 'sfarfallio-' + tutte.length + '-' + q.nome.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.jpg';
        fs.writeFileSync(path.join(OUT, f), Buffer.from(x.foto.split(',')[1], 'base64')); r.foto.push(f);
        r.problemi.push(`${q.nome}, guardando a ${x.verso}: sfarfallano ${x.n} pixel, il ${x.perMille} per mille (massimo ${s.pixelPerMille}); la foto dice dove`);
      }
      tutte.sort((a, b) => b.n - a.n); r.dettagli.sfarfallio = tutte.map(({ foto, ...x }) => x);
      r.misure.push({ nome:'pixel che sfarfallano, caso peggiore', valore:tutte[0].perMille + ' per mille (' + tutte[0].nome + ')', soglia:s.pixelPerMille, ok:tutte[0].perMille <= s.pixelPerMille });
    })
  ]);
  return r;
}
