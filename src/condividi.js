import { $, st } from './core.js';
import { avviso } from './dom.js';
import { flash } from './editor.js';
import { impacca, leggiLink, scriviLink } from './link.js';
import { normalize, planToJson } from './model.js';
import { registra } from './pannello.js';
import { fileOnline, ghAvailable, inPari, senzaPrezzi } from './storage.js';

/* «Fai vedere la casa»: prepara il link solo da guardare (link.js) e lo manda. Chi lo apre non collega niente. */
let giro = 0;
const quando = ts => new Date(ts).toLocaleString('it-IT', { day:'numeric', month:'long', hour:'2-digit', minute:'2-digit' });

async function prepara(){
  const io = ++giro, prezzi = $('fvPrezzi').checked;
  $('fvManda').disabled = $('fvCopia').disabled = true; $('fvLink').value = ''; $('fvApri').removeAttribute('href');
  $('fvNota').textContent = 'Preparo il link…';
  let link, nota;
  try {
    const pagina = location.origin + location.pathname, online = await inPari();
    if (io !== giro) return;
    if (online){
      link = scriviLink(pagina, { prezzi, v:st.plan.active });
      nota = 'Chi apre questo link vede la casa del sito, com’è in quel momento: non serve mandarne uno nuovo a ogni modifica salvata.';
    } else {
      const p = normalize(JSON.parse(JSON.stringify(st.plan)));
      const casa = await impacca(planToJson(prezzi ? p : senzaPrezzi(p)), await fileOnline());
      if (io !== giro) return;
      link = scriviLink(pagina, { prezzi, v:p.active, casa });
      nota = 'Questo link mostra la casa com’è adesso. Se poi la cambi, mandane uno nuovo. Per averne uno che si aggiorna da solo, collega questo dispositivo qui sotto, una volta sola.';
    }
  } catch(e){ console.error(e); if (io === giro) $('fvNota').textContent = 'Non riesco a preparare il link. Riprova, oppure usa «Scarica la casa in un file da inviare» qui sotto.'; return; }
  $('fvLink').value = link; $('fvApri').href = link; $('fvNota').textContent = nota;
  $('fvManda').disabled = $('fvCopia').disabled = false;
}
$('fvCrea').addEventListener('click', () => { const b = $('fvbox'); b.hidden = !b.hidden; if (!b.hidden) prepara(); else giro++; });
$('fvPrezzi').addEventListener('change', prepara);
$('fvManda').addEventListener('click', async () => {
  try { await navigator.share({ title:'La nostra casa in 3D', url:$('fvLink').value }); }
  catch(e){ if (e && e.name !== 'AbortError') copia(); }
});
async function copia(){
  try { await navigator.clipboard.writeText($('fvLink').value); flash('Link copiato: incollalo in un messaggio.', 3500); }
  catch(e){ $('fvLink').focus(); $('fvLink').select(); flash('Il link è selezionato: copialo da qui.', 3500); }
}
$('fvCopia').addEventListener('click', copia);

/* riaprendo le Impostazioni il link si rifà: nel frattempo la casa può essere cambiata */
registra('menu', { chiudi(){ giro++; $('fvbox').hidden = true; } });

/* nella pagina è arrivato (o se n'è andato) un link da guardare: si riparte da capo, così non si mescola con le modifiche di qui */
window.addEventListener('hashchange', () => { if (st.ospite || leggiLink(location.hash)) location.reload(); });

/* Da chiamare all'avvio, a piantina caricata */
function initCondividi(){
  $('fvsez').hidden = st.viewOnlyFile || !ghAvailable();
  $('fvManda').hidden = !navigator.share;
  $('fvCopia').classList.toggle('primary', !navigator.share);
  const o = st.ospite; if (!o) return;
  document.body.dataset.ospite = '1';
  $('soloVista').hidden = false; $('btnMenu').hidden = true;      /* nelle Impostazioni non c'è niente per chi guarda */
  if (!o.prezzi) $('stpiede').hidden = $('aree').hidden = true;      /* senza prezzi la Spesa non ha niente da dire */
  if (o.quando){ $('soloVista').textContent = 'Aggiornata al ' + new Date(o.quando).toLocaleDateString('it-IT', { day:'numeric', month:'short' }); $('soloVista').title = 'La casa com’era il ' + quando(o.quando); }
  /* resta scritto: quello che si vede non è la casa che volevano mostrare */
  if (o.guasto) avviso('link', 'Il link è incompleto o non si riesce a leggere: questa è la casa che c’è sul sito. Fattene mandare uno nuovo.');
  else setTimeout(() => flash('Trascina per girare intorno alla casa, tocca una stanza per vederla da vicino. Qui non puoi rovinare niente.', 6000), 1500);
}

export { initCondividi };
