import { $, st } from './core.js';
import { chiedi, el } from './dom.js';
import { conVersione } from './model.js';
import { flash, mutate } from './editor.js';
import { quanti, riga } from './elenchi.js';
import * as salvataggi from './storage.js';

/* «Torna a com'era»: l'elenco dei salvataggi per tutti i dispositivi, dal più recente. Sceglierne uno rimette la casa di quel
   momento come una modifica qualsiasi: si può annullare, e i salvataggi venuti dopo restano nell'elenco. */

/** @typedef {{ id:string, quando:number, dispositivo:string, app:boolean }} Salvataggio */
/** @type {{ elencoSalvataggi?:(pagina?:number) => Promise<Salvataggio[]>, piantinaDel?:(id:string) => Promise<any> }} */
const { elencoSalvataggi, piantinaDel } = /** @type {any} */ (salvataggi);
const PAUSA = 30 * 60000, PER_PAGINA = 30;

/** Mentre si arreda l'app salva ogni pochi secondi: di ogni sessione (stesso dispositivo, pause sotto la mezz'ora) basta l'ultimo.
    @param {Salvataggio[]} l dal più recente */
function sessioni(l){
  const out = [];
  l.forEach(s => { const u = out[out.length - 1]; if (u && u.app && s.app && u.dispositivo === s.dispositivo && u.da - s.quando < PAUSA){ u.da = s.quando; u.n++; } else out.push({ ...s, da:s.quando, n:1 }); });
  return out;
}
function giorno(ts, ora = Date.now()){
  const g = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); }, n = Math.round((g(ora) - g(ts)) / 864e5);
  return n === 0 ? 'Oggi' : n === 1 ? 'Ieri' : new Date(ts).toLocaleDateString('it-IT', { weekday:'long', day:'numeric', month:'long' });
}
const alle = ts => new Date(ts).toLocaleTimeString('it-IT', { hour:'2-digit', minute:'2-digit' });

async function torna(s){
  let p; try { p = await piantinaDel(s.id); } catch(e){ console.warn('Salvataggio non letto', e); flash('Non riesco a leggere quel salvataggio. Riprova fra poco.', 4000); return; }
  const n = conVersione(p, st.plan.active), quando = giorno(s.quando).toLowerCase() + ' alle ' + alle(s.quando);
  const testo = 'Allora c’erano ' + n.variants.length + ' versioni e, in quella che guardi, ' + quanti(n.furniture.length) + ' (adesso ' + st.plan.furniture.length + '). La casa torna com’era su tutti i dispositivi. Subito dopo puoi annullare.';
  if (!await chiedi('Tornare alla casa di ' + quando + '?', testo, 'Torna a com’era')) return;
  st.sel = null; mutate(() => { st.plan = n; });
  flash('La casa è tornata com’era ' + quando + '. Per ripensarci tocca Annulla.', 5000);
}
let letti = [], pagina = 0, giro = 0;
async function carica(){
  const io = giro, altri = /** @type {HTMLButtonElement} */ ($('ripaltri')), nota = $('ripnota'); altri.disabled = true; nota.hidden = false; nota.textContent = 'Leggo i salvataggi…';
  try {
    const l = await elencoSalvataggi(pagina + 1); if (io !== giro) return;
    pagina++; letti = letti.concat(l); mostra(); altri.hidden = l.length < PER_PAGINA; nota.hidden = letti.length > 0; nota.textContent = 'Ancora nessun salvataggio.';
  } catch(e){ if (io === giro) nota.textContent = navigator.onLine === false ? 'Serve la connessione per leggere i salvataggi.' : 'Non riesco a leggere i salvataggi. Riprova fra poco.'; }
  finally { altri.disabled = false; }
}
function mostra(){
  const box = $('riplista'); box.textContent = ''; let ultimo = '', ul;
  sessioni(letti).forEach((s, i) => {
    const g = giorno(s.quando); if (g !== ultimo){ ultimo = g; ul = el('ul', 'righe'); box.append(el('p', 'sl', g), ul); }
    ul.append(riga({ nome:alle(s.quando), sotto:s.app ? 'Dall’app' + (s.dispositivo ? ' (' + s.dispositivo + ')' : '') : 'Aggiornamento del progetto', nota:i ? '' : 'L’ultimo', freccia:true, fn:() => torna(s) }));
  });
}
/** @type {HTMLDetailsElement} */ (/** @type {any} */ ($('ripristina'))).addEventListener('toggle', () => { giro++; letti = []; pagina = 0; $('riplista').textContent = ''; $('ripaltri').hidden = true; if (/** @type {any} */ ($('ripristina')).open) carica(); });
$('ripaltri').addEventListener('click', carica);
/** all'avvio: solo sul sito, dove i salvataggi ci sono */
function initRipristina(){ $('ripristina').hidden = !elencoSalvataggi || st.viewOnlyFile || !salvataggi.ghAvailable(); }

export { giorno, initRipristina, sessioni };
