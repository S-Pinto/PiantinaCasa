/* Più mobili candidati per lo stesso posto (tre divani fra cui scegliere). Qui solo i dati: niente interfaccia, niente 3D.
   L'alternativa montata È l'arredo: tipo, misure, colori, nome e prezzo sono i suoi campi, e cid dice quale alternativa è.
   Le altre stanno in alt, ognuna con il suo id. Quella di partenza si chiama '0' (cid non scritto): così un arredo senza
   alternative resta com'è sempre stato. La posizione è del posto, non dell'alternativa. */

/** quello che cambia da un'alternativa all'altra */
const CAMPI_ALT = ['type', 'w', 'd', 'h', 'col', 'col2', 'col3', 'o', 'nome', 'pr', 'shop', 'url', 'own'];
const MAX_ALT = 6;
const cidDi = f => f.cid || '0';
const copia = v => v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v;
const estrai = f => { const o = {}; CAMPI_ALT.forEach(k => { if (f[k] !== undefined) o[k] = copia(f[k]); }); return o; };
/* '0' è la prima, poi in ordine di creazione: gli id cominciano con l'ora. L'ordine non dipende da quale è montata */
const inOrdine = l => l.sort((a, b) => a.id === b.id ? 0 : a.id === '0' ? -1 : b.id === '0' ? 1 : a.id < b.id ? -1 : 1);
const nuovoCid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

/** tutte le alternative di un posto, quella montata compresa: [{ id, type, w, … }] */
const alternative = f => inOrdine([{ id:cidDi(f), ...estrai(f) }, ...(f.alt || []).map(copia)]);
/** scrive in f le alternative, con montata quella indicata */
function componi(f, lista, cid){
  const a = lista.find(q => q.id === cid) || lista[0]; if (!a) return f;
  CAMPI_ALT.forEach(k => { if (a[k] !== undefined) f[k] = copia(a[k]); else delete f[k]; });
  if (a.id === '0') delete f.cid; else f.cid = a.id;
  const altre = lista.filter(q => q !== a); if (altre.length) f.alt = inOrdine(altre); else delete f.alt;
  return f;
}
/** com'è l'arredo con un'altra alternativa montata, senza toccarlo: per sapere se ci sta */
const conAlternativa = (f, cid) => componi({ ...f }, alternative(f), cid);
/** gli arredi che hanno le stesse alternative (sei sedie uguali): si cambiano insieme */
const firma = f => f.alt && f.alt.length ? [cidDi(f), ...f.alt.map(a => a.id)].sort().join() : '';
const famiglia = (lista, f) => { const k = firma(f); return k ? lista.filter(o => firma(o) === k) : [f]; };

export { CAMPI_ALT, MAX_ALT, alternative, cidDi, componi, conAlternativa, estrai, famiglia, firma, nuovoCid };
