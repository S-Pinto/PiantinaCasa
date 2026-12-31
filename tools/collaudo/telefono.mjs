// Telefono: col dito si scorre la pianta senza spostare niente, il tasto Indietro chiude un livello per volta,
// porte e muri non escono dai loro limiti, un mobile che non ci sta si vede subito, la prova velocità arriva in fondo.
import path from 'node:path';
import { OUT, SCHERMI, apri, esito, ferma, pronta } from './comune.mjs';

const attendi = ms => new Promise(r => setTimeout(r, ms));
const premi = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
/* aspetta che la vista sia ferma da qualche fotogramma: contare i fotogrammi, e non i millisecondi, vale anche su una macchina lenta */
const vistaFerma = p => p.evaluate(async () => { const { camera } = await import('./src/scene.js'); let prima = '', pari = 0;
  for (let i = 0; i < 400 && pari < 10; i++){ await new Promise(r => requestAnimationFrame(r)); const q = camera.position.toArray().map(v => v.toFixed(3)).join(); pari = q === prima && !window.__piantina.tween ? pari + 1 : 0; prima = q; } });
const mobili = p => p.evaluate(() => JSON.stringify(window.__piantina.plan.furniture.map(f => [f.id, f.x, f.y, f.rot])));
/* l'app risponde a un gesto al fotogramma dopo, che su una macchina lenta può durare più di un secondo */
const fotogrammi = p => p.evaluate(async () => { for (let i = 0; i < 3; i++) await new Promise(r => requestAnimationFrame(r)); });
/* dove si vede sullo schermo un mobile. Dopo uno scorrimento la pianta va ancora avanti un po': prima di toccarlo serve vistaFerma */
const schermo = (p, id) => p.evaluate(async id => {
  const [{ X, Z }, { camera, canvas }, T] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('three')]);
  const f = window.__piantina.plan.furniture.find(f => f.id === id), v = new T.Vector3(X(f.x), 0, Z(f.y)).project(camera), r = canvas.getBoundingClientRect();
  return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
}, id);

async function dita(ctx, page){
  const c = await ctx.newCDPSession(page);
  const manda = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints:pts.map(([x, y], i) => ({ x, y, id:i })) });
  return {
    async tocca([x, y]){ await manda('touchStart', [[x, y]]); await attendi(40); await manda('touchEnd', []); await attendi(400); await fotogrammi(page); },
    async trascina([x, y], dx, dy){
      await manda('touchStart', [[x, y]]);
      for (let i = 1; i <= 6; i++){ await manda('touchMove', [[x + dx * i / 6, y + dy * i / 6]]); await attendi(30); }
      await manda('touchEnd', []); await attendi(400); await fotogrammi(page);
    }
  };
}

/* Arredi in 3D, col mouse o col dito: gli stessi passi e lo stesso risultato */
async function arredaIn3D({ ctx, page, ok }, col){
  const vedi = (f, a) => page.evaluate(f, a), d = col === 'dito' ? await dita(ctx, page) : {
    async tocca([x, y]){ await page.mouse.click(x, y); await attendi(400); },
    async trascina([x, y], dx, dy){ await page.mouse.move(x, y); await page.mouse.down(); for (let i = 1; i <= 6; i++) await page.mouse.move(x + dx * i / 6, y + dy * i / 6); await page.mouse.up(); await attendi(400); }
  };
  /* un punto della piantina a una certa altezza da terra, sullo schermo */
  const punto = (x, y, h) => vedi(async ([x, y, h]) => { const [{ X, Z }, { camera, canvas }, T] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('three')]);
    const v = new T.Vector3(X(x), h, Z(y)).project(camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, [x, y, h]);
  /* la vista è ferma quando la camera non si è mossa per un po' (il foglio che si chiude la fa ripartire). Fra due letture passano almeno due fotogrammi:
     su una macchina lenta uno dura secondi, e la camera sembrava ferma solo perché non era ancora stata ridisegnata */
  const dove = () => vedi(() => import('./src/scene.js').then(({ camera }) => camera.position.toArray()));
  const ferma3 = async () => { let p = await dove(), pari = 0;
    for (let i = 0; i < 60 && pari < 3; i++){ await attendi(250); await vedi(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); const q = await dove(); pari = Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < .002 && !await vedi(() => !!window.__piantina.tween) ? pari + 1 : 0; p = q; } };
  /* si entra in una stanza come fa chi usa l'app: dall'elenco delle stanze */
  const entra = async f => { const nome = await vedi(async f => (await import('./src/vista3.js')).stanzaDi(f).name, f);
    if (await page.locator('#artutte').isVisible()){ await premi(page, '#artutte'); await ferma3(); }
    await vedi(n => { /** @type {HTMLElement} */ ([...document.querySelectorAll('#archips button')].find(b => b.textContent.trim().startsWith(n))).click(); }, nome); await ferma3(); };
  const uno = t => vedi(t => { const f = window.__piantina.plan.furniture.find(f => f.type === t); return { id:f.id, x:f.x, y:f.y, rot:f.rot, w:f.w, d:f.d }; }, t);
  const scelto = () => vedi(() => { const s = window.__piantina, f = s.sel && s.plan.furniture.find(f => f.id === s.sel.id); return f ? { id:f.id, type:f.type, x:f.x, y:f.y, rot:f.rot } : null; });
  const porta = async (da, a) => { const p = await punto(...da), q = await punto(...a); await d.trascina(p, q[0] - p[0], q[1] - p[1]); };

  const letto = await uno('letto2');
  await premi(page, '[data-area=arreda]'); await attendi(300);
  await vedi(async () => { const s = window.__piantina; s.plan.furniture = s.plan.furniture.filter(f => f.type !== 'comodino'); (await import('./src/build.js')).rebuild(); });
  await entra(letto);
  ok(await vedi(() => window.__piantina.vista3 && window.__piantina.mode === 'orbit' && window.__piantina.editing), 'scelta una stanza non si arreda in 3D');
  /* un comodino nuovo, lasciato a più di 30 cm dal suo posto */
  const t = letto.rot * Math.PI / 180, S = .04, qui = (a, b) => [letto.x + (a * Math.cos(t) - b * Math.sin(t)) / S, letto.y + (a * Math.sin(t) + b * Math.cos(t)) / S];
  const posto = qui(letto.w / 2 + .45 / 2 + .03, .4 / 2 - letto.d / 2), circa = qui(letto.w / 2 + .5, .4 - letto.d / 2);
  await vedi(async () => { const e = await import('./src/editor.js'); e.setTool('furn'); [...document.querySelectorAll('#props .cat')].find(b => b.textContent === 'Comodino').click(); }); await ferma3();
  const quanti = () => vedi(() => window.__piantina.plan.furniture.length), prima = await quanti();
  if (col === 'dito'){
    const g = await vedi(() => { const a = window.__piantina.anteprima; return a && [a.x, a.y]; }); ok(g, 'scelto un arredo nel catalogo non compare l’anteprima');
    if (g) await porta([...g, .2], [...circa, .2]);
  } else { const q = await punto(...circa, 0); await page.mouse.move(q[0] - 40, q[1]); await page.mouse.move(...q); await attendi(200); }
  const a = await vedi(() => { const s = window.__piantina; return { f:s.anteprima, legame:s.legame }; });
  ok(a.f && Math.hypot(a.f.x - posto[0], a.f.y - posto[1]) * S < .01 && a.f.rot === letto.rot && /letto/.test(a.legame), 'l’anteprima del comodino non si aggancia al letto');
  ok(await quanti() === prima, 'l’anteprima finisce nella piantina prima di posarla');
  if (col === 'dito') await premi(page, '#sacts .primary'); else await d.tocca(await punto(...circa, 0));
  await attendi(400); const c = await scelto();
  ok(await quanti() === prima + 1 && c && c.type === 'comodino' && Math.hypot(c.x - posto[0], c.y - posto[1]) * S < .01, 'il comodino posato non sta dove diceva l’anteprima');
  /* la copia va dall'altro lato */
  await vedi(() => [...document.querySelectorAll('#sacts button')].find(b => b.textContent === 'Duplica').click()); await attendi(300);
  const altro = qui(-(letto.w / 2 + .45 / 2 + .03), .4 / 2 - letto.d / 2), c2 = await scelto();
  ok(c2 && Math.hypot(c2.x - altro[0], c2.y - altro[1]) * S < .01, 'la copia del comodino non va dall’altro lato del letto');
  /* girare la vista trascinando il pavimento: non muove niente e la scelta resta */
  await ferma3(); const m = await mobili(page), v = await vedi(() => import('./src/scene.js').then(q => q.camera.position.toArray()));
  const pav = await punto(...qui(0, letto.d / 2 + .7), 0); await d.trascina(pav, 60, 5); await ferma3();
  const w = await vedi(() => import('./src/scene.js').then(q => q.camera.position.toArray()));
  ok(Math.hypot(v[0] - w[0], v[2] - w[2]) > .3, 'trascinando il pavimento la vista non gira');
  ok(m === await mobili(page), 'girando la vista si sposta un mobile'); ok((await scelto() || {}).id === c2.id, 'girando la vista si perde la scelta');
  /* una sedia presa per lo schienale e portata al tavolo: lo guarda */
  const tav = await uno('tavolo'), sed = await vedi(async tav => { const e = await import('./src/editor.js'), f = window.__piantina.plan.furniture.find(f => f.type === 'sedia');
    e.setSel(null); f.x = tav.x - 45; f.y = tav.y + 92; f.rot = 90; (await import('./src/build.js')).rebuild(); return { id:f.id, x:f.x, y:f.y }; }, tav); await entra(tav);
  if (col === 'dito'){ await d.tocca(await punto(sed.x, sed.y, .45)); await ferma3(); }
  await porta([sed.x, sed.y, .45], [tav.x - 9, tav.y - 20, .45]);
  const s = await vedi(id => { const f = window.__piantina.plan.furniture.find(f => f.id === id); return { x:f.x, y:f.y, rot:f.rot }; }, sed.id), r = s.rot * Math.PI / 180;
  ok(Math.hypot(s.x - sed.x, s.y - sed.y) > 20, 'la sedia non si trascina in 3D');
  ok(Math.abs(s.y - tav.y) * S < 1 && (tav.x - s.x) * -Math.sin(r) + (tav.y - s.y) * Math.cos(r) > 0, 'la sedia portata al tavolo non lo guarda');
  /* dall'alto e ritorno: la scelta resta; in Casa i mobili nascosti tornano */
  await premi(page, '#btnVAlto'); await ferma3(); ok(await scelto() && await vedi(() => window.__piantina.mode === 'plan'), 'passando dall’alto si perde la scelta');
  await premi(page, '#btnV3'); await ferma3(); await premi(page, '[data-area=casa]'); await attendi(500);
  ok(await vedi(() => !window.__piantina.nascosti && !window.__piantina.vista3 && !window.__piantina.anteprima), 'uscendo da Arreda resta qualcosa della vista 3D');
}

/* Porte: aprire e chiudere toccandole, da sole camminando, e la scheda con versi, tipi e avviso */
async function porteVere({ ctx, page, ok }){
  const vedi = (f, a) => page.evaluate(f, a), d = await dita(ctx, page);
  /* una porta che non sia già da 80 cm (più sotto la si porta a 80) e con almeno 2,4 m liberi davanti: la camera si mette lì, e un muro in mezzo prenderebbe il tocco (l'ordine dei muri cambia quando si modifica la casa) */
  const primo = () => vedi(() => { const muri = window.__piantina.plan.walls, libera = (w, o) => o.w !== 20 && !muri.some(v => v !== w && v.y1 === v.y2 && v.y1 > w.y1 && v.y1 < w.y1 + 60 && v.x1 < o.p && v.x2 > o.p);
    for (const w of muri){ const i = w.ops.findIndex(o => o.t === 'door' && w.y1 === w.y2 && libera(w, o)); if (i >= 0) return { id:w.id, i }; } });
  const p = await primo(), aperta = () => vedi(async p => { const w = window.__piantina.plan.walls.find(w => w.id === p.id); return (await import('./src/porte.js')).eAperta(w, w.ops[p.i]); }, p);
  ok(await aperta(), 'le porte non partono aperte');
  await premi(page, '#btnMostra'); await premi(page, '#optPorte'); await attendi(900); ok(!await aperta(), '«Porte chiuse» non le chiude'); await premi(page, '#moschiudi');
  /* un tocco sull'anta chiusa la apre e non apre la scheda di una stanza */
  await vistaFerma(page);
  await vedi(async p => { const [{ X, Z }, { camera, canvas }, { controls }] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('./src/views.js')]), w = window.__piantina.plan.walls.find(w => w.id === p.id), o = w.ops[p.i];
    window.__piantina.tween = null; controls.target.set(X(o.p), 1.2, Z(w.y1)); camera.position.set(X(o.p), 3.6, Z(w.y1) + 2.2); controls.update(); }, p); await attendi(500);
  await vedi(() => { window.__piantina.redraw = 5; }); await vistaFerma(page);
  const punto = () => vedi(async p => { const [{ X, Z }, { camera, canvas }, T] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('three')]), w = window.__piantina.plan.walls.find(w => w.id === p.id), o = w.ops[p.i];
    camera.updateMatrixWorld(); const v = new T.Vector3(X(o.p), 1.2, Z(w.y1)).project(camera), r = canvas.getBoundingClientRect(); return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height]; }, p);
  /* su una macchina lenta un tocco può durare più di 0,6 s, e allora non è più un tocco: riprovo */
  for (let i = 0; i < 4 && !await aperta(); i++){ await d.tocca(await punto()); await page.waitForFunction(async p => { const w = window.__piantina.plan.walls.find(w => w.id === p.id); return (await import('./src/porte.js')).eAperta(w, w.ops[p.i]); }, p, { timeout:5000 }).catch(() => {}); }
  ok(await aperta(), 'toccando una porta chiusa non si apre'); ok(!await vedi(() => window.__piantina.cardOpen), 'toccando una porta si apre la scheda della stanza');
  await vedi(async () => (await import('./src/porte.js')).tutteChiuse(true));
  /* camminando incontro a una porta chiusa si apre, e alle spalle si richiude */
  await premi(page, '[data-mode=walk]'); await ferma(page, 600);
  await vedi(async p => { const { X, Z } = await import('./src/core.js'), { camera } = await import('./src/scene.js'), { portami } = await import('./src/walk.js'), w = window.__piantina.plan.walls.find(w => w.id === p.id), o = w.ops[p.i];
    camera.position.set(X(o.p), 1.62, Z(w.y1) + 1.6); window.__piantina.yaw = 0; portami([X(o.p), Z(w.y1) - 3]); }, p);
  await page.waitForFunction(async p => { const w = window.__piantina.plan.walls.find(w => w.id === p.id); return (await import('./src/porte.js')).eAperta(w, w.ops[p.i]); }, p, { timeout:20000 }).catch(() => ok(false, 'camminando incontro a una porta chiusa non si apre'));
  await page.waitForFunction(async p => { const w = window.__piantina.plan.walls.find(w => w.id === p.id); return !(await import('./src/porte.js')).eAperta(w, w.ops[p.i]); }, p, { timeout:40000 }).catch(() => ok(false, 'la porta non si richiude alle spalle'));
  await premi(page, '[data-mode=orbit]'); await premi(page, '[data-area=progetta]'); await ferma(page, 600);
  /* la scheda: quattro versi, la cerniera si salva, i tipi, la larghezza */
  await vedi(async p => { (await import('./src/editor.js')).setSel({ type:'op', id:p.id, i:p.i }); (await import('./src/pannello.js')).altezza('pieno'); }, p); await attendi(400);
  const op = () => vedi(p => { const { s, c, m, w } = window.__piantina.plan.walls.find(w => w.id === p.id).ops[p.i]; return { s, c, m, w }; }, p);
  ok(await page.locator('.versi button').count() === 4, 'mancano i quattro versi');
  await page.locator('.versi button[aria-pressed=false]').first().click(); await attendi(300); const o1 = await op();
  ok(await page.locator('.versi button[aria-pressed=true]').count() === 1, 'il verso scelto non si vede');
  await page.getByRole('button', { name:'80', exact:true }).click(); await attendi(300); ok(Math.abs((await op()).w - 20) < .01, 'la larghezza di 80 cm non viene presa');
  await page.locator('#props select').nth(1).selectOption('scorr'); await attendi(300); ok((await op()).m === 'scorr' && await page.locator('.versi button').count() === 2, 'la porta non diventa scorrevole');
  await page.locator('#undo').click(); await page.locator('#undo').click(); await attendi(300); const o2 = await op(); ok(o2.s === o1.s && o2.c === o1.c && !o2.m, 'Annulla non riporta la porta com’era');
  /* un mobile davanti all'anta: la scheda lo dice */
  await vedi(async p => { const s = window.__piantina, w = s.plan.walls.find(w => w.id === p.id), o = w.ops[p.i], f = s.plan.furniture.find(f => f.type === 'cassettiera'); (await import('./src/editor.js')).mutate(() => { f.x = o.p; f.y = w.y1 - (o.s || 1) * 14; f.rot = 0; }); }, p); await attendi(400);
  ok(/urta/.test(await page.locator('#props .attento').first().textContent().catch(() => '')) && await page.locator('.versi [data-urta]').count() > 0, 'la scheda non dice che la porta urta un mobile');
}

/* Aspetto di porte e finestre: la figura, il legno, le tapparelle, «usa per tutti», e un aspetto diverso per ogni versione */
async function aspetti({ page, ok }){
  const vedi = (f, a) => page.evaluate(f, a), op = q => vedi(q => window.__piantina.plan.walls.find(w => w.id === q.id).ops[q.i], q);
  await premi(page, '[data-area=progetta]'); await ferma(page, 600);
  const trova = t => vedi(t => { for (const w of window.__piantina.plan.walls){ const i = w.ops.findIndex(o => o.t === t); if (i >= 0) return { id:w.id, i }; } }, t);
  const scegli = async q => { await vedi(async q => { (await import('./src/editor.js')).setSel({ type:'op', id:q.id, i:q.i }); (await import('./src/pannello.js')).altezza('pieno'); }, q); await attendi(500); };
  const f = await trova('win'); await scegli(f);
  const figura = () => page.locator('#props .provino').getAttribute('src'); await page.waitForFunction(() => { const i = document.querySelector('#props .provino'); return i && i.getAttribute('src'); }, null, { timeout:15000 }).catch(() => ok(false, 'nella scheda manca la figura della finestra'));
  const prima = await figura(); await page.locator('#props .tx', { hasText:/^\s*Rovere\s*$/ }).click(); ok((await op(f)).fn === 'rovere', 'il legno non viene preso');
  await page.waitForFunction(p => { const i = document.querySelector('#props .provino'); return i && i.getAttribute('src') && i.getAttribute('src') !== p; }, prima, { timeout:15000 }).catch(() => ok(false, 'la figura non segue le scelte'));
  await page.getByRole('button', { name:'Tapparella', exact:true }).click(); await page.getByRole('button', { name:'Giù', exact:true }).click(); const o = await op(f); ok(o.os === 'tap' && o.oa === 100, 'la tapparella non si abbassa');
  await page.getByRole('button', { name:/per tutti gli infissi/ }).click(); await attendi(400);
  ok(await vedi(() => window.__piantina.plan.walls.every(w => w.ops.every(o => o.t !== 'win' || o.fn === 'rovere')) && window.__piantina.plan.rails.every(r => r.kind !== 'glazed' || r.fn === 'rovere')), '«usa per tutti gli infissi» ne salta qualcuno');
  ok(await vedi(() => window.__piantina.plan.walls.every(w => w.ops.every(o => o.t !== 'door' || !o.fn))), '«usa per tutti gli infissi» cambia anche le porte');
  await page.getByRole('button', { name:'Apri', exact:true }).click(); ok(await vedi(async q => { const w = window.__piantina.plan.walls.find(w => w.id === q.id); return (await import('./src/porte.js')).eAperta(w, w.ops[q.i]); }, f), 'la finestra non si apre');
  const d = await trova('door'); await scegli(d); await page.locator('#props select').filter({ hasText:'A doghe' }).selectOption('ing'); ok((await op(d)).st === 'ing', 'il modello della porta non cambia');
}

export async function controlloTelefono(env, soglie, solo){
  const r = esito('Telefono'), errori = [];
  /* tre pagine per volta: con nove insieme, su una macchina lenta senza scheda video, qualcuna non riusciva nemmeno ad aprirsi */
  let libere = 3; const coda = [];
  const entra = () => libere > 0 ? (libere--, Promise.resolve()) : new Promise(r => coda.push(r)), esci = () => { const r = coda.shift(); if (r) r(); else libere++; };
  async function prova(...q){ await entra(); try { await una(...q); } finally { esci(); } }
  async function una(nome, fn, schermo = SCHERMI.telefono, qualita = 'bassa'){
    if (solo && !nome.includes(solo)) return;
    const { ctx, page } = await apri(env, schermo, { errori, qualita });
    const ok = (v, cosa) => { if (!v) r.problemi.push(`${nome}: ${cosa}`); };
    try { await page.goto(env.base, { waitUntil:'load' }); await pronta(page, 300); await fn({ ctx, page, ok }); }
    catch(e){ r.problemi.push(`${nome}: prova interrotta (${e.message.split('\n')[0]})`); }
    await ctx.close();
    r.misure.push({ nome, valore:r.problemi.some(q => q.startsWith(nome)) ? 'no' : 'ok' });
  }

  await Promise.all([
    prova('gesti e tasto Indietro', async ({ ctx, page, ok }) => {
      const d = await dita(ctx, page);
      await premi(page, '[data-area=arreda]'); await ferma(page, 1000);
      const ids = await page.evaluate(() => window.__piantina.plan.furniture.filter(f => f.w * f.d > 1).slice(0, 6).map(f => f.id)), prima = await mobili(page);
      for (const id of ids){ const q = await schermo(page, id); await d.trascina(q, 30, 20); await d.trascina([q[0] + 30, q[1] + 20], -30, -20); }
      ok(prima === await mobili(page), 'scorrendo la pianta si sposta un mobile');
      /* ne tocco uno che si vede: scorrendo, qualcuno finisce sotto il foglio o sotto i pulsanti */
      await vistaFerma(page); let punto = null;
      for (const id of ids){ const q = await schermo(page, id); if (await page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return !!e && e.tagName === 'CANVAS'; }, q)){ punto = q; break; } }
      ok(punto, 'nessun mobile in vista da toccare'); if (punto) await d.tocca(punto); await ferma(page, 400);
      const scelto = await page.evaluate(() => window.__piantina.sel && window.__piantina.sel.id);
      ok(scelto, 'il tocco non sceglie un mobile');
      if (scelto){ await vistaFerma(page); await d.trascina(await schermo(page, scelto), 25, 0); ok(prima !== await mobili(page), 'il mobile scelto non si trascina'); }
      const stato = () => page.evaluate(() => { const s = window.__piantina; return (s.editing ? 'modifica' : 'vista') + (s.sel ? ' con scelta' : ''); });
      const visti = [await stato()];
      for (let i = 0; i < 2; i++){ await page.evaluate(() => history.back()); await attendi(600); await fotogrammi(page); visti.push(await stato()); }
      ok(visti.join(', ') === 'modifica con scelta, modifica, vista', `Indietro non chiude un livello per volta (${visti.join(', ')})`);
    }),
    prova('porte e mobili', async ({ page, ok }) => {
      await premi(page, '[data-area=progetta]'); await ferma(page, 600);
      const e = await page.evaluate(async () => {
        const ed = await import('./src/editor.js'), { st } = await import('./src/core.js'), p = st.plan;
        const freccia = (n, key) => { for (let i = 0; i < n; i++) window.dispatchEvent(new KeyboardEvent('keydown', { key, shiftKey:true, bubbles:true })); };
        const oltre = () => p.walls.flatMap(w => { const h = w.y1 === w.y2, a = h ? w.x1 : w.y1, b = h ? w.x2 : w.y2;
          return w.ops.filter(o => o.p - o.w / 2 < a - .01 || o.p + o.w / 2 > b + .01).map(o => o.id); });
        const prima = oltre().length, w = p.walls.find(w => w.ops.length);
        ed.setSel({ type:'op', id:w.id, i:0 }); freccia(60, 'ArrowRight'); freccia(60, 'ArrowDown'); freccia(120, 'ArrowLeft'); freccia(120, 'ArrowUp');
        const porta = oltre().length;
        for (const m of p.walls.slice(0, 12)){ ed.setSel({ type:'wall', id:m.id }); freccia(25, m.y1 === m.y2 ? 'ArrowDown' : 'ArrowRight'); }
        const muri = oltre().length;
        const f = p.furniture.find(f => f.type === 'divano'); ed.setSel({ type:'furn', id:f.id });
        ed.mutate(() => { f.x = -400; f.y = -400; }); await new Promise(r => setTimeout(r, 300));
        return { prima, porta, muri, avviso:document.getElementById('sheet').textContent };
      });
      ok(e.porta <= e.prima, 'una porta spostata con le frecce esce dal muro');
      ok(e.muri <= e.prima, `spostando i muri ${e.muri - e.prima} aperture restano fuori`);
      ok(/Così non ci sta/.test(e.avviso), 'nessun avviso per un divano fuori casa');
    }),
    prova('arredi in 3D col dito', q => arredaIn3D(q, 'dito')),
    prova('arredi in 3D col mouse', q => arredaIn3D(q, 'mouse'), SCHERMI.computer),
    prova('porte', porteVere),
    /* scrivere più dati di fila, annullare da ogni area, un tocco solo sul foglio */
    prova('muri col dito', async ({ ctx, page, ok }) => {
      const d = await dita(ctx, page); await premi(page, '[data-area=progetta]'); await ferma(page, 900);
      await vistaFerma(page);
      /* un muro interno corto: preso un po' di lato dal centro si sposta, non si accorcia */
      /* scegliendolo il foglio si abbassa e la pianta si sposta: prima aspetto che stia ferma, poi guardo dov'è */
      const muro = await page.evaluate(async () => { const p = window.__piantina.plan, w = p.walls.filter(w => w.k === 'i' && !w.ops.length).map(w => [Math.hypot(w.x2 - w.x1, w.y2 - w.y1), w]).filter(q => q[0] > 25).sort((a, b) => a[0] - b[0])[0][1];
        (await import('./src/editor.js')).setSel({ type:'wall', id:w.id }); return w.id; });
      await attendi(900); await vistaFerma(page);
      const m = await page.evaluate(async id => { const { X, Z } = await import('./src/core.js'), { camera, canvas } = await import('./src/scene.js'), T = await import('three');
        const w = window.__piantina.plan.walls.find(w => w.id === id), r = canvas.getBoundingClientRect(), k = .62;
        const v = new T.Vector3(X(w.x1 + (w.x2 - w.x1) * k), 0, Z(w.y1 + (w.y2 - w.y1) * k)).project(camera);
        return { id:w.id, len:Math.hypot(w.x2 - w.x1, w.y2 - w.y1), q:[r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }; }, muro);
      await d.trascina(m.q, 14, 14);
      const len = await page.evaluate(id => { const w = window.__piantina.plan.walls.find(w => w.id === id); return Math.hypot(w.x2 - w.x1, w.y2 - w.y1); }, m.id);
      ok(Math.abs(len - m.len) < 1, `trascinando un muro corto si cambia la sua lunghezza (${m.len.toFixed(0)}, ${len.toFixed(0)})`);
    }),
    prova('prezzi, schede e Annulla', async ({ ctx, page, ok }) => {
      const d = await dita(ctx, page), vedi = f => page.evaluate(f);
      /* un tocco sul titolo alza il foglio e basta: non preme quello che compare sotto il dito */
      const t = await page.locator('#stanze h2').boundingBox(); await d.tocca([t.x + 40, t.y + 10]); await attendi(400);
      ok(await vedi(() => document.getElementById('pannello').dataset.h === 'meta' && window.__piantina.area === 'casa' && !window.__piantina.cardOpen), 'alzando il foglio si preme qualcos’altro');
      await premi(page, '[data-area=spesa]'); await attendi(600);
      const campi = page.locator('#spesabody input[data-k]'), prima = await vedi(() => [...document.querySelectorAll('#spesabody input[data-k]')].map(i => i.dataset.k).join('|'));
      await campi.nth(0).focus(); await attendi(80); await page.keyboard.type('1.200'); await page.keyboard.press('Enter'); await attendi(300);
      ok(await vedi(() => document.activeElement === document.querySelectorAll('#spesabody input[data-k]')[1]), 'dopo un prezzo Invio non porta al successivo');
      const n = await campi.nth(0).getAttribute('data-k').then(k => k.split(',').length);
      await page.keyboard.type('50'); await page.keyboard.press('Enter'); await attendi(300);
      ok(await vedi(() => window.__piantina.plan.furniture.filter(f => f.pr === 1200).length) === n, '«1.200» non vale milleduecento');
      ok(prima === await vedi(() => [...document.querySelectorAll('#spesabody input[data-k]')].map(i => i.dataset.k).join('|')), 'le righe cambiano ordine mentre si scrive');
      /* Annulla si vede e funziona anche in Casa */
      await premi(page, '[data-area=casa]'); await attendi(500); ok(await page.locator('#undo').isVisible(), 'in Casa manca Annulla');
      await page.keyboard.press('Control+z'); await page.keyboard.press('Control+z'); await attendi(300);
      ok(!await vedi(() => window.__piantina.plan.furniture.some(f => f.pr)), 'Ctrl+Z in Casa non annulla');
      /* nella scheda di un arredo: tre misure di fila, poi Duplica toccato mentre si scrive */
      await premi(page, '[data-area=arreda]'); await ferma(page, 500);
      await page.evaluate(async () => { const ed = await import('./src/editor.js'), p = await import('./src/pannello.js'); ed.setSel({ type:'furn', id:window.__piantina.plan.furniture.find(f => f.type === 'divano').id }); p.altezza('pieno'); });
      const mis = page.locator('#props .dim input'); await mis.nth(0).focus(); await attendi(80); await page.keyboard.type('2,40'); await page.keyboard.press('Tab'); await attendi(200); await page.keyboard.type('100'); await page.keyboard.press('Tab'); await attendi(200); await page.keyboard.type('90');
      const quanti = () => vedi(() => window.__piantina.plan.furniture.length), q0 = await quanti();
      await page.locator('#sacts button', { hasText:'Duplica' }).click(); await attendi(400);
      const f = await vedi(() => { const l = window.__piantina.plan.furniture, u = l[l.length - 1]; return [u.w, u.d, u.h].join(); });
      ok(f === '2.4,1,0.9' && await quanti() === q0 + 1, `misure scritte di fila o Duplica persi (${f}, ${await quanti() - q0} copie)`);
      /* e scritte senza nessuna pausa, come su un dispositivo lento: le cifre non si perdono e non si accodano */
      await page.evaluate(async () => (await import('./src/pannello.js')).altezza('pieno')); await attendi(500);
      const mis2 = page.locator('#props .dim input'); await mis2.nth(0).focus(); for (const t of ['210', '95', '80']){ await page.keyboard.type(t); await page.keyboard.press('Tab'); } await attendi(500);
      const f2 = await vedi(() => { const l = window.__piantina.plan.furniture, u = l[l.length - 1]; return [u.w, u.d, u.h].join(); });
      ok(f2 === '2.1,0.95,0.8', `misure scritte in fretta perse (${f2})`);
    }),
    /* di sera in qualità Alta: cambiando stanza le ombre delle lampade si rifanno una per volta e riusano le stesse immagini */
    /* più mobili per lo stesso posto: si aggiungono, si scambiano, il posto non cambia; e riaprendo si torna nella stanza */
    prova('confronto fra mobili', async ({ page, ok }) => {
      const vedi = (f, a) => page.evaluate(f, a), premiT = t => vedi(t => { /** @type {HTMLElement} */ ([...document.querySelectorAll('#pannello button')].find(b => b.textContent === t && /** @type {HTMLElement} */ (b).offsetParent)).click(); }, t);
      const f = () => vedi(() => { const s = window.__piantina, f = s.plan.furniture.find(f => f.id === s.sel.id); return { type:f.type, pr:f.pr, x:f.x, y:f.y, n:(f.alt || []).length }; });
      const prezzo = async v => { await page.locator('.fld', { hasText:'Prezzo (€)' }).locator('input').fill(v); await page.keyboard.press('Enter'); await attendi(300); };
      await premi(page, '[data-area=arreda]'); await attendi(300);
      await vedi(async () => { const ed = await import('./src/editor.js'), v = await import('./src/vista3.js'), s = window.__piantina, f = s.plan.furniture.find(f => f.type === 'divano'); s.stanza = v.stanzaDi(f).id; ed.setSel({ type:'furn', id:f.id }); }); await attendi(400);
      await premiT('Prezzo'); await attendi(300); ok(await vedi(() => document.activeElement === document.querySelector('#pprezzo + .fld input')), '«Prezzo» non porta al prezzo');
      await prezzo('900'); const a = await f();
      await premiT('Confronta con un altro'); await attendi(300); ok((await f()).pr === undefined, 'l’alternativa nuova nasce col prezzo dell’altra');
      await vedi(() => { /** @type {HTMLElement} */ ([...document.querySelectorAll('#ptipo ~ div .cat')].find(b => b.textContent === 'Divano angolare')).click(); }); await attendi(300); await prezzo('1.450');
      const b = await f(); ok(b.type === 'divanoang' && b.pr === 1450 && b.n === 1, 'l’alternativa non prende tipo e prezzo suoi');
      await premi(page, '.alt li:first-child .riga'); await attendi(300); const c = await f();
      ok(c.type === a.type && c.pr === 900 && Math.hypot(c.x - a.x, c.y - a.y) < .01, 'tornando al primo mobile cambiano prezzo o posto');
      await premi(page, '#undo'); await attendi(300); ok((await f()).type === 'divanoang', 'Annulla non torna all’alternativa di prima');
      /* sei sedie uguali: un confronto solo */
      await vedi(async () => { const s = window.__piantina; (await import('./src/editor.js')).setSel({ type:'furn', id:s.plan.furniture.find(f => f.type === 'sedia').id }); (await import('./src/pannello.js')).altezza('pieno'); }); await attendi(300);
      await premiT('Confronta con un altro'); await attendi(300); await prezzo('80');
      const s = await vedi(() => { const l = window.__piantina.plan.furniture.filter(f => f.type === 'sedia'); return [l.length, l.filter(f => f.pr === 80 && f.alt).length]; }); ok(s[1] > 1, `il confronto vale per una sedia sola (${s})`);
      const st0 = await vedi(() => window.__piantina.stanza); await attendi(700); await page.reload(); await pronta(page, 300);
      ok(await vedi(() => window.__piantina.area) === 'arreda' && await vedi(() => window.__piantina.stanza) === st0, 'riaprendo non si torna nella stanza dov’eri');
    }),
    prova('ombre delle lampade', async ({ page, ok }) => {
      const e = await page.evaluate(async () => {
        const [{ scene, camera, renderer }, { setHour }, { setMode }, { X, Z, st }] = await Promise.all(['scene', 'ambiente', 'views', 'core'].map(n => import(`./src/${n}.js`)));
        const lampade = () => { const l = []; scene.traverse(o => { if (o.isPointLight && o.shadow.map) l.push(o); }); return l; };
        const foto = () => new Promise(r => requestAnimationFrame(r));
        setHour(22, false); setMode('walk'); for (let i = 0; i < 8; i++) await foto();
        const prima = lampade().length; let insieme = 0, cambi = 0, chi = '';
        const render = renderer.render; renderer.render = function(...a){ insieme = Math.max(insieme, lampade().filter(l => l.shadow.needsUpdate).length); return render.apply(this, a); };
        for (const nome of ['Soggiorno', 'Camera 1', 'Camera 3']){
          const f = st.plan.floors.find(f => f.name === nome), xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]);
          camera.position.x = X((Math.min(...xs) + Math.max(...xs)) / 2); camera.position.z = Z((Math.min(...ys) + Math.max(...ys)) / 2); st.redraw = 30;
          for (let i = 0; i < 25; i++) await foto();
          const ora = lampade().filter(l => l.castShadow).map(l => l.id).join(); if (ora !== chi) cambi++; chi = ora;
        }
        renderer.render = render;
        /* il piano vicino scritto davvero nella matrice: se non è quello chiesto le ombre escono sbagliate e la stanza si scurisce */
        const vicino = l => { const m = l.shadow.camera.projectionMatrix.elements; return m[14] / (m[10] - 1); };
        return { prima, dopo:lampade().length, insieme, cambi, storte:lampade().filter(l => Math.abs(vicino(l) - l.shadow.camera.near) > .01).length };
      });
      ok(e.cambi >= 2, 'le ombre non seguono la stanza');
      ok(e.insieme <= 1, `${e.insieme} lampade ridisegnate nello stesso fotogramma`);
      ok(!e.storte, `${e.storte} lampade con l'ombra calcolata male`);
      ok(e.dopo <= e.prima && e.prima > 0, `le immagini delle ombre crescono (${e.prima} e poi ${e.dopo})`);
    }, { ...SCHERMI.telefono, viewport:{ width:160, height:280 }, deviceScaleFactor:1 }, 'alta')
  ]);
  /* da sola: misura il tempo, e con le altre pagine aperte su una macchina lenta ogni fotogramma durava secondi */
  await prova('aspetto di porte e finestre', aspetti);      /* dopo le altre: una pagina in più insieme le rallentava tutte */
  await prova('prova velocità', async ({ page, ok }) => {
    const ora = () => page.evaluate(() => import('./src/ambiente.js').then(m => [m.amb.hour, window.__piantina.mode].join(' '))), prima = await ora();
    await premi(page, '#btnVelo');
    await page.waitForFunction(() => !document.getElementById('velor').hidden, null, { timeout:300000 });
    const e = await page.evaluate(() => ({ righe:document.querySelectorAll('#velorr tr').length, testo:document.getElementById('velotesto').value }));
    await page.screenshot({ path:path.join(OUT, 'telefono-velocita.png') }); r.foto.push('telefono-velocita.png');
    ok(e.righe === 3 && /Scheda video/.test(e.testo) && !/NaN|undefined| 0 fps/.test(e.testo), 'risultato incompleto: ' + e.testo);
    ok(prima === await ora(), 'alla fine non tornano vista e ora di prima');
    r.dettagli.velocita = e.testo;
  });
  if (errori.length) r.problemi.push(...new Set(errori));
  return r;
}
