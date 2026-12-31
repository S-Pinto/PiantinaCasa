import { differenze, ricomponi } from './link.js';
import { mergePlans, normalize, sconosciuto } from './model.js';

/* Online si mandano solo le modifiche. Nel progetto ci sono due file:
   - data/plan.json        la casa intera, riscritta di rado;
   - data/modifiche.json   { v, b, r }: i pezzi diversi (link.js) rispetto al plan.json con codice git b. È quello che l'app scrive a ogni salvataggio.
   La casa di adesso è plan.json più le modifiche. Il contenuto legato a un codice git non cambia mai: se nel frattempo plan.json è stato
   cambiato da altri (un aggiornamento del sito, un'app non ancora aggiornata) si ritrova quello di partenza e le due cose si uniscono.

   Quando le modifiche diventano tante, chi salva riscrive prima plan.json con la casa com'è già online, senza aggiungere niente di suo, e poi le
   sue modifiche rispetto a quello: se si ferma a metà, la casa che si legge è la stessa di prima. */

const FORMATO = 1;
/* oltre questi caratteri si riscrive plan.json. Una pagina che si chiude può mandare 64 KB: resta posto per l'ultima modifica */
const TANTE = 16000;

/** @returns {{ b:string, r:(string | number[])[] } | null} null se non ci sono modifiche */
function leggiModifiche(testo){
  if (!testo) return null;
  const o = JSON.parse(testo);
  if (o && o.v > FORMATO) throw Object.assign(new Error('modifiche scritte da una versione più nuova dell’app'), { vecchia:true });
  if (!o || !Array.isArray(o.r)) throw new Error('modifiche non valide');
  if (!o.b) return null;
  if (!/^[0-9a-f]{40,64}$/.test(o.b)) throw new Error('codice non valido');
  return o;
}
/** @param {{ sha:string, testo:string }} piano il plan.json che c'è online @param {string} testo la casa da salvare (planToJson) */
function scriviModifiche(piano, testo){ return JSON.stringify({ v:FORMATO, b:piano.sha, r:differenze(piano.testo, testo) }) + '\n'; }

/** La casa di adesso.
    @param {{ sha:string, testo:string }} piano @param {string} modifiche testo di modifiche.json ('' se non c'è)
    @param {(sha:string) => Promise<string>} prendi il file con quel codice git
    @returns {Promise<{ pianta:any, ignoto:string, testo:string }>} testo: vuoto se è nata da un'unione; ignoto: cosa questa versione dell'app non conosce */
async function componi(piano, modifiche, prendi){
  const m = leggiModifiche(modifiche), una = JSON.parse(piano.testo);
  if (!m) return { pianta:una, ignoto:sconosciuto(una) || '', testo:piano.testo };
  const base = m.b === piano.sha ? piano.testo : await prendi(m.b), testo = ricomponi(base, m.r), loro = JSON.parse(testo);
  if (m.b === piano.sha) return { pianta:loro, ignoto:sconosciuto(loro) || '', testo };
  /* sullo stesso campo vale plan.json: lì una modifica è voluta */
  return { pianta:mergePlans(normalize(JSON.parse(base)), normalize(una), normalize(loro)), ignoto:sconosciuto(una) || sconosciuto(loro) || '', testo:'' };
}

export { TANTE, componi, leggiModifiche, scriviModifiche };
