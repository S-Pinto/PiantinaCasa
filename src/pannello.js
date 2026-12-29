import { $, st } from './core.js';
import { storia } from './storia.js';

/* Il pannello: ce n'è uno solo (a destra sul computer, un foglio in basso sul telefono) e mostra una sezione alla volta.
   Quale, lo decide lo stato dell'app: prima quello che si è aperto a mano (luce, misure, mostra, versioni, impostazioni),
   poi l'area in cui si è. Chi cambia lo stato chiama aggiorna(). */

const SEZIONI = ['stanze', 'rcard', 'arreda', 'progetta', 'sheet', 'spesa', 'vpanel', 'apanel', 'mostra', 'mpanel', 'menu'];
const PULSANTE = { vpanel:'btnVar', apanel:'btnAmb', mostra:'btnMostra', mpanel:'btnMis', menu:'btnMenu' };
/* sul telefono: quanto è alto il foglio appena si apre (basso = solo il titolo, meta, pieno) */
const ALTEZZA = { stanze:'basso', progetta:'basso', spesa:'pieno', menu:'pieno' };
const pan = $('pannello'), corpo = $('corpo');
const stretto = matchMedia('(max-width:719px) and (min-height:501px), (max-width:559px)');
const ascolta = {};
let ora = /** @type {string | null | undefined} */ (undefined);

function quale(){
  if (st.velocita) return null;
  if (st.extra) return st.extra;
  if (st.editing) return st.scheda ? 'sheet' : st.area === 'progetta' ? 'progetta' : 'arreda';
  if (st.area === 'spesa') return 'spesa';
  if (st.mode === 'walk' || st.cmpId) return null;
  return st.cardOpen ? 'rcard' : 'stanze';
}
function aggiorna(){
  const q = quale();
  document.querySelectorAll('#aree button').forEach((/** @type {HTMLElement} */ b) => b.setAttribute('aria-pressed', String(b.dataset.area === st.area)));
  tastiStoria();
  document.body.dataset.area = st.area;
  if (q === ora) return;
  const prima = ora; ora = q;
  SEZIONI.forEach(id => { $(id).hidden = id !== q; });
  Object.keys(PULSANTE).forEach(id => $(PULSANTE[id]).setAttribute('aria-pressed', String(id === q)));
  pan.hidden = !q; document.body.dataset.pannello = q || '';
  if (q) altezza(q === 'arreda' && !st.stanza ? 'basso' : ALTEZZA[q] || 'meta');
  if (prima && ascolta[prima] && ascolta[prima].chiudi) ascolta[prima].chiudi();
  if (q && ascolta[q] && ascolta[q].apri) ascolta[q].apri();
  spazio();
}
/* Annulla e Ripeti: sempre in vista mentre si modifica, altrove appena c'è qualcosa da annullare */
function tastiStoria(){
  $('undo').disabled = !storia.puoAnnullare; $('redo').disabled = !storia.puoRipetere;
  $('undo').hidden = $('redo').hidden = st.velocita || st.viewOnlyFile || !(st.editing || st.area === 'spesa' || storia.puoAnnullare || storia.puoRipetere);
}
/* cosa fare quando una sezione compare o sparisce */
function registra(id, fn){ ascolta[id] = fn; }
/* apre una sezione a mano (null: torna a quella dell'area) */
function apri(id){ st.extra = id; aggiorna(); }
const chiudi = id => { if (st.extra === id) apri(null); };
const alterna = id => apri(st.extra === id ? null : id);

/* ---------- telefono: le tre altezze del foglio ---------- */
const narrowUI = () => stretto.matches;
function altezza(h){
  pan.style.height = ''; pan.dataset.h = h;
  $('sheet').dataset.collapsed = h === 'basso' ? '1' : '0';
  spazio();
  document.dispatchEvent(new Event('piantina:foglio'));      /* la casa si reinquadra nello spazio rimasto (views.js) */
}
/* quanto schermo copre il foglio: gli strumenti della vista ci stanno sopra (css) e la casa va inquadrata nel resto (views.js) */
function coperto(){ return narrowUI() && !pan.hidden ? pan.offsetHeight : 0; }
function spazio(){ corpo.style.setProperty('--foglio', coperto() + 'px'); }
new ResizeObserver(spazio).observe(pan);

let tira = null;
const teste = e => e.target.closest('#presa') || e.target.closest('.ptesta') && !e.target.closest('button,input,a');
pan.addEventListener('pointerdown', e => {
  if (!narrowUI() || !teste(e)) return;
  tira = { y:e.clientY, h:pan.offsetHeight, mosso:false, id:e.pointerId };
  try { pan.setPointerCapture(e.pointerId); } catch(_){}
});
pan.addEventListener('pointermove', e => {
  if (!tira || e.pointerId !== tira.id) return;
  const d = tira.y - e.clientY; if (!tira.mosso && Math.abs(d) < 6) return;
  if (!tira.mosso){ tira.mosso = true; if (pan.dataset.h === 'basso') pan.dataset.h = 'meta'; }
  pan.style.height = Math.max(60, Math.min(corpo.clientHeight, tira.h + d)) + 'px';
});
/* il foglio si alza appena si lascia il dito: il clic che il browser manda subito dopo cadrebbe su quello che è comparso lì sotto */
function ignoraClic(){
  const via = e => { e.stopPropagation(); e.preventDefault(); };
  window.addEventListener('click', via, { capture:true, once:true });
  setTimeout(() => window.removeEventListener('click', via, true), 350);
}
const lascia = e => {
  if (!tira || e.pointerId !== tira.id) return;
  const t = tira, H = corpo.clientHeight, h = pan.offsetHeight, su = h > t.h; tira = null;
  if (e.type === 'pointercancel'){ altezza(pan.dataset.h); return; }
  if (!t.mosso){ ignoraClic(); altezza(pan.dataset.h === 'basso' ? 'meta' : 'basso'); return; }
  /* conta dove l'ho lasciato e da che parte tiravo */
  altezza(h > H * (su ? .56 : .8) ? 'pieno' : h > H * (su ? .16 : .36) ? 'meta' : 'basso');
};
pan.addEventListener('pointerup', lascia); pan.addEventListener('pointercancel', lascia);
$('presa').addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); altezza(pan.dataset.h === 'pieno' ? 'basso' : pan.dataset.h === 'meta' ? 'pieno' : 'meta'); } });

Object.keys(PULSANTE).forEach(id => $(PULSANTE[id]).addEventListener('click', () => alterna(id)));
[['vchiudi', 'vpanel'], ['achiudi', 'apanel'], ['moschiudi', 'mostra'], ['mclose', 'mpanel'], ['menuchiudi', 'menu']].forEach(c => $(c[0]).addEventListener('click', () => chiudi(c[1])));
window.addEventListener('keydown', e => { if (e.key === 'Escape' && st.extra && $('chiedi').hidden && $('dlg').hidden){ e.stopImmediatePropagation(); apri(null); } }, true);

export { aggiorna, altezza, apri, chiudi, coperto, narrowUI, registra, tastiStoria };
