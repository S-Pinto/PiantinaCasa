// Collaudo prima di ogni rilascio (uso: npm run collaudo; oppure npm run collaudo -- grafica | interfaccia | passeggiata | vista | prestazioni | dati | salvataggi | telefono).
// Otto controlli, ognuno nel suo file in tools/collaudo/:
//   dati         data/plan.json coerente (codici unici, aperture dentro i muri, arredi del catalogo e dentro casa…)
//   salvataggi   niente modifiche perse fra dispositivi e schede, errori visibili, copie esportate e reimportate (GitHub finto)
//   grafica      niente farfallio: facce sovrapposte in tutta la scena e prova sull'immagine stanza per stanza
//   telefono     col dito si scorre senza spostare niente, Indietro, porte nei muri, avvisi, prova velocità
//   interfaccia  testi troncati, pulsanti coperti o fuori schermo, su 5 schermi e 17 stati dell'interfaccia
//   passeggiata  si arriva a piedi in ogni stanza e si passa da ogni porta
//   vista        camminando la luce non salta da una stanza all'altra e niente sfarfalla
//   prestazioni  chiamate di disegno, triangoli, memoria, perdite, dati scaricati, tempi di avvio e di fotogramma
// Le soglie sono in tools/collaudo/soglie.json. Il resoconto con le foto è in prova-risultati/collaudo/index.html.
// Esce con codice 1 se c'è almeno un problema (gli avvisi non bloccano).
import fs from 'node:fs';
import path from 'node:path';
import { OUT, avvia } from './collaudo/comune.mjs';
import { controlloDati } from './collaudo/dati.mjs';
import { controlloSalvataggi } from './collaudo/salvataggi.mjs';
import { controlloGrafica } from './collaudo/grafica.mjs';
import { controlloInterfaccia } from './collaudo/interfaccia.mjs';
import { controlloPasseggiata } from './collaudo/passeggiata.mjs';
import { controlloTelefono } from './collaudo/telefono.mjs';
import { controlloVista } from './collaudo/vista.mjs';
import { controlloPrestazioni } from './collaudo/prestazioni.mjs';

const soglie = JSON.parse(fs.readFileSync(new URL('./collaudo/soglie.json', import.meta.url), 'utf8'));
const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const solo = args[0], schermo = args[1];        /* es. «npm run collaudo -- interfaccia telefono» o «-- vista luce» */
const CONTROLLI = {
  dati: env => controlloDati(env),
  salvataggi: env => controlloSalvataggi(env, soglie, schermo),
  grafica: env => controlloGrafica(env, soglie),
  telefono: env => controlloTelefono(env, soglie, schermo),
  interfaccia: env => controlloInterfaccia(env, soglie, schermo),
  passeggiata: env => controlloPasseggiata(env, soglie),
  vista: env => controlloVista(env, soglie, schermo),
  prestazioni: env => controlloPrestazioni(env, soglie)
};
if (solo && !CONTROLLI[solo]){ console.error('Controlli disponibili: ' + Object.keys(CONTROLLI).join(', ')); process.exit(2); }

fs.rmSync(OUT, { recursive:true, force:true });
const env = await avvia();
const esiti = [];
for (const [nome, fn] of Object.entries(CONTROLLI)){
  if (solo && solo !== nome) continue;
  const t0 = Date.now();
  process.stdout.write(`▶ ${nome}… `);
  let r;
  try { r = await fn(env); } catch(e){ r = { nome, problemi:['controllo interrotto: ' + e.message], avvisi:[], misure:[], foto:[], dettagli:{} }; }
  r.secondi = Math.round((Date.now() - t0) / 1000);
  console.log(r.problemi.length ? `${r.problemi.length} problemi` : 'ok', r.avvisi.length ? `(${r.avvisi.length} avvisi)` : '', `· ${r.secondi} s`);
  r.problemi.forEach(p => console.log('  - ' + p));      /* subito: se il collaudo viene interrotto si sa già cosa non va */
  esiti.push(r);
}
await env.chiudi();

/* ---------- resoconto: in console e in una pagina con le foto ---------- */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;' }[c]));
let html = `<!doctype html><meta charset="utf-8"><title>Collaudo della piantina</title>
<style>body{font:15px/1.45 system-ui,sans-serif;max-width:1100px;margin:24px auto;padding:0 16px;color:#222}
h2{margin-top:36px;border-bottom:2px solid #ddd;padding-bottom:4px}.ok{color:#18794e}.ko{color:#c62828}.av{color:#b26a00}
table{border-collapse:collapse;margin:8px 0}td,th{padding:4px 10px;border-bottom:1px solid #eee;text-align:left}td.n{text-align:right;font-variant-numeric:tabular-nums}
li{margin:3px 0}img{max-width:100%;border:1px solid #ddd;margin:6px 0}details{margin:8px 0}</style>
<h1>Collaudo della piantina</h1><p>${new Date().toLocaleString('it-IT')}</p>`;
let totale = 0;
for (const r of esiti){
  totale += r.problemi.length;
  html += `<h2>${esc(r.nome)} <span class="${r.problemi.length ? 'ko' : 'ok'}">${r.problemi.length ? '✗ ' + r.problemi.length + ' problemi' : '✓ a posto'}</span></h2>`;
  if (r.misure.length) html += '<table><tr><th>Misura</th><th>Valore</th><th>Soglia</th><th></th></tr>' + r.misure.map(m =>
    `<tr><td>${esc(m.nome)}</td><td class="n">${esc(m.valore)}</td><td class="n">${m.soglia !== undefined ? esc(m.soglia) : ''}</td><td>${m.ok === false ? '<span class="ko">oltre</span>' : ''} ${esc(m.nota || '')}</td></tr>`).join('') + '</table>';
  if (r.problemi.length) html += '<h3 class="ko">Problemi</h3><ul>' + r.problemi.map(p => `<li>${esc(p)}</li>`).join('') + '</ul>';
  if (r.avvisi.length) html += `<details><summary class="av">${r.avvisi.length} avvisi</summary><ul>` + r.avvisi.map(p => `<li>${esc(p)}</li>`).join('') + '</ul></details>';
  if (r.dettagli && r.dettagli.facce && r.dettagli.facce.length) html += `<details><summary>Tutti i ${r.dettagli.facce.length} punti con facce sovrapposte</summary><table><tr><th>Dove</th><th>Materiali</th><th>Parti</th><th>cm²</th><th>mm</th><th>Punto (m)</th></tr>` +
    r.dettagli.facce.map(x => `<tr><td>${esc(x.stanza)}${x.arredo ? '<br><small>' + esc(x.arredo) + '</small>' : ''}</td><td>${esc(x.mat.join(' / '))}</td><td>${esc(x.gruppi.join(' + '))}</td><td class="n">${x.areaCm2}</td><td class="n">${x.sepMm}</td><td>${x.dove.join(' ')}</td></tr>`).join('') + '</table></details>';
  if (r.foto.length) html += `<details${r.problemi.length ? ' open' : ''}><summary>${r.foto.length} foto</summary>` + r.foto.map(f => `<p><b>${esc(f)}</b><br><img src="${esc(f)}" loading="lazy"></p>`).join('') + '</details>';
}
fs.mkdirSync(OUT, { recursive:true });
fs.writeFileSync(path.join(OUT, 'index.html'), html);
fs.writeFileSync(path.join(OUT, 'esito.json'), JSON.stringify(esiti, null, 1));

console.log('');
for (const r of esiti){
  if (!r.problemi.length) continue;
  console.log(`✗ ${r.nome}:`); r.problemi.forEach(p => console.log('  - ' + p));
}
console.log(`\nResoconto con foto: ${path.relative(process.cwd(), path.join(OUT, 'index.html'))}`);
if (totale){ console.error(`COLLAUDO NON SUPERATO: ${totale} problemi.`); process.exit(1); }
console.log('Collaudo superato.');
