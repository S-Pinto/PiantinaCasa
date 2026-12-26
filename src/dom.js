/* Piccoli aiuti per l’interfaccia: lettura variabili CSS e creazione di campi, pulsanti e note. */

function cssVar(n){ return getComputedStyle(document.documentElement).getPropertyValue(n).trim(); }
function typing(t){ return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT'); }
function el(tag, cls, txt){ const e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function note(t){ return el('p','note',t); }
function section(t){ return el('p','sl',t); }
function fld(label, node){ const d = el('label','fld'); d.append(el('span', null, label), node); return d; }
function numIn(val, step, min, fn){
  const i = document.createElement('input'); i.type = 'number'; i.step = step; i.min = min; i.inputMode = 'decimal'; i.value = (+val).toFixed(step >= 1 ? 0 : 2);
  i.addEventListener('change', () => { const v = parseFloat(i.value); if (isFinite(v)) fn(v); });
  return i;
}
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
    rispondi = si => { rispondi = null; d.hidden = true; if (prima && prima.focus) prima.focus(); fatto(si); };
    const no = btn('Annulla', () => rispondi(false));
    acts.append(no, btn(ok, () => rispondi(true), pericolo ? 'danger' : 'primary'));
    d.hidden = false; no.focus();
  });
}
window.addEventListener('keydown', e => { if (rispondi && e.key === 'Escape'){ e.stopImmediatePropagation(); rispondi(false); } }, true);
const annullaDomanda = () => { if (rispondi) rispondi(false); };

export { annullaDomanda, avviso, btn, chiedi, cssVar, el, fld, note, numIn, section, selIn, txtIn, typing };
