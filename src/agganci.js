import { S } from './core.js';
import { FURN } from './furniture.js';
import { scontri } from './spazio.js';

/* Agganci fra mobili che stanno insieme: il comodino al letto, la sedia al tavolo, il tavolino al divano…
   Geometria pura, senza scena. Coordinate in px della piantina (1 px = 4 cm); dentro le regole si ragiona in metri.
   Un posto è { x, y, rot, testo, raggio }: raggio dice da quanto lontano il mobile ci scatta. */

const insieme = (...t) => new Set(t);
const LETTI = insieme('letto2', 'letto1', 'lettopiazza', 'lettoimb', 'lettobald'),
  TAVOLI = insieme('tavolo', 'tavolomarmo', 'tavoloesterno', 'tavolocroce'),
  SCRIVANIE = insieme('scrivania', 'postazionepc'),
  PENISOLE = insieme('penisola', 'penisolamarmo', 'isola'),
  DIVANI = insieme('divano', 'divanoesterno', 'divanoletto', 'divanocomp'),
  SEDIE = insieme('sedia', 'sediaimb', 'sediaesterna', 'sedialegno', 'sediapaglia'),
  SGABELLI = insieme('sgabellobar', 'sgabelloimb', 'sgabello'),
  TAVOLINI = insieme('tavolino', 'tavolinomarmo', 'pouf', 'tavolinidue'),
  TELE = insieme('mobiletv', 'tvparete', 'paretetv', 'tvpiedistallo'),
  LAMPADARI = insieme('nuvola', 'campana', 'globo', 'lampadageo', 'cupola', 'lineare', 'rattan', 'grappolo');

const giro = a => ((a % 360) + 360) % 360;
/** dal riferimento del mobile o (a = lungo la larghezza, b = verso il fronte, in metri) alla piantina */
function punto(o, a, b){
  const t = o.rot * Math.PI / 180, c = Math.cos(t), s = Math.sin(t);
  return { x:o.x + (a * c - b * s) / S, y:o.y + (a * s + b * c) / S };
}
/** n posti alla stessa distanza lungo un lato lungo L */
const lungo = (L, passo) => { const n = Math.max(1, Math.floor(L / passo + .01)); return Array.from({ length:n }, (_, i) => -L / 2 + L * (i + .5) / n); };

/** i posti che il mobile o offre al mobile f */
function posti(o, f){
  const out = [], W = o.w, D = o.d, w = f.w, d = f.d, t = f.type, k = o.type;
  const metti = (a, b, gira, testo, raggio) => out.push({ ...punto(o, a, b), rot:giro(o.rot + gira), testo, raggio });
  /* sedute lungo i lati di un piano, rivolte verso il piano e infilate sotto di `sotto` metri */
  const attorno = (passo, sotto, testo, lati) => {
    const fuori = q => q / 2 + d / 2 - sotto;
    if (lati.includes('fronte')) lungo(W, passo).forEach(a => metti(a, fuori(D), 180, testo, .4));
    if (lati.includes('retro')) lungo(W, passo).forEach(a => metti(a, -fuori(D), 0, testo, .4));
    if (lati.includes('capi')) lungo(D, passo).forEach(b => { metti(fuori(W), b, 90, testo, .4); metti(-fuori(W), b, 270, testo, .4); });
  };
  if (t === 'comodino' && LETTI.has(k)) [-1, 1].forEach(s => metti(s * (W / 2 + w / 2 + .03), d / 2 - D / 2, 0, 'Accanto al letto, a filo della testata', .55));
  else if (SEDIE.has(t) && TAVOLI.has(k)) attorno(.6, .1, 'Al tavolo, posti alla stessa distanza', 'fronte retro capi');
  else if (SEDIE.has(t) && k === 'tavolotondo'){
    const n = Math.max(3, Math.floor(Math.PI * W / .75));
    for (let i = 0; i < n; i++){ const a = i * 360 / n, r = a * Math.PI / 180, q = W / 2 + d / 2 - .1; metti(-Math.sin(r) * q, Math.cos(r) * q, a + 180, 'Al tavolo, posti alla stessa distanza', .4); }
  }
  else if ((SEDIE.has(t) || t === 'sediaufficio') && SCRIVANIE.has(k)) metti(0, D / 2 + d / 2 - .1, 180, 'Alla scrivania, al centro', .4);
  else if (SGABELLI.has(t) && PENISOLE.has(k)) attorno(.6, .05, 'Alla penisola, a distanze uguali', 'fronte retro');
  else if (TAVOLINI.has(t) && DIVANI.has(k)) metti(0, D / 2 + d / 2 + .4, 0, 'Davanti al divano, al centro, a 40 cm', .5);
  else if (t === 'tappeto' && LETTI.has(k)) metti(0, D / 2 - d * .2, 0, 'Sotto il letto, al centro', .45);
  else if (t === 'tappeto' && (TAVOLI.has(k) || k === 'tavolotondo')) metti(0, 0, 0, 'Sotto il tavolo, al centro', .45);
  else if (t === 'tappeto' && DIVANI.has(k)) metti(0, D / 2 + d / 2 - .2, 0, 'Davanti al divano, al centro', .45);
  else if (LAMPADARI.has(t) && (TAVOLI.has(k) || PENISOLE.has(k) || k === 'tavolotondo')){
    const sopra = PENISOLE.has(k) ? 'sopra la penisola' : 'sopra il tavolo';
    metti(0, 0, 0, 'Al centro ' + sopra, .3);
    if (W >= 1.4 && w <= .4) [-1, 1].forEach(s => metti(s * W / 4, 0, 0, 'In coppia ' + sopra, .3));
  }
  else if (t === 'cappaisola' && PENISOLE.has(k)) metti(0, 0, 0, 'Al centro sopra la penisola', .4);
  else if ((t === 'abatjour' || t === 'fungo') && k === 'comodino') metti(0, 0, 0, 'Sul comodino', .35);
  return out;
}

/* stesso ruolo: due sedie non vanno allo stesso posto, una lampada sopra una sedia sì */
const RUOLI = [SEDIE, SGABELLI, LAMPADARI, TAVOLINI, TELE];
const stessoRuolo = (a, b) => a === b || RUOLI.some(r => r.has(a) && r.has(b));
const occupato = (plan, f, p) => plan.furniture.some(o => o.id !== f.id && stessoRuolo(o.type, f.type) && Math.hypot(o.x - p.x, o.y - p.y) * S < Math.min(o.w, o.d, f.w, f.d) * .7);
/* il posto deve esistere davvero: non dentro un muro o un pilastro, non fuori casa */
const possibile = (plan, f, p) => !scontri(plan, { ...f, x:p.x, y:p.y, rot:p.rot }).some(s => s.tipo === 'muro' || s.tipo === 'pilastro' || s.tipo === 'fuori');
const tutti = (plan, f, x, y) => plan.furniture.filter(o => o.id !== f.id && FURN[o.type]).flatMap(o => posti(o, f))
  .map(p => ({ ...p, dist:Math.hypot(p.x - x, p.y - y) * S })).sort((a, b) => a.dist - b.dist);

/** il posto accanto al compagno più vicino a (x, y), se è abbastanza vicino da scattarci */
function postoCompagno(plan, f, x, y){
  return tutti(plan, f, x, y).filter(p => p.dist <= p.raggio).find(p => !occupato(plan, f, p) && possibile(plan, f, p)) || null;
}
/** per la copia di un mobile: il primo posto libero dello stesso compagno (l'altro lato del letto, la sedia accanto) */
function postoLibero(plan, f){
  const suoi = plan.furniture.filter(o => o.id !== f.id && posti(o, f).some(p => Math.hypot(p.x - f.x, p.y - f.y) * S < .2));
  if (!suoi.length) return null;
  const copia = { ...f, id:'' };
  return suoi.flatMap(o => posti(o, f)).map(p => ({ ...p, dist:Math.hypot(p.x - f.x, p.y - f.y) * S })).sort((a, b) => a.dist - b.dist)
    .find(p => !occupato(plan, copia, p) && possibile(plan, copia, p)) || null;
}
/** una TV su una parete: la coordinata lungo il muro che la mette in asse con il divano (o il letto) che la guarda */
function asseDivano(plan, f, rot, orizzontale, v, larga){
  if (!TELE.has(f.type)) return null;
  let best = null, bd = larga;
  plan.furniture.forEach(o => {
    if (!DIVANI.has(o.type) && !LETTI.has(o.type) || giro(o.rot + 180) !== giro(rot)) return;
    const t = rot * Math.PI / 180, davanti = (o.x - f.x) * -Math.sin(t) + (o.y - f.y) * Math.cos(t);      /* il divano sta dalla parte dello schermo */
    const q = orizzontale ? o.x : o.y;
    if (davanti > 0 && davanti * S < 7 && Math.abs(q - v) < bd){ bd = Math.abs(q - v); best = { v:q, testo:DIVANI.has(o.type) ? 'In asse con il divano' : 'In asse con il letto' }; }
  });
  return best;
}

export { asseDivano, postoCompagno, postoLibero, posti };
