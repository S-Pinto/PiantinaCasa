/* Piccoli aiuti per l’interfaccia: lettura variabili CSS e creazione di campi, pulsanti e note. */

function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function typing(t){ return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }
function el(tag, cls, txt){ const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function note(t){ return el('p','note',t); }
function section(t){ return el('p','sl',t); }
function fld(label, node){ const d = el('label','fld'); d.append(el('span', null, label), node); return d; }
/* leggi: come si interpreta quello che c'è scritto; dai: il valore da passare a fn (per i campi in centimetri) */
function numIn(val, step, min, fn, leggi = numero, dai = v => v){
  const i = document.createElement('input'), cifre = step >= 1 ? 0 : 2;
  const scrivi = v => { i.value = v.toFixed(cifre).replace('.', ','); };
  numerico(i); scrivi(+val);
  const dato = () => { const v = leggi(i.value); if (isFinite(v)) fn(dai(Math.max(+min, v))); else scrivi(+val); };
  i.addEventListener('change', dato);
  /* frecce su e giù, come nei campi numerici del browser */
  i.addEventListener('keydown', e => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    const v = numero(i.value); if (!isFinite(v)) return;
    e.preventDefault(); scrivi(Math.max(+min, v + (e.key === 'ArrowUp' ? step : -step)));
  });
  return i;
}
/* Campi per i numeri: si scrive con la virgola o col punto (un campo «number» accetta solo quello della lingua del browser:
   «0,83» poteva diventare 83), e toccandoli il valore è già selezionato, così scrivendo si sostituisce. */
function numerico(i){
  i.type = 'text'; i.inputMode = 'decimal'; i.autocomplete = 'off'; i.maxLength = 12; i.classList.add('num');
  /* subito, così chi scrive in fretta non accoda le cifre al valore di prima; e ancora dopo il tocco, che sposta il cursore */
  i.addEventListener('focus', () => { const v = i.value; i.select(); setTimeout(() => { if (document.activeElement === i && i.value === v) i.select(); }, 0); });
  i.addEventListener('keydown', e => { if (e.key === 'Enter') i.blur(); });
}
function numero(t){
  let v = String(t).trim().replace(/\s|€|m$/g, '');
  if (v.includes(',')) v = v.replace(/\./g, '').replace(',', '.');      /* 1.299,90 */
  return /^-?(\d+\.?\d*|\.\d+)$/.test(v) ? parseFloat(v) : NaN;
}
/** un prezzo: qui il punto seguito da tre cifre separa le migliaia («1.200» è milleduecento) */
function prezzo(t){ const v = String(t).trim(); return numero(/^\d{1,3}(\.\d{3})+(\s*€)?$/.test(v) ? v.replace(/\./g, '') : v); }
function selIn(options, val, fn){
  const s = document.createElement('select');
  options.forEach(o => { const op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; if (o[0] === val) op.selected = true; s.appendChild(op); });
  s.addEventListener('change', () => fn(s.value)); return s;
}
function txtIn(val, fn){
  const i = document.createElement('input'); i.type = 'text'; i.value = val; i.maxLength = 40;
  i.addEventListener('change', () => fn(i.value.trim())); return i;
}
function btn(text, fn, cls){ const b = el('button','btn' + (cls ? ' ' + cls : ''), text); b.type = 'button'; b.addEventListener('click', fn); return b; }

/* Avviso che resta finché il problema non è risolto o non lo chiudi. chi: da dove viene ('locale', 'sync'); testo vuoto: risolto. */
const avvisi = new Map();
function avviso(chi, testo, azione, fn){
  const prima = avvisi.get(chi);
  if (testo ? prima && prima.testo === testo : !prima) return;      /* già mostrato (o già chiuso): non insisto */
  if (testo) avvisi.set(chi, { testo, azione, fn, chiuso:false }); else avvisi.delete(chi);
  mostraAvviso();
}
function mostraAvviso(){
  const box = document.getElementById('avviso'), a = [...avvisi.values()].find(x => !x.chiuso);
  document.getElementById('btnMenu').dataset.err = avvisi.size ? '1' : '0';
  box.hidden = !a; box.textContent = '';
  if (!a) return;
  box.append(el('p', null, a.testo));
  if (a.azione) box.append(btn(a.azione, a.fn, 'primary'));
  box.append(btn('Chiudi', () => { a.chiuso = true; mostraAvviso(); }));
}
/* Domanda prima di un passo importante. Restituisce true solo se si preme il pulsante di conferma. */
let rispondi = null;
function chiedi(titolo, testo, ok, pericolo){
  if (rispondi) rispondi(false);
  const d = document.getElementById('chiedi'), acts = document.getElementById('chiediacts');
  document.getElementById('chiedit').textContent = titolo; document.getElementById('chieditesto').textContent = testo;
  acts.textContent = '';
  return new Promise(fatto => {
    const prima = /** @type {HTMLElement} */ (document.activeElement);
    rispondi = si => { rispondi = null; d.hidden = true; acts.textContent = ''; if (prima && prima.focus) prima.focus(); fatto(si); };
    const no = btn('Annulla', annullaDomanda);
    acts.append(no, btn(ok, () => { if (rispondi) rispondi(true); }, pericolo ? 'danger' : 'primary'));
    d.hidden = false; no.focus();
  });
}
window.addEventListener('keydown', e => { if (rispondi && e.key === 'Escape'){ e.stopImmediatePropagation(); rispondi(false); } }, true);
const annullaDomanda = () => { if (rispondi) rispondi(false); };

export { annullaDomanda, avviso, btn, chiedi, cssVar, el, fld, note, numIn, numerico, numero, prezzo, section, selIn, txtIn, typing };
