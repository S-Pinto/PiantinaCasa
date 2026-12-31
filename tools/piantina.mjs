// npm run piantina: porta dentro data/plan.json le modifiche salvate dall'app (data/modifiche.json) e svuota quel file.
// Serve prima di cambiare la casa a mano o dal codice: da solo, plan.json è rimasto all'ultima volta che è stato riscritto per intero.
// Con «-- --prova» dice solo cosa farebbe. I file di partenza li prende dalla storia di git: se mancano, prima «git fetch origin main».
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { Window } from 'happy-dom';

/* i moduli dell'app vogliono una pagina: ne basta una finta, come nei test */
const w = new Window({ url:'http://localhost/' });
for (const k of Object.getOwnPropertyNames(w)) if (!(k in globalThis)) Object.defineProperty(globalThis, k, { configurable:true, writable:true, value:typeof w[k] === 'function' && !/^[A-Z]/.test(k) ? w[k].bind(w) : w[k] });
globalThis.window = w; globalThis.document = w.document;
process.chdir(new URL('..', import.meta.url).pathname);
await import('../test/setup.js');
const { componi, leggiModifiche } = await import('../src/delta.js'), { codiceGit } = await import('../src/link.js');
const { normalize, planToJson } = await import('../src/model.js');

const PIANO = 'data/plan.json', MODIFICHE = 'data/modifiche.json';
const testo = fs.readFileSync(PIANO, 'utf8'), modifiche = fs.readFileSync(MODIFICHE, 'utf8');
if (!leggiModifiche(modifiche)) console.log('Niente da unire: ' + PIANO + ' è già la casa di adesso.');
else {
  const r = await componi({ sha:await codiceGit(testo), testo }, modifiche, async sha => execFileSync('git', ['cat-file', 'blob', sha], { maxBuffer:1e8 }).toString());
  if (r.ignoto) throw new Error('la piantina contiene cose che questo codice non conosce: ' + r.ignoto);
  const p = normalize(r.pianta);
  if (!process.argv.includes('--prova')){ fs.writeFileSync(PIANO, planToJson(p)); fs.writeFileSync(MODIFICHE, '{"v":1,"b":"","r":[]}\n'); }
  console.log((process.argv.includes('--prova') ? 'Da unire: ' : 'Unite: ') + 'la casa ha ' + p.walls.length + ' muri e ' + p.variants.length + ' versioni.');
}
await w.happyDOM.close();
process.exit(0);
