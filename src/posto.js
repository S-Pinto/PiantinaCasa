import { st } from './core.js';
import { riapri } from './casa.js';
import { vaiArea } from './aree.js';

/* Riaprendo l'app si torna dov'eri: stessa area e stessa stanza. Resta su questo dispositivo, non è un dato della casa. */
const POSTO_KEY = 'piantina-posto', AREE = ['casa', 'arreda', 'spesa', 'progetta'];
let scritto = '', pronto = false;

function tornaDovEri(){
  if (!st.viewOnlyFile){
    let p = null; try { p = JSON.parse(localStorage.getItem(POSTO_KEY)); } catch(_){}
    const f = p && st.plan.floors.find(q => q.id === p.s);
    if (p && AREE.includes(p.a)){
      if (p.a === 'casa'){ if (f) riapri(f.id); } else { st.stanza = f ? f.id : null; vaiArea(p.a); }
    }
  }
  pronto = true;
}
/* nel ciclo di disegno: scrive solo quando si cambia posto */
function postoFrame(){
  if (!pronto || st.viewOnlyFile || st.velocita) return;
  const k = JSON.stringify({ a:st.area, s:st.stanza || undefined }); if (k === scritto) return;
  scritto = k; try { localStorage.setItem(POSTO_KEY, k); } catch(_){}
}

export { postoFrame, tornaDovEri };
