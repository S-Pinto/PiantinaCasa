/* I colori pronti degli arredi e delle pareti, con il nome da dire in negozio. */
const COLORI = { '#ffffff':'bianco', '#efede8':'bianco caldo', '#e6d9c3':'crema', '#d3bf9a':'sabbia', '#c4a98a':'tortora chiaro', '#b9c7b2':'verde salvia', '#9db4c9':'azzurro polvere',
  '#d8d2c6':'grigio seta', '#d5dde2':'grigio perla', '#9aa5b1':'grigio azzurro', '#69707b':'grigio', '#3a4048':'antracite', '#1d252d':'nero', '#d98b73':'terracotta chiaro', '#a63a2b':'rosso mattone',
  '#2f6f8f':'blu petrolio', '#4b7f52':'verde bosco', '#e2bd4f':'giallo ocra', '#e8c6c6':'rosa cipria' };
const PALETTE = Object.keys(COLORI);
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
/** il nome di un colore; quelli scelti a mano prendono il nome del più vicino */
function nomeColore(c){
  const k = String(c || '').toLowerCase(); if (!/^#[0-9a-f]{6}$/.test(k)) return '';
  if (COLORI[k]) return COLORI[k];
  const a = rgb(k), d = p => rgb(p).reduce((s, v, i) => s + (v - a[i]) ** 2, 0);
  return 'tipo ' + COLORI[PALETTE.slice().sort((p, q) => d(p) - d(q))[0]];
}

export { PALETTE, nomeColore };
