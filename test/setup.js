// Prepara una pagina finta (happy-dom) con l'interfaccia di index.html, come la troverebbero i moduli nel browser.
import fs from 'node:fs';
import path from 'node:path';
const html = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'index.html'), 'utf8');
const tpl = html.match(/<template id="body-src">[\s\S]*<\/template>/)[0];
document.body.innerHTML = tpl;

/* happy-dom non disegna: textures.js prepara le trame (parquet, gres…) su un canvas già all'avvio.
   Un contesto 2D finto che accetta tutto basta, i test non guardano i pixel. */
const finto = () => new Proxy(function(){}, {
  get: (t, k) => k === 'data' ? new Uint8ClampedArray(4) : (k === 'width' || k === 'height') ? 1 : k === Symbol.toPrimitive ? () => 0 : finto(),
  apply: () => finto(),
  set: () => true
});
HTMLCanvasElement.prototype.getContext = function(){ return finto(); };
HTMLCanvasElement.prototype.toDataURL = function(){ return 'data:image/png;base64,'; };

/* niente rete nei test: le foto dei materiali (pbr.js) restano quelle disegnate a codice */
globalThis.fetch = () => Promise.reject(new Error('rete spenta nei test'));
