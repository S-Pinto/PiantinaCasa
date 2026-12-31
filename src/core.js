/* Costanti, stato condiviso e piccole utilità usate da tutti i moduli. */

/* L’interfaccia vive in un <template> inerte: la copio nella pagina e tengo l’originale intatto,
   così posso rigenerare il documento quando salvo la piantina in un file HTML. */
(function(){ const t = /** @type {HTMLTemplateElement} */ (document.getElementById('body-src')); document.body.insertBefore(t.content.cloneNode(true), document.body.firstChild); })();

/* Misure: tutto è espresso in pixel della piantina originale (x a destra, y in basso, nord in alto).
   1 px = 4 cm. */
const S = 0.04, CX = 366, CY = 195;
const H = 3.0, SILL = 0.9, HEAD = 2.1;
/* pozzo della scala condominiale che scende (px della piantina): accanto all’ascensore, lato ovest del vano */
const WELL = { x0:297.8, x1:336.8, y0:42, y1:132 };      /* altezza dei soffitti dalla planimetria catastale: 3,00 m */
const X = px => (px - CX) * S;
const Z = py => (py - CY) * S;
/* altezza da terra del bordo di sopra e di sotto di un'apertura, in metri: quelle di sempre se non sono state cambiate */
const sopraAp = o => o.h || HEAD, sottoAp = o => o.t === 'win' ? o.z || SILL : 0;
const clamp = (v,a,b) => Math.max(a, Math.min(b, v));
/** Elemento della pagina per id (any: ogni pannello usa le proprietà del suo tipo, input, canvas, dialog…)
    @type {(id: string) => any} */
const $ = id => document.getElementById(id);

function pointInPoly(x, y, pts){
  let inside = false;
  for (let i=0, j=pts.length-1; i<pts.length; j=i++){
    const xi = pts[i][0], yi = pts[i][1], xj = pts[j][0], yj = pts[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
/* ---------- geometria 2D ---------- */
function segDist(px,py,x1,y1,x2,y2){
  const dx = x2-x1, dy = y2-y1, l2 = dx*dx + dy*dy;
  let t = l2 ? ((px-x1)*dx + (py-y1)*dy) / l2 : 0; t = clamp(t,0,1);
  return Math.hypot(px - (x1+t*dx), py - (y1+t*dy));
}
function polyArea(pts){ let a = 0; for (let i=0,j=pts.length-1;i<pts.length;j=i++) a += (pts[j][0]+pts[i][0])*(pts[j][1]-pts[i][1]); return Math.abs(a/2); }
function isRectPts(pts){
  if (pts.length !== 4) return false;
  const xs = [...new Set(pts.map(p => Math.round(p[0]*100)))], ys = [...new Set(pts.map(p => Math.round(p[1]*100)))];
  return xs.length === 2 && ys.length === 2;
}
const byId = (arr, id) => arr.find(x => x.id === id);
const clone = o => JSON.parse(JSON.stringify(o));

/* Stato condiviso fra i moduli (un modulo ES non può riassegnare le variabili di un altro) */
const st = {
  plan: null,            // la piantina in uso (vedi model.js)
  mode: 'orbit',         // 'orbit' | 'plan' | 'walk'
  editing: false,
  tool: 'select', sel: null, wset: null, stack: null, drag: null, draft: null, finishSide: 'both',
  needRebuild: /** @type {boolean | 'furn' | 'arredi'} */ (false), overlayDirty: false,
  cmpId: null,           // versione mostrata nel confronto affiancato
  tween: null,           // animazione della camera
  yaw: Math.PI, pitch: 0,
  lowTarget: 1, roomFocus: false, cardOpen: false, showFurn: true, editLow: true, wallFurn: false, furnType: 'divano',
  ospite: /** @type {import('./link.js').Ospite | null} */ (null),   // aperta da un link solo da guardare (link.js); allora viewOnlyFile è true
  viewOnlyFile: false, publishedTs: 0, publishedJson: '', pubIncerta: false,
  planKey: '',           // identifica la piantina pubblicata (per i salvataggi locali)
  artifactApi: null,     // null = non ancora noto, false = non disponibile
  rev: 0,                // cresce a ogni ricostruzione della scena
  shadowDirty: /** @type {boolean | 'finestre'} */ (true),     // le ombre vanno ricalcolate al prossimo fotogramma ('finestre': solo quelle della luce dalle finestre)
  redraw: 12,            // fotogrammi ancora da disegnare: se la scena è ferma non ridisegno (all’avvio ne bastano pochi)
  fastMotion: false,     // su schede video lente, mentre la camera si muove salto l’occlusione ambientale
  velocita: false,       // prova velocità in corso (velocita.js)
  quartiere: false,      // palazzi e strade intorno anche in 3D (scelta in Mostra)
  vuoto: false,          // niente quartiere: la casa sta su un fondo di colore pieno
  area: 'casa',          // 'casa' | 'arreda' | 'spesa' | 'progetta' (aree.js)
  stanza: /** @type {string | null} */ (null),     // stanza su cui si lavora, la stessa in Casa e in Arreda
  extra: /** @type {string | null} */ (null),      // pannello aperto a mano sopra quello dell'area (pannello.js)
  livello: 'pareti',     // ultimo livello usato in Progetta
  cmpStanza: /** @type {string | null} */ (null),  // stanza inquadrata nel confronto (null: tutta la casa)
  vista3: false,         // in Arreda: si lavora in 3D (vista3.js) invece che dall'alto
  nascosti: /** @type {Set<string> | null} */ (null),   // arredi tolti dalla vista perché appesi ai muri abbassati
  nuova: null,          // porta o finestra che un clic metterebbe: { k, w, op }
  anteprima: null,       // mobile del catalogo non ancora posato, nel punto in cui finirebbe
  legame: '', pari: false,   // a cosa si è agganciato il mobile che si muove; stesso spazio ai due lati
  colDito: false,        // l'ultimo tocco in modifica era un dito
  scheda: false          // in modifica: c'è una scheda da mostrare (elemento scelto o catalogo)
};

export { $, CX, CY, H, HEAD, S, SILL, WELL, X, Z, byId, clamp, clone, isRectPts, pointInPoly, polyArea, segDist, sopraAp, sottoAp, st };
