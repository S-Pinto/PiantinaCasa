/* Fluidità: se la scheda video non ce la fa (telefoni), mentre ci si muove disegno con meno pixel, e appena ci si ferma
   torno alla risoluzione piena. Ogni telefono trova da solo il suo livello e lo ricorda.
   Qui c'è solo la decisione, senza scena 3D, così si prova con npm test; chi disegna è main.js con ambiente.js. */

/* pixel: quanto della densità di punti della qualità scelta; specchio: quanto del riflesso sul pavimento (0 = spento) */
const LIVELLI = [{ pixel:1, specchio:1 }, { pixel:.8, specchio:.75 }, { pixel:.66, specchio:.6 }, { pixel:.55, specchio:0 }];
const FINESTRA = 16, LENTO = 22, FLUIDO = 17.6, PROVA = 300;      /* fotogrammi guardati; ms oltre cui si scende e sotto cui si può risalire; fotogrammi fluidi prima di riprovare */

function creaFluidita(ricordo){
  const f = {
    liv: ricordo && LIVELLI[ricordo.liv] ? ricordo.liv : 0,
    fermo: !!(ricordo && ricordo.fermo),      /* già provato a risalire senza riuscirci: resto qui */
    prima: 0, risalito: false, buoni: 0, salta: 0, t: /** @type {number[]} */ ([])
  };
  return {
    get livello(){ return f.liv; },
    get valori(){ return LIVELLI[f.liv]; },
    ricordo: () => ({ liv:f.liv, fermo:f.fermo }),
    /** tempo fra due fotogrammi consecutivi in movimento; true se il livello è cambiato
        @param {number} ms */
    tempo(ms){
      if (f.salta > 0){ f.salta--; return false; }      /* appena cambiato livello: i primi fotogrammi non contano */
      f.t.push(ms); if (f.t.length < FINESTRA) return false;
      const m = f.t.sort((a, b) => a - b)[FINESTRA >> 1]; f.t = [];      /* la mediana ignora un singolo intoppo */
      if (m > LENTO){
        f.buoni = 0;
        if (!f.liv) f.prima = m;
        if (f.liv === LIVELLI.length - 1){
          /* con molti meno pixel il tempo è rimasto uguale: non sono i pixel (per esempio il risparmio energetico
             dell'iPhone, che ferma tutto a 30 al secondo). Tanto vale vedere bene. */
          if (f.prima && m > f.prima * .93){ f.liv = 0; f.fermo = false; f.salta = Infinity; return true; }
          return false;
        }
        if (f.risalito) f.fermo = true;
        f.liv = Math.min(LIVELLI.length - 1, f.liv + (m > 45 ? 2 : 1)); f.salta = 4; return true;
      }
      if (m < FLUIDO){
        f.buoni += FINESTRA;
        if (f.liv && !f.fermo && f.buoni >= PROVA){ f.liv--; f.buoni = 0; f.risalito = true; f.salta = 4; return true; }
      } else f.buoni = 0;
      return false;
    }
  };
}
/* L'occlusione ambientale (le ombre morbide negli angoli) ridisegna tutta la scena una seconda volta: dove la scheda video non regge,
   mentre ci si muove la salto. Decido vista per vista, perché dall'alto pesa più che in passeggiata, e sulla media di mezzo secondo:
   prima bastava un solo intoppo per spegnerla ovunque, e senza intoppi restava accesa anche a 48 fotogrammi al secondo. */
const MEZZO = 30, FATICA = 19.5;      /* fotogrammi guardati; ms di media oltre cui la salto (60 al secondo = 16,7) */
function creaOcclusione(){
  const viste = /** @type {Record<string, { t:number[], salta:boolean }>} */ ({});
  return {
    /** tempo fra due fotogrammi in movimento in una vista; un singolo intoppo conta al massimo 50 ms
        @param {string} vista @param {number} ms */
    tempo(vista, ms){
      const v = viste[vista] || (viste[vista] = { t:[], salta:false });
      if (v.salta) return;
      v.t.push(Math.min(ms, 50)); if (v.t.length > MEZZO) v.t.shift();
      if (v.t.length === MEZZO && v.t.reduce((a, b) => a + b, 0) / MEZZO > FATICA) v.salta = true;
    },
    /** @param {string} vista */
    salta:vista => !!(viste[vista] && viste[vista].salta)
  };
}
/* i conti della prova velocità: mediana, 95%, peggiore, fotogrammi al secondo e quanti intoppi (oltre 50 ms si vedono)
   @param {number[]} tempi ms fra un fotogramma e il successivo */
function riassumi(tempi){
  if (!tempi.length) return { n:0, fps:0, mediana:0, p95:0, peggiore:0, lenti:0 };
  const t = [...tempi].sort((a, b) => a - b), n = t.length;
  return { n, fps:1000 * n / t.reduce((a, b) => a + b, 0), mediana:t[n >> 1], p95:t[Math.min(n - 1, Math.floor(n * .95))], peggiore:t[n - 1], lenti:t.filter(v => v > 50).length };
}
export { LIVELLI, creaFluidita, creaOcclusione, riassumi };
