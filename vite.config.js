// Costruzione del sito con Vite (npm run build → cartella dist/).
//
// Due uscite dalla stessa sorgente:
// - il sito (dist/): pagina, codice unito e ridotto in pochi file con l'impronta nel nome, three.js preso da npm.
//   Accanto, così come sono: data/plan.json e data/modifiche.json (la piantina e le modifiche che l'app salva su GitHub), icone, manifest e sw.js
//   con l'elenco dei file da tenere offline scritto qui.
// - il file unico (dist/file/index.html, con --mode file): tutto dentro un solo HTML, three.js compreso, senza
//   la piantina. «Scarica il file HTML» lo prende e ci mette dentro la piantina (vedi buildHtml in src/storage.js).
//
// I link al manifest e alle icone hanno vite-ignore: restano con il loro nome (le icone del manifest sono indicate
// rispetto a lì) e vengono copiati così come sono.
//
// Senza costruire niente la sorgente si apre lo stesso con un server qualsiasi (npm start): index.html ha la mappa
// degli import che porta three.js dalla CDN. Vite la toglie, perché nel sito costruito three.js è già dentro il codice.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const STATICI = ['data/plan.json', 'data/modifiche.json', 'manifest.webmanifest', 'icons', 'textures'];

/* toglie la mappa degli import (three.js e il QR dalla CDN): nel sito costruito sono già nel codice */
const senzaImportmap = () => ({
  name: 'senza-importmap',
  transformIndexHtml: html => html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/, '')
});
/* nel file unico niente manifest né icone: accanto al file scaricato non ci sono */
const senzaIcone = () => ({
  name: 'senza-icone',
  transformIndexHtml: html => html.replace(/<link\b[^>]*\brel="(manifest|icon|apple-touch-icon)"[^>]*>\s*/g, '')
});

/* copia i file che restano con il loro nome e scrive sw.js con i file del sito da tenere offline */
const fileStatici = () => {
  let out;
  return {
    name: 'file-statici',
    apply: 'build',
    configResolved(c){ out = path.resolve(c.root, c.build.outDir); },
    writeBundle(_, bundle){
      for (const f of STATICI) fs.cpSync(f, path.join(out, f), { recursive:true });
      const costruiti = Object.keys(bundle).filter(f => !f.endsWith('.map'));
      const icone = fs.readdirSync('icons').map(f => 'icons/' + f);
      const shell = ['./', ...costruiti.filter(f => f !== 'index.html'), 'data/plan.json', 'data/modifiche.json', 'manifest.webmanifest', ...icone];
      /* il nome della copia cambia quando cambia il codice (non quando cambia solo la piantina):
         così il service worker nuovo butta via i file vecchi con l'impronta superata */
      const impronta = crypto.createHash('sha1').update(costruiti.sort().join('|')).digest('hex').slice(0, 10);
      let sw = fs.readFileSync('sw.js', 'utf8');
      sw = sw.replace(/const CACHE = '[^']*';/, "const CACHE = 'piantina-" + impronta + "';")
             .replace(/const SHELL = \[[\s\S]*?\];/, 'const SHELL = ' + JSON.stringify(shell) + ';');
      fs.writeFileSync(path.join(out, 'sw.js'), sw);
    }
  };
};

export default defineConfig(({ mode }) => mode === 'file' ? {
  base: './',
  publicDir: false,
  plugins: [senzaImportmap(), senzaIcone(), viteSingleFile({ removeViteModuleLoader:true })],
  build: { outDir:'dist/file', emptyOutDir:true, chunkSizeWarningLimit:4000 }
} : {
  base: './',
  publicDir: false,
  plugins: [senzaImportmap(), fileStatici()],
  build: {
    outDir: 'dist', emptyOutDir: true, sourcemap: true, chunkSizeWarningLimit: 1500,
    rollupOptions: { output: { manualChunks: id => /node_modules\/three\//.test(id) ? 'three' : undefined } }
  }
});
