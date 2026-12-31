// Salvataggi: quello che si modifica non deve perdersi, e se un salvataggio non riesce si deve vedere.
// GitHub è finto (nessuna richiesta esce davvero): due dispositivi, due schede, chiave scaduta, troppe richieste, memoria piena,
// link da guardare, pagina chiusa subito dopo una modifica, novità in arrivo mentre si trascina, copia esportata e reimportata.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { differenze, ricomponi } from '../../src/link.js';
import { SCHERMI, apri, pronta, esito } from './comune.mjs';

const CHIAVE = 'github_pat_FINTA0000000000000000000000';
const H = { 'access-control-allow-origin':'*', 'access-control-allow-headers':'*', 'access-control-allow-methods':'*', 'access-control-expose-headers':'ETag, X-RateLimit-Remaining, X-RateLimit-Reset, Retry-After' };
const attendi = ms => new Promise(r => setTimeout(r, ms));
async function finche(fn, ms = 25000){ const t = Date.now(); while (Date.now() - t < ms){ if (await fn()) return true; await attendi(200); } return false; }

const codice = t => createHash('sha1').update(`blob ${Buffer.byteLength(t)}\0${t}`).digest('hex');
/* i due file su GitHub: la casa intera (testo) e le modifiche (mod). I file di prima si ritrovano con il loro codice, come su GitHub */
function githubFinto(testo, mod){
  const g = { testo, mod, n:1, modo:'', ritardo:0, richieste:[], scritture:0, intere:0, spedito:0 };
  const vecchi = new Map(), tieni = () => { for (const t of [g.testo, g.mod]) if (t) vecchi.set(codice(t), t); };
  /* la casa com'è: se plan.json è stato cambiato dopo, qui guardo solo le modifiche */
  g.casa = () => { tieni(); const m = g.mod && JSON.parse(g.mod); return m && m.b ? ricomponi(vecchi.get(m.b), m.r) : g.testo; };
  g.piano = () => JSON.parse(g.casa());
  g.arredo = id => g.piano().furniture.find(f => f.id === id);
  /* un altro dispositivo salva */
  g.altrove = fn => { const p = g.piano(); fn(p); g.mod = JSON.stringify({ v:1, b:codice(g.testo), r:differenze(g.testo, JSON.stringify(p)) }); g.n++; tieni(); };
  /* qualcuno cambia direttamente plan.json: un aggiornamento del progetto, o un'app non ancora aggiornata */
  g.nelPiano = fn => { tieni(); const p = JSON.parse(g.testo); fn(p); g.testo = JSON.stringify(p); g.n++; tieni(); };
  g.rotta = async route => {
    const q = route.request(), m = q.method(), chiave = !!q.headers().authorization;
    const dai = (status, b, h = {}) => route.fulfill({ status, headers:{ ...H, 'content-type':'application/json', ...h }, body:b ? JSON.stringify(b) : '' }).catch(() => {});
    if (m === 'OPTIONS') return dai(204);
    g.richieste.push(m);
    if (g.ritardo) await attendi(g.ritardo);
    if (g.fermo) await finche(() => !g.fermo, 60000);
    if (g.modo === 'giu') return route.abort('failed').catch(() => {});
    if (g.modo === 'scaduta' && chiave) return dai(401, { message:'Bad credentials' });
    if (g.modo === 'limite') return dai(403, { message:'API rate limit exceeded' }, { 'X-RateLimit-Remaining':'0' });
    tieni();
    const blob = q.url().match(/git\/blobs\/(\w+)/);
    if (blob) return vecchi.has(blob[1]) ? dai(200, { content:Buffer.from(vecchi.get(blob[1])).toString('base64') }) : dai(404, { message:'Not Found' });
    if (/\/commits\?/.test(q.url())) return dai(200, ['Piantina: modifiche salvate dall’app (Android)', 'Pavimenti (nuovi)\n\naltro'].map((message, i) => ({ sha:'c' + i, commit:{ message, committer:{ date:'2026-12-30T10:00:00Z' } } })));
    /* un salvataggio di prima (g.prima, tenuto da parte dalla prova): i file com'erano allora */
    if (m === 'GET' && g.prima && /[?&]ref=c1\b/.test(q.url())) return dai(200, [['plan.json', g.prima.testo], ['modifiche.json', g.prima.mod]].filter(f => f[1]).map(([name, t]) => ({ name, sha:codice(t) })));
    if (m === 'GET') return q.headers()['if-none-match'] === `"e${g.n}"` ? dai(304)
      : dai(200, [['plan.json', g.testo], ['modifiche.json', g.mod]].filter(f => f[1]).map(([name, t]) => ({ name, sha:codice(t) })), { ETag:`"e${g.n}"` });
    const b = JSON.parse(q.postData()), k = /\/data\/plan\.json$/.test(q.url()) ? 'testo' : 'mod';
    if ((b.sha || '') !== (g[k] ? codice(g[k]) : '')) return dai(409, { message:'does not match' });
    g[k] = Buffer.from(b.content, 'base64').toString(); g.n++; tieni();
    if (k === 'mod'){ g.scritture++; g.spedito = q.postData().length; } else g.intere++;
    if (g.cade === k){ g.cade = ''; g.modo = 'giu'; }      /* la linea cade subito dopo questa scrittura */
    return dai(200, { content:{ sha:codice(g[k]) } });
  };
  return g;
}
const x = (p, id) => p.evaluate(id => { const f = window.__piantina.plan.furniture.find(f => f.id === id); return f ? f.x : null; }, id);
const modifica = p => p.evaluate(() => { if (!window.__piantina.editing) document.querySelector('[data-area=arreda]').click(); });
const sposta = (p, id, n = 1) => p.evaluate(([id, n]) => { window.__piantina.sel = { type:'furn', id };
  for (let i = 0; i < n; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key:'ArrowRight', shiftKey:true })); }, [id, n]);
const premi = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
const testo = (p, s) => p.evaluate(s => { const e = document.querySelector(s); return e && !e.closest('[hidden]') && e.offsetParent !== null ? e.textContent : ''; }, s);
const compare = (p, s, che) => finche(async () => che.test(await testo(p, s)), 15000);
/* «Sincronizza ora», come farebbe una persona: se l'app risponde che sta già controllando, ripreme dopo un momento */
const sincOra = p => finche(async () => {
  await p.evaluate(() => { document.getElementById('hint').textContent = ''; if (document.getElementById('menu').hidden) document.getElementById('btnMenu').click(); document.getElementById('syncNow').click(); });
  await attendi(100); return !/già controllando/.test(await p.evaluate(() => document.getElementById('hint').textContent));
});

/* In modifica la scena si ridisegna di continuo e tutte le pagine si dividono la stessa scheda video (qui simulata): sui computer
   di GitHub una seconda scheda non riusciva nemmeno ad aprirsi. L'immagine qui non conta: stessa pagina, un sedicesimo dei punti. */
const SCHERMO = { ...SCHERMI.portatile, deviceScaleFactor:.25 };
export async function controlloSalvataggi(env, soglie, solo){
  const r = esito('Salvataggi'), errori = [];
  const file = fs.readFileSync(new URL('../../data/plan.json', import.meta.url), 'utf8');
  const fileMod = fs.readFileSync(new URL('../../data/modifiche.json', import.meta.url), 'utf8');
  /* ogni prova parte da un browser nuovo e da un GitHub nuovo */
  const coda = [];
  const prova = (nome, chiave, fn) => { if (!solo || nome.includes(solo)) coda.push(Object.assign(() => esegui(nome, chiave, fn), { sola:nome === 'due schede aperte' })); };
  async function esegui(nome, chiave, fn){
    const g = githubFinto(file, fileMod), { ctx, page } = await apri(env, SCHERMO, { errori });
    const ok = (v, cosa) => { if (!v) r.problemi.push(`${nome}: ${cosa}`); };
    try {
      await ctx.route('https://api.github.com/**', g.rotta);
      await ctx.addInitScript(k => { try { if (!localStorage.prova){ localStorage.prova = '1'; if (k) { localStorage.setItem('piantina-sync', '1'); if (k !== 'senza') localStorage.setItem('piantina-github', k); } } } catch(e){} }, chiave);
      const apriPagina = async p => { await p.goto(env.base, { waitUntil:'load' }); await pronta(p, 300); await modifica(p); };
      await apriPagina(page);
      const ids = g.piano().furniture.map(f => f.id);
      await fn({ g, ctx, page, ok, ids, apriPagina });
    } catch(e){ r.problemi.push(`${nome}: prova interrotta (${e.message.split('\n')[0]})`); }
    await ctx.close();
    r.misure.push({ nome, valore:r.problemi.some(q => q.startsWith(nome)) ? 'no' : 'ok' });
  }

  prova('due dispositivi, stesso mobile', CHIAVE, async ({ g, page, ok, ids:[a] }) => {
    const x0 = await x(page, a);
    await sposta(page, a, 2); g.altrove(p => { p.furniture.find(f => f.id === a).pr = 700; });
    ok(await finche(() => g.scritture > 0), 'la modifica non arriva agli altri dispositivi');
    ok(g.arredo(a).x === x0 + 20 && g.arredo(a).pr === 700, `spostamento o prezzo perso (${JSON.stringify(g.arredo(a))})`);
    ok(g.intere === 0 && g.spedito < 6000, `manda tutta la casa invece delle sole modifiche (${g.spedito} caratteri)`);
    const n = g.richieste.length; await attendi(9000);
    ok(g.richieste.length === n, 'continua a salvare anche se non è cambiato niente');
  });
  prova('arrivo mentre trascino', CHIAVE, async ({ g, page, ok, ids:[a, b] }) => {
    await attendi(1500); const n0 = g.richieste.length;      /* la lettura dell'apertura è finita */
    await sposta(page, b, 1); g.altrove(p => p.furniture.push({ id:'tel', type:'poltrona', x:200, y:200, rot:0 }));
    g.fermo = true; ok(await finche(() => g.richieste.length > n0), 'non parte il salvataggio');
    /* un trascinamento vero: tengo premuto sul mobile a finché arriva la risposta */
    const pt = await page.evaluate(async id => {
      const [{ X, Z }, { camera }, THREE] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('three')]);
      const st = window.__piantina; if (st.tween) st.tween.t = 1;
      /* la vista deve essere ferma davvero, anche se un fotogramma dura più di un secondo: altrimenti il mouse cade accanto al mobile */
      do await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); while (st.tween);
      const f = st.plan.furniture.find(f => f.id === id), v = new THREE.Vector3(X(f.x), 0, Z(f.y)).project(camera), c = document.getElementById('c').getBoundingClientRect();
      st.sel = { type:'furn', id }; return [c.left + (v.x + 1) / 2 * c.width, c.top + (1 - v.y) / 2 * c.height];
    }, a);
    const x0 = await x(page, a);
    await page.mouse.move(pt[0], pt[1]); await page.mouse.down(); await page.mouse.move(pt[0] + 15, pt[1]); await page.mouse.move(pt[0] + 40, pt[1]);
    ok(await finche(() => page.evaluate(() => !!(window.__piantina.drag && window.__piantina.drag.armed)), 10000), 'il trascinamento non parte');
    g.fermo = false;      /* la risposta arriva solo ora, a dito giù, anche su una macchina lenta */
    ok(await finche(() => g.scritture > 0), 'il salvataggio non parte'); await attendi(1500);
    ok(await x(page, 'tel') === null, 'la piantina cambia sotto il dito');
    await page.mouse.up();
    ok(await finche(async () => await x(page, 'tel') !== null, 8000), 'la novità non arriva a gesto finito');
    ok(await x(page, a) !== x0, 'il trascinamento non ha spostato il mobile');
    await premi(page, '#undo'); await attendi(300);
    ok(await x(page, a) === x0, 'Annulla non toglie il trascinamento');
    ok(await x(page, 'tel') !== null, 'Annulla cancella il mobile aggiunto dall’altro dispositivo');
  });
  prova('due schede aperte', '', async ({ ctx, page, ok, ids:[a, b], apriPagina }) => {
    const t0 = Date.now(), due = await ctx.newPage(); await apriPagina(due); r.misure.push({ nome:'seconda scheda aperta', valore:Math.round((Date.now() - t0) / 1000) + ' s' });
    const xa = await x(page, a), xb = await x(page, b);
    await sposta(page, a, 3); const una = await finche(async () => await x(due, a) === xa + 30, 10000);
    await sposta(due, b, 3); ok(await finche(async () => await x(page, b) === xb + 30, 10000) && una, 'una scheda non vede le modifiche dell’altra');
    await due.close(); await page.reload(); await pronta(page, 300);
    ok(await x(page, a) === xa + 30 && await x(page, b) === xb + 30, 'dopo la ricarica manca una delle due modifiche');
  });
  prova('memoria piena', '', async ({ page, ok, ids:[a] }) => {
    await page.evaluate(() => { Storage.prototype.setItem = () => { throw new DOMException('pieno', 'QuotaExceededError'); }; });
    await sposta(page, a, 1);
    ok(await compare(page, '#avviso', /non riesce a salvare/), 'l’errore non si vede');
  });
  prova('chiave scaduta', CHIAVE, async ({ g, page, ok, ids:[a, b] }) => {
    await attendi(1500); g.modo = 'scaduta'; g.altrove(p => { p.furniture.find(f => f.id === b).x = 333; });
    await sincOra(page);
    ok(await compare(page, '#avviso', /chiave/i), 'non dice che la chiave è scaduta');
    ok(await page.evaluate(() => document.getElementById('syncDot').dataset.s) === 'err', 'il pallino non è rosso');
    ok(await finche(async () => await x(page, b) === 333, 10000), 'smette di ricevere le modifiche degli altri');
    /* incollo il link di un altro dispositivo al posto della chiave */
    g.modo = '';
    await page.evaluate(k => { document.getElementById('ghToken').value = 'https://esempio.github.io/PiantinaCasa/#collega=' + k; document.getElementById('ghLink').click(); }, CHIAVE);
    ok(await finche(async () => !await testo(page, '#avviso'), 8000), 'il link incollato non ricollega il dispositivo');
    await sposta(page, a, 1); ok(await finche(() => g.scritture > 0), 'ricollegato, non salva');
  });
  prova('GitHub non risponde o chiede di aspettare', CHIAVE, async ({ g, page, ok }) => {
    await attendi(1500); g.modo = 'giu'; await sincOra(page);
    ok(await compare(page, '#hint', /non risponde/), 'con GitHub irraggiungibile «Sincronizza ora» non lo dice');
    g.modo = 'limite'; await sincOra(page);
    ok(await compare(page, '#syncText', /aspettare/), 'il limite di richieste non è spiegato');
    ok(await page.evaluate(() => !!localStorage.getItem('piantina-github')), 'il limite di richieste fa perdere la chiave');
  });
  prova('pagina chiusa subito', CHIAVE, async ({ g, page, ok, ids:[a] }) => {
    await attendi(1500); const x0 = await x(page, a);
    /* la richiesta di una pagina che si chiude non passa dal GitHub finto: guardo se parte, e com'è fatta */
    await page.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'PUT') localStorage.setItem('prova-uscita', JSON.stringify({ keepalive:o.keepalive, body:o.body })); return f(u, o); }; });
    await sposta(page, a, 1); await page.goto('about:blank'); await page.goto(env.base + 'manifest.webmanifest');
    const u = await page.evaluate(() => JSON.parse(localStorage.getItem('prova-uscita') || 'null'));
    ok(u && u.keepalive, 'la modifica non parte prima della chiusura'); if (!u) return;
    const b = JSON.parse(u.body), d = JSON.parse(Buffer.from(b.content, 'base64').toString()), q = JSON.parse(d.b === codice(g.testo) ? ricomponi(g.testo, d.r) : '{"furniture":[]}');
    ok(u.body.length < 6000, `l’ultimo invio pesa ${u.body.length} caratteri`);
    ok(b.sha === codice(g.mod) && q.furniture.some(f => f.id === a && f.x === x0 + 10), 'parte una piantina sbagliata');
  });
  prova('plan.json cambiato da un aggiornamento', CHIAVE, async ({ g, page, ok, ids:[a, b, c] }) => {
    await attendi(1500); const x0 = await x(page, a);
    g.altrove(p => { p.furniture.find(f => f.id === b).x = 222; }); g.nelPiano(p => { p.furniture.find(f => f.id === c).x = 444; }); await sincOra(page);
    ok(await finche(async () => await x(page, b) === 222 && await x(page, c) === 444, 10000), 'non unisce le modifiche online e il plan.json nuovo');
    await sposta(page, a, 1); ok(await finche(() => g.scritture > 0), 'non salva');
    ok(g.arredo(a).x === x0 + 10 && g.arredo(b).x === 222 && g.arredo(c).x === 444 && JSON.parse(g.mod).b === codice(g.testo), 'salvando si perde qualcosa');
  });
  prova('apertura con modifiche sul sito', 'senza', async ({ g, page, ok, ids:[a, b, c], apriPagina }) => {
    await attendi(1500); g.altrove(p => { p.furniture.find(f => f.id === a).x = 111; });
    let piano = g.testo;
    await page.route(env.base + 'data/plan.json', r => r.fulfill({ body:piano, contentType:'application/json' }));
    await page.route(env.base + 'data/modifiche.json', r => r.fulfill({ body:g.mod, contentType:'application/json' }));
    g.modo = 'giu'; await page.evaluate(() => localStorage.removeItem('piantina-via-verona-v3')); await apriPagina(page);
    ok(await x(page, a) === 111, 'senza GitHub il sito mostra la casa senza le ultime modifiche');
    /* plan.json cambia e quello di partenza non si riesce a leggere: le modifiche fatte e ricevute qui non devono tornare indietro */
    await sposta(page, b, 1); const xb = await x(page, b); await attendi(1200);
    g.nelPiano(p => { p.furniture.find(f => f.id === c).x = 444; }); piano = g.testo; await apriPagina(page);
    ok(await x(page, a) === 111 && await x(page, b) === xb, 'se le ultime modifiche non si leggono, si perde quello che c’era qui');
    g.modo = ''; await sincOra(page);
    ok(await finche(async () => await x(page, c) === 444, 10000), 'la novità non arriva'); ok(await x(page, a) === 111 && await x(page, b) === xb, 'tornata la linea si perde qualcosa');
    await apriPagina(page); ok(await x(page, a) === 111 && await x(page, b) === xb && await x(page, c) === 444, 'riaprendo manca qualcosa');
  });
  prova('storia dei salvataggi', CHIAVE, async ({ g, page, ok, ids:[a] }) => {
    await attendi(1500); g.altrove(p => { p.furniture.find(f => f.id === a).x = 123; });
    const v = await page.evaluate(async id => { const m = await import('./src/storage.js'), l = await m.elencoSalvataggi(), p = await m.piantinaDel(l[0].id); return [l[0].dispositivo, l[0].app, l[1].app, p.furniture.find(f => f.id === id).x].join(); }, a);
    ok(v === 'Android,true,false,123', `la storia non si legge (${v})`);
  });
  /* mobili a confronto e budget viaggiano fra le modifiche come il resto; dall'elenco in Impostazioni si torna alla casa di prima, e si annulla */
  prova('torna a com’era', CHIAVE, async ({ g, page, ok }) => {
    await modifica(page);
    const id = await page.evaluate(async () => { const e = await import('./src/editor.js'), a = await import('./src/alternative.js'), p = window.__piantina.plan, f = p.furniture.find(f => f.type === 'divano');
      e.mutate(() => { f.pr = 900; p.floors[0].bud = 1500; a.componi(f, [...a.alternative(f), { ...a.estrai(f), id:a.nuovoCid(), pr:1450 }], '0'); }); return f.id; });
    ok(await finche(() => { const f = g.arredo(id); return f && f.alt && f.alt.length && g.piano().floors[0].bud === 1500; }), 'confronto e budget non arrivano online');
    g.casa(); g.prima = { testo:g.testo, mod:g.mod };
    const n = await page.evaluate(async () => { const e = await import('./src/editor.js'), p = window.__piantina.plan; e.mutate(() => { p.furniture.splice(0, 5); delete p.floors[0].bud; }); return p.furniture.length; });
    ok(await finche(() => g.piano().furniture.length === n && !g.piano().floors[0].bud), 'le modifiche dopo non arrivano online');
    await premi(page, '#btnMenu'); await premi(page, '#ripristina summary');
    ok(await finche(() => page.evaluate(() => document.querySelectorAll('#riplista .riga').length === 2), 8000), 'l’elenco dei salvataggi non si riempie');
    await page.evaluate(() => /** @type {HTMLElement} */ (document.querySelectorAll('#riplista .riga')[1]).click());
    const si = page.locator('#chiediacts button', { hasText:'Torna a com' }); await si.waitFor({ timeout:8000 }); await si.click();
    const com = () => page.evaluate(id => { const p = window.__piantina.plan, f = p.furniture.find(f => f.id === id); return [p.furniture.length, p.floors[0].bud || 0, f && f.alt ? f.alt.length : 0].join(); }, id);
    ok(await com() === `${n + 5},1500,1`, `la casa non torna com’era (${await com()})`);
    ok(await finche(() => g.piano().furniture.length === n + 5 && g.piano().floors[0].bud === 1500), 'il ritorno non arriva online');
    await premi(page, '#undo'); ok(await finche(() => g.piano().furniture.length === n), 'annullando non si torna alla casa di adesso');
  });
  prova('tante modifiche', CHIAVE, async ({ g, page, ok, ids:[a, b] }) => {
    await attendi(1500); const x0 = await x(page, a);
    /* un altro dispositivo aggiunge tantissimi arredi; mentre qui si riordina, la linea cade fra una scrittura e l'altra */
    g.altrove(p => { for (let i = 0; i < 400; i++) p.furniture.push({ id:'tanti' + i, type:'poltrona', x:200 + i * 1.37, y:200 + i * .73, rot:i }); p.furniture.find(f => f.id === b).x = 222; });
    const prima = g.casa(); g.cade = 'testo'; await sposta(page, a, 1);
    ok(await finche(() => g.intere === 1), 'con tante modifiche non riscrive plan.json');
    ok(g.scritture === 0 && JSON.parse(g.testo).furniture.length === JSON.parse(prima).furniture.length && JSON.parse(g.testo).furniture.find(f => f.id === a).x === x0, 'plan.json non è la casa che c’era online');
    await attendi(1500); g.modo = ''; await sincOra(page);
    ok(await finche(() => g.scritture === 1, 45000), 'tornata la linea, la modifica non parte');
    ok(g.arredo(a).x === x0 + 10 && g.arredo(b).x === 222 && g.piano().furniture.length === JSON.parse(prima).furniture.length && g.intere === 1 && g.spedito < 6000, 'dopo il riordino manca qualcosa');
    /* la casa ora pesa più di 64 KB: l'ultimo invio deve partire lo stesso */
    await page.evaluate(() => { const f = window.fetch; window.fetch = (u, o) => { if (o && o.method === 'PUT') localStorage.setItem('prova-uscita', JSON.stringify({ k:o.keepalive, n:o.body.length })); return f(u, o); }; });
    await sposta(page, a, 1); await page.goto('about:blank'); await page.goto(env.base + 'manifest.webmanifest');
    const u = await page.evaluate(() => JSON.parse(localStorage.getItem('prova-uscita') || 'null'));
    ok(g.testo.length > 64000 && u && u.k && u.n < 6000, `con una casa grande l’ultimo invio non parte (${g.testo.length}, ${JSON.stringify(u)})`);
  });
  prova('versione guardata', CHIAVE, async ({ g, page, ok, ids:[a] }) => {
    await attendi(1500); const p0 = g.piano(), altra = p0.variants.find(v => v.id !== p0.active).id, n = g.scritture;
    await page.evaluate(id => document.dispatchEvent(new CustomEvent('piantina:versione', { detail:id })), altra); await attendi(9500);
    ok(g.scritture === n, 'guardare un’altra versione scrive sul sito');
    g.altrove(p => { p.furniture.find(f => f.id === a).pr = 90; }); await sincOra(page);
    ok(await finche(() => page.evaluate(() => /"pr":90\b/.test(window.__piantina.publishedJson)), 10000), 'la novità non arriva');
    ok(await page.evaluate(() => window.__piantina.plan.active) === altra, 'le novità dagli altri cambiano la versione che sto guardando');
    const f = await page.evaluate(() => window.__piantina.plan.furniture[0].id);
    await sposta(page, f, 1); await finche(() => g.scritture > n);
    ok(g.piano().active === p0.active && g.arredo(a).pr === 90, 'la versione attiva cambia per tutti');
  });
  prova('esporta e importa', '', async ({ page, ok, ids:[a] }) => {
    const x0 = await x(page, a); await sposta(page, a, 1);
    const [d] = await Promise.all([page.waitForEvent('download', { timeout:10000 }), premi(page, '#export')]);
    const copia = fs.readFileSync(await d.path(), 'utf8'), q = JSON.parse(copia);
    ok(/\.json$/.test(d.suggestedFilename()) && q.furniture.find(f => f.id === a).x === x0 + 10, 'il file scaricato non contiene le modifiche');
    const importa = async t => { await page.setInputFiles('#file', { name:'p.json', mimeType:'application/json', buffer:Buffer.from(t) }); await attendi(700); };
    const domanda = () => finche(() => page.evaluate(() => !document.getElementById('chiedi').hidden), 10000);
    const conta = () => page.evaluate(() => { const p = window.__piantina.plan; return [p.walls.length, p.floors.length, p.furniture.length, p.variants.length].join(); });
    const prima = await conta();
    await importa('{"walls":[{"x1":0,"y1":0,"x2":100,"y2":0}]}'); await domanda();
    ok(/1 muro/.test(await testo(page, '#chieditesto')), 'importa senza chiedere conferma'); await premi(page, '#chiediacts button');
    await attendi(300); ok(await conta() === prima, 'Annulla non ferma l’importazione');
    await importa('{"walls":[{'); ok(await conta() === prima && !await testo(page, '#chieditesto'), 'un file rovinato non viene rifiutato');
    await premi(page, '#undo'); await importa(copia); await domanda(); await premi(page, '#chiediacts button:last-child');
    ok(await finche(async () => await conta() === prima && await x(page, a) === x0 + 10, 10000), 'la copia reimportata non è uguale');
  });
  /* chi guarda: un altro telefono, senza chiave e senza salvataggi */
  const creaLink = async (page, ok) => {
    await page.evaluate(() => { if (document.getElementById('menu').hidden) document.getElementById('btnMenu').click(); document.getElementById('fvCrea').click(); });
    ok(await finche(() => page.evaluate(() => !!document.getElementById('fvLink').value), 40000), 'il link non si crea');
    return page.evaluate(() => document.getElementById('fvLink').value);
  };
  const ospite = async (g, link, fn) => {
    const { ctx, page } = await apri(env, SCHERMO, { errori });
    try {
      await ctx.route('https://api.github.com/**', g.rotta); await ctx.addInitScript(() => localStorage.setItem('piantina-sync', '1'));
      await page.goto(link, { waitUntil:'load' }); await pronta(page, 300); await fn(page, ctx);
    } finally { await ctx.close(); }
  };
  prova('link senza collegare niente', 'senza', async ({ g, page, ok, ids:[a, b] }) => {
    await attendi(1500); const x0 = await x(page, a), xb = await x(page, b);
    await sposta(page, a, 3); await page.evaluate(id => { window.__piantina.plan.furniture.find(f => f.id === id).pr = 777; }, a);
    const link = await creaLink(page, ok), v = await page.evaluate(() => window.__piantina.plan.active);
    ok(/#guarda&casa=/.test(link) && link.length < 1200, `il link non contiene la casa o è troppo lungo (${link.length})`);
    /* il sito cambia dopo che il link è stato mandato: chi lo apre vede lo stesso la casa di quel momento */
    g.altrove(p => { p.furniture.find(f => f.id === b).x += 50; });
    await ospite(g, link, async p => {
      ok(await x(p, a) === x0 + 30 && await x(p, b) === xb, 'chi apre il link non vede la casa di chi l’ha mandato');
      ok(await p.evaluate(() => window.__piantina.plan.active) === v, 'chi apre il link vede un’altra versione di arredo');
      ok(!await p.evaluate(() => /"pr":/.test(JSON.stringify(window.__piantina.plan))), 'nel link ci sono i prezzi');
      ok(!await testo(p, '[data-area=arreda]') && !await testo(p, '#btnSalv'), 'chi guarda ha gli strumenti di modifica');
      await p.evaluate(() => { const s = window.__piantina; document.dispatchEvent(new CustomEvent('piantina:versione', { detail:s.plan.variants.find(v => v.id !== s.plan.active).id })); }); await attendi(1500);
      ok(await p.evaluate(() => !Object.keys(localStorage).some(k => k.startsWith('piantina-via-verona'))), 'guardando si salva qualcosa sul dispositivo');
    });
    await ospite(g, link.replace(/(casa=.{30})[^&]*/, '$1'), async p => { ok(await x(p, b) !== null && await compare(p, '#avviso', /incompleto/), 'un link tagliato non lo dice'); });
    ok(g.scritture === 0, 'il link scrive sul sito');
  });
  prova('link da un dispositivo collegato', CHIAVE, async ({ g, page, ok, ids:[a, b] }) => {
    await attendi(1500); const x0 = await x(page, a); await sposta(page, a, 2);
    const link = await creaLink(page, ok);
    ok(/#guarda&v=/.test(link) && g.scritture > 0 && g.arredo(a).x === x0 + 20, 'il link parte prima che le modifiche siano sul sito');
    ok(!link.includes('github_pat') && !link.includes(CHIAVE), 'nel link c’è la chiave');
    await ospite(g, link, async (p, ctx) => {
      ok(await finche(async () => await x(p, a) === x0 + 20, 15000), 'chi guarda non vede l’ultima modifica');
      g.altrove(q => { q.furniture.find(f => f.id === b).x = 321; });
      await p.evaluate(() => window.dispatchEvent(new Event('online')));
      ok(await finche(async () => await x(p, b) === 321, 15000), 'chi guarda non riceve le novità');
      const n = g.scritture; await attendi(2500); ok(g.scritture === n, 'chi guarda scrive sul sito');
    });
    /* lo apro io, dove ho le mie modifiche e la mia chiave: non devono cambiare */
    const prima = await page.evaluate(() => localStorage.getItem('piantina-via-verona-v3'));
    await page.goto('about:blank'); await page.goto(link, { waitUntil:'load' }); await pronta(page, 2500);
    ok(await page.evaluate(() => localStorage.getItem('piantina-via-verona-v3')) === prima && await page.evaluate(() => !!localStorage.getItem('piantina-github')), 'aprire il proprio link tocca i salvataggi');
  });
  /* tre alla volta: ogni prova ha il suo browser e il suo GitHub. Quella con due schede da sola, alla fine */
  const sole = coda.filter(c => c.sola), altre = coda.filter(c => !c.sola);
  await Promise.all([0, 1, 2].map(async () => { while (altre.length) await altre.shift()(); }));
  for (const c of sole) await c();
  errori.filter(e => !/status of|ERR_FAILED/.test(e)).forEach(e => r.problemi.push(e));
  return r;
}
