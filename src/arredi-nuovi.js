import * as THREE from 'three';
import { INOX, LEGS4, fbox, fcyl, fm, gbox, gm, ledCucina, rod, shade } from './furniture.js';
import { ellisse, giro, guanciale, pezzo, pillola, stondo, tessuto, venato } from './arredi-casa.js';
import { FINITURA, INC, biancheria, blocco, cassetti, corpo, finitura, gambe, lastra, piano, rett, schienale } from './arredi-base.js';
import { finPiano } from './cucina.js';
import { clamp } from './core.js';

/* Arredi in più per tutta la casa: divani componibili, sedute in legno, letti, armadi, ingresso, camino, separé, salotto da esterno. */

const NERO = '#1f1f21';
/* tubo curvo che passa per i punti, con le punte tonde */
const tubo = (g, r, P, c, o, n = 5) => { [P[0], P[P.length - 1]].forEach(p => { pezzo(g, new THREE.SphereGeometry(r, 7, 5), fm(c, o), p[0], p[1], p[2]); }); return pezzo(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P.map(p => new THREE.Vector3(...p))), (P.length - 1)*n, r, 7), fm(c, o)); };
/* asta tonda che fa ombra */
const asta = (g, r, a, b, c, o) => { const q = rod(g, r, a, b, c, o); q.castShadow = true; return q; };
/* asse squadrata fra due punti alla stessa x, larga w */
function asse(g, w, s, a, b, m){
  const d = [b[1] - a[1], b[2] - a[2]], L = Math.hypot(d[0], d[1]), q = pezzo(g, venato(new THREE.BoxGeometry(w, L, s)), m, a[0], (a[1] + b[1])/2, (a[2] + b[2])/2); q.rotation.x = Math.atan2(d[1], d[0]); return q;
}
/* paglia di Vienna: intreccio a ottagoni, 3 cm a modulo; una tela sola per tutti */
let paglia = null;
function vienna(){
  if (paglia) return paglia;
  const L = 128, cv = document.createElement('canvas'); cv.width = cv.height = L; const g = cv.getContext('2d');
  g.fillStyle = '#a07c4e'; g.fillRect(0, 0, L, L);
  const riga = (x0, y0, x1, y1, l, c) => { g.strokeStyle = c; g.lineWidth = l; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  for (const [l, c] of [[13,'#8a6a40'],[10,'#dcbf8c']]){ for (const q of [0, L]) { riga(q - L, L + 0, q + L, -L, l, c); riga(q - L, -0, q + L, 2*L, l, c); } }
  for (const [l, c] of [[9,'#8a6a40'],[6,'#e6cc9c']]) for (const q of [20, 44, 84, 108]){ riga(q, 0, q, L, l, c); riga(0, q, L, q, l, c); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1/.03, 1/.03); t.anisotropy = 8;
  return (paglia = new THREE.MeshStandardMaterial({ map:t, roughness:.75 }));
}
const quadro = (g, w, h, s, x, y, z, m) => pezzo(g, venato(new THREE.BoxGeometry(w, h, s)), m, x, y + h/2, z);
/* maglia piegata */
const maglia = (g, c, w, d, h, x, y, z) => pezzo(g, giro(rett(w, d, .03, 1), [[.012,0],[0,h*.3],[0,h*.7],[.012,h]]), tessuto(c), x, y, z);
/* vestiti appesi a un bastone lungo L, in fila lungo x */
const STOFFE = ['#e7e0d3','#8f9aa3','#3b4048','#b98a6a','#7d8a74','#d5c4ab','#5b6472','#a4574a'];
function vestiti(g, x, y, z, L, h, d, s){
  const n = Math.floor(L/.075); rod(g, .012, [x-L/2,y,z], [x+L/2,y,z], '#9a9ea2', INOX);
  for (let i = 0; i < n; i++){ if ((i*5 + s) % 7 === 0) continue;
    const a = h*(.62 + ((i*3 + s) % 5)*.09), q = pezzo(g, giro(rett(.045, d, .02, 1), [[.004,0],[.006,a*.72],[.006,a-.1],[.018,a]], { alt:(X, Z, Y) => Y > a*.7 ? Y - Math.pow(Math.abs(Z)/(d/2), 2)*.09 : Y }), tessuto(STOFFE[(i*3 + s) % 8]), x - L/2 + .075*(i + .5), y - a - .02, z); q.rotation.y = ((i*7 + s) % 5 - 2)*.03; }
}
const legno = (o, C, r) => { const a = finitura(o.ess, C, r); return { a, m:fm(a.c, a.o) }; };
const LEGNO1 = k => ({ n:'Finitura', v:[...FINITURA.v].sort((a, b) => (b[0] === k ? 1 : 0) - (a[0] === k ? 1 : 0)) });

export const ARREDI_NUOVI = {
  /* ---- sedute ---- */
  divanocomp:{ n:'Divano componibile basso', cat:'Divani e sedute', w:2.9, d:1.05, h:.7, c:'#c9bda9', n1:'tessuto', c2:'#8f9583', n2:'cuscini', opts:{ chi:{ n:'Estremità', v:[['bra','Braccioli bassi'],['ape','Aperto a destra'],['pou','Con pouf davanti']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* moduli quadrati che toccano terra, un cuscino di schiena per modulo */
    const m = tessuto(C), pou = o.chi === 'pou', p = pou ? Math.min(1.05, D*.6) : D, b = .26, n = Math.max(2, Math.round(W/.95)), w = W/n, z0 = -D/2, ys = .4;
    for (let k = 0; k < n; k++){ const x = -W/2 + w*(k + .5), sx = k === 0, dx = k === n - 1 && o.chi !== 'ape', bx = (sx || dx) ? b : 0, l = w - bx;
      blocco(g, m, w - .008, p - .004, .21, x, .025, z0 + p/2, .05, .02); const cx = x + (sx ? bx/2 : dx ? -bx/2 : 0);
      blocco(g, m, l - .01, p - .2, .17, cx, .237, z0 + .2 + (p - .2)/2, .055, .05, .02, .014);
      blocco(g, m, w - .012, .2, H*.82 - .237, x, .237, z0 + .1, .06, .06);
      schienale(g, m, Math.min(.72, l - .06), H - ys + .06, .18, cx, ys - .005, z0 + .33, .24);
      if (bx) blocco(g, m, b - .01, p - .21, H*.76 - .237, sx ? -W/2 + b/2 : W/2 - b/2, .237, z0 + .205 + (p - .21)/2, .07, .07); }
    if (pou){ const d = D - p - .04; if (d > .25) blocco(g, m, Math.min(.95, w), d, .38, -W/2 + w/2, .025, D/2 - d/2, .06, .05, .02, .014); }
    [[-1,.15],[1,-.12]].forEach(([s, r]) => pezzo(g, guanciale(.48, .42, .16, 6), tessuto(C2), s*(W/2 - (s > 0 && o.chi === 'ape' ? .35 : .62)), ys + .2, z0 + .5).rotation.set(-.35, r, 0, 'YXZ')); } },
  divanoletto:{ n:'Divano letto', cat:'Divani e sedute', w:2, d:.95, h:.82, c:'#7d8a94', n1:'tessuto', c2:'#1f1f21', n2:'piedini', opts:{ stato:{ n:'Posizione', v:[['chi','Chiuso'],['ape','Aperto (sporge 1,1 m)']] } }, draw:(g,W,D,H,C,C2,o) => {
    const m = tessuto(C), b = .12, L = W - 2*b, sch = .2, z0 = -D/2, ape = o.stato === 'ape'; gambe(g, W, D, .1, .018, .1, .08, C2);
    blocco(g, m, W - .02, D - .02, .16, 0, .09, 0, .04, .02); [-1, 1].forEach(s => blocco(g, m, b, D, .5, s*(W/2 - b/2), .09, 0, .04, .04)); blocco(g, m, L, sch, H - .27, 0, .25, z0 + sch/2, .05, .06);
    if (ape){ const l = D - sch + 1.1, li = tessuto('#f1ece3'); blocco(g, li, L - .03, l, .15, 0, .25, z0 + sch + l/2, .05, .04);
      [-1, 1].forEach(s => { asta(g, .014, [s*(L/2 - .08),.25,D/2 + 1.02], [s*(L/2 - .08),0,D/2 + 1.02], '#9a9ea2', INOX); pezzo(g, guanciale((L - .1)/2, .42, .15, 6), li, s*L*.25, .5, z0 + sch + .24).rotation.x = -1.05; });
      blocco(g, tessuto(shade(C, 1.3)), L, l*.5, .035, 0, .385, z0 + sch + l*.72, .05, .02, .01, .01); return; }
    for (const s of [-1, 1]){ blocco(g, m, L/2 - .006, D - sch - .005, .18, s*L/4, .255, sch/2, .045, .05, .02, .012); pezzo(g, giro(rett(L/2 - .02, H - .42, .07), stondo(-.07, .07, .03, .04, 2), { bomba:.015 }).rotateX(INC).translate(0, (H - .42)/2, 0), m, s*L/4, .43, z0 + sch + .07).rotation.x = -.14; } } },
  lounge:{ n:'Poltrona in legno e tessuto', cat:'Divani e sedute', w:.74, d:.8, h:.78, c:'#d3c6b1', n1:'tessuto', opts:{ ess:LEGNO1('noce') }, draw:(g,W,D,H,C,C2,o) => {
    /* fianchi in legno con il bracciolo a paletta, due cuscini sospesi */
    const { m } = legno(o, C), t = tessuto(C), x = W/2 - .035, z = D/2;
    [-1, 1].forEach(s => { asse(g, .032, .045, [s*x,.0,z-.05], [s*x,.545,z-.12], m); asse(g, .032, .045, [s*x,0,-z+.04], [s*x,.545,-z+.2], m); asse(g, .028, .05, [s*x,.24,-z+.12], [s*x,.33,z-.09], m);
      pezzo(g, venato(lastra(pillola(.07, D - .1, 5), .024, .006), false), m, s*x, .54, .02); });
    fbox(g, W - .09, .05, .028, 0, .3, z - .12, m); fbox(g, W - .09, .05, .028, 0, .24, -z + .16, m); asse(g, W - .1, .02, [0,.3,-z+.22], [0,H-.05,-z+.03], m);
    blocco(g, t, W - .11, D - .24, .13, 0, .335, .06, .06, .05, .03, .016).rotation.x = .08; schienale(g, t, W - .12, H - .38, .13, 0, .42, -z + .26, .3, .09, .025); } },
  dondolo:{ n:'Sedia a dondolo', cat:'Divani e sedute', w:.62, d:.95, h:1.02, c:'#a9b3a0', n1:'cuscini', opts:{ ess:LEGNO1('rovere') }, draw:(g,W,D,H,C,C2,o) => {
    const { a } = legno(o, C), t = tessuto(C), x = W/2 - .04, z = D/2, c = a.c;
    [-1, 1].forEach(s => { tubo(g, .017, [[s*x,.1,-z+.02],[s*x,.03,-z*.45],[s*x,.018,.05],[s*x,.05,z*.6],[s*x,.14,z-.02]], c, a.o); asta(g, .015, [s*x,.02,.16], [s*x,.64,.24], c, a.o); asta(g, .015, [s*x,.035,-.24], [s*(x-.02),.42,-.2], c, a.o);
      asta(g, .015, [s*(x-.02),.36,-.16], [s*(x-.05),H,-.36], c, a.o); tubo(g, .018, [[s*(x-.03),.62,-.24],[s*x,.655,-.02],[s*(x+.012),.65,.27]], c, a.o); });
    const k = 6; for (let i = 0; i < k; i++){ const u = (i + .5)/k*2 - 1; asta(g, .009, [u*(x - .05),.42,-.19], [u*(x - .07),H - .06,-.348], c, a.o); }
    pezzo(g, venato(lastra(pillola(W - .06, .09, 5), .03, .006), true), fm(c, a.o), 0, H - .06, -.352).rotation.x = -.2;
    pezzo(g, venato(lastra(rett(W - .1, .5, .07), .028, .006), true), fm(c, a.o), 0, .395, .04).rotation.x = -.05; blocco(g, t, W - .13, .45, .06, 0, .425, .05, .07, .03, .015, .014).rotation.x = -.05; schienale(g, t, W - .2, .42, .06, 0, .5, -.17, .22, .08, .014); } },
  sedialegno:{ n:'Sedia in legno curva', cat:'Divani e sedute', w:.54, d:.5, h:.77, c:'#e2d8c6', n1:'seduta', opts:{ ess:LEGNO1('rovere') }, draw:(g,W,D,H,C,C2,o) => {
    /* il bracciolo è un arco solo, lo schienale una forcella a Y */
    const { a } = legno(o, C), c = a.c, x = W/2 - .03, z = D/2, y = H - .06;
    [-1, 1].forEach(s => { asta(g, .016, [s*(x-.03),.43,z-.06], [s*(x-.01),0,z-.03], c, a.o); tubo(g, .015, [[s*(x-.02),0,-z+.03],[s*(x-.06),.4,-z+.09],[s*(x-.015),y+.02,-.03]], c, a.o); tubo(g, .012, [[s*.012,.43,-z+.09],[s*.02,.56,-z+.06],[s*.075,y+.035,-z+.032]], c, a.o); });
    tubo(g, .017, [[-x,y-.01,.1],[-x+.004,y+.01,-.08],[-x*.72,y+.035,-z+.07],[0,y+.045,-z+.02],[x*.72,y+.035,-z+.07],[x-.004,y+.01,-.08],[x,y-.01,.1]], c, a.o, 4);
    [[z-.06,.4],[-z+.1,.34]].forEach(([q, h]) => asta(g, .011, [-x+.04,h,q], [x-.04,h,q], c, a.o)); [-1, 1].forEach(s => asta(g, .011, [s*(x-.035),.36,-z+.09], [s*(x-.03),.36,z-.06], c, a.o));
    pezzo(g, giro(rett(W - .1, D - .1, .05, 2), stondo(.42, .455, .012, .014, 1), { bomba:-.012 }), tessuto(C), 0, 0, .015); } },
  sediapaglia:{ n:'Sedia in paglia di Vienna', cat:'Divani e sedute', w:.47, d:.54, h:.82, c:'#1f1f21', n1:'legno', c2:'#b9bdc1', n2:'tubo', opts:{ ess:FINITURA }, draw:(g,W,D,H,C,C2,o) => {
    /* tubo d'acciaio a sbalzo, senza gambe dietro */
    const { a, m } = legno(o, C), x = W/2 - .015, z = D/2, y = .44, v = vienna();
    [-1, 1].forEach(s => tubo(g, .012, [[s*x,H-.02,-z+.03],[s*x,y+.06,-z+.13],[s*x,y,-z+.22],[s*x,y,z-.07],[s*x,y-.05,z-.02],[s*x,.06,z-.02],[s*x,.014,z-.07],[s*x,.014,-z+.1]], C2, INOX, 4)); asta(g, .012, [-x,.014,-z+.1], [x,.014,-z+.1], C2, INOX);
    const telaio = (w, h, q) => { pezzo(q, venato(giro(rett(w, h, .05), [[0,0],[0,.024],[.035,.024],[.035,0]], { anello:true })), m); pezzo(q, venato(giro(rett(w - .066, h - .066, .025), [[0,.008],[0,.016]])), v).castShadow = false; };
    const s = new THREE.Group(); s.position.set(0, y + .008, .03); telaio(W, D - .13, s); g.add(s); const b = new THREE.Group(); b.rotation.x = INC - .26; b.position.set(0, H - .13, -z + .062); telaio(W, .26, b); g.add(b); } },

  /* ---- tavoli ---- */
  tavolocroce:{ n:'Tavolo in legno a gambe incrociate', cat:'Tavoli e scrivanie', w:2, d:.95, h:.76, c:'#d8cebd', n1:'colore', opts:{ ess:LEGNO1('rovere'), pia:{ n:'Piano', v:[['','Come le gambe'],['marmo','Marmo bianco'],['trav','Travertino'],['nero','Marmo nero']] } }, draw:(g,W,D,H,C,C2,o) => {
    const { m } = legno(o, C), y = H - .042, f = o.pia ? finPiano(C, o.pia) : null, h = D/2 - .08;
    pezzo(g, venato(giro(rett(W, D, .03, 3), [[.022,0],[.002,.02],[0,.026],[0,.038],[.004,.042]]), true), f ? fm(f.c, f.o) : m, 0, y, 0);
    [-1, 1].forEach(s => { const x = s*(W/2 - Math.min(.36, W*.2)); asse(g, .062, .085, [x,0,-h], [x,y,h], m); asse(g, .0585, .085, [x,0,h], [x,y,-h], m); }); fbox(g, W - 2*Math.min(.36, W*.2), .07, .04, 0, y/2 - .035, 0, m, { lungo:true }); } },
  tavolinidue:{ n:'Coppia di tavolini tondi', cat:'Tavoli e scrivanie', w:1.15, d:.8, h:.42, c:'#d8cebd', n1:'colore', c2:'#1f1f21', n2:'struttura', opts:{ ess:LEGNO1('noce'), pia:{ n:'Piano alto', v:[['marmo','Marmo bianco'],['trav','Travertino'],['','Come il basso'],['nero','Marmo nero']] } }, draw:(g,W,D,H,C,C2,o) => {
    const { m } = legno(o, C), f = o.pia ? finPiano(C, o.pia) : null, uno = (r, h, x, z, q) => { pezzo(g, venato(lastra(ellisse(r, r, 36), .022, .006), true), q, x, h - .022, z);
      for (let i = 0; i < 3; i++){ const a = i*2.094 + .4; asta(g, .01, [x + Math.cos(a)*r*.82,h-.02,z + Math.sin(a)*r*.82], [x + Math.cos(a)*r*.7,.01,z + Math.sin(a)*r*.7], C2); } const t = pezzo(g, new THREE.TorusGeometry(r*.7, .008, 5, 28), fm(C2), x, .01, z); t.rotation.x = INC; };
    const r = Math.min(D/2, W*.35), q = Math.min(r*.72, W/2 - r*.45); uno(r, H - .09, -W/2 + r, 0, m); uno(q, H, W/2 - q, D/2 - q - .02, f ? fm(f.c, f.o) : m); } },
  bistrot:{ n:'Tavolino bistrot con due sedie', cat:'Esterno', w:1.5, d:.6, h:.84, c:'#7f9183', n1:'metallo', draw:(g,W,D,H,C) => {
    const o = { roughness:.5 }, r = Math.min(.3, D/2); pezzo(g, giro(ellisse(r, r, 32), [[.006,.7],[0,.706],[0,.72],[.006,.726]]), fm(C, o)); [-1, 1].forEach(s => { asta(g, .011, [s*r*.7,.7,-r*.5], [-s*r*.7,.0,-r*.62], C, o); asta(g, .011, [s*r*.7,.7,r*.5], [-s*r*.7,0,r*.62], C, o); });
    [-1, 1].forEach(s => { const q = new THREE.Group(), w = .4, d = .36; q.position.set(s*(W/2 - d/2 - .02), 0, 0); q.rotation.y = -s*INC; g.add(q);
      for (let k = 0; k < 6; k++) fbox(q, w, .014, .046, 0, .44, -d/2 + .03 + k*.06, C, o); for (let k = 0; k < 2; k++) fbox(q, w, .07, .014, 0, H - .1 - k*.12, -d/2 - .005 + k*.012, C, o);
      [-1, 1].forEach(v => { asta(q, .009, [v*w*.45,H-.03,-d/2-.012], [v*w*.45,0,d/2], C, o); asta(q, .009, [v*w*.4,.44,d/2-.03], [v*w*.4,0,-d/2-.02], C, o); }); }); } },

  /* ---- letti ---- */
  lettobald:{ n:'Letto a baldacchino', cat:'Letti', w:1.7, d:2.1, h:2.1, c:'#e6ddcf', n1:'coperta', c2:'#1f1f21', n2:'telaio', opts:{ ess:FINITURA, tel:{ n:'Veli', v:[['1','Raccolti agli angoli'],['0','Senza']] } }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C2, .45), m = fm(a.c, a.o), t = .042, x = W/2 - t/2, z = D/2 - t/2;
    LEGS4.forEach(p => quadro(g, t, H, t, p[0]*x, 0, p[1]*z, m)); [-1, 1].forEach(s => { [H - t, .24].forEach((y, i) => { fbox(g, W - 2*t, i ? .1 : t, t*.9, 0, y - (i ? .06 : 0), s*z, m, { lungo:true }); fbox(g, t*.9, i ? .1 : t, D - 2*t, s*x, y - (i ? .06 : 0), 0, m); }); });
    for (let k = 0; k < 9; k++) asta(g, .008, [-x + (k + .5)*2*x/9,.28,-z], [-x + (k + .5)*2*x/9,1.05,-z], a.c, a.o); fbox(g, W - 2*t, .035, .03, 0, 1.05, -z, m, { lungo:true }); fbox(g, W - 2*t, .02, D - 2*t, 0, .2, 0, corpo(a,.8), a.o);
    biancheria(g, W - 2*t - .03, D - 2*t - .02, .22, .52, 0, C, 2);
    if (o.tel === '1') LEGS4.forEach(p => { /* velo a pieghe, stretto a metà da un nastro */
      const P = []; for (let i = 0; i < 20; i++){ const b = i/20*2*Math.PI, r = i % 2 ? .055 : .085; P.push([Math.cos(b)*r, Math.sin(b)*r]); } pezzo(g, giro(P, [[-.012,.02],[0,.5],[.032,1.02],[.032,1.06],[.005,1.5],[-.02,H - t - .004]]), tessuto('#f2ede4'), p[0]*(x - .06), 0, p[1]*(z - .07)); }); } },
  lettocastello:{ n:'Letto a castello', cat:'Letti', w:1, d:2.05, h:1.7, c:'#8fa3b0', n1:'coperte', c2:'#f1ece4', n2:'struttura', opts:{ ess:FINITURA, sot:{ n:'Sotto', v:[['0','Libero'],['1','Due cassettoni']] } }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C2, .5), m = fm(a.c, a.o), t = .055, x = W/2 - t/2, z = D/2 - t/2, alto = H - .5;
    LEGS4.forEach(p => quadro(g, t, H, t, p[0]*x, 0, p[1]*z, m));
    [.3, alto].forEach((y, k) => { fbox(g, W - 2*t, .02, D - 2*t, 0, y, 0, corpo(a,.85), a.o); [-1, 1].forEach(s => { fbox(g, t*.6, .13, D - 2*t, s*x, y - .06, 0, m); fbox(g, W - 2*t, .13, t*.6, 0, y - .06, s*z, m); fbox(g, W - 2*t, .09, t*.5, 0, y + .28, s*z, m); });
      const q = new THREE.Group(); q.position.y = y + .02; g.add(q); const li = tessuto('#f4f0e8'); blocco(q, li, W - 2*t - .02, D - 2*t - .02, .13, 0, 0, 0, .05, .035); blocco(q, tessuto(k ? shade(C,1.25) : C), W - 2*t - .012, D*.62, .05, 0, .1, D*.16, .05, .03, .01, .012); pezzo(q, guanciale(W - .32, .36, .13, 6), li, 0, .19, -z + .24).rotation.x = -1.2; });
    [-1, 1].forEach(s => [0, 1].forEach(k => fbox(g, t*.5, .07, s < 0 ? D - 2*t : D - 2*t - .48, s*x, alto + .16 + k*.15, s < 0 ? 0 : -.24, m)));
    /* scaletta davanti, verso i piedi */
    const lz = z - .5; [0, .4].forEach(q => quadro(g, .035, alto + .3, .05, W/2 + .02, 0, lz + q, m)); for (let k = 1; k < 6; k++) asta(g, .015, [W/2 + .02,alto*k/5.3,lz], [W/2 + .02,alto*k/5.3,lz + .4], a.c, a.o);
    if (o.sot === '1') [-1, 1].forEach(s => { fbox(g, W - .1, .16, D/2 - t - .02, 0, .04, s*(D/4 - t/4), corpo(a,.92), a.o); fbox(g, .014, .012, .16, W/2 - .044, .14, s*(D/4 - t/4), '#c9ccd0', INOX); }); } },

  /* ---- contenitori ---- */
  scorrevole:{ n:'Armadio scorrevole', cat:'Armadi e contenitori', w:2.4, d:.65, h:2.5, c:'#e6ddcf', n1:'ante', c2:'#b8935a', n2:'profili', opts:{ ess:FINITURA, ant:{ n:'Ante', v:[['mix','Una a specchio'],['pie','Tutte piene'],['fum','Vetro fumé']] } }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C), t = .024, n = W > 2.7 ? 3 : 2, L = W - 2*t, w = L/n + .02, pr = { metalness:.6, roughness:.32 };
    fbox(g, L, H - .09, D - .13, 0, .06, -.055, corpo(a,.8), a.o); fbox(g, W - .02, .06, D - .06, 0, 0, -.02, corpo(a,.6), a.o); [-1, 1].forEach(s => fbox(g, t, H - .02, D, s*(W/2 - t/2), .01, 0, a.c, a.o)); fbox(g, W, .035, D + .004, 0, H - .035, 0, a.c, a.o);
    for (let k = 0; k < n; k++){ const x = -L/2 + L/n*(k + .5) + (k === 0 ? .01 : k === n - 1 ? -.01 : 0), z = D/2 - (k % 2 ? .02 : .05), sp = o.ant === 'mix' && k === n - 1, fu = o.ant === 'fum', h = H - .105;
      fbox(g, w - .03, h - .02, .014, x, .075, z, sp ? '#dfe6ea' : fu ? '#2b2a29' : a.c, sp ? { metalness:.95, roughness:.05 } : fu ? { roughness:.12 } : a.o);
      [-1, 1].forEach(s => fbox(g, .016, h, .024, x + s*(w/2 - .009), .064, z, C2, pr)); [.064, .06 + h - .012].forEach(y => fbox(g, w - .034, .016, .022, x, y, z, C2, pr)); } } },
  cabina:{ n:'Cabina armadio a giorno', cat:'Armadi e contenitori', w:2.4, d:.55, h:2.4, c:'#e6ddcf', n1:'colore', opts:{ ess:LEGNO1('fume'), led:{ n:'Luce', v:[['1','Striscia LED'],['0','No']] } },
    luci:(W,D,H,o) => o.led === '0' ? [] : [{ x:0, y:H - .05, z:D/2 - .08, len:W - .1, dir:[0,-1,0], lm:200 * W }], draw:(g,W,D,H,C,C2,o) => {
    /* fianchi e ripiani a vista; in ogni campata vestiti appesi, o cassetti con maglie piegate */
    const { a, m } = legno(o, C), t = .024, n = Math.max(1, Math.round(W/.8)), p = (W - t)/n, w = p - t; fbox(g, W - .01, H - .06, .012, 0, .05, -D/2 + .008, corpo(a,.75), a.o); fbox(g, W - .01, .05, D - .05, 0, 0, -.02, NERO);
    for (let k = 0; k <= n; k++) fbox(g, t, H - .05, D, -W/2 + t/2 + k*p, .05, 0, m); fbox(g, W, t, D + .002, 0, H - t, 0, m, { lungo:true });
    for (let k = 0; k < n; k++){ const x = -W/2 + t + w/2 + k*p, rip = y => fbox(g, w, t, D - .03, x, y, -.004, m, { lungo:true }); rip(.05); rip(H - .42);
      for (let i = 0; i < 2; i++) blocco(g, tessuto(['#cbbfab','#8f9583','#d8cebd','#a9b3a0'][(k*2 + i) % 4]), w*.4, D*.6, .2, x + (i - .5)*w*.48, H - .392, 0, .03, .03);
      if (k % 2 === 1){ const q = Object.assign({ man:'nera' }, {}), s = new THREE.Group(); s.position.x = x; g.add(s); fbox(s, w - .01, .56, D - .06, 0, .078, -.02, corpo(a,.7), a.o); cassetti(s, w - .004, .56, .08, D/2 - .016, 3, 1, a, q); rip(.645); const r = 3, dy = (H - .42 - .67)/r; for (let j = 1; j < r; j++) rip(.645 + j*dy);
        for (let j = 0; j < r; j++) for (let i = 0; i < 2; i++) for (let u = 0; u < 3; u++) maglia(g, STOFFE[(j*3 + i*2 + u + k) % 8], .27, .34, .05, x + (i - .5)*w*.47, .673 + j*dy + u*.052, .03); }
      else { vestiti(g, x, H - .5, 0, w - .02, 1.25, .42, k + 2); [0, 1].forEach(i => blocco(g, fm(['#5a4032','#e3dacb'][i], { roughness:.5 }), .1, .27, .09, x - w*.25 + i*.13, .078, .06, .045, .04)); } }
    ledCucina(g, W - .06, 0, H - t - .012, D/2 - .06, o); } },
  credenzapaglia:{ n:'Credenza in paglia di Vienna', cat:'Armadi e contenitori', w:1.6, d:.42, h:.82, c:'#1f1f21', n1:'colore', opts:{ ess:LEGNO1('rovere') }, draw:(g,W,D,H,C,C2,o) => {
    const { a, m } = legno(o, C), y = .2, t = .024, L = W - 2*t, h = H - y - 2*t, n = Math.max(2, Math.round(W/.42)), dw = L/n, z = D/2 - .02, v = vienna();
    gambe(g, W, D, y + .005, .017, .1, .05, a.c, a.o); fbox(g, L, h, D - .05, 0, y + t, -.016, corpo(a,.6), a.o); [-1, 1].forEach(s => fbox(g, t, H - y - .002, D - .002, s*(W/2 - t/2), y, 0, m)); fbox(g, L, t, D - .002, 0, y, 0, m, { lungo:true }); piano(g, a, W, D, H - t, t);
    for (let k = 0; k < n; k++){ const x = -L/2 + dw*(k + .5), q = .04; pezzo(g, venato(giro(rett(dw - .006, h - .006, .004, 1), [[0,-.01],[0,.01],[q,.01],[q,-.01]], { anello:true }).rotateX(INC)), m, x, y + t + h/2, z); quadro(g, dw - 2*q + .004, h - 2*q + .004, .006, x, y + t + q - .002, z, v); fcyl(g, .011, .02, x + (k % 2 ? -1 : 1)*(dw/2 - .022), y + t + h/2, z + .02, '#b8935a', INOX).rotation.x = INC; } } },
  toeletta:{ n:'Toeletta con specchio tondo', cat:'Tavoli e scrivanie', w:1, d:.42, h:1.35, c:'#e2cfc4', n1:'colore', c2:'#b8935a', n2:'metallo', opts:{ ess:FINITURA }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C), y = .75, r = Math.min(.29, (H - y)/2 - .01), me = { metalness:.65, roughness:.35 }; LEGS4.forEach(p => asta(g, .012, [p[0]*(W/2-.06),y-.13,p[1]*(D/2-.05)], [p[0]*(W/2-.04),0,p[1]*(D/2-.03)], C2, me));
    fbox(g, W - .02, .115, D - .03, 0, y - .14, -.01, corpo(a,.9), a.o); piano(g, a, W, D, y - .025); cassetti(g, W - .016, .113, y - .139, D/2 - .014, 1, 2, a, { man:'ottone' });
    pezzo(g, giro(ellisse(r, r, 40), [[0,-.01],[0,.012],[.014,.012],[.014,-.01]], { anello:true }).rotateX(INC), fm(C2, me), 0, H - r, -D/2 + .05); pezzo(g, giro(ellisse(r - .012, r - .012, 40), [[0,-.008],[0,.004]]).rotateX(INC), fm('#dfe6ea', { metalness:.95, roughness:.05 }), 0, H - r, -D/2 + .05).castShadow = false;
    asta(g, .01, [0,y,-D/2+.05], [0,H-2*r+.01,-D/2+.05], C2, me); fcyl(g, .07, .012, 0, y, -D/2 + .08, C2, me); fcyl(g, .028, .07, W*.33, y, -.04, '#c98f86', { roughness:.35 }); fcyl(g, .022, .1, W*.4, y, -.1, '#e9e3d6', { roughness:.35 }); fcyl(g, .035, .035, W*.36, y, .06, '#efe9dc', { roughness:.35 });
    /* pouf tondo sotto il piano */
    pezzo(g, giro(ellisse(.18, .18, 24), stondo(.02, .44, .02, .045, 2), { bomba:.012 }), tessuto(shade(o.ess ? '#e2cfc4' : C, 1.1)), 0, 0, D/2 + .02); } },
  ingresso:{ n:'Mobile ingresso con panca e ganci', cat:'Armadi e contenitori', w:1.2, d:.4, h:2, c:'#8f9583', n1:'colore', c2:'#d8cebd', n2:'cuscino', opts:{ ess:LEGNO1('rovere') }, draw:(g,W,D,H,C,C2,o) => {
    /* sotto le scarpe, in mezzo la panca, dietro le doghe con i ganci, in alto il ripiano */
    const { a, m } = legno(o, C), z0 = -D/2, t = .024, ys = .44, n = Math.round(W/.1); fbox(g, W, .02, .01, 0, ys, z0 + .012, m);
    for (let k = 0; k < n; k++) quadro(g, W/n - .008, H - ys - .02, .018, -W/2 + W/n*(k + .5), ys + .01, z0 + .01, m);
    [-1, 0, 1].forEach(s => fbox(g, t, ys - .03, D - .02, s*(W/2 - t/2), 0, 0, m)); [.05, .23].forEach(y => fbox(g, W - 2*t, .018, D - .04, 0, y, 0, m, { lungo:true })); fbox(g, W, .03, D, 0, ys - .03, 0, m, { lungo:true });
    blocco(g, tessuto(C2), W - .02, D - .05, .055, 0, ys, .015, .04, .03, .01, .01); fbox(g, W, t, D*.72, 0, H - .25, z0 + D*.36, m, { lungo:true });
    const g2 = Math.max(3, Math.round(W/.24)); for (let k = 0; k < g2; k++){ const x = -W/2 + W/g2*(k + .5); asta(g, .008, [x,1.55,z0+.02], [x,1.57,z0+.085], '#1f1f21'); fcyl(g, .016, .01, x, 1.57, z0 + .088, NERO).rotation.x = INC; }
    const x = -W/2 + W/g2*.5; pezzo(g, giro(rett(.34, .1, .04, 2), [[.03,0],[.015,.04],[0,.3],[.02,.8],[.05,.95]], { alt:(X, Z, Y) => Y > .7 ? Y - X*X*1.2 : Y }), tessuto('#5b6472'), x + .05, .6, z0 + .09); pezzo(g, giro(pillola(.3, .09, 4), [[.01,0],[0,.02],[0,.26],[.012,.3]]), fm('#b98a6a'), W/2 - W/g2*.5 - .06, 1.12, z0 + .085); tubo(g, .008, [[W/2 - W/g2*.5 - .16,1.4,z0+.085],[W/2 - W/g2*.5 - .02,1.6,z0+.07],[W/2 - W/g2*.5 + .04,1.4,z0+.085]], '#8a6549');
    [-.3, .22].forEach((u, i) => [0, .12].forEach(q => blocco(g, fm(i ? '#e9e3d6' : '#4a4f56'), .1, .27, .09, u*W + q, .068, .02, .045, .035))); blocco(g, tessuto('#cbbfab'), W*.36, D*.5, .17, -W*.25, H - .225, z0 + D*.36, .03, .02); } },
  libreriacubi:{ n:'Libreria divisoria asimmetrica', cat:'Armadi e contenitori', w:1.6, d:.34, h:1.9, c:'#f1ece4', n1:'colore', opts:{ ess:LEGNO1('') }, draw:(g,W,D,H,C,C2,o) => {
    /* si passa dietro: aperta da tutte e due le parti, montanti sfalsati */
    const { m } = legno(o, C), t = .026, r = Math.max(2, Math.round(H/.38)), dy = (H - t)/r, SPLIT = [[.3,.66],[.42],[.22,.55,.8],[.5,.74],[.35]]; for (let k = 0; k <= r; k++) fbox(g, W, t, D, 0, k*dy, 0, m, { lungo:true });
    for (let k = 0; k < r; k++){ const u = SPLIT[k % 5]; [t/2/W, ...u, 1 - t/2/W].forEach(q => fbox(g, t, dy - t + .004, D - .01, -W/2 + q*W, k*dy + t - .002, 0, m));
      const x = -W/2 + u[0]*W; for (let i = 0; i < 4 + k % 3; i++) fbox(g, .026, Math.min(dy - .06, .2 + (i*5 + k) % 4*.018), D*.6, x - .05 - i*.031, k*dy + t, 0, ['#e6dfd0','#cbbfab','#8f9583','#b98a6a','#5b6472'][(i*2 + k) % 5], { roughness:.85 });
      if (k % 2) pezzo(g, new THREE.LatheGeometry(new THREE.SplineCurve([[.03,0],[.07,.05],[.075,.11],[.03,.18],[.034,.21]].map(p => new THREE.Vector2(p[0], p[1]*Math.min(1, (dy - .05)/.22)))).getPoints(10), 16), fm('#d8cebd', { roughness:.85, side:THREE.DoubleSide }), W/2 - .16, k*dy + t, 0); } } },
  carrellobar:{ n:'Carrello bar', cat:'Armadi e contenitori', w:.75, d:.42, h:.85, c:'#b8935a', n1:'telaio', opts:{ rip:{ n:'Ripiani', v:[['vet','Vetro'],['marmo','Marmo bianco'],['noce','Noce']] } }, draw:(g,W,D,H,C,C2,o) => {
    const me = { metalness:.65, roughness:.35 }, x = W/2 - .02, z = D/2 - .02, f = o.rip === 'vet' ? null : finPiano(C, o.rip); LEGS4.forEach(p => { asta(g, .01, [p[0]*x,.07,p[1]*z], [p[0]*x,H-.02,p[1]*z], C, me); const q = fcyl(g, .035, .02, p[0]*x, .025, p[1]*z, NERO); q.rotation.z = INC; q.position.y = .035; });
    [.16, H - .16].forEach(y => { quadro(g, W - .03, .012, D - .03, 0, y, 0, f ? fm(f.c, f.o) : fm('#cfe0e2', { transparent:true, opacity:.4, roughness:.05 })); [0, .07].forEach(q => [-1, 1].forEach(s => { rod(g, .006, [-x,y+q,s*z], [x,y+q,s*z], C, me); rod(g, .006, [s*x,y+q,-z], [s*x,y+q,z], C, me); })); }); [-1, 1].forEach(s => asta(g, .01, [s*x,H-.02,-z], [s*x,H-.02,z], C, me));
    const bott = (x, y, z, c, h) => pezzo(g, new THREE.LatheGeometry([[.0005,0],[.036,0],[.038,.01],[.038,.6],[.013,.76],[.013,.97],[.016,.97],[.016,1],[.0005,1]].map(p => new THREE.Vector2(p[0], p[1]*h)), 14), fm(c, { roughness:.15 }), x, y, z);
    [['#3c5a3a',.3],['#7a3f22',.26],['#d8d2c0',.24]].forEach(([c, h], i) => bott(-W*.3 + i*.1, H - .148, -.04 + (i % 2)*.07, c, /** @type {number} */ (h))); bott(-.1, .172, 0, '#2f3d33', .31); bott(.02, .172, .05, '#2f3d33', .31); fcyl(g, .075, .15, W*.24, .172, 0, '#c9ccd0', INOX);
    for (let i = 0; i < 4; i++) fcyl(g, .033, .085, W*.12 + (i % 2)*.085, H - .148, -.05 + (i > 1 ? .09 : 0), '#dfe6e4', { roughness:.15 }); } },

  /* ---- atmosfera e divisori ---- */
  camino:{ n:'Camino a bioetanolo', cat:'Clima', w:1.5, d:.35, h:1.15, c:'#ece5d9', n1:'rivestimento', opts:{ mat:{ n:'Materiale', v:[['','Colore scelto'],['trav','Travertino'],['marmo','Marmo bianco'],['cem','Cemento'],['noce','Noce']] }, fuo:{ n:'Fuoco', v:[['1','Acceso'],['0','Spento']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* rivestimento con la bocca larga e bassa; dentro, vetro nero e una fila di fiamme */
    const f = o.mat ? finPiano(C, o.mat) : { c:C, o:{ roughness:.75 } }, bw = W*.68, bh = clamp(H*.36, .2, .5), by = Math.min(.36, H*.32), s = new THREE.Shape([[-W/2,0],[W/2,0],[W/2,H-.05],[-W/2,H-.05]].map(p => new THREE.Vector2(p[0], p[1])));
    s.holes.push(new THREE.Path([[-bw/2,by],[-bw/2,by+bh],[bw/2,by+bh],[bw/2,by]].map(p => new THREE.Vector2(p[0], p[1])))); pezzo(g, venato(new THREE.ExtrudeGeometry(s, { depth:D - .05, bevelEnabled:false })), fm(f.c, f.o), 0, 0, -D/2 + .012); pezzo(g, venato(lastra(rett(W + .06, D, .01, 1), .05), true), fm(f.c, f.o), 0, H - .05, 0);
    fbox(g, bw + .01, bh + .01, .01, 0, by - .005, -D/2 + .006, '#151413', { roughness:.35 }); [-1, 1].forEach(v => fbox(g, .012, bh, D - .09, v*(bw/2 - .004), by, -.012, '#1a1918', { roughness:.35 })); fbox(g, bw, .012, D - .07, 0, by, -.012, '#1a1918', { roughness:.35 }); fbox(g, bw, .012, D - .07, 0, by + bh - .012, -.012, '#1a1918', { roughness:.35 });
    fbox(g, bw*.8, .035, .1, 0, by + .01, -.01, '#3a3b3d', INOX); fbox(g, bw*.74, .004, .03, 0, by + .044, -.01, '#0c0c0c');
    if (o.fuo === '0') return;
    const n = Math.max(5, Math.round(bw/.075)), F = (r, h, m, dz) => { const L = []; for (let i = 0; i < n; i++){ const k = h*(.6 + ((i*7 + 3) % 5)*.1), q = new THREE.LatheGeometry([[.0005,0],[r*.8,k*.1],[r,k*.28],[r*.62,k*.58],[r*.22,k*.84],[.0005,k]].map(p => new THREE.Vector2(p[0], p[1])), 7), p = q.attributes.position;
      for (let j = 0; j < p.count; j++) p.setX(j, p.getX(j) + Math.sin(p.getY(j)/k*3 + i)*r*.5*(p.getY(j)/k)); L.push([q, -bw*.35 + bw*.7*(i + .5)/n]); } L.forEach(([q, x]) => { const v = pezzo(g, q, m, x, by + .046, -.01 + dz); v.castShadow = v.receiveShadow = false; }); };
    F(.032, bh*.62, gm('#ff9a3c','#ff7a1c',1.7,false), 0); F(.017, bh*.36, gm('#fff0c0','#ffd98a',2.2,false), .02); } },
  separe:{ n:'Divisorio a listelli', cat:'Decorazioni e tessili', w:1.2, d:.08, h:2.6, c:'#8f9583', n1:'colore', opts:{ ess:LEGNO1('rovere'), pas:{ n:'Listelli', v:[['fit','Fitti'],['lar','Radi'],['gir','Girati di taglio']] } }, draw:(g,W,D,H,C,C2,o) => {
    const { m } = legno(o, C), l = o.pas === 'gir' ? .022 : .035, n = Math.max(3, Math.round(W/(o.pas === 'lar' ? .13 : .075))); [0, H - .03].forEach(y => fbox(g, W, .03, D, 0, y, 0, m, { lungo:true }));
    for (let k = 0; k < n; k++){ const q = quadro(g, l, H - .058, D - .012, -W/2 + l/2 + (W - l)*k/(n - 1), .029, 0, m); if (o.pas === 'gir' && k && k < n - 1) q.rotation.y = .6; } } },
  paravento:{ n:'Paravento', cat:'Decorazioni e tessili', w:1.5, d:.35, h:1.75, c:'#1f1f21', n1:'colore', opts:{ ess:LEGNO1('noce'), tel:{ n:'Pannelli', v:[['pag','Paglia di Vienna'],['tes','Tessuto chiaro']] } }, draw:(g,W,D,H,C,C2,o) => {
    const { m } = legno(o, C), n = Math.max(3, Math.round(W/.45)), p = W/n, a = Math.atan2(D - .03, p), L = p/Math.cos(a), b = .04, f = o.tel === 'pag' ? vienna() : tessuto('#ece4d6');
    for (let k = 0; k < n; k++){ const q = new THREE.Group(); q.position.x = -W/2 + p*(k + .5); q.rotation.y = k % 2 ? a : -a; g.add(q); const w = L - .03; [-1, 1].forEach(s => quadro(q, b, H, .024, s*(w/2 - b/2), 0, 0, m)); [.1, H*.62, H - b].forEach(y => quadro(q, w - 2*b, b, .022, 0, y, 0, m)); [[.1+b,H*.62],[H*.62+b,H-b]].forEach(([y0, y1]) => quadro(q, w - 2*b + .004, y1 - y0 + .004, .006, 0, y0 - .002, 0, f)); } } },

  /* ---- esterno ---- */
  salottoesterno:{ n:'Salotto angolare da esterno', cat:'Esterno', w:2.4, d:1.7, h:.72, c:'#e3dbcc', n1:'cuscini', c2:'#5a5d60', n2:'struttura', opts:{ ess:{ n:'Struttura', v:[['','Alluminio, colore scelto'],['noce','Legno scuro'],['rovere','Legno chiaro']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* telaio leggero, cuscini spessi; penisola a destra e tavolino basso nell'angolo libero */
    const a = finitura(o.ess, C2, .5), m = fm(a.c, a.o), t = tessuto(C), s = Math.min(.8, D*.48), x1 = W/2, z0 = -D/2, y = .24, b = .05;
    fbox(g, W, .05, s, 0, y, z0 + s/2, m, { lungo:true }); fbox(g, s, .048, D - s, x1 - s/2, y, z0 + s + (D - s)/2, m); [[-x1+b/2,z0+b/2],[x1-b/2,z0+b/2],[-x1+b/2,z0+s-b/2],[x1-b/2,D/2-b/2],[x1-s+b/2,D/2-b/2]].forEach(([x, z]) => quadro(g, b, y + .002, b, x, 0, z, m));
    [.42, .52, .62].forEach(h => { fbox(g, W - b, .035, .02, 0, h, z0 + .014, m, { lungo:true }); fbox(g, .02, .035, D - b, x1 - .014, h, 0, m); }); [[-x1+b/2,z0+.02],[x1-.02,z0+.02],[x1-.02,D/2-.03]].forEach(([x, z]) => quadro(g, .035, .42, .035, x, y + .04, z, m)); fbox(g, .06, .03, s - .02, -x1 + .03, .56, z0 + s/2, m); quadro(g, .035, .3, .035, -x1 + .03, y + .04, z0 + s - .04, m);
    const l = W - s - .07, n = Math.max(1, Math.round(l/.75)), w = l/n; for (let k = 0; k < n; k++){ const x = -x1 + .07 + w*(k + .5); blocco(g, t, w - .01, s - .06, .14, x, y + .052, z0 + s/2 + .02, .045, .04, .02, .012); schienale(g, t, w - .03, H - .4, .14, x, y + .19, z0 + .16, .2); }
    blocco(g, t, s - .05, D - .06, .14, x1 - s/2 - .02, y + .052, .02, .045, .04, .02, .012); schienale(g, t, s - .22, H - .4, .14, x1 - s/2 - .08, y + .19, z0 + .16, .2); const q = schienale(g, t, D - s - .06, H - .4, .14, x1 - .16, y + .19, z0 + s + (D - s)/2 - .02, .2); q.rotation.set(-.2, -INC, 0, 'YXZ');
    const tx = -x1 + (W - s)*.42, tz = D/2 - .32; if (W - s > 1 && D - s > .6){ pezzo(g, venato(lastra(rett(.75, .5, .04), .025), true), m, tx, .3, tz); LEGS4.forEach(p => quadro(g, .03, .302, .03, tx + p[0]*.32, 0, tz + p[1]*.2, m)); } } }
};
