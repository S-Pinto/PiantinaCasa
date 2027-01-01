import * as THREE from 'three';
import { ceilH, fbox, fcyl, fm, gbox, gm, rod, shade } from './furniture.js';
import { file } from './luci.js';

/* Lampade nuove. Ognuna dice da sola quanta luce fa e da dove (lampada: genere e sorgenti, vedi luci.js).
   Tono, potenza e interruttore li aggiunge conLuci. */
const VETRO = ['#fff6e0', '#ffcf8a'], NERO = '#232427', OTTONE = { metalness:.7, roughness:.3 };
const LUM = 'Illuminazione', GIU = [0, -1, 0], SU = [0, 1, 0];
const pezzo = (g, geo, m, x = 0, y = 0, z = 0, ombra = true) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = ombra; g.add(q); return q; };
const tornio = (P, n = 28) => new THREE.LatheGeometry(P.map(p => new THREE.Vector2(p[0], p[1])), n);
const palla = (r, a = 18, b = 12) => new THREE.SphereGeometry(r, a, b);
const filo = (g, x, y, z, su, r = .003) => rod(g, r, [x, y, z], [x, su, z], NERO);

export const ARREDI_LUCI = {
  lineare:{ n:'Sospensione lineare a LED', cat:LUM, w:1.4, d:.05, h:.06, z:1.6, c:NERO,
    lampada:{ cl:'tav', s:W => [{ x:0, y:-.03, z:0, len:W - .04, asse:'x', lm:1100 * W, dir:GIU, n:1 }] }, draw:(g,W,D,H,C) => {
      const su = ceilH() - 1.6; fbox(g, W, H, D, 0, 0, 0, C, { roughness:.4 }); gbox(g, W - .03, .008, D - .018, 0, -.006, 0, gm(VETRO[0], VETRO[1], 1.5, true));
      [-1, 1].forEach(s => filo(g, s * (W/2 - .12), H, 0, su)); fbox(g, Math.min(.5, W * .5), .025, .06, 0, su - .025, 0, C); } },

  rattan:{ n:'Paralume in rattan', cat:LUM, w:.5, d:.5, h:.32, z:1.65, c:'#c39a62',
    lampada:{ cl:'tav', s:(W,D,H) => [{ x:0, y:.02, z:0, lm:650, dir:GIU, n:1 }, { x:0, y:H/2, z:0, lm:350 }] }, draw:(g,W,D,H,C) => {
      /* stecche curve legate da tre cerchi: la luce passa fra una e l'altra */
      const m = fm(C, { roughness:.85, side:THREE.DoubleSide }), n = 30, prof = t => [Math.max(.12, Math.sin((.12 + .88 * t) * Math.PI / 2)), 1 - t * t];
      const geo = new THREE.BufferGeometry(), pos = [], idx = [], K = 7;
      for (let i = 0; i < n; i++){ const a = i / n * Math.PI * 2, b = a + Math.PI * 2 / n * .55;
        for (let k = 0; k <= K; k++){ const [r, y] = prof(k / K); [a, b].forEach(q => pos.push(Math.cos(q) * r * W/2, y * H, Math.sin(q) * r * D/2)); if (k < K){ const v = (i * (K + 1) + k) * 2; idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); } } }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals(); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); pezzo(g, geo, m);
      [0, .45, .98].forEach(t => { const [r, y] = prof(1 - t), q = pezzo(g, new THREE.TorusGeometry(W/2 * r, .007, 5, 30), m, 0, y * H + (t ? 0 : .004), 0); q.rotation.x = Math.PI/2; q.scale.y = D / W; });
      pezzo(g, palla(.05), gm(VETRO[0], VETRO[1], 1.8, true), 0, H * .4, 0, false); fcyl(g, .02, H * .5, 0, H * .55, 0, NERO); filo(g, 0, H, 0, ceilH() - 1.65); fcyl(g, .05, .02, 0, ceilH() - 1.67, 0, C); } },

  grappolo:{ n:'Grappolo di sfere', cat:LUM, w:.6, d:.6, h:.7, z:1.7, c:'#f6f1e6', c2:'#b8925a', n1:'vetro', n2:'metallo', opts:{ num:{ n:'Sfere', v:[['3','Tre'],['5','Cinque'],['7','Sette']] } },
    lampada:{ cl:'sof', s:(W,D,H,o) => [{ x:0, y:H/2, z:0, lm:350 * +(o.num || 3) }] }, draw:(g,W,D,H,C,C2,o) => {
      const n = +(o.num || 3), su = ceilH() - 1.7, m = gm(C, '#ffd9a4', .85, true);
      for (let i = 0; i < n; i++){ const a = i * 2.4 + .4, r = W/2 * (n > 3 && !i ? 0 : .62), R = W * (.15 + .03 * (i % 3)) * (n > 5 ? .85 : 1), y = R + (H - 2*R) * ((i * 3 + 1) % n) / Math.max(1, n - 1);
        const x = Math.cos(a) * r, z = Math.sin(a) * r * D / W; pezzo(g, palla(R, 22, 14), m, x, y, z, false); fcyl(g, .016, .05, x, y + R - .006, z, C2, OTTONE); filo(g, x, y + R + .04, z, su - .01, .0025); }
      fcyl(g, Math.min(.16, W * .3), .025, 0, su - .025, 0, C2, OTTONE); } },

  incasso:{ n:'Faretti a incasso', cat:LUM, w:2.4, d:.09, h:.02, z:2.975, c:'#f4f3ef', opts:{ passo:{ n:'Distanza fra i faretti', v:[['80','80 cm'],['60','60 cm'],['120','120 cm']] } },
    lampada:{ cl:'sof', s:(W,D,H,o) => file(W, (o.passo || 80) / 100).map(x => ({ x, y:-.02, z:0, lm:480, dir:GIU, n:3 })) }, draw:(g,W,D,H,C,C2,o) => {
      const r = D/2, m = gm(VETRO[0], VETRO[1], 2, true);
      file(W, (o.passo || 80) / 100).forEach(x => { pezzo(g, tornio([[r * .62, H], [r * .66, .004], [r * .9, 0], [r, .004], [r, H]], 24), fm(C, { roughness:.5, side:THREE.DoubleSide }), x, 0, 0, false); const q = pezzo(g, new THREE.CircleGeometry(r * .64, 20), m, x, H * .55, 0, false); q.rotation.x = Math.PI/2; }); } },

  cilindro:{ n:'Faretto a cilindro da soffitto', cat:LUM, w:.09, d:.09, h:.14, z:2.86, c:NERO,
    lampada:{ cl:'sof', s:() => [{ x:0, y:-.02, z:0, lm:600, dir:GIU, n:3 }] }, draw:(g,W,D,H,C) => {
      const r = W/2; pezzo(g, tornio([[0, H], [r, H], [r, 0], [r * .82, 0], [r * .74, .025]], 26), fm(C, { roughness:.55, side:THREE.DoubleSide }), 0, 0, 0, false); const q = pezzo(g, new THREE.CircleGeometry(r * .76, 20), gm(VETRO[0], VETRO[1], 2, true), 0, .024, 0, false); q.rotation.x = Math.PI/2; } },

  profiloled:{ n:'Taglio di luce LED nel soffitto', cat:LUM, w:2, d:.035, h:.01, z:2.986, c:'#f4f3ef',
    lampada:{ cl:'led', s:W => [{ x:0, y:-.01, z:0, len:W, asse:'x', lm:700 * W, dir:GIU, n:1 }] }, draw:(g,W,D,H,C) => {
      [-1, 1].forEach(s => { const q = fbox(g, W, H, .004, 0, 0, s * (D/2 - .002), C); q.castShadow = false; }); gbox(g, W - .002, .005, D - .008, 0, .003, 0, gm(VETRO[0], VETRO[1], 1.6, true)); } },

  ledzoccolo:{ n:'Striscia LED a pavimento', cat:LUM, w:2, d:.02, h:.02, z:.05, c:'#ffe2b0',
    lampada:{ cl:'led', tinta:true, s:W => [{ x:0, y:.02, z:.05, len:W, asse:'x', lm:180 * W }] }, draw:(g,W,D,H,C) => { gbox(g, W, H, D, 0, 0, 0, gm('#fff4e0', C, 1.3, false)); } },

  segnapasso:{ n:'Segnapasso a LED', cat:LUM, w:.12, d:.012, h:.07, z:.25, c:'#e9e8e4',
    lampada:{ cl:'passo', s:() => [{ x:0, y:.02, z:.05, lm:60, dir:[0, -.8, .6], n:1 }] }, draw:(g,W,D,H,C) => {
      fbox(g, W, H, D, 0, 0, 0, C, { roughness:.5 }); gbox(g, W - .02, .018, .004, 0, H * .52, D/2 + .001, gm(VETRO[0], VETRO[1], 1.5, true)); } },

  suegiu:{ n:'Applique su e giù', cat:LUM, w:.09, d:.12, h:.2, z:1.7, c:NERO,
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H + .02, z:.02, lm:350, dir:SU, n:3 }, { x:0, y:-.02, z:.02, lm:350, dir:GIU, n:3 }] }, draw:(g,W,D,H,C) => {
      const r = W/2, zc = D/2 - r, m = gm(VETRO[0], VETRO[1], 2, true); fbox(g, W * .7, H * .5, .012, 0, H * .25, -D/2 + .006, C); fbox(g, .02, .03, D - r, 0, H/2 - .015, -r/2, C);
      pezzo(g, new THREE.CylinderGeometry(r, r, H, 24, 1, true), fm(C, { roughness:.5, side:THREE.DoubleSide }), 0, H/2, zc); [.015, H - .015].forEach(y => { const q = pezzo(g, new THREE.CircleGeometry(r * .97, 20), m, 0, y, zc, false); q.rotation.x = y < .1 ? Math.PI/2 : -Math.PI/2; }); } },

  tuboled:{ n:'Piantana LED da angolo', cat:LUM, w:.22, d:.22, h:1.5, c:NERO,
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H/2, z:0, len:H - .1, asse:'y', lm:1200 }] }, draw:(g,W,D,H,C) => {
      fcyl(g, W/2, .015, 0, 0, 0, C, { roughness:.4 }); fbox(g, .022, H - .015, .012, 0, .015, -.008, C); gbox(g, .016, H - .06, .012, 0, .04, .004, gm(VETRO[0], VETRO[1], 1.5, true)); } },

  treppiede:{ n:'Piantana a treppiede', cat:LUM, w:.5, d:.5, h:1.5, c:'#efe6d6', c2:'#a9794a', n1:'paralume', n2:'gambe',
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H - .14, z:0, lm:900 }] }, draw:(g,W,D,H,C,C2) => {
      const r = W * .42; for (let i = 0; i < 3; i++){ const a = i * Math.PI * 2 / 3 + .5; rod(g, .013, [Math.cos(a) * .03, H - .28, Math.sin(a) * .03], [Math.cos(a) * W/2 * .94, 0, Math.sin(a) * D/2 * .94], C2); }
      fcyl(g, .035, .03, 0, H - .3, 0, C2); fcyl(g, .008, .12, 0, H - .27, 0, NERO); pezzo(g, new THREE.CylinderGeometry(r * .86, r, .28, 32, 1, true), gm(C, '#ffd29a', .65, true), 0, H - .14, 0, false);
      [[r, H - .28], [r * .86, H - .004]].forEach(([q, y]) => { const t = pezzo(g, new THREE.TorusGeometry(q, .004, 5, 32), fm(shade(C, .8)), 0, y, 0, false); t.rotation.x = Math.PI/2; }); } },

  fungo:{ n:'Lampada a fungo', cat:LUM, w:.26, d:.26, h:.34, z:.75, c:'#e8dcc6',
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H * .62, z:0, lm:350 }] }, draw:(g,W,D,H,C) => {
      const r = W/2, y = H * .6; pezzo(g, tornio([[0, 0], [r * .55, 0], [r * .5, .02], [r * .2, H * .2], [r * .17, y]], 24), fm(C, { roughness:.35, side:THREE.DoubleSide }));
      const cap = k => new THREE.SphereGeometry(1, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(r * k, (H - y) * k, D/2 * k);
      pezzo(g, cap(1), gm(C, '#ffc98a', .45, true), 0, y, 0, false); pezzo(g, cap(.93), gm(VETRO[0], VETRO[1], 1.3, true), 0, y, 0, false); } },

  /* terrazzo e giardino */
  lucine:{ n:'Catena di lucine', cat:LUM, w:4, d:.06, h:.35, z:2.2, c:NERO,
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H * .4, z:0, len:W * .9, asse:'x', lm:130 * W }] }, draw:(g,W,D,H,C) => {
      const n = Math.max(3, Math.round(W / .3)), q = t => [(t - .5) * W, H - .04 - (H - .12) * 4 * t * (1 - t), 0], m = gm(VETRO[0], VETRO[1], 2.2, true);
      for (let i = 0; i < n; i++) rod(g, .004, q(i / n), q((i + 1) / n), C);
      for (let i = 0; i < n; i++){ const [x, y] = q((i + .5) / n); fcyl(g, .011, .03, x, y - .03, 0, C); pezzo(g, palla(.026, 10, 8), m, x, y - .052, 0, false); }
      [-1, 1].forEach(s => { const e = pezzo(g, new THREE.TorusGeometry(.015, .004, 5, 12), fm(C), s * W/2, H - .025, 0, false); e.rotation.y = Math.PI/2; }); } },

  lanterna:{ n:'Lanterna da terrazzo', cat:LUM, w:.24, d:.24, h:.5, c:NERO,
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H * .4, z:0, lm:220 }] }, draw:(g,W,D,H,C) => {
      const t = .016, y1 = H * .78; fbox(g, W, .025, D, 0, 0, 0, C); fbox(g, W, .02, D, 0, y1, 0, C); [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p => fbox(g, t, y1 - .02, t, p[0] * (W/2 - t/2 - .004), .022, p[1] * (D/2 - t/2 - .004), C));
      const tetto = pezzo(g, new THREE.CylinderGeometry(W * .16, W * .66, H * .12, 4, 1), fm(C), 0, y1 + .02 + H * .06, 0); tetto.rotation.y = Math.PI/4; const a = pezzo(g, new THREE.TorusGeometry(W * .16, .006, 6, 18), fm(C), 0, H - W * .1, 0); a.scale.y = .8;
      fcyl(g, W * .17, H * .26, 0, .025, 0, '#f3ead8'); pezzo(g, palla(.02, 10, 8), gm('#ffeccb', '#ffab52', 2.4, true), 0, .025 + H * .26 + .025, 0, false).scale.y = 1.7; } },

  paletto:{ n:'Paletto luminoso', cat:LUM, w:.14, d:.14, h:.6, c:'#3b3d40',
    lampada:{ cl:'amb', s:(W,D,H) => [{ x:0, y:H - .08, z:0, lm:350, dir:GIU, n:.6 }] }, draw:(g,W,D,H,C) => {
      const r = W * .32; fcyl(g, W * .42, .012, 0, 0, 0, C); fcyl(g, r, H - .12, 0, .01, 0, C, { roughness:.5 }); pezzo(g, new THREE.CylinderGeometry(r * .8, r * .8, .07, 20), gm(VETRO[0], VETRO[1], 1.4, true), 0, H - .075, 0, false); fcyl(g, W/2, .035, 0, H - .04, 0, C, { roughness:.5 }); } }
};
