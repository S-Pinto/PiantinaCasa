/* Il link «solo da guardare», per chi non ha niente da collegare (famiglia, architetto…). Due forme:
   - #guarda&v=<versione>       la casa del sito, sempre aggiornata;
   - #guarda&casa=<dati>&v=…    la casa com'è adesso su questo dispositivo, tutta dentro il link: serve quando le modifiche non sono sul sito.
   Con «prezzi=1» si vedono anche prezzi e negozi. La parte dopo # non arriva a nessun server.

   Per tenerlo corto, dentro il link ci sono solo i pezzi diversi dalla piantina che era su GitHub e il codice git di quel file: il contenuto legato a un codice non cambia mai, quindi chi apre il link ritrova sempre
   lo stesso testo, anche se nel frattempo la piantina del sito è andata avanti. */

/** @typedef {{ viva:boolean, prezzi:boolean, v:string, casa:string, quando?:number, guasto?:boolean }} Ospite */

const MAX = 4e6;                                          /* un link rovinato o ostile non deve riempire la memoria */

/** @returns {Ospite | null} null se l'indirizzo non è un link da guardare */
function leggiLink(hash){
  const q = new URLSearchParams(String(hash).replace(/^#/, ''));
  if (!q.has('guarda')) return null;
  return { viva:!q.get('casa'), prezzi:q.get('prezzi') === '1', v:q.get('v') || '', casa:q.get('casa') || '' };
}
/* v in fondo: alcune app tagliano un «-» o un «_» alla fine di un link, e i dati possono finire così */
function scriviLink(pagina, { prezzi, v, casa = '' }){
  return pagina + '#guarda' + (casa ? '&casa=' + casa : '') + (prezzi ? '&prezzi=1' : '') + '&v=' + encodeURIComponent(v);
}

/* ---------- solo i pezzi diversi ---------- */
/* un pezzo finisce a ogni virgola, parentesi aperta o a capo: più o meno un campo per pezzo. Così un campo aggiunto da una versione
   nuova dell'app costa solo quel campo, e basta il testo del file com'è: non conta con quale versione dell'app si apre il link */
const pezzi = t => t ? t.match(/[^,{[\n]*[,{[\n]|[^,{[\n]+$/g) || [] : [];
/** @returns {(string | number[])[]} testo nuovo, oppure [primo pezzo, quanti] presi dalla base */
function differenze(base, testo){
  const b = pezzi(base), dove = new Map(), out = []; let qui = 0;
  b.forEach((p, i) => { if (dove.has(p)) dove.get(p).push(i); else dove.set(p, [i]); });
  for (const p of pezzi(testo)){
    const n = out.length - 1, u = out[n];
    if (Array.isArray(u) && b[qui] === p){ u[1]++; qui++; continue; }
    /* fra i pezzi uguali prendo il primo dopo il punto in cui ero */
    const l = dove.get(p), i = l && (l.find(i => i >= qui) ?? l[0]);
    if (i !== undefined){ out.push([i, 1]); qui = i + 1; }
    else if (typeof u === 'string') out[n] = u + p;
    else out.push(p);
  }
  return out;
}
function ricomponi(base, diff){
  const b = pezzi(base); let out = '';
  for (const d of diff){
    if (typeof d === 'string') out += d;
    else {
      const l = b.slice(d[0], d[0] + d[1]);
      if (l.length !== d[1]) throw new Error('la base non corrisponde');
      out += l.join('');
    }
    if (out.length > MAX) throw new Error('troppi dati');
  }
  return out;
}

/* ---------- compresso, con i caratteri che vanno bene in un indirizzo ---------- */
async function passa(bytes, flusso){
  const lettore = new Blob([bytes]).stream().pipeThrough(flusso).getReader(), parti = []; let n = 0;
  for (;;){
    const { done, value } = await lettore.read(); if (done) break;
    n += value.length; if (n > MAX){ lettore.cancel().catch(() => {}); throw new Error('troppi dati'); }
    parti.push(value);
  }
  const out = new Uint8Array(n); let i = 0;
  for (const p of parti){ out.set(p, i); i += p.length; }
  return out;
}
async function comprimi(testo){
  const b = await passa(new TextEncoder().encode(testo), new CompressionStream('deflate-raw')); let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
async function espandi(t){
  const s = atob(t.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(await passa(Uint8Array.from(s, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw')));
}

/** @param {string} testo la piantina (planToJson)
    @param {{ sha:string, testo:string } | null} base il file su GitHub, se lo conosco */
async function impacca(testo, base, quando = Date.now()){
  return comprimi(JSON.stringify({ t:quando, b:base ? base.sha : undefined, r:differenze(base && base.testo, testo) }));
}
/** @param {(sha:string) => Promise<string>} prendi restituisce il file con quel codice git */
async function spacchetta(dati, prendi){
  const o = JSON.parse(await espandi(dati));
  if (!o || !Array.isArray(o.r)) throw new Error('link non valido');
  if (o.b && !/^[0-9a-f]{40,64}$/.test(o.b)) throw new Error('codice non valido');
  return { quando:Number(o.t) || 0, testo:ricomponi(o.b ? await prendi(o.b) : '', o.r) };
}
/* il codice che git dà a un file con questo testo */
async function codiceGit(testo){
  const b = new TextEncoder().encode(testo), t = new TextEncoder().encode('blob ' + b.length + '\0'), tutto = new Uint8Array(t.length + b.length);
  tutto.set(t); tutto.set(b, t.length);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-1', tutto))].map(x => x.toString(16).padStart(2, '0')).join('');
}

export { codiceGit, differenze, impacca, leggiLink, ricomponi, scriviLink, spacchetta };
