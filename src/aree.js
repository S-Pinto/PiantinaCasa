import { $, st } from './core.js';
import { aggiorna, altezza, narrowUI } from './pannello.js';
import { setEditing, setLevel, setSel, setTool } from './editor.js';
import { setCompare } from './variants.js';
import { setMode } from './views.js';
import { closeCard, inquadra, riapri } from './casa.js';

/* Le quattro aree dell'app: Casa (guardare), Arreda (mobili), Spesa (prezzi), Progetta (muri, pavimenti, impianti).
   La stanza scelta (st.stanza) resta la stessa passando da un'area all'altra. */
let livello = 'pareti', prima = 'orbit';      /* ultimo livello usato in Progetta; vista da ritrovare tornando in Casa */

function vaiArea(a){
  if (st.viewOnlyFile && (a === 'arreda' || a === 'progetta')) return;
  const era = st.area; st.extra = null;
  if (a === era){
    /* di nuovo sulla stessa voce: un passo indietro verso l'inizio dell'area */
    if (st.editing){ setTool('select'); setSel(null); }
    if (a === 'casa'){ if (st.mode === 'walk') setMode('orbit'); else if (st.cardOpen) closeCard(); else if (narrowUI()) altezza($('pannello').dataset.h === 'basso' ? 'meta' : 'basso'); }
    if (a === 'arreda' && st.stanza){ st.stanza = null; inquadra(null); }
    aggiorna(); return;
  }
  if (a === 'arreda' || a === 'progetta'){
    if (!st.editing) prima = st.mode === 'plan' ? 'plan' : 'orbit';
    st.area = a;
    const l = a === 'arreda' ? 'arredi' : livello;
    if (st.editing) setLevel(l); else { st.level = l; setEditing(true); }
    if (a === 'arreda') inquadra(st.stanza); else if (era === 'arreda') inquadra(null);
  } else {
    const daModifica = st.editing, scheda = st.stanza;
    if (st.cmpId) setCompare(null);
    if (a === 'spesa') closeCard(false, true);
    st.area = a;
    if (daModifica){ setEditing(false); st.area = a; setMode(prima); }
    else if (st.mode === 'walk') setMode('orbit');
    if (a === 'casa' && scheda) riapri(scheda);
  }
  aggiorna();
}
function initAree(){
  document.querySelectorAll('#aree button').forEach((/** @type {HTMLElement} */ b) => b.addEventListener('click', () => vaiArea(b.dataset.area)));
  $('btnSalv').addEventListener('click', () => $('btnMenu').click());
  $('levels').addEventListener('click', () => { livello = st.level; });
}

export { initAree, vaiArea };
