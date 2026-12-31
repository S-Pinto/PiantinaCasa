import * as THREE from 'three';
import { INOX, LEGS4, anta, fbox, fcyl, fm, gbox, gm, maniglia, rod, shade } from './furniture.js';
import { cannelli, contorno, ellisse, essenza, giro, guanciale, pezzo, pillola, stondo, tessuto, venato } from './arredi-casa.js';
import { FORME, MANIGLIE, STILI_ANTA, finPiano } from './cucina.js';
import { legnoMat } from './materials.js';

/* Gli arredi di sempre: divani, sedie, tavoli, letti, contenitori, frigoriferi, bagno.
   Chiavi, misure, colori e scelte già salvate valgono come prima: cambia solo il disegno. */

const NERO = '#1f1f21', INC = Math.PI / 2;
const nomi = e => Object.keys(e).sort((a, b) => (b === '' ? 1 : 0) - (a === '' ? 1 : 0)).map(k => [k, e[k].n]);

/* ---- scelte comuni ---- */
const FINITURA = { n:'Finitura', v:[['','Colore scelto'],['rovere','Rovere'],['noce','Noce'],['ciliegio','Ciliegio'],['fume','Rovere fumé'],['sbianc','Rovere sbiancato']] };
const FRONTI = () => ({ ess:FINITURA, sti:{ n:'Disegno delle ante', v:nomi(STILI_ANTA) }, man:{ n:'Maniglie', v:nomi(MANIGLIE).filter(([k]) => !MANIGLIE[k].gola) }, mf:{ n:'Forma delle maniglie', v:nomi(FORME) } });
/* legno o colore. a: come lo vuole anta() */
const finitura = (k, C, r = .5) => { const c = !k ? null : k === 'sbianc' ? essenza('sbianc', C) : legnoMat(k); return c ? { c, base:'#8a6a4c' } : { c:C, o:{ roughness:r }, base:C }; };
const corpo = (a, f) => a.c.isMaterial ? a.c : shade(a.base, f);

/* ---- forme ---- */
const rett = (w, d, r, s = 3) => contorno([[-w/2,-d/2,r],[w/2,-d/2,r],[w/2,d/2,r],[-w/2,d/2,r]], s);
/* blocco imbottito con gli spigoli tondi: in pianta r, in basso r0, in alto r1. Il raggio in pianta deve superare il rientro in alto, o gli angoli si rivoltano */
const blocco = (g, m, w, d, h, x, y, z, r, r1 = r, r0 = .02, bomba = 0) => pezzo(g, giro(rett(w, d, Math.max(r, r1 + .012)), stondo(0, h, r0, r1, 2), bomba ? { bomba } : {}), m, x, y, z);
/* cuscino in piedi, gonfio davanti, appoggiato indietro di inc */
const schienale = (g, m, w, h, t, x, y, z, inc, r = .1, bomba = .02) => { const q = pezzo(g, giro(rett(w, h, r), stondo(-t/2, t/2, t*.3, t*.4, 2), { bomba }).rotateX(INC).translate(0, h/2, 0), m, x, y, z); q.rotation.x = -inc; return q; };
/* profilo disegnato di fianco ([z, y, raggio]) e portato in larghezza */
const FIANCO = new THREE.Matrix4().makeBasis(new THREE.Vector3(0,0,1), new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0));
const fianco = (V, w, r, s = 3) => giro(contorno(V, s), stondo(-w/2, w/2, r, r, 2)).applyMatrix4(FIANCO);
/* piano sottile con il filo appena smussato */
const lastra = (P, t, e = .004) => giro(P, [[e,0],[0,e],[0,t-e],[e,t]]);
/* fascia curva per gli schienali: larga w, spessa s, curva di c; cade di giu verso i lati */
function fascia(w, h, s, c, giu = 0, r = .022, k = 8){
  const P = [], R = (w * w / 4 + c * c) / (2 * c), A = Math.asin(Math.min(1, w / 2 / R));
  for (let i = 0; i <= k; i++){ const a = -A + 2 * A * i / k; P.push([Math.sin(a) * R, -Math.cos(a) * R + R]); }
  for (let i = k; i >= 0; i--){ const a = -A + 2 * A * i / k; P.push([Math.sin(a) * (R - s), -Math.cos(a) * (R - s) + R]); }
  return giro(P, stondo(0, h, r, r, 2), { nastro:2*k + 1, alt:(x, z, y) => y * (1 - giu * Math.pow(Math.abs(x) / (w/2), 3)) });
}
/* catino visto da dentro: scende dal contorno al fondo */
const conca = (g, P, y, prof, c, r = .05) => { const q = pezzo(g, giro(P, [[0,y],[.006,y-prof+r],[.006+r*.3,y-prof+r*.3],[.006+r,y-prof]]), fm(c, { roughness:.18 })); q.castShadow = false; return q; };
/* gambe tonde rastremate, un po' aperte */
const gambe = (g, W, D, y, r, dentro, fuori, c, o) => LEGS4.forEach(p => { const q = rod(g, r, [p[0]*(W/2-dentro),y,p[1]*(D/2-dentro)], [p[0]*(W/2-fuori),0,p[1]*(D/2-fuori)], c, o); q.castShadow = true; });
const rubinetto = (g, y, z, h = .15, s = .12, x = 0) => { rod(g, .013, [x,y,z], [x,y+h,z], '#c9ccd0', INOX); rod(g, .011, [x,y+h-.006,z], [x,y+h-.012,z+s], '#c9ccd0', INOX); fcyl(g, .022, .006, x, y, z, '#c9ccd0', INOX); };

/* ---- sedute ---- */
const FORMA = { n:'Forma', v:[['','Morbida'],['sot','Braccioli sottili'],['alt','Classica con braccioli tondi']] };
const CUSCINI = { n:'Cuscini', v:[['0','Senza'],['2','Due'],['4','Quattro']] };
function divano(g, W, D, H, C, C2, o){
  const m = tessuto(C), sot = o.for === 'sot', tondi = o.for === 'alt', b = Math.min(sot ? .09 : tondi ? .2 : .17, W * .2), n = Math.max(1, Math.round((W - 2*b) / .72)), ys = H * .5, sch = .16, in_ = W - 2*b;
  gambe(g, W, D, .12, .016, .12, .09, C2);
  blocco(g, m, W - .03, D - .04, ys - .22, 0, .1, 0, .05, .02);
  /* schienale basso dietro, braccioli, poi i cuscini: la fuga fra l'uno e l'altro resta in ombra */
  blocco(g, m, W - .02, sch, H * .86 - .12, 0, .12, -D/2 + sch/2 + .005, .05, .05);
  [-1, 1].forEach(s => { const x = s * (W/2 - b/2), h = H * (sot ? .62 : .66);
    if (tondi){ blocco(g, m, b - .05, D - .03, h - .14, x, .11, 0, .04, .02); pezzo(g, giro(rett(b, b, b*.49, 4), stondo(0, D - .02, .015, .02, 1)).rotateX(INC), m, x, h - .05, -D/2 + .01); }
    else blocco(g, m, b, D - .01, h - .1, x, .1, 0, sot ? .035 : .06, sot ? .03 : .06); });
  const w = in_ / n;
  for (let i = 0; i < n; i++){ const x = -in_/2 + w * (i + .5);
    blocco(g, m, w - .008, D - sch - .01, .17, x, ys - .155, sch/2 + .005, .045, .05, .02, .014);
    schienale(g, m, w - .014, H - ys + .02, .17, x, ys + .0, -D/2 + sch + .12, .2); }
  const k = +(o.cus || 0), cu = tessuto(shade(C, 1.35)), c2 = tessuto(shade(C, .7));
  for (let i = 0; i < k; i++){ const s = i % 2 ? 1 : -1, q = pezzo(g, guanciale(i > 1 ? .4 : .46, i > 1 ? .32 : .42, .15, 6), i > 1 ? c2 : cu, s * (in_/2 - (i > 1 ? .42 : .22)), ys + (i > 1 ? .17 : .21), -D/2 + sch + (i > 1 ? .36 : .29)); q.rotation.set(-.32, s * -.2, 0, 'YXZ'); }
}
const SEDUTE = {
  divano:{ n:'Divano 3 posti', cat:'Divani e sedute', w:2.2, d:.95, h:.85, c:'#3d4147', n1:'tessuto', c2:'#222', n2:'piedini', opts:{ for:FORMA, cus:CUSCINI }, draw:divano },
  poltrona:{ n:'Poltrona', cat:'Divani e sedute', w:.9, d:.9, h:.85, c:'#3d4147', n1:'tessuto', opts:{ for:FORMA }, draw:(g,W,D,H,C,C2,o) => divano(g, W, D, H, C, '#222', o) },
  divanoang:{ n:'Divano angolare', cat:'Divani e sedute', w:2.7, d:1.7, h:.85, c:'#8b8f94', n1:'tessuto', c2:'#222', n2:'piedini', opts:{ cus:CUSCINI }, draw:(g,W,D,H,C,C2,o) => {
    /* penisola a destra, schienale in un pezzo solo che gira l'angolo */
    const m = tessuto(C), s = Math.min(.95, D), x1 = W/2, z0 = -D/2, sch = .17, b = .17, ys = H * .5, lung = D - s > .1, L = (e, r) => contorno(lung ? [[-x1+e,z0+e,r],[x1-e,z0+e,r],[x1-e,D/2-e,r],[x1-s+e,D/2-e,r],[x1-s+e,z0+s-e,.04],[-x1+e,z0+s-e,r]] : [[-x1+e,z0+e,r],[x1-e,z0+e,r],[x1-e,z0+s-e,r],[-x1+e,z0+s-e,r]], 3);
    [[-x1+.1,z0+.1],[-x1+.1,z0+s-.1],[x1-.1,z0+.1],[x1-.1,D/2-.1],[x1-s+.1,D/2-.1]].forEach(p => fcyl(g, .018, .12, p[0], 0, p[1], C2));
    pezzo(g, giro(L(.015, .05), stondo(.1, ys - .12, .02, .02, 2)), m);
    pezzo(g, giro(contorno([[-x1+.01,z0+.005,.05],[x1-.005,z0+.005,.07],[x1-.005,D/2-.01,.05],[x1-sch,D/2-.01,.05],[x1-sch,z0+sch,.05],[-x1+.01,z0+sch,.05]], 3), stondo(.12, H * .86, .02, .05, 2)), m);
    blocco(g, m, b, s - .01, H * .66 - .1, -x1 + b/2, .1, z0 + s/2, .06, .06);
    const lib = W - b - s, n = Math.max(1, Math.round(lib / .72)), w = lib / n, siede = (w, d, x, z) => blocco(g, m, w - .008, d - .008, .17, x, ys - .155, z, .045, .05, .02, .014);
    for (let i = 0; i < n; i++){ const x = -x1 + b + w * (i + .5); siede(w, s - sch, x, z0 + sch + (s - sch)/2); schienale(g, m, w - .014, H - ys + .02, .17, x, ys, z0 + sch + .12, .2); }
    const q = s - sch; siede(q, D - sch, x1 - sch - q/2, z0 + sch + (D - sch)/2);
    schienale(g, m, q - .1, H - ys + .02, .17, x1 - sch - q/2 - .06, ys, z0 + sch + .12, .2);
    const lz = D - sch - .22, k = Math.max(1, Math.round(lz / .8));
    for (let i = 0; i < k; i++) schienale(g, m, lz/k - .014, H - ys + .02, .17, 0, 0, 0, .2).rotation.set(-.2, -INC, 0, 'YXZ'), g.children[g.children.length-1].position.set(x1 - sch - .12, ys, z0 + sch + .2 + lz/k * (i + .5));
    const v = +(o.cus || 0), cu = tessuto(shade(C, 1.35));
    for (let i = 0; i < v; i++){ const p = pezzo(g, guanciale(.45, .4, .15, 6), cu, [-x1+b+.24, x1-sch-.4, -x1+b+.62, x1-sch-.75][i], ys + .2, z0 + sch + .29); p.rotation.set(-.32, i % 2 ? -.3 : .2, 0, 'YXZ'); } } },
  chaise:{ n:'Poltrona relax', cat:'Divani e sedute', w:.8, d:1.5, h:.9, c:'#c7b9a6', n1:'tessuto', c2:'#3a2c22', n2:'piedini', draw:(g,W,D,H,C,C2) => {
    /* un solo cuscino a onda visto di fianco, su una slitta sottile; il rotolo per la testa */
    const m = tessuto(C), z = -D/2;
    pezzo(g, fianco([[z+.03,H-.06,.06],[z+.19,H,.07],[z+.6,.42,.3],[D/2-.35,.47,.4],[D/2,.36,.06],[D/2-.03,.22,.06],[z+.52,.2,.3]], W, .05, 4), m);
    pezzo(g, giro(rett(W * .72, .15, .07, 3), stondo(-.055, .055, .04, .05, 2), { bomba:.012 }).rotateX(INC), tessuto(shade(C,1.12)), 0, H - .13, z + .2).rotation.x = -.62;
    [-1, 1].forEach(s => { const x = s * (W/2 - .1); rod(g, .014, [x,.24,z+.5], [x,.0,z+.3], C2); rod(g, .014, [x,.24,D/2-.3], [x,0,D/2-.12], C2); }); rod(g, .012, [-W/2+.1,.05,z+.342], [W/2-.1,.05,z+.342], C2); } },
  pouf:{ n:'Pouf imbottito', cat:'Divani e sedute', w:1.1, d:.7, h:.42, c:'#34373b', opts:{ for:{ n:'Forma', v:[['','Rettangolare'],['ton','Tonda']] } }, draw:(g,W,D,H,C,C2,o) => {
    const m = tessuto(C);
    if (o.for === 'ton'){ pezzo(g, giro(ellisse(W/2-.03,D/2-.03,28), [[0,0],[0,.04]]), fm(NERO)); pezzo(g, giro(ellisse(W/2,D/2,28), stondo(.03,H*.62,.03,.012,2)), m); pezzo(g, giro(ellisse(W/2,D/2,28), stondo(H*.625,H-.015,.012,.05,2), { bomba:.015 }), m); return; }
    LEGS4.forEach(p => fcyl(g, .018, .07, p[0]*(W/2-.08), 0, p[1]*(D/2-.08), '#b8bcc0', INOX));
    blocco(g, m, W, D, H * .56, 0, .06, 0, .05, .02);
    /* sopra, cuscinetti trapuntati uno accanto all'altro */
    const n = Math.max(2, Math.round(W/.28)), k = Math.max(1, Math.round(D/.36)), a = W/n, b = D/k;
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) pezzo(g, giro(rett(a - .003, b - .003, .046, 2), stondo(H*.56 + .05, H - .018, .008, .035, 2), { bomba:.018 }), m, -W/2 + a*(i+.5), 0, -D/2 + b*(j+.5)); } },
  sedia:{ n:'Sedia', cat:'Divani e sedute', w:.45, d:.45, h:.9, c:'#575c62', n1:'seduta', c2:'#1d1d1f', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    /* seduta gonfia, schienale curvo un po' inclinato, gambe sottili aperte */
    const m = tessuto(C); gambe(g, W, D, .43, .011, .08, .03, C2); [-1, 1].forEach(s => rod(g, .009, [s*(W/2-.08),.425,-D/2+.08], [s*(W/2-.08),.425,D/2-.08], C2));
    pezzo(g, giro(contorno([[-W*.44,-D/2+.03,.07],[W*.44,-D/2+.03,.07],[W/2,D/2,.09],[-W/2,D/2,.09]], 3), stondo(.425,.49,.022,.03,2), { bomba:.012 }), m);
    pezzo(g, fascia(W * .94, H - .5, .05, .05, .06), m, 0, .5, -D/2 + .055).rotation.x = -.13; } },
  sediaimb:{ n:'Sedia imbottita', cat:'Divani e sedute', w:.5, d:.55, h:.86, c:'#ddd3c4', n1:'seduta', c2:'#1d1d1f', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    /* lo schienale abbraccia la seduta e si abbassa sui fianchi */
    const m = tessuto(C); gambe(g, W, D, .42, .012, .1, .03, C2);
    pezzo(g, giro(contorno([[-W*.42,-D/2+.06,.12],[W*.42,-D/2+.06,.12],[W*.47,D/2,.1],[-W*.47,D/2,.1]], 3), stondo(.41,.5,.025,.035,2), { bomba:.014 }), m);
    pezzo(g, fascia(W, H - .46, .055, .15, .3, .025, 12), m, 0, .46, -D/2 + .05).rotation.x = -.1; } },
  sgabelloimb:{ n:'Sgabello imbottito', cat:'Divani e sedute', w:.45, d:.48, h:1.0, c:'#d9cdbd', n1:'seduta', c2:'#3b2a20', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    const m = tessuto(C), ys = H * .66, p = .25, k = 1 - p / ys, q = s => .04 + .05 * (1 - k) + s;
    gambe(g, W, D, ys - .02, .013, .09, .04, C2); [[-1,1],[1,1],[1,-1],[-1,-1]].forEach((a, i, L) => { const b = L[(i + 1) % 4]; rod(g, .009, [a[0]*(W/2-q(0)),p,a[1]*(D/2-q(0))], [b[0]*(W/2-q(0)),p,b[1]*(D/2-q(0))], C2); });
    pezzo(g, giro(contorno([[-W*.42,-D/2+.05,.1],[W*.42,-D/2+.05,.1],[W*.47,D/2,.09],[-W*.47,D/2,.09]], 3), stondo(ys-.02,ys+.06,.025,.035,2), { bomba:.012 }), m);
    pezzo(g, fascia(W, H - ys - .03, .05, .13, .28, .022, 12), m, 0, ys + .03, -D/2 + .045).rotation.x = -.08; } },
  panca:{ n:'Panca', cat:'Divani e sedute', w:1.2, d:.38, h:.46, c:'#a57c55', opts:{ ess:FINITURA, cus:{ n:'Cuscino', v:[['0','Senza'],['1','In tessuto chiaro']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* gambe a cavalletto, un po' aperte, e la traversa passante */
    const a = finitura(o.ess, C, .5), t = .04, y = o.cus === '1' ? H - .045 : H, m = fm(a.c, a.o);
    pezzo(g, venato(lastra(rett(W, D, .03), t), true), m, 0, y - t, 0);
    [-1, 1].forEach(s => { const x = s * (W/2 - .14); [-1, 1].forEach(v => rod(g, .02, [x,y-t+.004,v*(D/2-.1)], [x + s*.04,0,v*(D/2-.035)], a.c, a.o).castShadow = true); fbox(g, .03, .05, D - .13, x, y - t - .05, 0, a.c, a.o); });
    fbox(g, W - .28, .05, .025, 0, y - t - .05, 0, a.c, a.o);
    if (o.cus === '1') pezzo(g, giro(rett(W - .02, D - .02, .04), stondo(y, H - .008, .012, .02, 2), { bomba:.01 }), tessuto('#e3dacb')); } }
};

/* ---- tavoli ---- */
const PIANO = { n:'Piano', v:[['','Vetro'],['lac','Laccato'],['rovere','Rovere'],['noce','Noce'],['ciliegio','Ciliegio'],['fume','Rovere fumé'],['marmo','Marmo bianco'],['nero','Marmo nero'],['trav','Travertino']] };
const TAVOLI = {
  tavolo:{ n:'Tavolo da pranzo', cat:'Tavoli e scrivanie', w:1.6, d:.9, h:.75, c:'#8fcfc0', n1:'piano', c2:'#9aa0a5', n2:'struttura', opts:{ pia:PIANO, gam:{ n:'Gambe', v:[['','Quattro gambe'],['ton','Tonde e aperte'],['cav','Due cavalletti'],['cen','Piede centrale']] } }, draw:(g,W,D,H,C,C2,o) => {
    const vetro = !o.pia, t = vetro ? .016 : .032, P = rett(W, D, .045, 4), me = { metalness:.4 }, y = H - t;
    if (vetro) pezzo(g, lastra(P, t, .003), fm(C, { transparent:true, opacity:.82, roughness:.15 }), 0, y, 0);
    else { const f = o.pia === 'lac' ? { c:C, o:{ roughness:.35 } } : finPiano(C, o.pia); pezzo(g, venato(lastra(P, t), true), fm(f.c, f.o), 0, y, 0); }
    if (o.gam === 'cen'){ fbox(g, Math.min(.7, W*.4), .03, Math.min(.5, D*.55), 0, y - .03, 0, C2, me); pezzo(g, giro(pillola(Math.min(.5, W*.3), Math.min(.18, D*.25), 6), [[0,.02],[.03,H*.45],[0,y-.028]]), fm(C2, me)); pezzo(g, giro(pillola(Math.min(1, W*.6), Math.min(.6, D*.66), 8), stondo(0,.026,.002,.012,1)), fm(C2, me)); return; }
    if (o.gam === 'cav') [-1, 1].forEach(s => { const x = s * (W/2 - Math.min(.3, W*.18)); fbox(g, .05, .04, D - .16, x, y - .04, 0, C2, me); [-1, 1].forEach(v => rod(g, .02, [x,y-.03,v*(D/2-.24)], [x,0,v*(D/2-.08)], C2, me).castShadow = true); fbox(g, .03, .03, D - .36, x, .2, 0, C2, me); });
    else {
      [-1, 1].forEach(s => { fbox(g, W - .16, .045, .025, 0, y - .046, s*(D/2-.065), C2, me); fbox(g, .025, .045, D - .16, s*(W/2-.065), y - .046, 0, C2, me); });
      if (o.gam === 'ton') gambe(g, W, D, y - .002, .024, .1, .04, C2, me);
      else LEGS4.forEach(p => { const q = fbox(g, .055, y - .001, .055, p[0]*(W/2-.065), 0, p[1]*(D/2-.065), C2, me), v = q.geometry.attributes.position; for (let i = 0; i < v.count; i++) if (v.getY(i) < 0){ v.setX(i, v.getX(i)*.62 + p[0]*.0105); v.setZ(i, v.getZ(i)*.62 + p[1]*.0105); } });
    } } },
  tavolino:{ n:'Tavolino', cat:'Tavoli e scrivanie', w:1, d:.6, h:.4, c:'#d9d1c4', n1:'piano', c2:'#6a6258', n2:'gambe', opts:{ ess:FINITURA, for:{ n:'Forma', v:[['','Rettangolare'],['ova','Ovale']] }, rip:{ n:'Ripiano sotto', v:[['0','No'],['1','Sì']] } }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C, .5), m = fm(a.c, a.o), ova = o.for === 'ova', P = (w, d) => ova ? ellisse(w/2, d/2, 36) : rett(w, d, .05, 4), e = ova ? .24 : .06;
    pezzo(g, venato(lastra(P(W, D), .028, .006), true), m, 0, H - .028, 0);
    LEGS4.forEach(p => rod(g, .018, [p[0]*(W/2-W*(ova ? .2 : 0)-(ova ? 0 : .07)),H-.028,p[1]*(D/2-D*(ova ? .2 : 0)-(ova ? 0 : .07))], [p[0]*(W/2-(ova ? W*.13 : .035)),0,p[1]*(D/2-(ova ? D*.13 : .035))], C2).castShadow = true);
    if (o.rip === '1') pezzo(g, venato(lastra(P(W - e*2.2, D - e*2.2), .018), true), m, 0, H * .32, 0); } },
  tavolomarmo:{ n:'Tavolo in marmo', cat:'Tavoli e scrivanie', w:2, d:1.0, h:.76, c:'#eeece8', n1:'piano', c2:'#5d5f62', n2:'gambe', opts:{ pia:{ n:'Piano', v:[['marmo','Marmo bianco'],['','Tinta unita'],['nero','Marmo nero'],['trav','Travertino']] }, gam:{ n:'Gambe', v:[['','Incrociate'],['tro','A tromba']] } }, draw:(g,W,D,H,C,C2,o) => {
    const f = finPiano(C, o.pia, { roughness:.18 }), me = { metalness:.5, roughness:.4 };
    /* il bordo rientra verso sotto: il piano sembra sottile */
    pezzo(g, venato(giro(ellisse(W/2, D/2, 48), [[.05,H-.032],[.004,H-.012],[0,H-.008],[.003,H]]), true), fm(f.c, f.o));
    fcyl(g, 1, .012, 0, H - .044, 0, C2, me).scale.set(W*.26, 1, D*.2);
    if (o.gam === 'tro'){ const P = [[.0005,0],[1,0],[1,.02],[.6,.07],[.34,.2],[.28,.5],[.36,.8],[.62,1]].map(p => new THREE.Vector2(p[0], p[1]*(H-.04))); pezzo(g, new THREE.LatheGeometry(P, 32).scale(W*.2, 1, D*.3), fm(C2, me)); return; }
    [-1, 1].forEach(s => [-1, 1].forEach(t => { const l = rod(g, .03, [s*W*.1,H-.04,-t*D*.07], [s*W*.31,0,t*D*.3], C2, me); l.castShadow = true; })); } }
};

/* ---- letti ---- */
const TESTATE = { n:'Testata', v:[['','Imbottita'],['can','A cannelli'],['leg','Bassa, in tinta'],['no','Senza']] };
/* lenzuola, coperta e cuscini comuni ai letti: y = piano della rete, H = piano del materasso */
function biancheria(g, W, D, y, H, z, C, n, bianco = '#f4f0e8'){
  const li = tessuto(bianco), m = tessuto(C), L = D * .66, zc = D/2 - L/2 + z + .012;
  pezzo(g, giro(rett(W - .06, D - .08, .06), stondo(y, H, .03, .05, 2)), li, 0, 0, z);
  /* piumino: gonfio, con il bordo tondo che scende sui lati */
  pezzo(g, giro(rett(W + .03, L, .09, 4), [[.012,y+.05],[0,y+.06],[0,H-.03],[.02,H+.015],[.06,H+.034]], { bomba:.022 }), m, 0, 0, zc);
  pezzo(g, giro(rett(W + .042, .27, .065), [[.01,H-.12],[0,H-.11],[0,H-.02],[.02,H+.03],[.05,H+.054]], { bomba:.006 }), li, 0, 0, zc - L/2 + .1);
  const w = n > 1 ? (W - .12)/2 : Math.min(.68, W - .14), z0 = z - D/2;
  for (let i = 0; i < n; i++){ const x = n > 1 ? (i ? 1 : -1)*(w/2 + .02) : 0; pezzo(g, guanciale(w, .42, .17, 6), li, x, H + .15, z0 + .22).rotation.x = -1.02; }
}
function bed(g, W, D, H, C, frame, n, o){
  const t = o.tes, m = fm(frame, { roughness:.75 }), y = .27;
  LEGS4.forEach(p => fbox(g, .05, .12, .05, p[0]*(W/2-.08), 0, p[1]*(D/2-.08), shade(frame,.8)));
  pezzo(g, giro(rett(W, D - .02, .03), stondo(.11, y, .008, .015, 1)), m, 0, 0, .01);
  biancheria(g, W, D - .1, y - .01, H, .05, C, n);
  if (t === 'no') return;
  const h = t === 'leg' ? .8 : 1.05, su = (P, prof, b) => giro(P, prof, b ? { bomba:b } : {}).rotateX(INC);
  if (t === 'can'){ pezzo(g, giro(cannelli(W + .04, .1, Math.max(4, Math.round(W/.13)), .035), stondo(.1, h, .004, .035, 2)), tessuto(frame), 0, 0, -D/2 + .05); return; }
  pezzo(g, su(rett(W + .04, h - .1, .07, 4), stondo(0, .07, .008, .015, 1)), m, 0, .1 + (h - .1)/2, -D/2);
  if (t === 'leg') return;
  const k = n > 1 ? 2 : 1, w = (W - .06)/k, q = tessuto(shade(frame, 1.25));
  for (let i = 0; i < k; i++) pezzo(g, su(rett(w - .008, h - .52, .05), stondo(0, .05, .006, .025, 2), .014), q, (i - (k - 1)/2)*w, .48 + (h - .52)/2, -D/2 + .064);
}
const letto = (n, w, d, c, c2, p) => ({ n, cat:'Letti', w, d, h:.5, c, n1:'coperta', c2, n2:'struttura', opts:{ tes:TESTATE }, draw:(g,W,D,H,C,C2,o) => bed(g, W, D, H, C, C2, p, o) });
const LETTI = {
  letto2:letto('Letto matrimoniale', 1.6, 2.05, '#b8452e', '#3a2a26', 2),
  letto1:letto('Letto singolo', .9, 2, '#4b6a86', '#3a2a26', 1),
  lettopiazza:letto('Letto a una piazza e mezza', 1.2, 2.05, '#6f8a7a', '#d9d2c6', 1),
  lettoimb:{ n:'Letto imbottito', cat:'Letti', w:1.7, d:2.15, h:.5, c:'#e8e0d4', n1:'struttura', c2:'#3f6b5a', n2:'plaid', opts:{ tes:{ n:'Testata', v:[['','Due cuscini'],['can','A cannelli'],['bot','Trapuntata']] } }, draw:(g,W,D,H,C,C2,o) => {
    const m = tessuto(C), li = tessuto('#f1ece3'), z = -D/2, L = D - .16, zc = z + .16 + L/2;
    pezzo(g, giro(rett(W - .06, D - .12, .04), [[0,0],[0,.05]]), fm(NERO), 0, 0, .02);
    pezzo(g, giro(rett(W, D - .1, .05), stondo(.045, .34, .02, .03, 2)), m, 0, 0, .05);
    pezzo(g, giro(rett(W - .07, L - .04, .07), stondo(.33, H + .02, .02, .05, 2)), li, 0, 0, zc);
    pezzo(g, giro(rett(W - .02, L * .7, .09, 4), [[.012,.36],[0,.37],[0,H],[.02,H+.05],[.06,H+.07]], { bomba:.018 }), li, 0, 0, D/2 - L*.35 - .008);
    /* plaid ai piedi, che scende sui due lati */
    pezzo(g, giro(rett(W + .012, L * .33, .03, 2), [[.004,.33],[0,.34],[0,H+.03],[.012,H+.078],[.026,H+.09]], { bomba:.016 }), tessuto(C2), 0, 0, D/2 - L*.27);
    const Ht = 1.05;
    if (o.tes === 'can') pezzo(g, giro(cannelli(W + .04, .16, Math.max(4, Math.round(W/.14)), .04), stondo(0, Ht, .004, .04, 2)), m, 0, 0, z + .08);
    else { pezzo(g, giro(rett(W + .04, .09, .04), stondo(0, Ht, .01, .035, 2)), m, 0, 0, z + .045);
      const c = o.tes === 'bot' ? Math.max(4, Math.round(W/.24)) : 2, r = o.tes === 'bot' ? 3 : 1, w = W/c, h = (o.tes === 'bot' ? Ht - .45 : .42)/r, y0 = Ht - .02 - h*r;
      for (let i = 0; i < c; i++) for (let j = 0; j < r; j++) pezzo(g, giro(rett(w - .006, h - .004, r > 1 ? .03 : .06, r > 1 ? 2 : 3), stondo(0, r > 1 ? .035 : .075, .006, r > 1 ? .025 : .045, r > 1 ? 1 : 2), { bomba:r > 1 ? .02 : .022 }).rotateX(INC), m, -W/2 + w*(i+.5), y0 + h*(j+.5), z + .08); }
    const q = (w, h, c, x, y, dz, inc, ry = 0) => pezzo(g, guanciale(w, h, .16, 6), c, x, H + y, z + dz).rotation.set(-inc, ry, 0, 'YXZ');
    [-1, 1].forEach(s => { q(W*.42, .42, li, s*W*.235, .2, .32, .5); q(W*.27, .36, tessuto(s < 0 ? C2 : '#8f9692'), s*W*.2, .23, .5, .55, -s*.1); }); q(.44, .26, tessuto(shade(C2,1.25)), 0, .19, .66, .6); } }
};

/* ---- contenitori ---- */
/* cassetti: n file, c colonne; ognuno è un frontale con la sua maniglia */
function cassetti(g, W, h, y0, z, n, c, a, o, fuga = .006){
  const dh = h/n, w = W/c;
  for (let k = 0; k < n; k++) for (let j = 0; j < c; j++){ const x = -W/2 + w*(j + .5), y = y0 + k*dh; anta(g, w - fuga, dh - fuga, x, y + fuga/2, z, a, o); maniglia(g, Math.min(.16, w*.35), .012, .02, x, y + dh*(o.sti === 'tel' || o.sti === 'bug' ? .5 : .66) - .006, z + .02, o); }
}
const ante2 = (g, w, h, x, y, z, a, o, verso) => { anta(g, w - .006, h, x, y, z, a, o); maniglia(g, .012, Math.min(.5, h*.22), .02, x + verso*(w/2 - (o.sti === 'tel' || o.sti === 'bug' ? .034 : .04)), y + h*(h > 1.4 ? .42 : .55), z + .02, o); };
const piano = (g, a, w, d, y, t = .025) => pezzo(g, venato(lastra(rett(w, d, .012, 2), t), true), fm(a.c, a.o), 0, y, 0);
const CONTENITORI = {
  comodino:{ n:'Comodino', cat:'Armadi e contenitori', w:.45, d:.4, h:.5, c:'#2f2a28', opts:{ mod:{ n:'Modello', v:[['','Due cassetti'],['gio','Un cassetto e vano']] }, ...FRONTI() }, draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C), h = H - .12, z = D/2 - .012, b = corpo(a,.86), t = .018;
    gambe(g, W, D, .1, .014, .05, .03, corpo(a,.7), a.o);
    if (o.mod === 'gio'){ const q = h*.52; [-1, 1].forEach(s => fbox(g, t, q, D - .03, s*(W/2 - .01 - t/2), .095, -.01, b, a.o)); fbox(g, W - .02, t, D - .03, 0, .09, -.01, b, a.o); fbox(g, W - .04, q, .01, 0, .095, -D/2 + .012, b, a.o); fbox(g, W - .02, h - q, D - .034, 0, .095 + q, -.012, b, a.o); cassetti(g, W - .012, h - q, .097 + q, z, 1, 1, a, o);
      fbox(g, .22, .03, .16, -.03, .109, 0, '#d8cebd', { roughness:.85 }); fbox(g, .2, .024, .15, -.02, .14, 0, '#8f9583', { roughness:.85 }); }
    else { fbox(g, W - .02, h, D - .034, 0, .095, -.012, b, a.o); cassetti(g, W - .012, h, .095, z, 2, 1, a, o); }
    piano(g, a, W, D, H - .025); } },
  cassettiera:{ n:'Cassettiera', cat:'Armadi e contenitori', w:.8, d:.45, h:1, c:'#8a8f87', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C), b = corpo(a,.86), n = Math.max(2, Math.round((H - .1)/.23));
    fbox(g, W - .04, .06, D - .06, 0, 0, -.01, corpo(a,.6), a.o); fbox(g, W - .008, H - .085, D - .024, 0, .06, -.012, b, a.o);
    cassetti(g, W - .002, H - .085, .06, D/2 - .012, n, 1, a, o); piano(g, a, W + .01, D + .01, H - .025); } },
  cassettone:{ n:'Cassettiera bianca', cat:'Armadi e contenitori', w:1, d:.42, h:.85, c:'#f6f5f2', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C, .35), n = Math.max(1, Math.round(H/.28)), c = Math.max(1, Math.round(W/.5)), man = o.man ? o : Object.assign({}, o, { man:'nera' });
    fbox(g, W - .06, .05, D - .06, 0, 0, -.02, corpo(a,.72), a.o); fbox(g, W - .006, H - .07, D - .024, 0, .05, -.012, corpo(a,.9), a.o);
    cassetti(g, W, H - .075, .05, D/2 - .012, n, c, a, man); piano(g, a, W, D, H - .024, .024);
    const v = new THREE.LatheGeometry(new THREE.SplineCurve([[.03,0],[.055,.03],[.066,.09],[.05,.16],[.024,.2],[.03,.22]].map(p => new THREE.Vector2(p[0], p[1]))).getPoints(12), 16); pezzo(g, v, fm('#e9e3d6', { side:THREE.DoubleSide }), -W*.3, H, -.05); } },
  armadio:{ n:'Armadio', cat:'Armadi e contenitori', w:2.4, d:.65, h:2.4, c:'#d9532f', n1:'ante', c2:'#4a403a', n2:'struttura', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    /* fianchi e cappello che incorniciano le ante, zoccolo rientrato */
    const a = finitura(o.ess, C, .45), t = .024, z = D/2 - .022, n = Math.max(2, Math.round(W/.6)), dw = (W - 2*t - .004)/n, s0 = o.ess ? a.c : C2, so = o.ess ? undefined : { roughness:.6 };
    fbox(g, W - .06, .07, D - .08, 0, 0, -.02, '#2c2522'); fbox(g, W - .01, H - .09, D - .05, 0, .07, -.02, s0, so);
    [-1, 1].forEach(s => fbox(g, t, H - .07, D, s*(W/2 - t/2), .07, 0, s0, so)); fbox(g, W, .03, D + .006, 0, H - .03, 0, s0, so);
    for (let k = 0; k < n; k++) ante2(g, dw, H - .112, -W/2 + t + .002 + dw*(k + .5), .076, z, a, o, k%2 || k === n - 1 && n%2 ? -1 : 1); } },
  mobilealto:{ n:'Mobile alto bianco', cat:'Armadi e contenitori', w:.8, d:.45, h:1.9, c:'#f3f2ee', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C, .35), n = Math.max(1, Math.round(W/.45)), dw = W/n;
    fbox(g, W - .03, .07, D - .05, 0, 0, -.02, corpo(a,.8), a.o); fbox(g, W - .004, H - .095, D - .024, 0, .07, -.012, corpo(a,.9), a.o);
    for (let k = 0; k < n; k++) ante2(g, dw, H - .1, -W/2 + dw*(k + .5), .073, D/2 - .012, a, o, k%2 ? -1 : 1);
    piano(g, a, W, D, H - .022, .022); } },
  madia:{ n:'Madia', cat:'Armadi e contenitori', w:1.8, d:.45, h:.8, c:'#6e5442', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    /* cassa con la cornice sottile intorno, due ante e i cassetti in mezzo */
    const a = finitura(o.ess, C), y = .15, h = H - y, t = .022, L = W - 2*t, n = Math.max(2, Math.round(W/.45)), dw = L/n, z = D/2 - .016, noman = o.man || o.sti ? o : Object.assign({}, o, { man:'no' });
    gambe(g, W, D, y + .004, .013, .1, .05, NERO, { roughness:.4 });
    fbox(g, L, h - .01, D - .05, 0, y + .005, -.016, corpo(a,.55), a.o); [-1, 1].forEach(s => fbox(g, t, h - .002, D - .002, s*(W/2 - t/2), y, 0, a.c, a.o)); fbox(g, L, t, D - .002, 0, y, 0, a.c, a.o); piano(g, a, W, D, H - t, t);
    const c = n > 3 ? Math.floor(n/2) : -1;
    for (let k = 0; k < n; k++){ const x = -L/2 + dw*(k + .5);
      if (k === c){ const q = (h - 2*t)/3; for (let j = 0; j < 3; j++){ anta(g, dw - .006, q - .006, x, y + t + .003 + j*q, z, a, o); maniglia(g, dw*.4, .012, .02, x, y + t + j*q + q*.5, z + .02, noman); } }
      else ante2(g, dw, h - 2*t - .006, x, y + t + .003, z, a, noman, k%2 ? -1 : 1); } } },
  armadiospecchi:{ n:'Armadio con specchi', cat:'Armadi e contenitori', w:2.7, d:.62, h:2.5, c:'#e3dbd0', opts:FRONTI(), draw:(g,W,D,H,C,C2,o) => {
    const a = finitura(o.ess, C), t = .024, n = 6, dw = (W - 2*t - .004)/n, z = D/2 - .022, man = o.man ? o : Object.assign({}, o, { man:'ottone', mf:o.mf || 'lun' });
    fbox(g, W - .05, .06, D - .07, 0, 0, -.02, corpo(a,.5), a.o); fbox(g, W - .01, H - .08, D - .05, 0, .06, -.02, corpo(a,.9), a.o);
    [-1, 1].forEach(s => fbox(g, t, H - .06, D, s*(W/2 - t/2), .06, 0, a.c, a.o)); fbox(g, W, .028, D + .004, 0, H - .028, 0, a.c, a.o);
    for (let k = 0; k < n; k++){ const x = -W/2 + t + .002 + dw*(k + .5);
      if (k === 1 || k === 4){ fbox(g, dw - .006, H - .1, .014, x, .066, z - .003, corpo(a,.7), a.o); fbox(g, dw - .03, H - .124, .004, x, .078, z + .007, '#dfe6ea', { metalness:.95, roughness:.05 }); }
      else ante2(g, dw, H - .1, x, .066, z, a, man, [-1,0,1,-1,0,1][k] || 1); } } },
  mobiletv:{ n:'Mobile TV con TV', cat:'TV e multimedia', w:1.8, d:.45, h:1, c:'#e9e3d7', opts:{ ess:FINITURA, sti:FRONTI().sti }, draw:(g,W,D,H,C,C2,o) => {
    /* cassa bassa: cassettoni ai lati, vano aperto in mezzo con il decoder; TV sottile sui suoi piedini */
    const a = finitura(o.ess, C), y = .1, h = .36, t = .02, l = W*.34, m = W - 2*l, z = D/2 - .012, b = corpo(a,.8);
    gambe(g, W, D, y + .003, .014, .1, .06, NERO, { roughness:.4 });
    [-1, 1].forEach(s => { const x = s*(W/2 - l/2); fbox(g, l, h - t, D - .024, x, y, -.012, b, a.o); anta(g, l - .006, h - t - .008, x, y + .004, z, a, o); });
    fbox(g, m, t, D - .03, 0, y, -.012, a.c, a.o); fbox(g, m, h - t, .012, 0, y, -D/2 + .02, b, a.o); fbox(g, m, .014, D - .06, 0, y + h*.52, -.02, a.c, a.o); fbox(g, Math.min(.36, m - .06), .05, .2, 0, y + t, .02, NERO, { roughness:.4 });
    piano(g, a, W, D, y + h - t, t);
    const s = Math.min(W*.72, 1.45), at = Math.min(s*.57, H - y - h - .05), y1 = y + h + .05;
    fbox(g, s, at, .028, 0, y1, -.02, '#0c0c0e', { roughness:.35 }); gbox(g, s - .016, at - .02, .003, 0, y1 + .012, -.004, gm('#14181d','#2a3644',.35,false)); fbox(g, s*.5, at*.5, .03, 0, y1 + .03, -.046, '#17181a');
    [-1, 1].forEach(k => { rod(g, .008, [k*s*.32,y1+.01,-.02], [k*s*.34,y+h+.006,.09], NERO, { roughness:.4 }); rod(g, .008, [k*s*.32,y1+.01,-.02], [k*s*.34,y+h+.006,-.12], NERO, { roughness:.4 }); }); } }
};

/* ---- frigoriferi ---- */
const LAMIERA = { metalness:.4, roughness:.35 };
/* porta con gli spigoli tondi e la maniglia a barra staccata sui suoi due perni */
const porta = (g, w, h, t, x, y, z, m, r = .012) => pezzo(g, giro(rett(w, h, r, 2), stondo(0, t, .002, .01, 1)).rotateX(INC), m, x, y + h/2, z);
const barra = (g, x, y, h, z, c) => { rod(g, .011, [x,y,z+.045], [x,y+h,z+.045], c, INOX).castShadow = true; [.06, h - .06].forEach(k => rod(g, .007, [x,y+k,z], [x,y+k,z+.045], c, INOX)); };
const FRIGO = {
  frigo:{ n:'Frigorifero', cat:'Elettrodomestici', w:.65, d:.65, h:1.8, c:'#b9bdc1', opts:{ por:{ n:'Porte', v:[['2','Due'],['4','Quattro'],['ret','Una, stile anni \'50']] } }, draw:(g,W,D,H,C,C2,o) => {
    const m = fm(C, LAMIERA), t = .055, z = D/2 - t, dietro = (k = .72) => { fbox(g, W - .004, H - .04, D - t - .008, 0, .035, -t/2 - .004, shade(C,k), LAMIERA); LEGS4.forEach(p => fcyl(g, .02, .036, p[0]*(W/2-.06), 0, p[1]*(D/2-.09), NERO)); fbox(g, W - .06, .03, .01, 0, .004, z - .03, NERO); };
    if (o.por === '4'){
      /* quattro porte senza maniglie: si aprono dalle gole scure in mezzo */
      dietro(.5); const h0 = H*.46, w = W/2 - .006;
      [-1, 1].forEach(s => { porta(g, w, h0 - .04, t, s*(W/4 + .002), .04, z, m, .008); porta(g, w, H - h0 - .022, t, s*(W/4 + .002), h0 + .022, z, m, .008); });
      gbox(g, .09, .035, .002, -W/4, h0 + (H - h0)*.5, D/2 + .001, gm('#20262c','#8fb8d8',.35,false)); return;
    }
    if (o.por === 'ret'){
      /* scocca bombata, una porta sola, maniglia a leva e fascia cromata */
      const P = rett(W, H - .05, .11, 5), s = fm(C, { roughness:.35 }); LEGS4.forEach(p => fcyl(g, .024, .06, p[0]*(W/2-.1), 0, p[1]*(D/2-.12), '#c9ccd0', INOX));
      pezzo(g, giro(P, stondo(0, D - t - .012, .02, .004, 2)).rotateX(INC), s, 0, .05 + (H - .05)/2, -D/2); pezzo(g, giro(P, stondo(0, t, .004, .04, 3), { bomba:.012 }).rotateX(INC), s, 0, .05 + (H - .05)/2, z - .008);
      fbox(g, .03, .2, .03, W/2 - .09, H*.58, D/2 + .02, '#c9ccd0', INOX); fbox(g, .2, .035, .012, -W*.12, H*.84, D/2 + .008, '#c9ccd0', INOX); return;
    }
    dietro(); const y = H*.66, c = '#5b5f64'; porta(g, W, y - .045, t, 0, .04, z, m); porta(g, W, H - y - .005, t, 0, y + .004, z, m);
    barra(g, W/2 - .07, y + .06, Math.min(.42, H - y - .14), D/2, c); barra(g, W/2 - .07, y - .66, .6, D/2, c);
    gbox(g, .1, .022, .002, 0, H - .07, D/2 + .001, gm('#20262c','#8fb8d8',.35,false)); } },
  frigoamericano:{ n:'Frigo side by side', cat:'Elettrodomestici', w:.92, d:.72, h:1.78, c:'#9fa4a9', draw:(g,W,D,H,C) => {
    const m = fm(C, LAMIERA), t = .06, z = D/2 - t, a = W*.42, b = W - a, x = -W/2 + a; fbox(g, W - .004, H - .04, D - t - .008, 0, .035, -t/2 - .004, shade(C,.6), LAMIERA); fbox(g, W - .06, .035, D - .12, 0, 0, -.02, NERO);
    porta(g, a - .004, H - .045, t, -W/2 + a/2, .04, z, m); porta(g, b - .004, H - .045, t, W/2 - b/2, .04, z, m); [-1, 1].forEach(s => barra(g, x + s*.05, H*.32, H*.5, D/2, '#5b5f64'));
    /* erogatore: cornice lucida, nicchia scura, griglia e tasti luminosi */
    const e = -W/2 + a*.44; fbox(g, .2, .36, .006, e, H*.5, D/2 + .003, '#111316', { roughness:.15 }); fbox(g, .15, .2, .003, e, H*.5 + .03, D/2 + .008, '#2b2e32'); fbox(g, .13, .012, .03, e, H*.5 + .03, D/2 + .018, '#c9ccd0', INOX); rod(g, .012, [e,H*.5+.23,D/2+.014], [e,H*.5+.19,D/2+.014], '#c9ccd0', INOX);
    gbox(g, .12, .03, .002, e, H*.5 + .29, D/2 + .008, gm('#20262c','#8fb8d8',.35,false)); } }
};

/* ---- bagno ---- */
const CERAMICA = { roughness:.18 };
const BAGNO = {
  vasca:{ n:'Vasca', cat:'Bagno', w:1.7, d:.7, h:.55, c:'#f4f4f2', opts:{ tipo:{ n:'Tipo', v:[['','Pannellata'],['lib','Ovale a libera installazione']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* conca vera: guscio, bordo e fondo in un solo profilo che gira intorno */
    const lib = o.tipo === 'lib', P = lib ? pillola(W, D, 12) : rett(W, D, .19, 6), m = fm(C, CERAMICA), k = lib ? .1 : 0;
    if (!lib) pezzo(g, giro(rett(W, D, .04), [[0,0],[0,H-.008],[.008,H],[.05,H],[.05,H-.031],[.015,H-.032],[.015,0]], { anello:true }), m);
    /* nella pannellata il bordo rettangolare copre lo spazio fra la conca tonda e i fianchi */
    const e = lib ? 0 : .012;
    pezzo(g, giro(lib ? P : rett(W - .07, D - .07, .16, 6), lib ? [[k,0],[k*.55,H*.35],[0,H-.012],[.006,H],[.028,H],[.04,H-.02],[.1,H*.4],[.14,.17],[.2,.13],[.2,.02]] : [[0,H-e-.012],[0,H-e+.004],[.012,H-e+.006],[.03,H-.03],[.075,.2],[.12,.15],[.12,.14]], { anello:true }), m);
    pezzo(g, giro(lib ? pillola(W - .38, D - .38, 8) : rett(W - .28, D - .28, .08, 4), [[0,.12],[0,lib ? .132 : .152]]), m); fcyl(g, .022, .004, -W/2 + .42, lib ? .132 : .152, 0, '#c9ccd0', INOX);
    if (lib){ rod(g, .016, [0,0,-D/2-.05], [0,H+.32,-D/2-.05], '#c9ccd0', INOX); rod(g, .012, [0,H+.3,-D/2-.05], [0,H+.28,-D/2+.16], '#c9ccd0', INOX); }
    else { [-.07, .07].forEach(x => fcyl(g, .018, .04, -W/2 + .3 + x, H, -D/2 + .028, '#c9ccd0', INOX)); rubinetto(g, H, -D/2 + .028, .13, .12, -W/2 + .3); } } },
  lavabo:{ n:'Lavabo con mobile', cat:'Bagno', w:.8, d:.45, h:.85, c:'#7b5a46', n1:'mobile', c2:'#f4f4f2', n2:'lavabo', opts:{ ess:FINITURA, sti:FRONTI().sti, vas:{ n:'Vasche', v:[['1','Una'],['2','Due']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* mobile sospeso con due cassettoni; piano in ceramica con la vasca scavata */
    const a = finitura(o.ess, C, .5), y = .3, h = H - .06 - y, n = o.vas === '2' && W > 1 ? 2 : 1, w = W/n, bw = Math.min(.56, w - .16), bd = D - .17, m = fm(C2, CERAMICA);
    fbox(g, W - .04, h - .075, D - .034, 0, y, -.014, corpo(a,.7), a.o); [-1, 1].forEach(s => fbox(g, .018, h, D - .034, s*(W/2 - .012), y, -.014, corpo(a,.7), a.o)); cassetti(g, W, h, y, D/2 - .022, 2, n, a, Object.assign({ mf:'lun' }, o));
    const s = new THREE.Shape(rett(W, D, .012, 2).map(p => new THREE.Vector2(p[0], p[1]))), fori = [];
    for (let k = 0; k < n; k++){ const x = -W/2 + w*(k + .5); fori.push(x); s.holes.push(new THREE.Path(rett(bw, bd, .07, 5).map(p => new THREE.Vector2(p[0] + x, p[1] + .04)))); }
    pezzo(g, new THREE.ExtrudeGeometry(s, { depth:.06, bevelEnabled:false, curveSegments:1 }).rotateX(INC), m, 0, H, 0);
    fori.forEach(x => { conca(g, rett(bw + .002, bd + .002, .07, 5), H - .004, .11, C2).position.set(x, 0, .04); fcyl(g, .02, .004, x, H - .113, .04, '#c9ccd0', INOX); rubinetto(g, H, -D/2 + .06, .14, .13, x); }); } },
  lavabososp:{ n:'Lavabo su mobile sospeso', cat:'Bagno', w:.8, d:.48, h:.85, c:'#3a2a22', n1:'mobile', c2:'#f7f7f5', n2:'lavabo', opts:{ ess:FINITURA }, draw:(g,W,D,H,C,C2,o) => {
    /* mensola con un cassetto e il vano per gli asciugamani; sopra, la ciotola */
    const a = finitura(o.ess, C, .5), y = .2, yp = H - .15, t = .024, m = fm(a.c, a.o), L = W - 2*t;
    piano(g, a, W, D, yp - .035, .035); fbox(g, W, t, D - .01, 0, y, -.005, a.c, a.o); [-1, 1].forEach(s => fbox(g, t, yp - y - .035, D - .01, s*(W/2 - t/2), y, -.005, a.c, a.o)); fbox(g, L, yp - y - .04, .014, 0, y + .003, -D/2 + .012, corpo(a,.8), a.o);
    fbox(g, L - .006, .15, D - .06, 0, yp - .19, -.01, corpo(a,.7), a.o); anta(g, L - .006, .15, 0, yp - .19, D/2 - .022, a.c.isMaterial ? a : { c:shade(C,1.25), o:a.o, base:C }, {}); maniglia(g, .16, .012, .02, 0, yp - .12, D/2 - .002, {});
    /* asciugamani piegati, in due pile */
    /** @type {[number,string][]} */ ([[-.2,'#e2ddd2'],[.12,'#b7b3a6']]).forEach(([x, c], j) => { for (let k = 0; k < 3 - j; k++) blocco(g, tessuto(c), Math.min(.28, L*.4), D*.55, .055, x*W/.8, y + t + k*.057, 0, .02, .02, .02); });
    const A = Math.min(W*.4, .3), B = D*.42, top = H, hb = .15;
    pezzo(g, giro(ellisse(A, B, 32), [[.075,top-hb],[.03,top-hb*.5],[.002,top-.006],[.004,top],[.012,top],[.016,top-.008],[.04,top-hb*.55],[.09,top-hb+.022],[.09,top-hb+.006]], { anello:true }), fm(C2, CERAMICA), 0, 0, .03); pezzo(g, giro(ellisse(A - .085, B - .085, 20), [[0,top-hb+.012],[0,top-hb+.0235]]), fm(C2, CERAMICA), 0, 0, .03); fcyl(g, .018, .004, 0, top - hb + .0235, .03, '#c9ccd0', INOX);
    rubinetto(g, yp, -D/2 + .045, .27, .15); } }
};

/* ---- tappeti e quadri ---- */
const DISEGNI = { n:'Disegno', v:[['','Bordo in tinta'],['uni','Tinta unita con frange'],['righe','A righe'],['rombi','Rombi berberi'],['orient','Orientale'],['archi','Archi moderni']] };
const tele = {};
/* il disegno del tappeto, in tinta con il colore scelto: una tela sola per ogni combinazione */
function tela(k, C, q){
  const key = k + C + q.toFixed(1); if (tele[key]) return tele[key];
  const h = 512, w = Math.round(Math.min(1024, h*q)), cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d'), sc = shade(C,.55), ch = shade(C,1.55), cr = shade(C,1.8); let s = 71; const r = () => (s = (s*16807) % 2147483647)/2147483647;
  const rombo = (x, y, a, b, c) => { g.fillStyle = c; g.beginPath(); g.moveTo(x-a,y); g.lineTo(x,y-b); g.lineTo(x+a,y); g.lineTo(x,y+b); g.fill(); };
  g.fillStyle = k === 'rombi' ? cr : C; g.fillRect(0, 0, w, h);
  if (k === 'righe'){ let x = 0; const L = [[46,cr],[14,sc],[30,ch],[8,cr],[60,C],[8,sc],[22,ch]]; for (let i = 0; x < w; i++){ const [d, c] = L[i % L.length]; g.fillStyle = c; g.fillRect(x, 0, d, h); x += d; } }
  else if (k === 'rombi'){ g.strokeStyle = sc; g.lineWidth = 7; g.lineJoin = 'round'; const n = Math.max(2, Math.round(w/170)), a = w/n, b = h/3; for (let i = -1; i <= n; i++) for (let j = -1; j <= 3; j++) for (const d of [0, .5]){ g.beginPath(); g.moveTo((i+d)*a,(j+d+.5)*b); g.lineTo((i+d+.5)*a,(j+d)*b); g.lineTo((i+d+1)*a,(j+d+.5)*b); g.lineTo((i+d+.5)*a,(j+d+1)*b); g.closePath(); g.stroke(); } }
  else if (k === 'archi'){ const c = [cr,sc,ch,C]; for (let j = 0; j < 2; j++) for (let i = 0; i < Math.ceil(w/256); i++) for (let q = 0; q < 4; q++){ g.fillStyle = c[(q + i + j) % 4]; g.beginPath(); g.arc(i*256 + ((i+j)%2 ? 256 : 0), j*256 + 256, 250 - q*62, Math.PI, 2*Math.PI); g.fill(); } }
  else {
    /* orientale: tre bordi, medaglione, quarti agli angoli e fiorellini */
    [[0,sc],[16,ch],[24,sc],[66,ch],[74,C]].forEach(([e, c]) => { g.fillStyle = c; g.fillRect(e, e, w - 2*e, h - 2*e); });
    const fiore = (x, y, l, c) => { g.fillStyle = c; for (let i = 0; i < 6; i++){ const a = i*Math.PI/3; g.beginPath(); g.arc(x + Math.cos(a)*l, y + Math.sin(a)*l, l*.55, 0, 7); g.fill(); } g.fillStyle = cr; g.beginPath(); g.arc(x, y, l*.5, 0, 7); g.fill(); };
    const nx = Math.round((w - 90)/44), ny = Math.round((h - 90)/44); for (let i = 0; i <= nx; i++) [45, h - 45].forEach(y => fiore(45 + (w - 90)*i/nx, y, 7, i % 2 ? ch : C)); for (let i = 1; i < ny; i++) [45, w - 45].forEach(x => fiore(x, 45 + (h - 90)*i/ny, 7, i % 2 ? ch : C));
    g.save(); g.beginPath(); g.rect(74, 74, w - 148, h - 148); g.clip();
    for (let y = 100; y < h - 80; y += 40) for (let x = 100 + (y/40 % 2 | 0)*28; x < w - 80; x += 56) fiore(x, y, 4.5, sc);
    [[74,74],[w-74,74],[74,h-74],[w-74,h-74]].forEach(([x, y]) => { rombo(x, y, w*.2, h*.3, sc); rombo(x, y, w*.17, h*.25, ch); rombo(x, y, w*.14, h*.2, sc); });
    rombo(w/2, h/2, w*.3, h*.36, ch); rombo(w/2, h/2, w*.27, h*.325, sc); rombo(w/2, h/2, w*.17, h*.2, ch); rombo(w/2, h/2, w*.15, h*.175, C); for (let i = 0; i < 12; i++){ const a = i*Math.PI/6; fiore(w/2 + Math.cos(a)*w*.13, h/2 + Math.sin(a)*h*.17, 6, cr); } fiore(w/2, h/2, 15, sc); g.restore();
  }
  /* trama a mano: righe sottili un po' irregolari */
  for (let y = 0; y < h; y += 2){ g.fillStyle = r() < .5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)'; g.fillRect(0, y, w, 1); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return (tele[key] = new THREE.MeshStandardMaterial({ map:t, roughness:.95 }));
}
const TESSILI = {
  tappeto:{ n:'Tappeto', cat:'Decorazioni e tessili', w:2.4, d:1.7, h:.02, c:'#7b5d4b', opts:{ dis:DISEGNI, for:{ n:'Forma', v:[['','Rettangolare'],['ton','Tondo o ovale']] } }, draw:(g,W,D,H,C,C2,o) => {
    const ton = o.for === 'ton', P = (e, r) => ton ? ellisse(W/2 - e, D/2 - e, 44) : rett(W - 2*e, D - 2*e, r, 2), solido = (P, y0, y1, m) => { const q = pezzo(g, giro(P, [[0,y0],[0,y1-.004],[.004,y1]]), m); return q; };
    if (!o.dis){ solido(P(0, .012), 0, H, tessuto(C)); solido(P(.1, .008), H*.5, H + .003, tessuto(shade(C,1.25))); return; }
    if (o.dis === 'uni') solido(P(0, .008), 0, H, tessuto(C));
    else { const q = solido(P(0, .008), 0, H, tela(o.dis, C, W/D)), p = q.geometry.attributes.position, uv = q.geometry.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i)/W + .5, .5 - p.getZ(i)/D); }
    if (ton || o.dis === 'archi') return;
    /* frange sui due lati corti: una striscia a denti, un triangolo per ciuffo */
    const n = Math.round(D/.03), pos = []; [-1, 1].forEach(s => { for (let i = 0; i < n; i++){ const z = -D/2 + D*(i + .5)/n, a = D/n*.42, x0 = s*(W/2 - .004), x1 = s*(W/2 + .05); if (s > 0) pos.push(x0,.007,z+a, x1,.004,z, x0,.007,z-a); else pos.push(x0,.007,z-a, x1,.004,z, x0,.007,z+a); } });
    const f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); f.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length/3*2), 2)); f.computeVertexNormals(); pezzo(g, f, fm('#e9e0cf', { roughness:.95 })).castShadow = false; } }
};
/* cinque cornici di misure diverse, con passepartout e un disegno semplice ciascuna: in larghezza e altezza riempiono W × H */
function parete5(g, W, D, H){
  const T = Math.min(D,.03), z0 = -D/2, F = [[0,.16,.23,.62],[.25,.0,.27,.42],[.25,.47,.27,.53],[.545,.13,.26,.7],[.825,.3,.175,.38]], col = ['#b89870','#8a6e52','#c9b79a','#6f7a68','#a3563c'];
  F.forEach(([u, v, a, b], i) => { const w = a*W, h = b*H, x = -W/2 + (u + a/2)*W, y = v*H, s = Math.min(w, h), k = y + h/2, z = z0 + T;
    fbox(g, w, h, T - .006, x, y, z0 + (T - .006)/2, i % 2 ? '#2a2826' : '#a9825a', { roughness:.75 }); fbox(g, w - .024, h - .024, .004, x, y + .012, z - .004, '#f3eee4', { roughness:.95 });
    const disco = (r, dx, dy, c, dz = 0) => { const q = pezzo(g, new THREE.CircleGeometry(r, 28), fm(c, { roughness:.95 }), x + dx, k + dy, z + .0015 + dz); q.castShadow = false; }, campo = (cw, ch, dx, dy, c, dz = 0) => { const q = pezzo(g, new THREE.PlaneGeometry(cw, ch), fm(c, { roughness:.95 }), x + dx, k + dy, z + .0015 + dz); q.castShadow = false; };
    if (i === 0){ campo(w*.6, h*.34, 0, -h*.14, col[0]); disco(s*.17, 0, h*.17, col[4]); }
    else if (i === 1){ campo(w*.66, h*.2, 0, -h*.16, col[1]); campo(w*.66, h*.2, 0, h*.1, col[2]); }
    else if (i === 2){ disco(s*.24, -w*.08, -h*.04, col[2]); disco(s*.17, w*.12, h*.1, col[3], .003); }
    else if (i === 3){ campo(w*.62, h*.26, 0, -h*.22, col[1]); campo(w*.62, h*.16, 0, 0, col[0]); disco(s*.15, w*.1, h*.24, col[2]); }
    else campo(w*.5, h*.5, 0, 0, col[3]); });
}

export { FINITURA, FRONTI, INC, ante2, barra, bed, biancheria, blocco, cassetti, conca, corpo, fascia, fianco, finitura, gambe, lastra, parete5, piano, porta, rett, rubinetto, schienale };
export const ARREDI_BASE = { ...SEDUTE, ...TAVOLI, ...LETTI, ...CONTENITORI, ...FRIGO, ...BAGNO, ...TESSILI };
