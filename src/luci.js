/* Luci di casa: che lampadina c'è in ogni lampada, che colore fa, quanto illumina e da dove.
   Solo dati e conti, senza scena: la luce in 3D la fa volume.js, le forme delle lampade stanno in furniture.js, arredi-casa.js e arredi-luci.js. */

/* Tono della lampadina: colore della luce sulle cose (l) e del vetro acceso (e); c: tinta del vetro */
const TONI = {
  '':  { n:'Calda, 2700 K', l:'#ffd7aa' },
  amb: { n:'Molto calda, 2200 K', l:'#ffb872', e:'#ffab52', c:'#ffeccb' },
  sof: { n:'Bianco caldo, 3000 K', l:'#ffdfba', e:'#ffdcae', c:'#fff6e8' },
  neu: { n:'Neutra, 4000 K', l:'#fff1e2', e:'#fff0dc', c:'#fffaf2' },
  fre: { n:'Fredda, 6500 K', l:'#e4ecff', e:'#dbe7ff', c:'#f4f8ff' },
  ros: { n:'Rosso', l:'#ff5a48', e:'#ff3a28', c:'#ffb0a4' },
  ara: { n:'Arancio', l:'#ff9142', e:'#ff7a1c', c:'#ffd0a4' },
  ver: { n:'Verde', l:'#66e889', e:'#2fdc62', c:'#c0f5cd' },
  azz: { n:'Azzurro', l:'#62c8ff', e:'#2cb4ff', c:'#c0e9ff' },
  blu: { n:'Blu', l:'#5a78ff', e:'#3355ff', c:'#b6c2ff' },
  vio: { n:'Viola', l:'#b478ff', e:'#a45cff', c:'#e2ccff' },
  rsa: { n:'Rosa', l:'#ff8ac0', e:'#ff5ca8', c:'#ffd0e6' }
};
const POTENZE = { min:[.25, 'Minima, un quarto'], bas:[.5, 'Bassa, metà'], '':[1, 'Normale'], alt:[1.6, 'Alta'], max:[2.5, 'Massima'] };

/* Atmosfere: quanto resta acceso di ogni genere di luce.
   sof = luce generale della stanza, tav = lampade basse sul tavolo o sulla penisola, amb = lampade da terra, da tavolo e a parete, led = strisce, passo = segnapasso */
const SCENE = {
  tutte: { n:'Tutte accese', f:{ sof:1, tav:1, amb:1, led:1, passo:1 } },
  cena:  { n:'Cena', f:{ sof:.12, tav:1, amb:.65, led:.55, passo:1 } },
  relax: { n:'Relax', f:{ sof:0, tav:0, amb:.55, led:.5, passo:1 } },
  notte: { n:'Notte', f:{ sof:0, tav:0, amb:0, led:.12, passo:1 } }
};
const quanto = (scena, cl) => { const f = (SCENE[scena] || SCENE.tutte).f; return f[cl] === undefined ? 1 : f[cl]; };

/* Da lumen all'intensità della scena, che non è in candele vere: così una lampada da 2000 lumen illumina il soggiorno come prima */
const CD = .036 / (4 * Math.PI);
const GIU = [0, -1, 0], SU = [0, 1, 0], AVANTI = [0, 0, 1];
/** un punto luce o una striscia. len: lunghezza in metri lungo asse ('x', 'y' o 'z'); dir: verso in cui illumina (senza: tutto intorno); n: quanto è stretto il fascio (1 = diffuso, 12 = faretto)
    @typedef {{ x:number, y:number, z:number, lm:number, len?:number, asse?:string, dir?:number[], n?:number, col?:string }} Sorgente */
const punto = (y, lm, o) => [{ x:0, y, z:0, lm, ...o }];
const cornice = (W, D, y, b, lmm, dir) => /** @type {[number, string][]} */ ([[-1, 'z'], [1, 'z'], [-1, 'x'], [1, 'x']]).map(([s, k]) => k === 'z' ? { x:0, y, z:s * (D/2 - b), len:W - 2*b, asse:'x', lm:lmm * (W - 2*b), dir } : { x:s * (W/2 - b), y, z:0, len:D - 2*b, asse:'z', lm:lmm * (D - 2*b), dir });
const file = (W, passo) => { const n = Math.max(1, Math.round(W / passo)); return Array.from({ length:n }, (_, i) => -W/2 + (i + .5) * W / n); };

/* Per ogni lampada: genere (cl) e sorgenti, nel riferimento dell'arredo (metri, y dalla sua base, fronte verso +z).
   gen: è una luce generale della stanza, che in qualità Alta fa anche le ombre; il numero è la quota della luce rispetto alla base */
const LAMPADE = {
  nuvola:   { cl:'sof', gen:.2, lm:2000, s:(W,D,H) => punto(H/2, 2000) },
  campana:  { cl:'tav', gen:-.16, lm:800, s:() => punto(-.05, 800, { dir:GIU, n:1.4 }) },
  globo:    { cl:'tav', gen:.16, lm:800, s:W => punto(W/2, 800) },
  lampadageo:{ cl:'sof', gen:.3, lm:1500, s:(W,D,H) => punto(H/2, 1500) },
  plafoniera:{ cl:'sof', gen:-.05, lm:1800, s:() => punto(-.05, 1800) },
  cupola:   { cl:'tav', gen:-.1, lm:1500, s:() => punto(-.05, 1500, { dir:GIU, n:1 }) },
  disco:    { cl:'sof', gen:-.35, lm:1800, s:W => punto(-.12, Math.min(2600, 900 + 1500 * W)) },
  faretti:  { cl:'sof', lm:1350, s:W => [-.33, 0, .33].map(k => ({ x:k*W, y:0, z:.05, lm:450, dir:[0, -.94, .34], n:7 })) },
  veletta:  { cl:'led', lm:2000, s:(W,D,H) => cornice(W, D, H - .06, .3, 170, SU) },
  ledparete:{ cl:'led', lm:1500, tinta:true, s:(W,D,H) => [{ x:0, y:H, z:.05, len:W, asse:'x', lm:250 * W }, ...[-1, 1].map(s => ({ x:s * W/2, y:H/2, z:.05, len:H, asse:'y', lm:250 * H }))] },
  striscialed:{ cl:'led', lm:800, tinta:true, s:W => [{ x:0, y:0, z:0, len:W, asse:'x', lm:400 * W }] },
  piantana: { cl:'amb', lm:800, s:(W,D,H) => [{ x:.14, y:H - .12, z:0, lm:800 }] },
  lampadarco:{ cl:'amb', lm:1000, s:(W,D,H) => [{ x:W/2 - .15, y:H * .7 - .15, z:0, lm:1000, dir:GIU, n:1 }] },
  abatjour: { cl:'amb', lm:400, s:(W,D,H) => punto(H - .08, 400) },
  lampadascrivania:{ cl:'amb', lm:450, s:(W,D,H) => [{ x:0, y:H - .1, z:.13, lm:450, dir:[0, -.9, .43], n:2 }] },
  applique: { cl:'amb', lm:450, s:(W,D) => [{ x:0, y:.1, z:D/2, lm:450 }] },
  conchiglia:{ cl:'amb', lm:500, s:(W,D,H) => [{ x:0, y:H + .04, z:0, lm:500, dir:SU, n:1 }] }
};
/* mobili con i LED dentro (i mobili nuovi li dichiarano da soli, con il campo luci del catalogo) */
const NEI_MOBILI = {
  pensile:(W,D,H,o) => o.led === '1' ? [{ x:0, y:-.02, z:D/2 - .06, len:W - .06, asse:'x', lm:400 * W, dir:[0, -.94, -.34] }] : [],
  pensilevetro:(W,D) => [{ x:0, y:-.02, z:D/2 - .05, len:W - .06, asse:'x', lm:400 * W, dir:[0, -.94, -.34] }],
  mensoleled:(W,D,H,o) => [0, H - .035].map(y => ({ x:0, y:y - .03, z:D/2, len:W, asse:'x', lm:130 * W, col:o.led === 'caldo' ? undefined : TONI.vio.l })),
  mobileled:(W,D) => [{ x:0, y:1.3, z:D/2, len:W, asse:'x', lm:150 * W }],
  paretetv:(W,D,H) => [-1, 1].flatMap(s => [0, 1, 2].map(k => ({ x:s * (W/2 - .275), y:.84 + (k + 1) * (H - .9) / 3 - .05, z:D/2, len:.5, asse:'x', lm:80 }))),
  specchio:(W,D,H,o) => o.luce === '1' ? [{ x:0, y:H/2, z:.02, len:H * .7, asse:'y', lm:500 }] : [],
  libreriapro:(W,D,H) => [{ x:0, y:H - .5, z:D/2, len:W, asse:'x', lm:110 * W }, { x:0, y:H - 1.2, z:D/2, len:W, asse:'x', lm:110 * W }],
  colonnaforni:(W,D,H,o) => o.va === 'mic' ? [] : [{ x:0, y:H * .73, z:D/2, len:W - .1, asse:'x', lm:90 }],
  cappaisola:W => [-1, 1].map(s => ({ x:s * W/4, y:-.02, z:0, lm:200, dir:GIU, n:2 })),
  pergola:(W,D,H) => [...cornice(W, D, H - .25, .15, 80, GIU), { x:0, y:H - .45, z:0, len:W * .7, asse:'x', lm:700 }],
  tavoloesterno:(W,D,H) => punto(H + .12, 25),
  ventsoffitto:() => punto(-.05, 1200),
  stufapellet:(W,D,H) => [{ x:0, y:.44, z:D/2 + .05, lm:140, dir:AVANTI, n:1, col:'#ff8a3a' }],
  camino:(W,D,H,o) => o.fuo === '0' ? [] : [{ x:0, y:Math.min(.36, H*.32) + .15, z:D/2 + .06, len:W * .5, asse:'x', lm:350, dir:AVANTI, n:1, col:'#ff9a4a' }],
  cantinetta:(W,D,H) => [{ x:0, y:H * .6, z:D/2 + .05, lm:70 }]
};

/* ---- opzioni nel catalogo ---- */
const voci = o => Object.keys(o).map(k => [k, Array.isArray(o[k]) ? o[k][1] : o[k].n]);
/* la prima voce è quella predefinita (non si salva): per la potenza metto davanti «Normale» */
const V_TONI = voci(TONI), V_POT = [['', POTENZE[''][1]], ...voci(POTENZE).filter(v => v[0])], V_ACC = [['1', 'Accesa'], ['0', 'Spenta']];
/* mentre si disegna una lampada: tono, accesa o spenta e genere, che gm (furniture.js) mette nel vetro acceso */
const ora = { tono:'', forza:1, cl:'' };
/** aggiunge a tutto ciò che fa luce le scelte della lampadina, e fa sì che il disegno le rispetti */
function conLuci(FURN){
  Object.keys(FURN).forEach(k => {
    const d = FURN[k], l = LAMPADE[k] || d.lampada, s = l ? l.s : d.luci || NEI_MOBILI[k];
    if (!s) return;
    d.luce = { cl:l ? l.cl : k === 'pergola' ? 'amb' : 'led', gen:l && l.gen, tinta:l && l.tinta, s, lampada:!!l };
    if (d.fissa) d.luce.fissa = true;
    d.opts = { ...(d.opts || {}) };
    if (l) d.opts.acc = { n:'Interruttore', v:V_ACC };
    if (k !== 'mensoleled' && k !== 'stufapellet' && k !== 'camino') d.opts.lk = { n:'Tono della luce', v:V_TONI };
    if (l) d.opts.lm = { n:'Potenza', v:V_POT };
    const disegna = d.draw;
    d.draw = (g, W, D, H, C, C2, o = {}) => {
      const era = { ...ora }; ora.tono = o.lk || ''; ora.forza = o.acc === '0' ? 0 : 1; ora.cl = d.luce.cl;
      try { disegna(g, W, D, H, C, C2, o); } finally { Object.assign(ora, era); }
    };
  });
}
const forza = o => o.acc === '0' ? 0 : (POTENZE[o.lm || ''] || POTENZE[''])[0];
/** colore della luce che fa un arredo sulle cose intorno */
function coloreLuce(f, d, o, s){
  if (o.lk) return TONI[o.lk].l;
  if (s && s.col) return s.col;
  if (d.luce.tinta && f.col) return f.col;
  return TONI[''].l;
}
/** lumen che escono da un arredo (0 se spento) */
const lumen = (f, d, o) => forza(o) * d.luce.s(f.w, f.d, f.h, o).reduce((t, s) => t + s.lm, 0);
/** la lampadina in parole: quanti lumen, quanti watt LED e a quale vecchia lampadina corrisponde */
function dilloLuce(f, d, o){
  if (!d.luce || !d.luce.lampada && !d.opts.lk) return '';      /* fiamme e luci decorative: niente lampadina da comprare */
  if (o.acc === '0') return 'Spenta: non illumina in nessuna atmosfera.';
  const lm = lumen(f, d, o); if (lm < 1) return '';
  const l = lm < 100 ? Math.round(lm / 5) * 5 : Math.round(lm / 50) * 50, w = Math.max(1, Math.round(lm / 100));
  return 'Circa ' + l.toLocaleString('it-IT') + ' lumen, ' + w + ' W a LED' + (lm > 150 && lm < 2700 ? ' (come una vecchia lampadina da ' + Math.round(lm / 13.4 / 5) * 5 + ' W).' : '.');
}

export { CD, LAMPADE, POTENZE, SCENE, TONI, coloreLuce, conLuci, dilloLuce, file, forza, lumen, ora, quanto };
