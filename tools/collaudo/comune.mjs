// Pezzi in comune ai controlli del collaudo: piccolo server per i file del sito, browser senza finestra,
// pagina pronta all'uso (three.js dalla cartella node_modules, grafica leggera) e raccolta dei risultati.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const OUT = process.env.COLLAUDO_OUT || path.join(ROOT, 'prova-risultati', 'collaudo');      /* cartelle diverse per far girare più parti insieme */
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const require = createRequire(path.join(ROOT, 'package.json'));
export const { chromium, devices } = require('playwright');

/* Schermi su cui provare l'interfaccia: computer, portatile piccolo, telefono grande e piccolo, telefono in orizzontale */
export const SCHERMI = {
  computer:          { viewport:{ width:1280, height:800 } },
  portatile:         { viewport:{ width:1024, height:640 } },
  telefono:          { ...devices['iPhone 13'] },
  'telefono-piccolo': { ...devices['Galaxy S8'] },            /* 360 × 740 */
  'telefono-orizzontale': { ...devices['iPhone 13 landscape'] }
};

const TYPES = { '.html':'text/html', '.js':'text/javascript', '.mjs':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.png':'image/png', '.svg':'image/svg+xml', '.webmanifest':'application/manifest+json', '.ico':'image/x-icon' };

export async function avvia(){
  fs.mkdirSync(OUT, { recursive:true });
  const bytes = { tot:0 };
  const server = http.createServer((req, res) => {
    const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = path.join(ROOT, u === '/' ? 'index.html' : u);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()){ res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type':TYPES[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(res);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  /* CHROMIUM=/percorso/chrome per usare un browser già installato invece di quello scaricato da Playwright */
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
    args:['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc']
  });
  return { base:'http://127.0.0.1:' + server.address().port + '/', browser, bytes,
    chiudi: async () => { await browser.close(); server.close(); } };
}

/* Una pagina nuova della piantina. qualita: 'bassa' | 'media' | 'alta' (salvata come se l'avesse scelta l'utente). */
export async function apri(env, schermo, { qualita = 'bassa', errori } = {}){
  const ctx = await env.browser.newContext({ ...schermo, serviceWorkers:'block' });
  const peso = { byte:0, file:0 };
  await ctx.route(/cdn\.jsdelivr\.net\/npm\/three@[^/]+\/(.*)$/, r => {
    const m = r.request().url().match(/three@[^/]+\/(.*)$/), f = path.join(THREE_DIR, m[1]);
    if (fs.existsSync(f)) r.fulfill({ path:f, contentType:'text/javascript' }); else r.abort();
  });
  /* il font vero (Figtree) da Google Fonts: con il font di riserva del sistema le misure dei testi cambiano
     da una macchina all'altra e il controllo dei testi tagliati non sarebbe affidabile */
  await ctx.addInitScript(q => { try { localStorage.setItem('piantina-ambiente', JSON.stringify({ quality:q, v:2 })); } catch(e){} }, qualita);
  ctx.setDefaultTimeout(90000);      /* vale anche per le schede aperte dopo: su una macchina lenta 30 secondi non bastano */
  const page = await ctx.newPage();
  page.on('response', async r => { try { const b = await r.body(); peso.byte += b.length; peso.file++; } catch(e){} });
  if (errori){
    page.on('pageerror', e => errori.push('errore nella pagina: ' + e.message));
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errori.push(m.text()); });
  }
  return { ctx, page, peso };
}

/* la piantina è caricata e la scena è partita */
export const pronta = (page, attesa = 2500) => page.waitForFunction(() => import('./src/core.js').then(m => !!(m.st.plan && m.st.rev > 0)),
  null, { timeout:90000, polling:250 }).then(() => page.waitForTimeout(attesa));
export const clic = (page, sel) => page.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error('manca ' + s); e.click(); }, sel);
/* fine delle animazioni della camera e qualche fotogramma per assestarsi */
export const ferma = (page, ms = 1200) => page.evaluate(() => import('./src/core.js').then(m => { if (m.st.tween) m.st.tween.t = 1; m.st.redraw = 30; })).then(() => page.waitForTimeout(ms));

/* Risultato di un controllo: problemi (bloccano il rilascio), avvisi (da guardare) e numeri per il resoconto. */
export function esito(nome){
  return { nome, problemi:[], avvisi:[], misure:[], foto:[], dettagli:{} };
}
