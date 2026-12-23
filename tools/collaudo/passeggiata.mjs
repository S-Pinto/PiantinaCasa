// Passeggiata: nella casa vera (muri, arredi e porte di data/plan.json) si deve poter arrivare in ogni stanza e balcone,
// toccando il punto e camminando fin lì, e passare da ogni porta con il joystick anche senza essere precisi.
// È solo geometria: non dipende dalla scheda video.
import { SCHERMI, apri, pronta, esito } from './comune.mjs';

async function percorri(){
  const { colliders } = await import('./src/build.js'), { X, Z, st, pointInPoly } = await import('./src/core.js');
  const { libero, passo, strada } = await import('./src/cammino.js');
  const area = { x0:X(-120), x1:X(820), z0:Z(30), z1:Z(440) }, inizio = [X(388), Z(229)];
  const stanze = [], porte = [];
  /* di ogni stanza: il punto libero più vicino al centro */
  for (const f of st.plan.floors){
    if (/ascensore|scale/i.test(f.name) || !f.name) continue;
    const xs = f.pts.map(p => p[0]), ys = f.pts.map(p => p[1]), cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    let m = null, md = Infinity;
    for (let x = Math.min(...xs); x < Math.max(...xs); x += 3) for (let y = Math.min(...ys); y < Math.max(...ys); y += 3){
      const d = Math.hypot(x - cx, y - cy); if (d < md && pointInPoly(x, y, f.pts) && libero(colliders, X(x), Z(y), .05)){ m = [x, y]; md = d; } }
    if (!m){ stanze.push({ nome:f.name, ok:false, perche:'non c’è un punto libero' }); continue; }
    const s = strada(colliders, inizio, [X(m[0]), Z(m[1])], area, .3);
    if (!s){ stanze.push({ nome:f.name, ok:false, perche:'non c’è una strada' }); continue; }
    let [x, z] = inizio, i = 0, n = 0; const mem = { lato:1 };
    while (i < s.length && n++ < 3000){ const dx = s[i][0] - x, dz = s[i][1] - z, d = Math.hypot(dx, dz); if (d < .1){ i++; continue; } [x, z] = passo(colliders, x, z, dx / d * .03, dz / d * .03, mem); }
    stanze.push({ nome:f.name, ok:i === s.length, perche:'ci si incastra vicino a x ' + x.toFixed(1) + ', z ' + z.toFixed(1) });
  }
  /* ogni porta, nei due versi: parto a 1 m, un po' di lato e un po' storto, e spingo il joystick sempre dritto per 3 secondi */
  for (const w of st.plan.walls) for (const o of w.ops || []){
    if (o.t !== 'door' && o.t !== 'pf') continue;
    const h = Math.abs(w.y2 - w.y1) < 1e-6, cx = X(h ? o.p : w.x1), cz = Z(h ? w.y1 : o.p);
    let prove = 0, passate = 0;
    for (const v of [-1, 1]) for (const lato of [-.4, -.2, 0, .2, .4]) for (const storto of [-.25, 0, .25]){
      const da = h ? [cx + lato, cz - v] : [cx - v, cz + lato]; if (!libero(colliders, da[0], da[1])) continue;
      let [x, z] = da; const a = storto, dx = h ? Math.sin(a) : v * Math.cos(a), dz = h ? v * Math.cos(a) : Math.sin(a), mem = { lato:1 };
      prove++;
      for (let i = 0; i < 180; i++){ [x, z] = passo(colliders, x, z, dx / 30, dz / 30, mem); if ((h ? z - cz : x - cx) * v > .3){ passate++; break; } }
    }
    porte.push({ muro:w.id, tipo:o.t, prove, passate });
  }
  return { stanze, porte };
}

export async function controlloPasseggiata(env, soglie){
  const r = esito('Passeggiata'), errori = [], { ctx, page } = await apri(env, SCHERMI.telefono, { errori });
  try {
    await page.goto(env.base, { waitUntil:'load' }); await pronta(page, 500);
    const { stanze, porte } = await page.evaluate(percorri);
    stanze.filter(s => !s.ok).forEach(s => r.problemi.push(`${s.nome}: non ci si arriva a piedi, ${s.perche}`));
    r.misure.push({ nome:'stanze raggiungibili a piedi', valore:stanze.filter(s => s.ok).length + ' su ' + stanze.length, soglia:'tutte', ok:stanze.every(s => s.ok) });
    const prove = porte.reduce((a, p) => a + p.prove, 0), ok = porte.reduce((a, p) => a + p.passate, 0), q = Math.round(ok / prove * 100), min = soglie.passeggiata.portePerCento;
    r.misure.push({ nome:'porte passate con il joystick impreciso', valore:q + '%', soglia:'almeno ' + min + '%', ok:q >= min });
    if (q < min) r.problemi.push(`solo il ${q}% delle prove passa dalle porte (minimo ${min}%)`);
    r.dettagli.porte = porte;
  } catch(e){ r.problemi.push('controllo interrotto: ' + e.message.split('\n')[0]); }
  errori.forEach(e => r.problemi.push(e));
  await ctx.close();
  return r;
}
