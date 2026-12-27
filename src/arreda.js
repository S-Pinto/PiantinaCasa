import { $, st } from './core.js';
import { activeVar } from './model.js';
import { revealSel, setSel, setTool } from './editor.js';
import { cardRooms, furnIn, inquadra, roomLabel } from './casa.js';
import { daComprare, eur, gruppi, quanti, riga, rigaArredi } from './elenchi.js';
import { registra } from './pannello.js';
import { vaiArea } from './aree.js';

/* Arreda: si sceglie una stanza e si vedono i suoi arredi. Toccandone uno, qui o sulla pianta, si apre la sua scheda. */
let visto = '';
function scegli(id){ st.stanza = id; inquadra(id); riempi(); }
function riempi(){
  if (!st.plan) return;
  const f = st.stanza && st.plan.floors.find(q => q.id === st.stanza);
  visto = st.rev + '|' + (f ? f.id : '');
  const ul = $('arlista'); ul.textContent = '';
  $('arprec').hidden = !f;
  if (!f){
    $('artit').textContent = 'Arreda';
    $('arsub').textContent = 'Versione «' + activeVar(st.plan).name + '». Scegli una stanza o tocca un arredo sulla pianta.';
    cardRooms().forEach(q => ul.append(riga({ nome:roomLabel(q), sotto:quanti(furnIn(q).length), freccia:true, fn:() => scegli(q.id) })));
    return;
  }
  const fl = furnIn(f), p = daComprare(fl);
  $('artit').textContent = roomLabel(f);
  $('arsub').textContent = quanti(fl.length) + (p ? ' · ' + eur(p) : '');
  gruppi(fl).forEach(g => {
    let i = -1;      /* più pezzi uguali: ogni tocco passa al successivo */
    ul.append(rigaArredi(g, () => { i = (i + 1) % g.length; setSel({ type:'furn', id:g[i].id }); revealSel(); }));
  });
}
registra('arreda', { apri:riempi });
$('artutte').addEventListener('click', () => scegli(null));
$('aradd').addEventListener('click', () => setTool('furn'));
$('arvedi').addEventListener('click', () => vaiArea('casa'));

function arredaFrame(){ if (!$('arreda').hidden && !st.drag && visto !== st.rev + '|' + (st.stanza || '')) riempi(); }

export { arredaFrame };
