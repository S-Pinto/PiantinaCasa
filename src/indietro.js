import { $, st } from './core.js';
import { annullaDomanda } from './dom.js';
import { setEditing, setSel, setTool } from './editor.js';
import { setCompare, toggleMenu, toggleVar } from './variants.js';
import { interrompi } from './velocita.js';
import { setMode } from './views.js';

/* Tasto Indietro del telefono (e del browser): chiude un livello alla volta, dalla finestra più in alto fino alla modifica e alla
   passeggiata, e solo quando non c'è più niente di aperto esce dall'app. Finché c'è qualcosa di aperto tengo nella
   cronologia una voce in più: Indietro toglie quella, e io chiudo un livello. */
const aperto = id => !$(id).hidden, preme = id => () => $(id).click();
/** dal più in alto al più in basso: [è aperto?, chiudilo]
    @type {[() => boolean, () => void][]} */
const LIVELLI = [
  [() => aperto('chiedi'), annullaDomanda],
  [() => st.velocita, () => interrompi()],
  [() => aperto('velor'), preme('velochiudi')],
  [() => st.foto, preme('fotoExit')],
  [() => aperto('dlg'), preme('dlgclose')],
  [() => aperto('qty'), preme('qtyclose')],
  [() => aperto('spesa'), preme('spesaclose')],
  [() => aperto('home'), preme('hclose')],
  [() => aperto('menu'), () => toggleMenu(false)],
  [() => aperto('vpanel'), () => toggleVar(false)],
  [() => aperto('sysmenu'), preme('btnSys')],
  [() => aperto('apanel'), preme('btnAmb')],
  [() => st.pano, preme('panoExit')],
  [() => !!st.cmpId, () => setCompare(null)],
  [() => st.editing && st.tool !== 'select', () => setTool('select')],
  [() => st.editing && !!st.sel, () => setSel(null)],
  [() => st.editing, () => setEditing(false)],
  [() => aperto('rcard'), preme('rcclose')],
  [() => aperto('mpanel'), preme('mclose')],
  [() => st.mode === 'walk', () => setMode('orbit')]
];
const inCima = () => LIVELLI.find(l => l[0]());
let voce = false;                                        /* la voce in più è nella cronologia */
function indietroFrame(){
  if (voce || !inCima()) return;
  try { history.pushState({ piantina:1 }, ''); voce = true; } catch(e){ voce = true; }      /* dentro una pagina che non lo permette: pazienza */
}
function initIndietro(){
  voce = !!(history.state && history.state.piantina);
  window.addEventListener('popstate', () => {
    if (/[#&]collega=/.test(location.hash)) return;
    if (!voce) return;
    voce = false;
    const l = inCima();
    if (l) l[1](); else history.back();                  /* era già tutto chiuso: esco davvero */
  });
}

export { indietroFrame, initIndietro };
