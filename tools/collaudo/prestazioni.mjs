// Prestazioni: quanto pesa e quanto lavora la piantina, su computer (qualità alta) e telefono (qualità media),
// cioè con le impostazioni che ognuno trova alla prima apertura.
// Misure che non dipendono dalla macchina (bloccano il rilascio se superano la soglia):
//   chiamate di disegno e triangoli per vista, geometrie e texture in memoria, byte scaricati,
//   memoria che cresce aprendo e chiudendo viste e modifica (perdite).
// Misure di tempo (avvisi: senza scheda video, sui server di GitHub, i tempi cambiano molto da una volta all'altra):
//   avvio fino alla prima immagine, tempo di un fotogramma per vista.
import { SCHERMI, apri, pronta, clic, ferma, esito } from './comune.mjs';

/* disegna la vista attuale n volte e misura (readPixels aspetta che la scheda video abbia finito davvero) */
async function misuraVista([n, walk]){
  const { renderer } = await import('./src/scene.js');
  const { renderView } = await import('./src/ambiente.js');
  const gl = renderer.getContext(), px = new Uint8Array(4);
  const info = renderer.info; info.autoReset = false;
  /* in passeggiata prima lascio finire i riflessi della stanza: qui conta il fotogramma normale (i passaggi li guarda "vista") */
  if (walk){ const { statoRiflessi } = await import('./src/riflessi.js'); for (let i = 0; i < 90 && !statoRiflessi().assestata; i++){ renderView(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); } }
  renderView(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  info.reset(); renderView();
  const calls = info.render.calls, tris = info.render.triangles;
  info.autoReset = true;
  const t = [];
  for (let i = 0; i < n; i++){ const t0 = performance.now(); renderView(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); t.push(performance.now() - t0); }
  t.sort((a, b) => a - b);
  return { calls, tris, ms:Math.round(t[Math.floor(t.length / 2)]) };
}
async function memoria(){
  if (window.gc) window.gc();
  const { renderer } = await import('./src/scene.js');
  return { geo:renderer.info.memory.geometries, tex:renderer.info.memory.textures, prog:(renderer.info.programs || []).length,
    heap:performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0 };
}

export async function controlloPrestazioni(env, soglie){
  const r = esito('Prestazioni');
  const S = soglie.prestazioni;
  const casi = [['computer', SCHERMI.computer, 'alta'], ['telefono', SCHERMI.telefono, 'media']];
  const confronta = (nome, valore, soglia, unita = '', bloccante = true) => {
    r.misure.push({ nome, valore:valore + unita, soglia:soglia + unita, ok:valore <= soglia });
    if (valore > soglia) (bloccante ? r.problemi : r.avvisi).push(`${nome}: ${valore}${unita} (soglia ${soglia}${unita})`);
  };
  for (const [nome, schermo, qualita] of casi){
    const s = S[nome], errori = [];
    const { ctx, page, peso } = await apri(env, schermo, { qualita, errori });
    try {
      const t0 = Date.now();
      await page.goto(env.base, { waitUntil:'load' });
      await pronta(page, 0);
      const avvio = Date.now() - t0;
      await page.waitForTimeout(3000);
      confronta(`${nome}: avvio fino alla prima immagine`, +(avvio / 1000).toFixed(1), s.avvioS, ' s', false);
      confronta(`${nome}: dati scaricati`, +(peso.byte / 1048576).toFixed(2), s.scaricatiMB, ' MB');
      for (const [vista, sel] of [['prospettiva', 'orbit'], ['pianta', 'plan'], ['passeggiata', 'walk']]){
        await clic(page, `[data-mode=${sel}]`); await ferma(page, 800);
        const m = await page.evaluate(misuraVista, [5, sel === 'walk']);
        confronta(`${nome} › ${vista}: chiamate di disegno`, m.calls, s.chiamate[vista]);
        confronta(`${nome} › ${vista}: triangoli (migliaia)`, Math.round(m.tris / 1000), s.triangoliK[vista]);
        confronta(`${nome} › ${vista}: un fotogramma`, m.ms, s.fotogrammaMs[vista], ' ms', false);
      }
      await clic(page, '[data-mode=orbit]'); await ferma(page, 800);
      const m0 = await page.evaluate(memoria);
      confronta(`${nome}: geometrie in memoria`, m0.geo, s.geometrie);
      confronta(`${nome}: texture in memoria`, m0.tex, s.texture);
      if (m0.heap) confronta(`${nome}: memoria JavaScript`, m0.heap, s.heapMB, ' MB');

      /* perdite: giri di viste, modifica, misure e ricostruzione della scena. Ogni vista viene disegnata davvero
         (su una macchina lenta un fotogramma può non arrivare prima del cambio vista, e le texture si caricano
         sulla scheda video solo al primo disegno). Il primo giro riempie le cache; poi due coppie di giri:
         è una perdita solo se la memoria cresce in tutte e due. */
      const disegna = () => page.evaluate(async () => { const m = await import('./src/core.js'); if (m.st.tween) m.st.tween.t = 1;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); (await import('./src/ambiente.js')).renderView(); });
      const giro = async () => {
        for (const sel of ['plan', 'walk', 'orbit']){ await clic(page, `[data-mode=${sel}]`); await ferma(page, 300); await disegna(); }
        await clic(page, '[data-area=arreda]'); await ferma(page, 400); await disegna(); await clic(page, '[data-area=progetta]'); await ferma(page, 400); await disegna(); await clic(page, '[data-area=casa]'); await ferma(page, 400);
        await clic(page, '#btnMis'); await page.waitForTimeout(300); await clic(page, '#btnMis');
        await page.evaluate(() => import('./src/core.js').then(m => { m.st.needRebuild = true; }));
        await ferma(page, 600); await disegna();
      };
      await giro(); const mA = await page.evaluate(memoria);
      await giro(); await giro(); const mB = await page.evaluate(memoria);
      await giro(); await giro(); const m1 = await page.evaluate(memoria);
      const cresc = (k) => Math.min(mB[k] - mA[k], m1[k] - mB[k]);
      confronta(`${nome}: geometrie che crescono a ogni giro`, cresc('geo'), S.perdite.geometrie);
      confronta(`${nome}: texture che crescono a ogni giro`, cresc('tex'), S.perdite.texture);
      if (m0.heap) confronta(`${nome}: memoria JavaScript che cresce a ogni due giri`, cresc('heap'), S.perdite.heapMB, ' MB');
    } catch(e){ r.problemi.push(nome + ': controllo interrotto: ' + e.message.split('\n')[0]); }
    errori.forEach(e => r.problemi.push(nome + ': ' + e));
    await ctx.close();
  }
  return r;
}
