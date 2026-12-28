// Telefono: col dito si scorre la pianta senza spostare niente, il tasto Indietro chiude un livello per volta,
// porte e muri non escono dai loro limiti, un mobile che non ci sta si vede subito, la prova velocità arriva in fondo.
import path from 'node:path';
import { OUT, SCHERMI, apri, esito, ferma, pronta } from './comune.mjs';

const attendi = ms => new Promise(r => setTimeout(r, ms));
const premi = (p, s) => p.evaluate(s => document.querySelector(s).click(), s);
const mobili = p => p.evaluate(() => JSON.stringify(window.__piantina.plan.furniture.map(f => [f.id, f.x, f.y, f.rot])));
/* dove si vede sullo schermo un punto della pianta */
const schermo = (p, id) => p.evaluate(async id => {
  const [{ X, Z }, { camera, canvas }, T] = await Promise.all([import('./src/core.js'), import('./src/scene.js'), import('three')]);
  const f = window.__piantina.plan.furniture.find(f => f.id === id), v = new T.Vector3(X(f.x), 0, Z(f.y)).project(camera), r = canvas.getBoundingClientRect();
  return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
}, id);

async function dita(ctx, page){
  const c = await ctx.newCDPSession(page);
  const manda = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints:pts.map(([x, y], i) => ({ x, y, id:i })) });
  return {
    async tocca([x, y]){ await manda('touchStart', [[x, y]]); await attendi(40); await manda('touchEnd', []); await attendi(400); },
    async trascina([x, y], dx, dy){
      await manda('touchStart', [[x, y]]);
      for (let i = 1; i <= 6; i++){ await manda('touchMove', [[x + dx * i / 6, y + dy * i / 6]]); await attendi(30); }
      await manda('touchEnd', []); await attendi(400);
    }
  };
}

export async function controlloTelefono(env, soglie, solo){
  const r = esito('Telefono'), errori = [];
  async function prova(nome, fn, schermo = SCHERMI.telefono, qualita = 'bassa'){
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
      await d.tocca(await schermo(page, ids[2])); await ferma(page, 400);
      const scelto = await page.evaluate(() => window.__piantina.sel && window.__piantina.sel.id);
      ok(scelto, 'il tocco non sceglie un mobile');
      if (scelto){ await d.trascina(await schermo(page, scelto), 25, 0); ok(prima !== await mobili(page), 'il mobile scelto non si trascina'); }
      const stato = () => page.evaluate(() => { const s = window.__piantina; return (s.editing ? 'modifica' : 'vista') + (s.sel ? ' con scelta' : ''); });
      const visti = [await stato()];
      for (let i = 0; i < 2; i++){ await page.evaluate(() => history.back()); await attendi(600); visti.push(await stato()); }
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
    /* scrivere più dati di fila, annullare da ogni area, un tocco solo sul foglio */
    prova('muri col dito', async ({ ctx, page, ok }) => {
      const d = await dita(ctx, page); await premi(page, '[data-area=progetta]'); await ferma(page, 900);
      /* un muro interno corto: preso un po' di lato dal centro si sposta, non si accorcia */
      const m = await page.evaluate(async () => { const ed = await import('./src/editor.js'), { X, Z } = await import('./src/core.js'), { camera, canvas } = await import('./src/scene.js'), T = await import('three');
        const p = window.__piantina.plan, w = p.walls.filter(w => w.k === 'i' && !w.ops.length).map(w => [Math.hypot(w.x2 - w.x1, w.y2 - w.y1), w]).filter(q => q[0] > 25).sort((a, b) => a[0] - b[0])[0][1];
        ed.setSel({ type:'wall', id:w.id }); const r = canvas.getBoundingClientRect(), k = .62;
        const v = new T.Vector3(X(w.x1 + (w.x2 - w.x1) * k), 0, Z(w.y1 + (w.y2 - w.y1) * k)).project(camera);
        return { id:w.id, len:Math.hypot(w.x2 - w.x1, w.y2 - w.y1), q:[r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height] }; });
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
      const campi = page.locator('#spesabody input'), prima = await vedi(() => [...document.querySelectorAll('#spesabody input')].map(i => i.dataset.k).join('|'));
      await campi.nth(0).focus(); await attendi(80); await page.keyboard.type('1.200'); await page.keyboard.press('Enter'); await attendi(300);
      ok(await vedi(() => document.activeElement === document.querySelectorAll('#spesabody input')[1]), 'dopo un prezzo Invio non porta al successivo');
      const n = await campi.nth(0).getAttribute('data-k').then(k => k.split(',').length);
      await page.keyboard.type('50'); await page.keyboard.press('Enter'); await attendi(300);
      ok(await vedi(() => window.__piantina.plan.furniture.filter(f => f.pr === 1200).length) === n, '«1.200» non vale milleduecento');
      ok(prima === await vedi(() => [...document.querySelectorAll('#spesabody input')].map(i => i.dataset.k).join('|')), 'le righe cambiano ordine mentre si scrive');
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
    }),
    /* di sera in qualità Alta: cambiando stanza le ombre delle lampade si rifanno una per volta e riusano le stesse immagini */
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
