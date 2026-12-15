// Dati della piantina (data/plan.json): che il modello sia coerente prima di pubblicarlo.
// Codici unici, muri con lunghezza, porte e finestre dentro il loro muro e non una sopra l'altra,
// stanze con una forma vera e un nome, arredi di un tipo che esiste nel catalogo, con misure sensate
// e dentro la casa, versioni di arredo complete. Gira dentro la pagina per usare il catalogo vero.
import { SCHERMI, apri, pronta, esito } from './comune.mjs';

async function esaminaPiano(){
  const { st, polyArea, pointInPoly, S } = await import('./src/core.js');
  const { FURN } = await import('./src/furniture.js');
  const raw = await fetch('./data/plan.json', { cache:'no-store' }).then(r => r.json());
  const p = st.plan, prob = [], avv = [];
  const fin = v => typeof v === 'number' && isFinite(v);

  /* codici unici in tutto il modello */
  const ids = new Map();
  const conta = (arr, dove) => (arr || []).forEach(o => { if (!o.id) prob.push(`${dove}: elemento senza codice`); else { if (ids.has(o.id)) prob.push(`codice ripetuto «${o.id}» in ${dove} e ${ids.get(o.id)}`); ids.set(o.id, dove); } });
  for (const k of ['walls', 'columns', 'floors', 'rails', 'labels', 'furniture', 'sys', 'runs']) conta(raw[k], k);

  /* muri e aperture */
  (raw.walls || []).forEach(w => {
    if (![w.x1, w.y1, w.x2, w.y2].every(fin)) return prob.push(`muro ${w.id}: coordinate non valide`);
    const L = Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
    if (L < 1) prob.push(`muro ${w.id}: lungo ${(L * S * 100).toFixed(0)} cm`);
    /* i muri sono dritti in orizzontale o in verticale; p è la coordinata del centro dell'apertura lungo il muro */
    const h = Math.abs(w.y2 - w.y1) < Math.abs(w.x2 - w.x1), lo = h ? Math.min(w.x1, w.x2) : Math.min(w.y1, w.y2), hi = lo + (h ? Math.abs(w.x2 - w.x1) : Math.abs(w.y2 - w.y1));
    const ops = (w.ops || []).map(o => [o.p - o.w / 2, o.p + o.w / 2, o]).sort((a, b) => a[0] - b[0]);
    ops.forEach(([a, b, o], i) => {
      if (!fin(o.p) || !fin(o.w) || o.w <= 0) prob.push(`muro ${w.id}: apertura con misure non valide`);
      else if (a < lo - 0.5 || b > hi + 0.5) prob.push(`muro ${w.id}: ${o.t === 'door' ? 'porta' : 'finestra'} che esce dal muro (${((a - lo) * S).toFixed(2)}–${((b - lo) * S).toFixed(2)} m su ${(L * S).toFixed(2)} m)`);
      if (i && a < ops[i - 1][1] - 0.5) prob.push(`muro ${w.id}: due aperture una sopra l'altra`);
    });
  });

  /* stanze */
  (raw.floors || []).forEach(f => {
    if (!f.pts || f.pts.length < 3) return prob.push(`stanza ${f.name || f.id}: meno di tre punti`);
    if (polyArea(f.pts) * S * S < 0.05) prob.push(`stanza ${f.name || f.id}: superficie quasi nulla`);
    if (!f.name || !String(f.name).trim()) avv.push(`stanza ${f.id}: senza nome`);
  });

  /* arredi della versione attiva e delle altre versioni */
  const fuori = (x, y) => !(raw.floors || []).some(f => f.pts && pointInPoly(x, y, f.pts));
  const controllaArredi = (lista, dove) => (lista || []).forEach(f => {
    const n = `${dove}: arredo ${f.type} (${f.id})`;
    if (!FURN[f.type]) prob.push(`${n}: tipo che non esiste nel catalogo`);
    if (![f.x, f.y].every(fin)) return prob.push(`${n}: posizione non valida`);
    for (const k of ['w', 'd', 'h']) if (f[k] !== undefined && (!fin(f[k]) || f[k] <= 0 || f[k] > 12)) prob.push(`${n}: misura ${k} = ${f[k]}`);
    if (fuori(f.x, f.y)) avv.push(`${n}: fuori da tutte le stanze (${f.x}, ${f.y})`);
  });
  controllaArredi(raw.furniture, 'versione attiva');
  const vids = new Set();
  (raw.variants || []).forEach(v => {
    if (vids.has(v.id)) prob.push(`versione ripetuta «${v.id}»`); vids.add(v.id);
    if (!v.name) avv.push(`versione ${v.id}: senza nome`);
    if (v.id !== raw.active){
      if (!Array.isArray(v.furniture)) prob.push(`versione «${v.name}»: senza elenco degli arredi`);
      const vi = new Set(); (v.furniture || []).forEach(f => { if (vi.has(f.id)) prob.push(`versione «${v.name}»: codice ripetuto ${f.id}`); vi.add(f.id); });
      controllaArredi(v.furniture, 'versione «' + v.name + '»');
    }
  });
  if (raw.variants && raw.variants.length && !vids.has(raw.active)) prob.push(`la versione attiva «${raw.active}» non esiste`);
  /* la pagina deve aver caricato lo stesso modello (nessun elemento perso nella normalizzazione) */
  for (const k of ['walls', 'floors', 'furniture']) if ((raw[k] || []).length !== (p[k] || []).length)
    avv.push(`${k}: ${raw[k].length} nel file, ${p[k].length} nella pagina dopo il caricamento`);
  return { prob, avv, conteggi:{ muri:(raw.walls || []).length, stanze:(raw.floors || []).length, arredi:(raw.furniture || []).length, versioni:(raw.variants || []).length } };
}

export async function controlloDati(env){
  const r = esito('Dati della piantina');
  const errori = [];
  const { ctx, page } = await apri(env, SCHERMI.portatile, { errori });
  try {
    await page.goto(env.base, { waitUntil:'load' }); await pronta(page, 0);
    const x = await page.evaluate(esaminaPiano);
    Object.entries(x.conteggi).forEach(([k, v]) => r.misure.push({ nome:k, valore:v }));
    r.misure.push({ nome:'errori nei dati', valore:x.prob.length, soglia:0 });
    r.problemi.push(...x.prob); r.avvisi.push(...x.avv);
  } catch(e){ r.problemi.push('controllo interrotto: ' + e.message.split('\n')[0]); }
  errori.forEach(e => r.problemi.push(e));
  await ctx.close();
  return r;
}
