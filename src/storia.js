import { mergePlans, normalize } from './model.js';

/* Annulla / Ripeti. Ogni passo è una copia intera della piantina (testo JSON).
   Quando arrivano modifiche da un altro dispositivo le copie di prima non le contengono: tornare indietro
   le cancellerebbe, qui e per tutti. Ricordo gli arrivi (base → nuova) e li unisco alla copia solo nel momento
   in cui serve: così Annulla toglie quello che hai fatto tu e lascia quello che è arrivato dagli altri. */

const MAX_PASSI = 150;
function creaStoria(){
  const indietro = [], avanti = [];
  let arrivi = [];                                      /* { base, nuova } in JSON */
  const passo = json => ({ json, n:arrivi.length });    /* n: quanti arrivi la copia comprende già */
  const riprendi = p => arrivi.slice(p.n).reduce(
    (q, a) => mergePlans(normalize(JSON.parse(a.base)), q, normalize(JSON.parse(a.nuova))), normalize(JSON.parse(p.json)));
  return {
    /** prima di una modifica: la piantina com'era */
    ricorda(json){ indietro.push(passo(json)); if (indietro.length > MAX_PASSI) indietro.shift(); avanti.length = 0; },
    /** è arrivata una piantina da un altro dispositivo: base è l'ultima che avevamo in comune */
    arrivo(base, nuova){ if (indietro.length || avanti.length) arrivi.push({ base, nuova }); else arrivi = []; },
    /** la piantina a cui tornare (null se non c'è niente da annullare); ora è quella di adesso */
    annulla(ora){ const p = indietro.pop(); if (!p) return null; avanti.push(passo(ora)); return riprendi(p); },
    ripeti(ora){ const p = avanti.pop(); if (!p) return null; indietro.push(passo(ora)); return riprendi(p); },
    get puoAnnullare(){ return indietro.length > 0; },
    get puoRipetere(){ return avanti.length > 0; }
  };
}
const storia = creaStoria();

export { creaStoria, storia };
