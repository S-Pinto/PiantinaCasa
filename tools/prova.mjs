// Prova automatica della piantina (uso: npm install && npx playwright install chromium && npm run prova).
// Apre il sito costruito (dist/, prima serve npm run build) in un browser senza finestra, su computer e su telefono,
// cioè proprio quello che va su GitHub Pages, e prova le cose principali:
// le tre viste, le quattro aree (Casa con la scheda di una stanza, Arreda con il catalogo, Spesa con un prezzo, Progetta), la mappa del sole,
// le misure, il modellino, l'immagine da salvare,
// e infine scarica il file HTML tutto-in-uno e controlla che si apra. Se qualcosa dà errore esce con codice 1.
// Le foto di ogni passo finiscono in prova-risultati/.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'prova-risultati');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const DIST = path.join(ROOT, 'dist');
fs.mkdirSync(OUT, { recursive:true });
if (!fs.existsSync(path.join(DIST, 'index.html')) || !fs.existsSync(path.join(DIST, 'file', 'index.html'))){
  console.error('Manca il sito costruito: prima npm run build'); process.exit(1);
}

const TYPES = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.png':'image/png', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.ico':'image/x-icon' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let f = path.join(DIST, u === '/' ? 'index.html' : u);
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type':TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const BASE = 'http://127.0.0.1:' + server.address().port + '/';

const problems = [];
const browser = await chromium.launch({ executablePath:process.env.CHROMIUM || undefined, args:['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

async function newPage(opts, label){
  const ctx = await browser.newContext({ ...opts, acceptDownloads:true, serviceWorkers:'block' });
  /* three.js dalla cartella node_modules invece che dalla CDN: la prova funziona anche senza internet */
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, r => {
    const m = r.request().url().match(/three@[^/]+\/(.*)$/), f = path.join(THREE_DIR, m[1]);
    if (fs.existsSync(f)) r.fulfill({ path:f, contentType:'text/javascript' }); else r.abort();
  });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  /* grafica leggera: senza scheda video la prova è lenta */
  await ctx.addInitScript(() => { try { localStorage.setItem('piantina-ambiente', JSON.stringify({ quality:'bassa', v:2 })); } catch(e){} });
  const page = await ctx.newPage();
  /* sui server di GitHub (pochi processori, grafica simulata) foto e clic possono superare i 30 secondi predefiniti */
  page.setDefaultTimeout(90000);
  page.on('pageerror', e => problems.push(label + ': errore nella pagina: ' + e.message + ' (' + (e.stack || '').split('\n').slice(1, 3).map(x => x.trim()).join(' ') + ')'));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push(label + ': ' + m.text()); });
  return { ctx, page };
}
/* la piantina è caricata e la scena è partita */
const ready = page => page.waitForFunction(() => { const st = window.__piantina; return !!(st && st.plan && st.rev > 0); }, null, { timeout:60000, polling:500 }).then(() => page.waitForTimeout(2500));
const click = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('manca ' + s); e.click(); }, sel);
const settle = (page, ms = 1500) => page.evaluate(() => { const st = window.__piantina; if (st.tween) st.tween.t = 1; st.redraw = 30; }).then(() => page.waitForTimeout(ms));

async function walkthrough(label, opts){
  const { ctx, page } = await newPage(opts, label);
  const shot = n => page.screenshot({ path:path.join(OUT, label + '-' + n + '.png') });
  const step = async (name, fn) => { try { await fn(); await shot(name); } catch(e){ problems.push(label + ' › ' + name + ': ' + e.message.split('\n')[0]); } };
  await page.goto(BASE, { waitUntil:'load' }); await ready(page);
  await step('1-prospettiva', async () => {});
  await step('2-pianta', async () => { await click(page, '[data-mode=plan]'); await settle(page); });
  await step('3-passeggiata', async () => { await click(page, '[data-mode=walk]'); await settle(page); });
  await step('4-stanze', async () => { await click(page, '[data-mode=orbit]'); await settle(page, 800);
    const n = await page.locator('#stlista .riga').count(); if (n < 5) throw new Error('in Casa ci sono solo ' + n + ' stanze'); });
  await step('5-scheda-stanza', async () => { await click(page, '#stlista .riga'); await settle(page);
    if (await page.locator('#rcard').isHidden()) throw new Error('la scheda della stanza non si apre'); });
  await step('6-arreda', async () => { await click(page, '#rcarreda'); await settle(page);
    if (!(await page.locator('#arlista .riga').count())) throw new Error('in Arreda non ci sono gli arredi della stanza');
    await click(page, '#aradd'); await page.waitForTimeout(1500);
    if ((await page.locator('#props button').count()) < 20) throw new Error('il catalogo degli arredi è vuoto');
    /* le miniature sono immagini vere, non riquadri vuoti */
    await page.waitForFunction(() => [...document.querySelectorAll('#props img')].filter((/** @type {any} */ i) => i.naturalWidth > 0).length > 2, null, { timeout:60000 }); });
  await step('7-spesa', async () => { await click(page, '[data-area=spesa]'); await settle(page, 800);
    const campi = page.locator('#spesabody input[data-k]'); if ((await campi.count()) < 5) throw new Error('la spesa non elenca gli arredi');
    /* un prezzo scritto nella riga entra nel totale, e Annulla lo toglie */
    await campi.first().fill('123'); await campi.first().blur(); await page.waitForTimeout(400);
    if (!/123/.test(await page.locator('#spesat').textContent())) throw new Error('il prezzo non entra nel totale');
    await click(page, '#undo'); await page.waitForTimeout(400);
    if (/123/.test(await page.locator('#spesat').textContent())) throw new Error('Annulla non toglie il prezzo'); });
  await step('8-progetta', async () => { await click(page, '[data-area=progetta]'); await settle(page);
    if ((await page.locator('#dock button').count()) < 6) throw new Error('mancano gli strumenti dei muri'); });
  /* le pareti di una stanza: tutte dello stesso colore, poi una sola diversa; e si sceglie quali ne fanno parte */
  await step('8-pareti', async () => { await click(page, '[data-area=casa]'); await settle(page, 800); if (await page.locator('#rcard').isHidden()) await click(page, '#stlista .riga'); await settle(page, 800);
    await click(page, '#rcpareti'); await settle(page);
    const fin = () => page.evaluate(() => { const { plan, wset } = window.__piantina; return wset.tutte.map(m => { const w = plan.walls.concat(plan.rails).find(q => q.id === m[0]), s = w[m[1] === 'a' ? 'sa' : 'sb']; return s && s.col; }); });
    await click(page, '#props .swb[title="verde salvia"]'); await page.waitForTimeout(500);
    let c = await fin(); if (c.length < 3 || !c.every(x => x === '#b9c7b2')) throw new Error('il colore non arriva a tutte le pareti: ' + c);
    await click(page, '.pareti .chip:nth-child(2)'); await page.waitForTimeout(500); await click(page, '#props .swb[title="blu petrolio"]'); await page.waitForTimeout(500);
    c = await fin(); if (!c.includes('#2f6f8f') || !c.includes('#b9c7b2') || c.some(x => x !== '#2f6f8f' && x !== '#b9c7b2')) throw new Error('una parete sola non cambia da sola: ' + c);
    await settle(page); await shot('8-pareti-una');
    await click(page, '#pmembri'); await settle(page);
    const quante = () => page.evaluate(() => window.__piantina.wset.tutte.length), prima = await quante();
    const r = await page.locator('canvas#c').boundingBox(), f = await page.locator('#pannello').boundingBox();
    const giu = f.y > r.y + 50 ? f.y : r.y + r.height;      /* sul telefono il foglio copre la parte bassa */
    await page.mouse.click(r.x + r.width / 2, (r.y + giu) / 2); await page.waitForTimeout(500);      /* dentro la stanza: via tutte */
    if (await quante() === prima) throw new Error('le pareti della stanza non si aggiungono e non si tolgono');
    for (let i = 0; i < 3; i++) await click(page, '#undo');
    await page.waitForTimeout(400); if (await quante() !== prima) throw new Error('Annulla non rimette le pareti');
    await click(page, '#sclose'); await page.waitForTimeout(400); await click(page, '#sclose'); await settle(page, 800);
    if (await page.locator('#rcard').isHidden()) throw new Error('Indietro non torna alla scheda della stanza'); });
  await step('9-mappa-sole', async () => { await click(page, '[data-area=casa]'); await settle(page, 800); await click(page, '#btnAmb'); await page.waitForTimeout(300); await click(page, '#sunbtn');
    await page.waitForFunction(() => document.querySelectorAll('#sunres li').length > 3, null, { timeout:60000 }); await click(page, '#sunbtn'); });
  await step('10-misure', async () => { await click(page, '#btnMis'); await page.waitForTimeout(800);
    if (!(await page.locator('#mlist li').count())) throw new Error('le misure non elencano le stanze'); });
  await step('11-mostra', async () => { await click(page, '#btnMostra'); await page.waitForTimeout(300); await click(page, '#optPlastico'); await click(page, '#optCtx'); await settle(page);
    await shot('11-modellino'); await click(page, '#optPlastico'); await click(page, '#optCtx'); });
  await step('12-immagine', async () => {
    /* il PNG salvato deve contenere l'immagine: una volta usciva tutto trasparente */
    const [png] = await Promise.all([page.waitForEvent('download', { timeout:90000 }), click(page, '#btnImmagine')]);
    const colori = await page.evaluate(async b64 => {
      const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
      const c = document.createElement('canvas'); c.width = 60; c.height = 40; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 60, 40);
      const d = g.getImageData(0, 0, 60, 40).data, visti = new Set(); for (let i = 0; i < d.length; i += 4) if (d[i + 3] > 200) visti.add([d[i] >> 4, d[i + 1] >> 4, d[i + 2] >> 4].join()); return visti.size;
    }, fs.readFileSync(await png.path()).toString('base64'));
    if (colori < 20) throw new Error('l’immagine salvata è vuota (' + colori + ' colori)'); });
  await ctx.close();
}

async function bundleCheck(){
  const { ctx, page } = await newPage({ viewport:{ width:800, height:600 } }, 'file-html');
  await page.goto(BASE, { waitUntil:'load' }); await ready(page);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout:120000 }), click(page, '#dlfile')]);
  const html = fs.readFileSync(await dl.path(), 'utf8');
  fs.writeFileSync(path.join(OUT, 'piantina-via-verona.html'), html);
  const p2 = await ctx.newPage(); p2.setDefaultTimeout(90000); const errs = [];
  p2.on('pageerror', e => errs.push(e.message));
  const cdn = []; p2.on('request', r => { if (/jsdelivr|unpkg/.test(r.url())) cdn.push(r.url()); });
  /* come un file aperto dal disco: c'è solo la pagina, ogni altro indirizzo locale non esiste */
  await ctx.route(/^http:\/\/file\.test\//, r => new URL(r.request().url()).pathname === '/' ? r.fulfill({ body:html, contentType:'text/html' }) : r.fulfill({ status:404, body:'' }));
  /* il file costruisce tutta la scena prima dell'evento «load»: su una macchina lenta senza scheda video ci vuole tempo */
  await p2.goto('http://file.test/', { waitUntil:'domcontentloaded', timeout:120000 });
  await p2.waitForLoadState('load', { timeout:120000 });
  await p2.waitForTimeout(6000);
  await p2.screenshot({ path:path.join(OUT, 'file-html.png') });
  errs.forEach(e => problems.push('file HTML scaricato: ' + e));
  /* il file deve aprirsi da solo, senza scaricare codice da internet (three.js è dentro) */
  const muri = await p2.evaluate(() => { const st = window.__piantina; return st && st.plan ? st.plan.walls.length : 0; });
  if (!muri) problems.push('file HTML scaricato: la piantina non parte');
  cdn.forEach(u => problems.push('file HTML scaricato: scarica codice da internet: ' + u));
  await ctx.close();
}

try {
  const solo = process.argv[2];         /* «npm run prova -- file» prova solo il file scaricabile */
  if (!solo || solo === 'computer') await walkthrough('computer', { viewport:{ width:1280, height:800 } });
  if (!solo || solo === 'telefono') await walkthrough('telefono', { ...devices['iPhone 13'] });
  if (!solo || solo === 'file')
    await bundleCheck().catch(e => problems.push('file HTML scaricato: ' + e.message.split('\n')[0]));
} catch(e){ problems.push('prova interrotta: ' + e.message); }
await browser.close(); server.close();
if (problems.length){ console.error('PROBLEMI TROVATI:\n- ' + problems.join('\n- ')); process.exit(1); }
console.log('Tutto a posto. Foto in ' + path.relative(process.cwd(), OUT) + '/');
