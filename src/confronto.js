import { st } from './core.js';
import { btn, el, note, section } from './dom.js';
import { MAX_ALT, alternative, cidDi, componi, conAlternativa, famiglia, nuovoCid } from './alternative.js';
import { controllaPosto, mutate, tieniSchienale } from './editor.js';
import { furnIn, roomLabel } from './casa.js';
import { stanzaDi } from './vista3.js';
import { eur, gruppi, misureTxt, nomeArredo } from './elenchi.js';
import { miniatura } from './miniature.js';
import { scontri } from './spazio.js';
import { budgetTxt } from './spesa.js';

/* Confronto fra mobili per lo stesso posto: tre divani uno dopo l'altro, con misure, prezzo e se ci stanno. Un tocco li scambia
   nella stanza. I dati e le regole sono in alternative.js; i pezzi uguali (sei sedie) si cambiano insieme (mutate in editor.js). */

/* sei sedie uguali diventano un confronto solo: da qui in poi mutate() le tiene in pari */
const uguali = f => { const s = stanzaDi(f); return (s && gruppi(furnIn(s)).find(g => g.includes(f))) || [f]; };
function monta(o, lista, cid){
  tieniSchienale(o, lista.find(a => a.id === cid).d); componi(o, lista, cid);
}
function aggiungi(f){
  const id = nuovoCid();
  mutate(() => (f.alt ? [f] : uguali(f)).forEach(o => {
    const { nome, pr, shop, url, own, ...come } = alternative(o).find(a => a.id === cidDi(o));      /* si parte da com'è questo: poi si cambia tipo, misure e prezzo */
    monta(o, [...alternative(o), { ...come, id }], id);
  }));
}
const scegli = (f, cid) => { if (cid === cidDi(f)) return; mutate(() => monta(f, alternative(f), cid)); controllaPosto(); };
const togli = f => { mutate(() => { const l = alternative(f), i = l.findIndex(a => a.id === cidDi(f)); l.splice(i, 1); monta(f, l, l[Math.max(0, i - 1)].id); }); controllaPosto(); };
const tieni = f => mutate(() => { delete f.alt; });

/** la parte della scheda di un arredo con i candidati */
function confrontoCard(f, add){
  const l = alternative(f), n = f.alt ? famiglia(st.plan.furniture, f).length : uguali(f).length, s = stanzaDi(f);
  add(section('Confronto'));
  if (l.length > 1){
    const ul = el('ul', 'righe alt');
    l.forEach((a, i) => {
      const come = conAlternativa(f, a.id); tieniSchienale(come, come.d, f.d);
      const male = scontri(st.plan, come).length > 0, li = el('li'), b = el('button', 'riga'); b.type = 'button';
      b.setAttribute('aria-pressed', String(a.id === cidDi(f)));
      const t = el('span', 'rt'), sotto = el('small', null, misureTxt(a)); if (male) sotto.append(' · ', el('span', 'male', 'non ci sta'));
      t.append(el('b', null, nomeArredo(a)), sotto);
      const v = el('span', 'rv'); v.append(el('b', null, a.own ? 'Già c’è' : a.pr ? eur(a.pr * n) : 'Senza prezzo')); if (a.shop) v.append(el('small', null, a.shop));
      b.append(el('i', 'lettera', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'[i] || ''), miniatura(/** @type {any} */ (a)), t, v);
      b.addEventListener('click', () => scegli(f, a.id)); li.append(b); ul.append(li);
    });
    add(ul);
    const b = s && budgetTxt(s); if (b) add(note(roomLabel(s) + ': ' + b + '.'));
  }
  const acts = el('div', 'acts gacts');
  if (l.length < MAX_ALT) acts.append(btn(l.length > 1 ? 'Aggiungi un altro' : 'Confronta con un altro', () => aggiungi(f)));
  if (l.length > 1) acts.append(btn('Togli questo', () => togli(f)), btn('Tieni questo, via gli altri', () => tieni(f)));
  add(acts);
  if (l.length < 2) add(note('Prova più mobili nello stesso punto e passa dall’uno all’altro con un tocco.' + (n > 1 ? ' Vale per tutti i ' + n + ' pezzi uguali.' : '')));
  else if (n > 1) add(note('Il confronto vale per tutti i ' + n + ' pezzi uguali, e il prezzo è quello di tutti insieme.'));
}

export { confrontoCard };
