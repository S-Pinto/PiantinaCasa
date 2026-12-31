import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ARREDI_BASE } from './arredi-base.js';
import { ARREDI_CASA, cannelli, giro, venato } from './arredi-casa.js';
import { ARREDI_CUCINA } from './arredi-cucina.js';
import { ARREDI_NUOVI } from './arredi-nuovi.js';
import { ARREDI_SERVIZIO } from './arredi-servizio.js';
import { H, clamp } from './core.js';
import { MANIGLIE, SCHIENALI, conFiniture, finAnte, finLavello, finPiano, finRubinetto, finSchienale, finZoccolo, trama } from './cucina.js';

/* ------------------------- Arredi ------------------------- */
const furnMatCache = {};
/* c può essere già un materiale (le finiture della cucina, cucina.js) */
const fm = (c, o) => { if (c.isMaterial) return c; const k = c + (o ? JSON.stringify(o) : ''); return furnMatCache[k] || (furnMatCache[k] = new THREE.MeshStandardMaterial(Object.assign({ color:c, roughness:.75, metalness:0 }, o || {}))); };
const shade = (hex, f) => {
  const n = parseInt(hex.slice(1), 16), r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const m = v => Math.max(0, Math.min(255, Math.round(f < 1 ? v * f : v + (255 - v) * (f - 1))));
  return '#' + [m(r), m(g), m(b)].map(v => v.toString(16).padStart(2, '0')).join('');
};
const GLS = { transparent:true, opacity:.3, roughness:.1, depthWrite:false };
function fbox(g, w, h, d, x, y, z, c, o){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), fm(c, o));
  m.position.set(x, y + h/2, z); if (c.isMaterial) trama(m, o && o.lungo);
  m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
/* Imbottiti (divani, cuscini, materassi, sedute in tessuto): spigoli arrotondati e tessuto opaco. Se è liscio (ceramica, laccato) niente trama.
   La trama del tessuto (foto di lino, pbr.js) la mette prestazioni.js sul materiale unito: userData.pbr. */
const fabric = (c, o) => { const m = fm(c, o || { roughness:.95 }); if (m.roughness > .7) m.userData.pbr = { key:'tessuto', o:{ rilievo:.9, ruvido:1 } }; return m; };
function sbox(g, w, h, d, x, y, z, c, o){
  const r = Math.min(.045, Math.min(w, h, d) * .35);
  /* un solo giro di smusso: con le normali morbide sembra già arrotondato, e costa un terzo dei triangoli */
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 1, r), fabric(c, o));
  m.position.set(x, y + h/2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function fcyl(g, r, h, x, y, z, c, o){
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 20), fm(c, o));
  m.position.set(x, y + h/2, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function fsph(g, r, x, y, z, c){
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), fm(c));
  m.position.set(x, y, z); m.castShadow = true; g.add(m); return m;
}

/* Luci e schermi: materiali che brillano. ambiente.js ne regola l'intensità:
   le lampade (night) si accendono solo con le luci di casa, schermi e LED restano accesi. */
const GLOW = [];
/* altezza del soffitto (H di core.js; nei disegni H è l'altezza dell'arredo) */
function ceilH(){ return H; }
function gm(c, e, base, night){
  const k = 'glow' + c + e + base + night;
  if (furnMatCache[k]) return furnMatCache[k];
  const m = new THREE.MeshStandardMaterial({ color:c, emissive:e, emissiveIntensity:base, roughness:.6, side:THREE.DoubleSide });
  m.userData.glow = { base:base, night:!!night }; GLOW.push(m);
  return (furnMatCache[k] = m);
}
function gbox(g, w, h, d, x, y, z, m){
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
  mesh.position.set(x, y + h/2, z); g.add(mesh); return mesh;
}
/* un'asta sottile da a a b (cavi, steli) */
const UP = new THREE.Vector3(0,1,0);
function rod(g, r, a, b, c, o){
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 6), fm(c, o));
  m.position.copy(A).addScaledVector(d, .5); m.quaternion.setFromUnitVectors(UP, d.normalize()); g.add(m); return m;
}
/* telo di tenda: largo w, alto h, con n pieghe profonde a (normali calcolate dalla curva, così la luce scorre senza spigoli) */
function telo(w, h, n, a, m){
  const q = n * 10, geo = new THREE.PlaneGeometry(w, h, q, 1), p = geo.attributes.position, nn = geo.attributes.normal, k = 2 * Math.PI * n / w;
  for (let i = 0; i < p.count; i++){ const x = p.getX(i), d = -a * k * Math.sin(k * x), l = Math.hypot(1, d); p.setZ(i, a * Math.cos(k * x)); nn.setXYZ(i, -d / l, 0, 1 / l); }
  const t = new THREE.Mesh(geo, m); t.castShadow = t.receiveShadow = true; return t;
}
const INOX = { metalness:.6, roughness:.32 };
const LEGS4 = [[-1,-1],[1,-1],[-1,1],[1,1]];
/* Opzioni del modello (d.opts = { chiave:{ n:'Etichetta', v:[[valore,'Nome'],…] } }, il primo è il predefinito):
   il disegno le riceve già complete come settimo argomento. */
function furnOptions(f){
  const d = FURN[f.type], o = {};
  if (d && d.opts) Object.keys(d.opts).forEach(k => { o[k] = (f.o && f.o[k] !== undefined) ? f.o[k] : d.opts[k].v[0][0]; });
  if (d && d.fin && f.col3) o.c3 = f.col3;      /* colore del lavello */
  return o;
}
/* In locale: x = larghezza, z = profondità; il FRONTE è verso +z (a rotazione 0 guarda a sud). */
const FURN = { ...ARREDI_BASE,
  divano:   { n:'Divano 3 posti', cat:'Divani e sedute', w:2.2, d:.95, h:.85, c:'#3d4147', n1:'tessuto', c2:'#222', n2:'piedini', draw:(g,W,D,H,C,C2) => {
    sbox(g,W,.4,D,0,.08,0,C); sbox(g,W,H-.4,.22,0,.4,-D/2+.11,C);
    sbox(g,.18,.28,D-.1,-W/2+.09,.4,.03,shade(C,.85)); sbox(g,.18,.28,D-.1,W/2-.09,.4,.03,shade(C,.85));
    const n = Math.max(1, Math.round(W/.75)), sw = (W-.36)/n;
    for (let i=0;i<n;i++) sbox(g,sw-.03,.13,D-.3,-W/2+.18+sw*(i+.5),.48,.1,shade(C,1.12));
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p => fbox(g,.05,.08,.05,p[0]*(W/2-.1),0,p[1]*(D/2-.1),C2)); } },
  poltrona: { n:'Poltrona', cat:'Divani e sedute', w:.9, d:.9, h:.85, c:'#3d4147', n1:'tessuto', draw:(g,W,D,H,C) => {
    sbox(g,W,.4,D,0,.08,0,C); sbox(g,W,H-.4,.2,0,.4,-D/2+.1,C);
    sbox(g,.16,.25,D-.1,-W/2+.08,.4,.03,shade(C,.85)); sbox(g,.16,.25,D-.1,W/2-.08,.4,.03,shade(C,.85));
    sbox(g,W-.4,.13,D-.3,0,.48,.08,shade(C,1.12)); } },
  tavolino: { n:'Tavolino', cat:'Tavoli e scrivanie', w:1, d:.6, h:.4, c:'#d9d1c4', n1:'piano', c2:'#6a6258', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    fbox(g,W,.04,D,0,H-.04,0,C); [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p => fbox(g,.05,H-.04,.05,p[0]*(W/2-.05),0,p[1]*(D/2-.05),C2)); } },
  mobiletv: { n:'Mobile TV con TV', cat:'TV e multimedia', w:1.8, d:.45, h:1, c:'#e9e3d7', draw:(g,W,D,H,C) => {
    fbox(g,W,.4,D,0,.08,0,C); fbox(g,W*.9,.012,.012,0,.3,D/2+.002,shade(C,.8));
    fbox(g,W*.72,.5,.05,0,.5,0,'#0c0c0e'); fbox(g,.3,.02,.18,0,.48,0,'#222'); } },
  libreria: { n:'Libreria', cat:'Armadi e contenitori', w:.9, d:.35, h:2, c:'#4a3b33', draw:(g,W,D,H,C) => {
    /* fianchi, schienale, ripiani e qualche fila di libri e oggetti */
    const t = .025;
    fbox(g,t,H,D,-W/2+t/2,0,0,C); fbox(g,t,H,D,W/2-t/2,0,0,C); fbox(g,W-2*t,.06,D,0,0,0,C); fbox(g,W-2*t,t,D,0,H-t,0,C);
    fbox(g,W-t,H-.03,.012,0,.015,-D/2+.006,shade(C,.7));      /* entra nei fianchi: a filo restava una fessura da cui si vedeva il muro */
    const BK = ['#7a2e2a','#2f4f6b','#c9b48a','#3f5b3f','#e7e1d6','#8a5a2b','#2b2b2e','#b3473a'];
    for (let k=1;k<5;k++){
      const y = .06 + k*(H-.1)/5; fbox(g,W-2*t,t,D-.02,0,y-t,.005,shade(C,1.15));
      if (k === 3){ fcyl(g,.06,.2,-W/4,y,0,'#d6cfc2',{ roughness:.3 }); continue; }
      let x = -W/2 + t + .02, i = k*7; const end = W/2 - t - (k%2 ? .25 : .05);
      while (x < end){ const bw = .025 + ((i*37)%10)*.004, bh = .2 + ((i*53)%10)*.012; if (x + bw > end) break;
        fbox(g,bw-.004,Math.min(bh,(H-.1)/5-.05),D*.7,x+bw/2,y,-D*.1,BK[i%BK.length],{ roughness:.85 }); x += bw; i++; }
      if (k%2) fsph(g,.05,W/2-t-.12,y+.05,0,'#d8d2c6'); } } },
  vetrina:  { n:'Vetrina bianca', cat:'Armadi e contenitori', w:.9, d:.4, h:1.9, c:'#f1efea', draw:(g,W,D,H,C) => {
    /* sotto due ante chiuse, sopra anta di vetro con ripiani e qualche oggetto dentro */
    const t = .02, hb = H*.45;
    fbox(g,W,hb,D,0,0,0,C); fbox(g,.006,hb-.06,.008,0,.03,D/2+.002,shade(C,.8));
    fbox(g,t,H-hb,D,-W/2+t/2,hb,0,C); fbox(g,t,H-hb,D,W/2-t/2,hb,0,C); fbox(g,W-2*t,t,D,0,H-t,0,C); fbox(g,W-2*t,H-hb-t,.012,0,hb,-D/2+.006,shade(C,.94));
    [.33,.66].forEach((f,k) => { const y = hb + f*(H-hb); fbox(g,W-2*t,.012,D-.04,0,y,0,'#cfe2ea',GLS);
      fcyl(g,.05,.14,-W*.22,y+.012,0,k ? '#7d9aa6' : '#e7dfcf',{ roughness:.3 }); fcyl(g,.045,.09,W*.2,y+.012,0,'#c9b48a',{ roughness:.6 }); });
    fcyl(g,.06,.18,W*.05,hb,-.02,'#d6cfc2',{ roughness:.3 });
    fbox(g,W-.04,H-hb-.03,.01,0,hb,D/2-.005,'#a9cbd9',GLS); fbox(g,.012,.18,.012,W/2-.06,hb+.08,D/2+.01,'#c9ccd0',INOX); } },
  tappeto:  { n:'Tappeto', cat:'Decorazioni e tessili', w:2.4, d:1.7, h:.02, c:'#7b5d4b', draw:(g,W,D,H,C) => { fbox(g,W,H,D,0,0,0,C); fbox(g,W-.2,H+.003,D-.2,0,0,0,shade(C,1.25)); } },
  pianta:   { n:'Pianta', cat:'Piante', w:.45, d:.45, h:1.1, c:'#4f7a45', draw:(g,W,D,H,C) => {
    /* ficus: tronchetto e foglie ovali lucide disposte a spirale, più piccole in cima */
    const ph = Math.min(.3, H*.28), k = W/.45; pot(g,W*.36,W*.27,ph,'#b0603c');
    rod(g,.012,[0,ph-.02,0],[.01,H*.92,-.01],'#5b4632');
    const n = Math.round(14 + H*12);
    for (let i=0;i<n;i++){ const t = i/n, a = i*2.4, y = ph + .06 + t*(H - ph - .14);
      blade(g,[Math.cos(a)*.015,y,Math.sin(a)*.015],a,.35 + t*.55,(.2 - t*.07)*k*1.1,.09*k*1.1,'pala',.35,i%4 ? shade(C,.85 + .3*((i*37)%10)/10) : shade(C,1.25)); } } },
  tavolo:   { n:'Tavolo da pranzo', cat:'Tavoli e scrivanie', w:1.6, d:.9, h:.75, c:'#8fcfc0', n1:'piano', c2:'#9aa0a5', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    fbox(g,W,.04,D,0,H-.04,0,C,{ transparent:true, opacity:.82, roughness:.15 });
    fbox(g,W-.12,.04,D-.12,0,H-.08,0,C2,{ metalness:.4 });
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p => fbox(g,.06,H-.08,.06,p[0]*(W/2-.07),0,p[1]*(D/2-.07),C2,{ metalness:.4 })); } },
  sedia:    { n:'Sedia', cat:'Divani e sedute', w:.45, d:.45, h:.9, c:'#575c62', n1:'seduta', c2:'#1d1d1f', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    /* imbottita: seduta morbida, schienale un po' inclinato e avvolgente, gambe sottili leggermente aperte */
    const k = C2;
    LEGS4.forEach(p => rod(g,.011,[p[0]*(W/2-.07),.43,p[1]*(D/2-.08)],[p[0]*(W/2-.03),0,p[1]*(D/2-.03)],k));
    sbox(g,W,.07,D-.02,0,.42,.01,C);
    const b = sbox(g,W*.96,H-.5,.06,0,.47,-D/2+.04,C); b.rotation.x = -.13; } },
  sgabello: { n:'Sgabello', cat:'Divani e sedute', w:.36, d:.36, h:.65, c:'#8a7a68', draw:(g,W,D,H,C) => {
    const k = '#2a2a2c', r = W/2;
    const top = new THREE.Mesh(new THREE.CylinderGeometry(r,r*.94,.045,28), fm(C,{ roughness:.6 })); top.position.y = H-.0225; top.castShadow = true; g.add(top);
    LEGS4.forEach(p => rod(g,.012,[p[0]*r*.5,H-.04,p[1]*r*.5],[p[0]*r*.72,0,p[1]*r*.72],k));
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r*.62,.008,6,24), fm(k)); ring.rotation.x = Math.PI/2; ring.position.y = H*.35; g.add(ring); } },
  cucina:   { n:'Base cucina', cat:'Cucina', hob:true, w:2.8, d:.6, h:.9, c:'#7a6a5d', n1:'ante', c2:'#4b3e35', n2:'piano',
    opts:{ lav:{ n:'Lavello', v:[['1','Vasca singola'],['2','Doppia vasca'],['g','Vasca e gocciolatoio'],['v','Vasca a vista'],['0','Senza lavello']] }, ord:{ n:'Posto del lavello', v:[['sx','A sinistra'],['dx','A destra']] }, cot:{ n:'Piano cottura', v:[['ind','Induzione'],['gas','Gas'],['0','Senza']] }, fr:{ n:'Frontali', v:[['ante','Ante'],['mix','Ante e cassettoni'],['cass','Tutti cassettoni']] }, nc:{ n:'Cassetti per base', v:[['3','3 cassetti'],['2','2 cassettoni'],['4','4 cassetti']] }, lst:{ n:'Lavastoviglie', v:[['0','No'],['1','Integrata']] }, forno:{ n:'Forno sotto il piano', v:[['0','No'],['1','Sì']] } },
    /* zoccolo, ante o cassettoni, piano in un pezzo con il lavello incassato, piano cottura, lavastoviglie e forno a scelta */
    draw:(g,W,D,H,C,C2,o) => kitchen(g,W,D,H,C,C2,o) },
  pensile:  { n:'Pensili cucina', cat:'Cucina', w:2, d:.35, h:.7, z:1.4, c:'#7a6a5d', n1:'ante',
    opts:{ file:{ n:'Ante', v:[['1','Una fila'],['2','Due file']] }, mw:{ n:'Microonde da incasso', v:[['0','No'],['sx','A sinistra'],['cen','Al centro'],['dx','A destra']] }, led:{ n:'Luce sotto', v:[['0','No'],['1','Striscia LED']] } }, draw:(g,W,D,H,C,C2,o) => {
    wallCab(g,W,D,H,C,o); } },
  /* il vano aperto fra i pensili: cassa in legno, ripiani e qualche libro */
  pensilegiorno:{ n:'Pensile a giorno', cat:'Cucina', w:.35, d:.35, h:1, z:1.4, c:'#7d5234', n1:'struttura', draw:(g,W,D,H,C,C2,o) => {
    const a = finAnte(C,o.ma), t = .02; [-1,1].forEach(s => fbox(g,t,H,D,s*(W/2-t/2),0,0,a.c,a.o));
    const n = Math.max(1, Math.round(H/.45)), libri = ['#a63a2b','#efede8','#2a2b2d','#b9bdc1','#d9d2c4','#7c2f28'];
    for (let k=0;k<=n;k++) fbox(g,W-2*t,t,D-.004,0,k*(H-t)/n,0,a.c,a.o);
    fbox(g,W-2*t,H-2*t,.01,0,t,-D/2+.008,a.c.isMaterial ? a.c : shade(a.base,.85),a.o);
    for (let k=0;k<n;k++){ const y = k*(H-t)/n + t, h = (H-t)/n - t, w = W - 2*t - .02;
      if (k % 2){ let x = -w/2; for (let q=0; x < w*.3; q++){ const lw = .02 + (q*7%4)*.006; fbox(g,lw,h*(.62+(q*5%4)*.07),D*.55,x+lw/2,y,.01,libri[q%libri.length]); x += lw + .002; } }
      else { const m = Math.max(1, Math.floor(w/.11)); for (let q=0;q<m;q++) fcyl(g,.042,Math.min(.17,h*.55),-w/2+(q+.5)*w/m,y,.02,'#efece5'); } } } },
  frigo:    { n:'Frigorifero', cat:'Elettrodomestici', w:.65, d:.65, h:1.8, c:'#b9bdc1', opts:{ por:{ n:'Porte', v:[['2','Due'],['4','Quattro']] } }, draw:(g,W,D,H,C,C2,o) => {
    if (o.por === '4'){
      /* quattro porte senza maniglie: si aprono dalle gole scure in mezzo */
      const m = { metalness:.4, roughness:.35 }, h0 = H*.46; fbox(g,W,H-.03,D-.06,0,.03,-.03,shade(C,.55),m);
      [-1,1].forEach(s => { fbox(g,W/2-.012,h0-.04,.06,s*(W/4+.003),.03,D/2-.03,C,m); fbox(g,W/2-.012,H-h0-.02,.06,s*(W/4+.003),h0+.02,D/2-.03,C,m); });
      return;
    }
    fbox(g,W,H,D,0,0,0,C,{ metalness:.4, roughness:.35 }); fbox(g,W-.02,.01,.01,0,H*.68,D/2+.004,'#6a6e72');
    fbox(g,.02,.5,.02,W/2-.07,H*.72,D/2+.015,'#444'); fbox(g,.02,.4,.02,W/2-.07,H*.2,D/2+.015,'#444'); } },
  penisola: { n:'Penisola', cat:'Cucina', hob:true, w:1.8, d:.8, h:.9, c:'#b8672f', n1:'ante', c2:'#6b3b24', n2:'piano',
    opts:{ cot:{ n:'Piano cottura', v:[['0','Senza'],['ind','Induzione'],['gas','Gas']] }, lav:{ n:'Lavello', v:[['0','Senza lavello'],['1','Vasca singola'],['2','Doppia vasca'],['g','Vasca e gocciolatoio']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* dal lato cucina ante con maniglie; dall'altro il piano sporge per sedersi. Piano cottura e lavello dal lato cucina */
    const a = finAnte(C,o.ma), p = finPiano(C2,o.mp,{ roughness:.35 });
    const zo = finZoccolo(o,a); fbox(g,W-.06,.1,D-.24,0,0,-.08,zo.c,zo.o); fbox(g,W-.04,H-.36,D-.2,0,.1,-.06,a.c,a.o);
    [-1,1].forEach(s => fbox(g,.02,H-(o.zoc ? .14 : .04),D-.2,s*(W/2-.03),o.zoc ? .1 : 0,-.06,a.c,a.o));
    const n = Math.max(1, Math.round(W/.6)), dw = (W-.04)/n, rw = (W-.08)/n;
    if (o.sti) for (let k=0;k<n;k++) anta(g,rw-.004,H-.14,-W/2+.04+(k+.5)*rw,.1,D/2-.17,a,o); else fbox(g,W-.08,H-.14,.02,0,.1,D/2-.17,a.c,a.o);
    for (let k=0;k<n;k++){ const x = -W/2+.02+(k+.5)*dw; fronte(g,dw-.006,H-.15,dw*.6,x,.1,-D/2+.03,H-.1,a,o,-1); }
    const zc = -D/2 + .32, both = o.cot !== '0' && o.lav !== '0';
    const hobX = o.cappa !== undefined ? clamp(o.cappa, -W/2 + .32, W/2 - .32) : (both ? W/4 : 0), sinkX = both ? (hobX > 0 ? -W/4 : W/4) : 0;
    /* lavello e fuochi girati verso chi sta in cucina (lato -z): li disegno in un gruppo ruotato di 180° */
    const sg = new THREE.Group(); sg.rotation.y = Math.PI; g.add(sg);
    let holes = [];
    if (o.lav !== '0') holes = sink(sg, o.lav, -sinkX, H, -zc, o).map(h => [-h[0], -h[1], h[2], h[3]]);
    counter(g, W, D, .04, 0, H, 0, holes, p.c, p.o);
    if (o.cot !== '0') hob(sg, o.cot, -hobX, H, -zc); } },
  basecassetti:{ n:'Base a cassettoni', cat:'Cucina', w:.9, d:.6, h:.9, c:'#7a6a5d', n1:'frontali', c2:'#4b3e35', n2:'piano',
    opts:{ nc:{ n:'Cassetti per base', v:[['3','3 cassetti'],['2','2 cassettoni'],['4','4 cassetti']] } }, draw:(g,W,D,H,C,C2,o) => kitchen(g,W,D,H,C,C2,Object.assign({ fr:'cass' }, o)) },
  baselavello:{ n:'Base con lavello', cat:'Cucina', w:1.2, d:.6, h:.9, c:'#7a6a5d', n1:'ante', c2:'#4b3e35', n2:'piano',
    opts:{ lav:{ n:'Lavello', v:[['2','Doppia vasca'],['1','Vasca singola'],['g','Vasca e gocciolatoio'],['v','Vasca a vista']] }, lst:{ n:'Lavastoviglie', v:[['0','No'],['1','Integrata']] } },
    draw:(g,W,D,H,C,C2,o) => kitchen(g,W,D,H,C,C2,Object.assign({ fr:'ante' }, o)) },
  basecottura:{ n:'Base con piano cottura', cat:'Cucina', w:.6, d:.6, h:.9, c:'#7a6a5d', n1:'frontali', c2:'#4b3e35', n2:'piano',
    opts:{ cot:{ n:'Piano cottura', v:[['ind','Induzione'],['gas','Gas']] }, forno:{ n:'Forno sotto il piano', v:[['1','Sì'],['0','No, cassettoni']] } },
    draw:(g,W,D,H,C,C2,o) => kitchen(g,W,D,H,C,C2,Object.assign({ fr:'cass' }, o)) },
  frigoincasso:{ n:'Colonna frigo da incasso', cat:'Cucina', w:.6, d:.6, h:2.1, c:'#7a6a5d', n1:'ante', draw:(g,W,D,H,C,C2,o) => {
    /* il frigo sta dentro la colonna: si vedono solo due ante (frigo sopra, congelatore sotto) con maniglie verticali */
    const a = finAnte(C,o.ma);
    const zo = finZoccolo(o,a); fbox(g,W-.02,.1,D-.08,0,0,-.04,zo.c,zo.o); fbox(g,W,H-.1,D-.04,0,.1,-.02,a.c.isMaterial ? a.c : shade(a.base,.85));
    anta(g,W-.006,.66,0,.1,D/2-.01,a,o); anta(g,W-.006,H-.78,0,.766,D/2-.01,a,o);
    const mx = o.sti ? .034 : .06; maniglia(g,.012,.3,.02,W/2-mx,.42,D/2+.01,o); maniglia(g,.012,.4,.02,W/2-mx,.85,D/2+.01,o); } },
  lavatrice:{ n:'Lavatrice', cat:'Elettrodomestici', w:.6, d:.6, h:.85, c:'#f0f0f0', draw:(g,W,D,H,C) => {
    laundry(g,W,D,H,C,0,false); } },
  letto2:   { n:'Letto matrimoniale', cat:'Letti', w:1.6, d:2.05, h:.5, c:'#b8452e', n1:'coperta', c2:'#3a2a26', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    bed(g,W,D,H,C,C2,2); } },
  letto1:   { n:'Letto singolo', cat:'Letti', w:.9, d:2, h:.5, c:'#4b6a86', n1:'coperta', c2:'#3a2a26', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    bed(g,W,D,H,C,C2,1); } },
  comodino: { n:'Comodino', cat:'Armadi e contenitori', w:.45, d:.4, h:.5, c:'#2f2a28', draw:(g,W,D,H,C) => {
    /* piedini, due cassetti con la fuga in mezzo e maniglie, piano che sporge appena */
    LEGS4.forEach(p => fbox(g,.03,.08,.03,p[0]*(W/2-.04),0,p[1]*(D/2-.04),shade(C,.7)));
    fbox(g,W-.03,H-.105,D-.04,0,.08,-.015,C,{ roughness:.55 }); sbox(g,W,.025,D,0,H-.025,0,C,{ roughness:.5 });
    drawers(g,W-.01,H-.1,D-.01,.08,2,C); } },
  armadio:  { n:'Armadio', cat:'Armadi e contenitori', w:2.4, d:.65, h:2.4, c:'#d9532f', n1:'ante', c2:'#4a403a', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    /* zoccolo, corpo, ante con le fughe e maniglie verticali, cornice in alto */
    fbox(g,W-.04,.08,D-.06,0,0,-.02,'#2c2522'); fbox(g,W,H-.08,D-.04,0,.08,-.02,C2,{ roughness:.6 });
    const n = Math.max(2, Math.round(W/.6)), dw = W/n;
    for (let k=0;k<n;k++){ const x = -W/2+(k+.5)*dw;
      fbox(g,dw-.006,H-.1,.02,x,.09,D/2-.02,C,{ roughness:.45 });
      if (k%2 === 0 && k+1 < n) [x+dw/2-.04, x+dw/2+.04].forEach(hx => fbox(g,.012,.5,.02,hx,H*.42,D/2+.01,'#c9ccd0',INOX));
      else if (n%2 && k === n-1) fbox(g,.012,.5,.02,x-dw/2+.04,H*.42,D/2+.01,'#c9ccd0',INOX); } } },
  cassettiera:{ n:'Cassettiera', cat:'Armadi e contenitori', w:.8, d:.45, h:1, c:'#8a8f87', draw:(g,W,D,H,C) => {
    fbox(g,W-.02,.06,D-.04,0,0,-.01,shade(C,.6)); fbox(g,W,H-.09,D,0,.06,0,C,{ roughness:.55 }); sbox(g,W+.01,.03,D+.01,0,H-.03,0,C,{ roughness:.5 });
    drawers(g,W,H-.09,D,.06,4,C); } },
  scrivania:{ n:'Scrivania', cat:'Tavoli e scrivanie', w:1.4, d:.7, h:.75, c:'#2f2a28', n1:'piano', c2:'#2a2a2c', n2:'gambe',
    opts:{ tipo:{ n:'Struttura', v:[['pannelli','Fianchi pieni'],['gambe','Gambe in metallo'],['cass','Con cassettiera']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* piano con il bordo smussato; fianchi con pannello di fondo, gambe sottili con telaio, o cassettiera a destra */
    sbox(g,W,.03,D,0,H-.03,0,C,{ roughness:.5 });
    if (o.tipo === 'gambe'){
      LEGS4.forEach(p => fbox(g,.04,H-.03,.04,p[0]*(W/2-.05),0,p[1]*(D/2-.05),C2,{ metalness:.5, roughness:.35 }));
      [-1,1].forEach(s => fbox(g,W-.14,.05,.02,0,H-.08,s*(D/2-.05),C2,{ metalness:.5, roughness:.35 }));
      [-1,1].forEach(s => fbox(g,.02,.05,D-.14,s*(W/2-.05),H-.08,0,C2,{ metalness:.5, roughness:.35 }));
    } else {
      fbox(g,.03,H-.03,D-.04,-W/2+.03,0,0,C);
      if (o.tipo === 'cass'){
        const cw = .42, cx = W/2-cw/2-.01;
        const dg = new THREE.Group(); dg.position.x = cx; g.add(dg);
        fbox(dg,cw,H-.06,D-.06,0,.03,-.01,shade(C,.85)); drawers(dg,cw-.01,H-.09,D-.04,.035,3,C);
        fbox(dg,cw-.04,.03,D-.1,0,0,-.02,shade(C,.6));
      } else fbox(g,.03,H-.03,D-.04,W/2-.03,0,0,C);
      fbox(g,W-.1,.35,.018,o.tipo === 'cass' ? -.22 : 0,H-.42,-D/2+.06,C);
    } } },
  lavabo:   { n:'Lavabo con mobile', cat:'Bagno', w:.8, d:.45, h:.85, c:'#7b5a46', n1:'mobile', c2:'#f4f4f2', n2:'lavabo', draw:(g,W,D,H,C,C2) => {
    /* mobile con due cassetti, piano in ceramica con la vasca incassata, miscelatore cromato */
    fbox(g,W,.45,D,0,.3,0,C); fbox(g,W-.02,.008,.01,0,.52,D/2+.002,shade(C,.6));
    [.41,.63].forEach(y => fbox(g,.16,.014,.02,0,y,D/2+.008,'#c9ccd0',INOX));
    sbox(g,W,.08,D,0,.75,0,C2,{ roughness:.18 });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.5,.46,1,20), fm('#e3e8ea',{ roughness:.15 })); b.scale.set(W*.62,.01,D*.6); b.position.set(0,.832,.03); g.add(b);
    rod(g,.014,[0,.83,-D/2+.07],[0,.96,-D/2+.07],'#c9ccd0',INOX); rod(g,.011,[0,.96,-D/2+.07],[0,.95,-D/2+.17],'#c9ccd0',INOX); } },
  wc:       { n:'WC', cat:'Bagno', w:.38, d:.65, h:.4, c:'#f4f4f2', opts:{ tipo:{ n:'Tipo', v:[['mono','A terra con cassetta'],['terra','A terra filo muro'],['sosp','Sospeso']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* tazza ovale con bordo arrotondato, sedile e coperchio alzato; cassetta o placca a muro */
    toilet(g,W,D,H,C,o.tipo,false); if (o.tipo !== 'mono') flushPlate(g,-D/2+.006); } },
  wcsosp:   { n:'WC sospeso', cat:'Bagno', w:.36, d:.54, h:.4, c:'#f4f4f2', opts:{ tipo:{ n:'Tipo', v:[['sosp','Sospeso'],['terra','A terra filo muro'],['mono','A terra con cassetta']] } }, draw:(g,W,D,H,C,C2,o) => {
    toilet(g,W,D,H,C,o.tipo,false); if (o.tipo !== 'mono') flushPlate(g,-D/2+.006); } },
  bidet:    { n:'Bidet', cat:'Bagno', w:.36, d:.54, h:.4, c:'#f4f4f2', opts:{ tipo:{ n:'Tipo', v:[['terra','A terra filo muro'],['sosp','Sospeso']] } }, draw:(g,W,D,H,C,C2,o) => {
    toilet(g,W,D,H,C,o.tipo,true); } },
  bidetsosp:{ n:'Bidet sospeso', cat:'Bagno', w:.36, d:.54, h:.4, c:'#f4f4f2', opts:{ tipo:{ n:'Tipo', v:[['sosp','Sospeso'],['terra','A terra filo muro']] } }, draw:(g,W,D,H,C,C2,o) => {
    toilet(g,W,D,H,C,o.tipo,true); } },
  lavabocolonna:{ n:'Lavabo a colonna', cat:'Bagno', w:.6, d:.48, h:.85, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    eggBody(g,W*.4,.24,H-.14,0,H-.14,-D/2+.15,C);
    lavaboTop(g,W,D,H,C); } },
  lavabomuro:{ n:'Lavabo sospeso', cat:'Bagno', w:.6, d:.46, h:.85, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    sbox(g,W*.5,.14,.12,0,H-.28,-D/2+.06,C,{ roughness:.18 }); lavaboTop(g,W,D,H,C);
    rod(g,.016,[0,H-.3,-D/2+.08],[0,.5,-D/2+.04],'#c9ccd0',INOX); } },
  doccia:   { n:'Doccia', cat:'Bagno', w:.9, d:1.2, h:2, c:'#f4f4f2', n1:'piatto', c2:'#c9ccd0', n2:'rubinetteria', opts:{ box:{ n:'Box', v:[['ang','Angolare scorrevole'],['nic','In nicchia con anta'],['scorr','In nicchia scorrevole'],['walk','Walk-in vetro fisso']] }, lato:{ n:'Doccione', v:[['fondo','Sul muro di fondo'],['dx','Sul muro destro'],['sx','Sul muro sinistro']] } },
    draw:(g,W,D,H,C,C2,o) => shower(g,W,D,H,C,C2,o.box,o.lato) },
  vasca:    { n:'Vasca', cat:'Bagno', w:1.7, d:.7, h:.55, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    /* bordo arrotondato in ceramica, fondo azzurrino dell'acqua, rubinetto sul lato lungo */
    const ce = { roughness:.18 };
    sbox(g,W,H,D,0,0,0,C,ce);
    const inn = new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,1,32), fm('#dbe7ec',{ roughness:.1 })); inn.scale.set(W-.16,.01,D-.14); inn.position.set(0,H+.002,0); g.add(inn);
    rod(g,.014,[-W/2+.22,H,-D/2+.04],[-W/2+.22,H+.12,-D/2+.04],'#c9ccd0',INOX); rod(g,.011,[-W/2+.22,H+.12,-D/2+.04],[-W/2+.22,H+.1,-D/2+.14],'#c9ccd0',INOX); } },
  /* ---------- arredi reali della casa (dalle foto) ---------- */
  pouf:     { n:'Pouf imbottito', cat:'Divani e sedute', w:1.1, d:.7, h:.42, c:'#34373b', draw:(g,W,D,H,C) => {
    sbox(g,W,H-.07,D,0,.06,0,C,{ roughness:.95 }); sbox(g,W-.04,.03,D-.04,0,H-.04,0,shade(C,1.12),{ roughness:.95 });
    for (let k=1;k<4;k++) fbox(g,.012,.012,D-.08,-W/2+k*W/4,H-.012,0,shade(C,.7));
    LEGS4.forEach(p => fbox(g,.04,.06,.04,p[0]*(W/2-.08),0,p[1]*(D/2-.08),'#b8bcc0',INOX)); } },
  tvparete: { n:'TV a parete e mobile sospeso', cat:'TV e multimedia', w:2, d:.4, h:.42, c:'#f2f0eb', opts:{ tv:{ n:'Schermo', v:[['55','55 pollici'],['65','65 pollici'],['75','75 pollici']] } }, draw:(g,W,D,H,C,C2,o) => {
    fbox(g,W,H-.14,D,0,.14,0,C,{ roughness:.35 });
    fbox(g,.008,H-.18,.01,-W/6,.16,D/2+.003,shade(C,.82)); fbox(g,.008,H-.18,.01,W/6,.16,D/2+.003,shade(C,.82));
    const [tw, th] = { 65:[1.45,.84], 75:[1.67,.96] }[o.tv] || [1.23,.72];
    fbox(g,tw,th,.045,0,1.02,-D/2+.035,'#141416',{ roughness:.25, metalness:.2 });
    fbox(g,tw-.03,th-.03,.004,0,1.035,-D/2+.059,'#06080b',{ roughness:.08, metalness:.4 });
    fcyl(g,.17,.06,W*.18,H,.02,'#c9a46a'); fcyl(g,.06,.08,-W*.3,H,0,'#dcd6cc'); } },
  nuvola:   { n:'Lampadario a nuvola', cat:'Illuminazione', w:.75, d:.75, h:.5, z:1.85, c:'#f7f5f0', draw:(g,W,D,H,C) => {
    const m = gm(C,'#ffdcaa',.9,true); m.flatShading = true;
    [[0,0,0,.62],[.5,.1,.2,.45],[-.48,.05,.25,.44],[.22,-.05,-.5,.46],[-.32,.12,-.42,.42],[.05,.4,.05,.44],
     [.42,.3,-.22,.36],[-.38,.32,.12,.36],[.12,-.32,.42,.38],[-.12,-.3,-.32,.4],[.35,-.25,.1,.34],[-.2,.2,.45,.32]].forEach(p => {
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(1,1), m);
      s.scale.set(W/2*p[3], H/2*p[3]*1.2, D/2*p[3]); s.position.set(p[0]*W/2, H/2 + p[1]*H/2, p[2]*D/2);
      s.rotation.set(p[0]*3, p[1]*5, p[2]*4); g.add(s); });
    fbox(g,.006,Math.max(.05, ceilH() - 1.85 - H),.006,0,H,0,'#eeeeee'); fcyl(g,.05,.02,0,ceilH()-1.87,0,'#f4f4f4'); } },
  campana:  { n:'Lampada a campana', cat:'Illuminazione', w:.3, d:.3, h:.28, z:1.7, c:'#f4f2ec', draw:(g,W,D,H,C) => {
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(.04, W/2, H*.85, 28, 1, true), fm(C,{ side:THREE.DoubleSide, roughness:.5 }));
    sh.position.y = H*.15 + H*.85/2; sh.castShadow = true; g.add(sh);
    fcyl(g,.045,H*.12,0,H*.88,0,C);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.045,12,8), gm('#fff6e0','#ffd28a',1.6,true)); b.position.y = H*.25; g.add(b);
    fcyl(g,.004,Math.max(.05, ceilH() - 1.7 - H),0,H,0,'#eeeeee'); } },
  colonnaforno:{ n:'Colonna forno', cat:'Cucina', w:.6, d:.6, h:1.45, c:'#6f6157', n1:'ante', draw:(g,W,D,H,C,C2,o) => {
    const a = o.ma ? finAnte(C,o.ma) : { c:C, base:C };      /* opaca com'è sempre stata */
    fbox(g,W,H,D-.02,0,0,-.01,a.c,a.o); fbox(g,W-.02,.6,.02,0,.75,D/2,'#2a2b2d',{ roughness:.3 });
    fbox(g,W-.06,.36,.006,0,.84,D/2+.012,'#0e0f10',{ roughness:.1, metalness:.3 });
    fbox(g,W-.02,.12,.02,0,1.23,D/2,'#b9bdc1',INOX); fbox(g,W-.12,.015,.02,0,1.2,D/2+.025,'#d0d3d6',INOX);
    fbox(g,W-.04,.6,.012,0,.1,D/2,a.c.isMaterial ? a.c : shade(a.base,1.05),a.o); maniglia(g,.2,.012,.02,0,.66,D/2+.012,o);
    fbox(g,.5,.3,.38,0,H,-.04,'#b9bdc1',INOX); fbox(g,.32,.22,.006,-.05,H+.04,.155,'#121314',{ roughness:.1 }); } },
  sgabellobar:{ n:'Sgabello alto', cat:'Divani e sedute', w:.36, d:.36, h:.68, c:'#a88b6a', n1:'seduta', c2:'#232325', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    sbox(g,W,.04,D,0,H-.04,0,C,{ roughness:.6 }); const k = C2;
    LEGS4.forEach(p => rod(g,.012,[p[0]*(W/2-.05),H-.04,p[1]*(D/2-.05)],[p[0]*(W/2-.02),0,p[1]*(D/2-.02)],k));
    [-1,1].forEach(s => { rod(g,.009,[-W/2+.03,.25,s*(D/2-.03)],[W/2-.03,.25,s*(D/2-.03)],k); rod(g,.009,[s*(W/2-.03),.25,-D/2+.03],[s*(W/2-.03),.25,D/2-.03],k); }); } },
  mobilealto:{ n:'Mobile alto bianco', cat:'Armadi e contenitori', w:.8, d:.45, h:1.9, c:'#f3f2ee', draw:(g,W,D,H,C) => {
    fbox(g,W-.03,.07,D-.05,0,0,-.02,shade(C,.85)); fbox(g,W,H-.07,D-.02,0,.07,-.01,C,{ roughness:.4 });
    [-1,1].forEach(s => fbox(g,W/2-.004,H-.09,.02,s*W/4,.08,D/2-.01,C,{ roughness:.35 }));
    fbox(g,.012,.16,.02,-.035,H*.5,D/2+.01,'#9a9ea2',INOX); fbox(g,.012,.16,.02,.035,H*.5,D/2+.01,'#9a9ea2',INOX); } },
  cassettone:{ n:'Cassettiera bianca', cat:'Armadi e contenitori', w:1, d:.42, h:.85, c:'#f6f5f2', draw:(g,W,D,H,C) => {
    fbox(g,W,H-.02,D,0,.02,0,C,{ roughness:.35 }); fbox(g,.006,H-.06,.008,0,.03,D/2+.002,shade(C,.78));
    for (let k=1;k<3;k++) fbox(g,W-.02,.006,.008,0,.02+k*(H-.02)/3,D/2+.002,shade(C,.78));
    for (let k=0;k<3;k++) [-1,1].forEach(s => fbox(g,.14,.012,.01,s*W/4,.02+(k+.82)*(H-.02)/3,D/2+.006,'#3a3a3c'));
    fcyl(g,.05,.22,-W*.3,H,-.05,'#e9e3d6'); } },
  scaffale: { n:'Scaffale metallico', cat:'Armadi e contenitori', w:.9, d:.4, h:1.9, c:'#2a2c30', opts:{ sca:{ n:'Scatole', v:[['mix','Colorate'],['tinta','Tinte naturali']] } }, draw:(g,W,D,H,C,C2,o) => {
    LEGS4.forEach(p => fbox(g,.03,H,.03,p[0]*(W/2-.015),0,p[1]*(D/2-.015),C,{ metalness:.4, roughness:.5 }));
    const cols = o.sca === 'tinta' ? ['#d8cebd','#b7bcab','#e9e2d3','#8f8670','#cbbfab','#9a9f8b'] : ['#c85a3c','#e9e2d3','#3d6fb4','#d9b24c','#7c8a5a','#b8bcc0'];
    for (let k=0;k<5;k++){
      const y = .1 + k*(H-.12)/4; fbox(g,W,.02,D,0,y,0,C,{ metalness:.4, roughness:.5 });
      if (k < 4) for (let j=0;j<3;j++){ const bw = .18 + ((k*3+j)%3)*.04, bh = .14 + ((k+j)%3)*.06;
        fbox(g,bw,bh,D*.7,-W/2+.15+j*(W-.3)/2,y+.02,0,cols[(k*2+j)%cols.length]); }
    } } },
  lavabososp:{ n:'Lavabo su mobile sospeso', cat:'Bagno', w:.8, d:.48, h:.85, c:'#3a2a22', n1:'mobile', c2:'#f7f7f5', n2:'lavabo', draw:(g,W,D,H,C,C2) => {
    fbox(g,W,.04,D,0,.66,0,C); fbox(g,W,.03,D,0,.2,0,C);
    fbox(g,.03,.46,D,-W/2+.015,.2,0,C); fbox(g,.03,.46,D,W/2-.015,.2,0,C); fbox(g,W,.46,.02,0,.2,-D/2+.01,C);
    fbox(g,W-.06,.14,.02,0,.5,D/2-.01,shade(C,1.25)); fbox(g,.16,.012,.016,0,.56,D/2+.003,'#c9ccd0',INOX);
    fbox(g,W*.5,.12,D*.5,-.06,.23,0,'#d9d6cf');
    const s = new THREE.Mesh(new THREE.CylinderGeometry(1,.82,1,32), fm(C2,{ roughness:.2 }));
    s.scale.set(W*.4, .15, D*.44); s.position.set(0,.7+.075,.02); s.castShadow = true; g.add(s);
    const b = new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,32), fm('#dfe5e8',{ roughness:.15 }));
    b.scale.set(W*.33, .01, D*.34); b.position.set(0,.85,.03); g.add(b);
    rod(g,.012,[0,.85,-D/2+.06],[0,.98,-D/2+.06],'#d0d3d6',INOX); rod(g,.01,[0,.97,-D/2+.06],[0,.97,-D/2+.15],'#d0d3d6',INOX); } },
  specchio: { n:'Specchio', cat:'Bagno', w:.8, d:.03, h:.75, z:1.05, c:'#c4c8cc',
    opts:{ forma:{ n:'Forma', v:[['rett','Rettangolare'],['tondo','Tondo'],['pillola','A pillola']] }, luce:{ n:'Luce dietro', v:[['0','No'],['1','Alone caldo']] } }, draw:(g,W,D,H,C,C2,o) => {
    const tondo = o.forma === 'tondo', r = o.forma === 'pillola' ? Math.min(W,H)/2 : 0, luce = o.luce === '1', vetro = { metalness:.95, roughness:.04 };
    /* il contorno, allargato (o stretto) di e: angoli tondi di raggio r, oppure un ovale */
    const giro = e => { const p = [], w = W/2+e, h = H/2+e, q = Math.max(.0001,r+e);
      if (tondo) for (let i=0;i<64;i++){ const a = i*Math.PI/32; p.push([Math.cos(a)*w,Math.sin(a)*h]); }
      else [[1,1],[-1,1],[-1,-1],[1,-1]].forEach(([sx, sy], k) => { for (let i=0;i<=12;i++){ const a = (k+i/12)*Math.PI/2; p.push([sx*(w-q)+Math.cos(a)*q,sy*(h-q)+Math.sin(a)*q]); } });
      return p; };
    const lastra = (e, t, z, c, m) => { const k = new THREE.Mesh(new THREE.ExtrudeGeometry(new THREE.Shape(giro(e).map(p => new THREE.Vector2(p[0],p[1]))),{ depth:t, bevelEnabled:false }), c.isMaterial ? c : fm(c,m));
      k.position.set(0,H/2,z); k.castShadow = k.receiveShadow = !c.isMaterial; g.add(k); };
    if (!tondo && !r && !luce){ fbox(g,W,H,D*.6,0,0,-D*.2,C,INOX); fbox(g,W-.03,H-.03,.004,0,.015,D*.12,'#dfe7ea',vetro); }
    else { const z0 = luce ? -D*.2 : -D/2; lastra(0,D*.3-z0,z0,C,INOX); lastra(tondo || r ? -.008 : -.015,.003,D*.3+.001,'#c9cdc6',{ metalness:.55, roughness:.12, envMapIntensity:.45 }); }
    if (luce){
      /* striscia LED nascosta dietro il bordo, e attorno l'alone che sfuma: una corona che somma solo luce, spenta non si vede.
         Sta poco dietro il vetro e non sul muro: così si vede anche se lo specchio è un po' affondato nella parete */
      lastra(-.012,D*.26,-D*.47,gm('#fff0d8','#ffcf8f',1.6,true));
      const m = gm('#000000','#ffb870',.75,true);
      if (!m.alphaMap){ const n = 64, d = new Uint8Array(n*4); for (let i=0;i<n;i++){ const v = Math.round(255*Math.pow(1-i/(n-1),2)); d.set([v,v,v,255],i*4); }
        const t = new THREE.DataTexture(d,1,n); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
        Object.assign(m,{ alphaMap:t, transparent:true, depthWrite:false, blending:THREE.AdditiveBlending, roughness:1 }); }
      const pos = [], uv = [], idx = [], a = giro(-.012), b = giro(.13), n = a.length;
      for (let i=0;i<n;i++){ pos.push(a[i][0],a[i][1],0, b[i][0],b[i][1],0); uv.push(.5,0,.5,1); const j = (i+1)%n; idx.push(2*i,2*i+1,2*j+1, 2*i,2*j+1,2*j); }
      const k = new THREE.BufferGeometry(); k.setAttribute('position',new THREE.Float32BufferAttribute(pos,3)); k.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2)); k.setIndex(idx); k.computeVertexNormals();
      const al = new THREE.Mesh(k,m); al.position.set(0,H/2,D*.2); g.add(al);
    } } },
  postazionepc:{ n:'Postazione PC', cat:'Tavoli e scrivanie', w:1.6, d:.75, h:.75, c:'#1d1e21', n1:'piano', c2:'#2a2b2e', n2:'struttura',
    opts:{ mon:{ n:'Schermi', v:[['misto','Uno piccolo e uno grande'],['2','Due monitor uguali'],['1','Un monitor'],['curvo','Monitor curvo'],['laptop','Portatile e monitor']] },
      pc:{ n:'Computer', v:[['torre','PC fisso'],['0','Senza PC fisso']] },
      rialzo:{ n:'Rialzo con LED', v:[['1','Sì'],['0','No']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* scrivania con le gambe a T, la canalina e la pulsantiera; tappetino chiaro, tastiera RGB e mouse;
       rialzo con la striscia LED sotto, casse tonde e controller; schermi con la webcam; PC con vetri e ventole; cuffie */
    const al = { metalness:.45, roughness:.35 }, torre = o.pc === 'torre', cx = torre ? -.14 : 0, y = H, rz = -.09;
    sbox(g,W,.03,D,0,H-.03,0,C,{ roughness:.5 });
    [-1,1].forEach(s => { fbox(g,.07,H-.07,.07,s*(W/2-.25),.04,-.05,C2,al); fbox(g,.07,.04,D-.1,s*(W/2-.25),0,0,C2,al); });
    fbox(g,W-.5,.05,.05,0,H-.1,-.05,C2,al); fbox(g,W*.5,.07,.12,0,H-.11,-D/2+.1,'#232427');
    fbox(g,.16,.02,.05,W/2-.3,H-.05,D/2-.04,'#101012'); gbox(g,.05,.002,.02,W/2-.3,H-.052,D/2-.012,gm('#e8f4ff','#9fd0ff',.8,false));
    fbox(g,.9,.003,.38,cx,y,.15,'#e6e4e0',{ roughness:.95 });
    keysAt(g, cx - .06, y + .003, .19, true);
    /* gli schermi restano dentro il piano anche contro il muro: piede e dorso arrivano a 8-9 cm dietro il punto di appoggio */
    let my = y, mz = -D/2 + .12;
    if (o.rialzo === '1'){
      /* rialzo: piano sottile su due fianchi, luce viola che si riflette sulla scrivania */
      const rw = .92; fbox(g,rw,.02,.24,cx,y+.09,rz,'#1b1c1f',{ roughness:.5 });
      [-1,1].forEach(s => fbox(g,.02,.09,.22,cx+s*(rw/2-.02),y,rz,'#1b1c1f'));
      gbox(g,rw-.06,.004,.01,cx,y+.083,rz+.1,gm('#f3d6ff','#c04dff',1.6,false));
      gbox(g,rw-.06,.002,.16,cx,y+.0045,rz,gm('#3a2040','#9a3dd0',.5,false));
      [-1,1].forEach(s => { const sp = new THREE.Mesh(new THREE.SphereGeometry(.06,14,10), fm('#141416',{ roughness:.5 })); sp.position.set(cx+s*.34,y+.17,rz); sp.castShadow = true; g.add(sp);
        fcyl(g,.03,.02,cx+s*.34,y+.11,rz,'#141416'); });
      const ctl = new THREE.Mesh(new THREE.SphereGeometry(1,10,6), fm('#f2f2f4',{ roughness:.4 })); ctl.scale.set(.075,.025,.045); ctl.position.set(cx,y+.13,rz); g.add(ctl);
    }
    if (o.mon === 'misto'){ monitorAt(g, cx - .3, my, mz, .54, .32, .12, false); monitorAt(g, cx + .22, my, mz, .7, .4, -.05, true); }
    else if (o.mon === '2') [-1,1].forEach(s => monitorAt(g, cx + s*.315, my, mz, .62, .37, -s*.16, false));
    else if (o.mon === 'curvo') monitorAt(g, cx, my, mz, .82, .36, 0, true);
    else if (o.mon === 'laptop'){ monitorAt(g, cx + .17, my, mz, .62, .37, 0, false); laptopAt(g, cx - .38, y, -.02, .35); }
    else monitorAt(g, cx, my, mz, .62, .37, 0, false);
    /* webcam sopra lo schermo centrale */
    const wx = cx + (o.mon === 'misto' ? .22 : (o.mon === 'laptop' ? .17 : (o.mon === '2' ? -.315 : 0))), wt = o.mon === 'misto' ? .52 : (o.mon === 'curvo' ? .48 : .49);
    fbox(g,.09,.03,.035,wx,y+wt,mz-.03,'#111113');
    if (o.rialzo !== '1') [-W/2 + .1, W/2 - (torre ? .4 : .14)].forEach(x => { const sp = new THREE.Mesh(new THREE.SphereGeometry(.06,14,10), fm('#141416',{ roughness:.5 })); sp.position.set(x,y+.07,-.2); sp.castShadow = true; g.add(sp); });
    if (torre){
      /* case bianco con il vetro davanti e di lato: si vedono le tre ventole, la scheda video e la luce dentro */
      const px = W/2 - .17, cw = .23, ch = .48, cd = .46, wh = '#f4f4f6';
      fbox(g,cw,.03,cd,px,y,-.1,wh); fbox(g,cw,.03,cd,px,y+ch-.03,-.1,wh); fbox(g,.02,ch-.06,cd,px+cw/2-.01,y+.03,-.1,wh); fbox(g,cw,ch-.06,.02,px,y+.03,-.1-cd/2+.01,wh);
      [-1,1].forEach(s => fbox(g,.02,ch-.06,.02,px-cw/2+.01,y+.03,-.1+s*(cd/2-.01),wh));
      gbox(g,.004,ch-.1,cd-.06,px+cw/2-.03,y+.05,-.1,gm('#24103a','#8a2be0',.9,false));
      fbox(g,.12,.04,.28,px+.02,y+.17,-.12,'#1a1b1e'); gbox(g,.004,.006,.24,px-.04,y+.2,-.12,gm('#ffe0ff','#ff4de0',1.4,false));
      [.1,.24,.38].forEach(h => { const r = new THREE.Mesh(new THREE.TorusGeometry(.052,.008,6,22), gm('#e0ffff','#38e1ff',1.6,false)); r.position.set(px,y+h,-.1+cd/2-.04); g.add(r);
        const r2 = new THREE.Mesh(new THREE.TorusGeometry(.03,.006,6,16), gm('#ffe0ff','#ff4de0',1.4,false)); r2.position.set(px,y+h,-.1+cd/2-.04); g.add(r2); });
      fbox(g,cw-.02,ch-.06,.004,px,y+.03,-.1+cd/2-.002,'#cfd8e8',GLS);
      fbox(g,.004,ch-.06,cd-.04,px-cw/2+.002,y+.03,-.1,'#cfd8e8',GLS);
      const hp = new THREE.Mesh(new THREE.TorusGeometry(.08,.014,6,16,Math.PI), fm('#151517')); hp.position.set(W/2+.012,y+.28,-.1); hp.rotation.y = Math.PI/2; g.add(hp);
      [-1,1].forEach(s => { const cup = new THREE.Mesh(new THREE.CylinderGeometry(.045,.045,.03,14), fm('#151517')); cup.rotation.z = Math.PI/2; cup.position.set(W/2+.02,y+.2,-.1+s*.08); g.add(cup); });
    } } },
  monitor:  { n:'Monitor', cat:'Tavoli e scrivanie', w:.62, d:.2, h:.5, z:.75, c:'#17181b', opts:{ tipo:{ n:'Tipo', v:[['27','27 pollici'],['24','24 pollici'],['curvo','Ultrawide curvo']] } }, draw:(g,W,D,H,C,C2,o) => {
    if (o.tipo === 'curvo') monitorAt(g,0,0,.03,Math.max(W,.8),.36,0,true); else monitorAt(g,0,0,.03,o.tipo === '24' ? .54 : W,o.tipo === '24' ? .32 : .37,0,false); } },
  portatile:{ n:'Portatile', cat:'Tavoli e scrivanie', w:.32, d:.24, h:.22, z:.75, c:'#a9adb2', draw:(g,W,D,H,C) => { laptopAt(g,0,0,0,0); } },
  tastiera: { n:'Tastiera e mouse', cat:'Tavoli e scrivanie', w:.8, d:.3, h:.03, z:.75, c:'#2b2d31', draw:(g,W,D,H,C) => {
    fbox(g,W,.003,D,0,0,0,C,{ roughness:.95 }); keysAt(g,-.08,.003,0); } },
  lampadascrivania:{ n:'Lampada da scrivania', cat:'Illuminazione', w:.2, d:.35, h:.5, z:.75, c:'#232427', draw:(g,W,D,H,C) => {
    /* braccio snodato con la testa orientata verso il piano */
    fcyl(g,.075,.02,0,0,-.1,C); rod(g,.008,[0,.02,-.1],[0,.3,-.05],C); rod(g,.008,[0,.3,-.05],[0,H-.04,.08],C);
    const hd = new THREE.Mesh(new THREE.CylinderGeometry(.03,.07,.09,16,1,true), fm(C,{ side:THREE.DoubleSide })); hd.position.set(0,H-.07,.12); hd.rotation.x = .5; hd.castShadow = true; g.add(hd);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.025,10,6), gm('#fff6e0','#ffd28a',1.6,true)); b.position.set(0,H-.09,.13); g.add(b); } },
  stampante:{ n:'Stampante', cat:'Tavoli e scrivanie', w:.42, d:.36, h:.22, c:'#e9e9ec', draw:(g,W,D,H,C) => {
    sbox(g,W,H-.03,D,0,0,0,C,{ roughness:.5 }); fbox(g,W-.04,.02,D*.5,0,H-.03,-D*.18,shade(C,.85));
    fbox(g,W*.6,.01,.12,0,.06,D/2+.05,shade(C,.92)); fbox(g,W*.62,.03,.01,0,.06,D/2-.001,'#2a2b2d');
    gbox(g,.06,.004,.035,W/2-.07,H-.027,D/2-.05,gm('#d6ffd9','#4be06a',1,false)); } },
  cassettieraufficio:{ n:'Cassettiera con ruote', cat:'Tavoli e scrivanie', w:.42, d:.52, h:.6, c:'#e9e9ec', draw:(g,W,D,H,C) => {
    LEGS4.forEach(p => fcyl(g,.025,.05,p[0]*(W/2-.05),0,p[1]*(D/2-.05),'#1b1b1d'));
    fbox(g,W,H-.06,D,0,.05,0,C,{ roughness:.45 }); sbox(g,W+.01,.015,D+.01,0,H-.015,0,C,{ roughness:.4 }); drawers(g,W,H-.08,D,.055,3,C); } },
  sediaufficio:{ n:'Sedia da ufficio', cat:'Divani e sedute', w:.62, d:.62, h:1.2, c:'#2b2c2f', n1:'seduta', c2:'#b9bdc1', n2:'base',
    opts:{ testa:{ n:'Poggiatesta', v:[['1','Sì'],['0','No']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* base a stella con le ruote, pistone, seduta imbottita, schienale in rete incurvato con il supporto lombare, braccioli */
    const al = { metalness:.7, roughness:.3 }, k = '#1b1b1d';
    for (let i=0;i<5;i++){ const a = i*Math.PI*2/5, ex = Math.cos(a)*W*.44, ez = Math.sin(a)*D*.44;
      rod(g,.02,[0,.1,0],[ex,.065,ez],C2,al); fbox(g,.03,.03,.03,ex,.05,ez,k);
      const w = new THREE.Mesh(new THREE.CylinderGeometry(.026,.026,.022,12), fm(k)); w.rotation.z = Math.PI/2; w.rotation.y = a; w.position.set(ex,.026,ez); g.add(w); }
    fcyl(g,.04,.06,0,.08,0,C2,al); fcyl(g,.024,.26,0,.14,0,'#2a2b2e',{ metalness:.6, roughness:.3 });
    fbox(g,.24,.04,.24,0,.4,.02,k);
    sbox(g,.5,.08,.48,0,.44,.03,C,{ roughness:.9 });
    fbox(g,.06,.05,.25,0,.42,-.2,k);
    const top = o.testa === '1' ? 1.06 : H - .02;
    const bk = new THREE.Group(); bk.position.set(0,.55,-.24); bk.rotation.x = -.12; g.add(bk);
    rod(bk,.02,[0,-.12,.06],[0,.05,0],k);
    const bh = top - .6, n = 4;
    for (let i=0;i<n;i++){ const t = (i + .5)/n - .5, seg = fbox(bk,.47/n+.025,bh,.022,t*.47,.05,Math.abs(t)*.09,C,{ roughness:.95, transparent:true, opacity:.9 }); seg.rotation.y = t*.7; }
    fbox(bk,.5,.03,.04,0,.04,0,k); fbox(bk,.5,.03,.04,0,bh+.04,0,k);
    sbox(bk,.36,.08,.04,0,.18,.025,shade(C,1.15),{ roughness:.9 });
    if (o.testa === '1'){ rod(bk,.012,[0,bh+.06,-.01],[0,bh+.17,-.01],k); sbox(bk,.3,.1,.05,0,bh+.14,.02,C,{ roughness:.9 }); }
    [-1,1].forEach(s => { fbox(g,.03,.2,.03,s*.26,.46,-.02,k); sbox(g,.07,.025,.25,s*.26,.66,.01,'#262729',{ roughness:.8 }); }); } },
  listelli: { n:'Pannello a listelli', cat:'Decorazioni e tessili', w:1.3, d:.04, h:1.4, z:.75, c:'#b8875a', draw:(g,W,D,H,C) => {
    fbox(g,W,H,.012,0,0,-D/2+.006,'#18181a');
    const n = Math.max(2, Math.round(W/.055));
    for (let k=0;k<n;k++) fbox(g,.028,H,D-.012,-W/2+(k+.5)*W/n,0,.006,shade(C, k%3 ? 1 : .9)); } },
  mensoleled:{ n:'Mensole con LED', cat:'Decorazioni e tessili', w:1.6, d:.22, h:.38, z:2.2, c:'#f4f4f2', opts:{ led:{ n:'Luce', v:[['viola','Viola'],['caldo','Bianco caldo']] } }, draw:(g,W,D,H,C,C2,o) => {
    const caldo = o.led === 'caldo', led = caldo ? gm('#fff0d8','#ffcf8f',1.4,false) : gm('#efe6ff','#a45cff',1.4,false), cols = caldo ? ['#5f675a','#d8cebd','#3a3a3c','#8a907b','#a9886a'] : ['#2c3e8f','#d8443a','#f1c232','#3a3a3c','#1f8f6a'];
    [0, H-.035].forEach((y, i) => {
      fbox(g,W,.035,D,0,y,0,C); gbox(g,W-.04,.02,.01,0,y-.015,D/2-.003,led);      /* a filo del bordo (2 mm fuori) e dentro la mensola di 5 mm: niente fessure più sottili di un pixel, che in passeggiata tremolano */
      for (let k=0;k<6;k++) fbox(g,.1,.16,.08,-W/2+.15+k*(W-.3)/5,y+.035,-.02,cols[(k+i*2)%cols.length]); }); } },
  gradinigatto:{ n:'Mensole per gatti', cat:'Animali', w:1.1, d:.25, h:1.5, z:.3, c:'#6b4a33', draw:(g,W,D,H,C) => {
    const steps = [[-.4,0],[.05,.3],[-.25,.62],[.3,.9],[-.05,1.2],[.4,1.48]];
    steps.forEach(p => { fbox(g,.32,.04,D,p[0]*W,p[1]*H/1.5,0,C); fbox(g,.3,.008,D-.02,p[0]*W,p[1]*H/1.5+.04,0,'#8d8f92',{ roughness:1 }); });
    /* il gatto bianco e nero, accucciato sul quarto gradino e girato verso la stanza */
    cat(g, .3*W, .9*H/1.5 + .045, 0, 0); } },
  veletta:  { n:'Veletta con LED', cat:'Illuminazione', w:3, d:3.6, h:.18, z:2.82, c:'#f2f1ee', draw:(g,W,D,H,C) => {
    const b = .26, m = gm('#fff3dc','#ffc878',1.5,false);
    fbox(g,W,H,b,0,0,-D/2+b/2,C); fbox(g,W,H,b,0,0,D/2-b/2,C); fbox(g,b,H,D-2*b,-W/2+b/2,0,0,C); fbox(g,b,H,D-2*b,W/2-b/2,0,0,C);
    gbox(g,W-2*b,.015,.015,0,H-.03,-D/2+b+.01,m); gbox(g,W-2*b,.015,.015,0,H-.03,D/2-b-.01,m);
    gbox(g,.015,.015,D-2*b,-W/2+b+.01,H-.03,0,m); gbox(g,.015,.015,D-2*b,W/2-b-.01,H-.03,0,m);
    g.traverse(o => { o.castShadow = false; }); } },
  tende:    { n:'Tende', cat:'Decorazioni e tessili', w:1.6, d:.12, h:2.75, c:'#6c7077', draw:(g,W,D,H,C) => {
    fbox(g,W+.12,.022,.022,0,H-.04,-.02,'#2a2a2c');
    fbox(g,W-.08,H-.1,.008,0,.03,.03,'#ffffff',{ transparent:true, opacity:.5, roughness:.95, depthWrite:false });
    /* i due teli raccolti ai lati: un'unica superficie ondulata. Prima erano cilindri infilati uno nell'altro, e lungo
       ogni incastro correva una riga scura che lampeggiava */
    const n = 4, dw = W*.17 + .03;
    [-1,1].forEach(s => { const t = telo(dw, H-.08, n, .022, fm(C,{ roughness:.95, side:THREE.DoubleSide }));
      t.position.set(s*(W/2 - dw/2 + .01), .02+(H-.08)/2, -.012); g.add(t); }); } },
  monstera: { n:'Pianta grande', cat:'Piante', w:.8, d:.8, h:1.25, c:'#2f6b34', draw:(g,W,D,H,C) => {
    /* monstera: lunghi piccioli che si aprono a ventaglio, ognuno con una grande foglia a cuore */
    pot(g,W*.22,W*.17,H*.26,'#2c2c2e');
    for (let i=0;i<12;i++){
      const a = i*2.4, f = ((i*37)%10)/10, rr = W*(.14 + .26*f), y = H*(.5 + .42*((i*53)%10)/10);
      const tip = [Math.cos(a)*rr, y, Math.sin(a)*rr];
      rod(g,.007,[0,H*.24,0],tip,'#3d6b2f');
      blade(g,tip,a,.15 + .35*(1-f),W*(.36 + .12*((i*71)%10)/10),W*(.32 + .1*f),'cuore',.32,i%3 ? C : shade(C,1.3)); } } },
  /* ---------- versione rinnovata (immagini AI) ---------- */
  quadri:   { n:'Quadri', cat:'Decorazioni e tessili', w:1.6, d:.03, h:.8, z:1.15, c:'#e8dcc6', opts:{ tema:{ n:'Soggetto', v:[['geo','Composizione di cinque'],['botanica','Tre stampe botaniche'],['tela','Una tela: colline e sole'],['archi','Una tela: due archi']] } }, draw:(g,W,D,H,C,C2,o) => {
    if (o.tema && o.tema !== 'geo'){ stampe(g,W,D,H,o.tema); return; }
    const fr = [[-.36,.18,.2,.46],[.02,.33,.34,.3],[.42,.12,.4,.56],[-.02,-.02,.14,.2],[.17,-.02,.16,.2]];
    fr.forEach((f, i) => { const fw = f[2]*W/1.6*2, fh = f[3]*H/.8, x = f[0]*W/1.6*1.1, y = f[1]*H/.8 + (H - fh)/2 - .1;
      fbox(g,fw,fh,D,x,y,0,'#f3eee4',{ roughness:.8 });
      fbox(g,fw*.55,fh*.45,.004,x+fw*.08*(i%2 ? 1 : -1),y+fh*.25,D/2+.002,i%2 ? '#b89870' : '#8a6e52',{ roughness:.9 }); }); } },
  faretti:  { n:'Binario con faretti', cat:'Illuminazione', w:1.6, d:.06, h:.2, z:2.78, c:'#f2f2f0', draw:(g,W,D,H,C) => {
    fbox(g,W,.035,D,0,H-.035,0,C);
    const lit = gm('#fff6e0','#ffd9a0',2,true);
    [-.33,0,.33].forEach(k => { rod(g,.012,[k*W,H-.035,0],[k*W,H-.07,0],C); const c = fcyl(g,.035,.11,k*W,H-.18,.02,C); c.rotation.x = -.35;
      const b = new THREE.Mesh(new THREE.CircleGeometry(.03,14), lit); b.rotation.x = Math.PI/2+.35; b.position.set(k*W,H-.185,.04); g.add(b); }); } },
  scaffalescala:{ n:'Libreria a scala', cat:'Armadi e contenitori', w:.45, d:.32, h:1.85, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    [-1,1].forEach(s => rod(g,.018,[s*(W/2-.02),0,D/2-.02],[s*(W/2-.02),H,-D/2+.04],C));
    const cols = ['#4fa3b8','#e0858a','#2f8fbf','#d8d2c4','#7fb0a8'];
    for (let k=0;k<6;k++){ const t = (k+.4)/6, y = t*H, dz = (D/2-.02) - t*(D-.06), dd = D*(1-t*.6);
      fbox(g,W-.04,.02,dd,0,y,dz-dd/2+.02,C); fbox(g,W*.5,.12,dd*.5,-.05,y+.02,dz-dd/2+.02,cols[k%cols.length]); } } },
  lettoimb: { n:'Letto imbottito', cat:'Letti', w:1.7, d:2.15, h:.5, c:'#e8e0d4', n1:'struttura', c2:'#3f6b5a', n2:'plaid', draw:(g,W,D,H,C,C2) => {
    sbox(g,W,.32,D-.12,0,.06,.06,C,{ roughness:.95 }); sbox(g,W-.06,.2,D-.2,0,.38,.08,'#ece8e1',{ roughness:.95 });
    sbox(g,W+.04,1.05,.18,0,0,-D/2+.09,C,{ roughness:.95 });
    [-1,1].forEach(s => sbox(g,W/2-.03,.36,.14,s*W/4,.62,-D/2+.2,shade(C,1.04),{ roughness:.95 }));
    sbox(g,W+.06,.025,.75,0,.58,.42,C2,{ roughness:.95 }); sbox(g,W+.08,.02,1.0,0,.575,.32,'#9a9a96',{ roughness:.95 });
    [[-.45,'#f2eee6'],[.45,'#f2eee6'],[-.25,C2],[.25,'#7c837f'],[0,C2]].forEach((q,i) => {
      const c = sbox(g,.45 - (i>1 ? .1 : 0),.3 - (i>1 ? .08 : 0),.12,q[0]*W/1.7,.58,-D/2+.33+(i>1 ? .08 : 0),q[1],{ roughness:.95 }); c.rotation.x = -.25; }); } },
  armadiospecchi:{ n:'Armadio con specchi', cat:'Armadi e contenitori', w:2.7, d:.62, h:2.5, c:'#e3dbd0', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D-.03,0,0,-.015,C,{ roughness:.6 });
    const n = 6, mir = { metalness:.95, roughness:.05 };
    for (let k=0;k<n;k++){ const x = -W/2+(k+.5)*W/n, m = k === 1 || k === 4;
      fbox(g,W/n-.012,H-.04,.02,x,.02,D/2-.01,m ? '#dfe6ea' : C,m ? mir : { roughness:.5 });
      if (!m) fbox(g,.015,.9,.02,x+(k%2 ? -1 : 1)*(W/n/2-.05),.7,D/2+.01,'#b9b1a5'); } } },
  plafoniera:{ n:'Plafoniera di cristallo', cat:'Illuminazione', w:.5, d:.5, h:.16, z:2.82, c:'#f4f4f6', draw:(g,W,D,H,C) => {
    fcyl(g,W/2,.03,0,H-.03,0,C,INOX);
    const m = gm('#ffffff','#fff0d0',1.2,true); m.flatShading = true;
    for (let k=0;k<3;k++){ const r = new THREE.Mesh(new THREE.CylinderGeometry(W/2*(.95-k*.22),W/2*(.95-k*.22),.05,12,1,true), m); r.position.y = H-.06-k*.04; g.add(r); } } },
  ledparete:{ n:'Cornice LED a parete', cat:'Illuminazione', w:3, d:.04, h:2.7, c:'#ffe2b0', draw:(g,W,D,H,C) => {
    const m = gm('#fff1d6',C,2,false);
    gbox(g,W,.03,D,0,H-.03,0,m); gbox(g,.03,H,D,-W/2,0,0,m); gbox(g,.03,H,D,W/2,0,0,m); } },
  paretetv: { n:'Parete attrezzata TV', cat:'TV e multimedia', w:3.4, d:.45, h:2.25, c:'#f1ece4', draw:(g,W,D,H,C) => {
    const wood = '#c49a6c', led = gm('#fff0d8','#ffcf8f',1.3,false), sw = .55;
    fbox(g,W-2*sw,.42,D,0,.12,0,C,{ roughness:.4 }); fbox(g,(W-2*sw)*.3,.1,.02,0,.3,D/2+.002,wood);
    fbox(g,W-2*sw,1.1,.06,0,.54,-D/2+.03,shade(C,.96),{ roughness:.5 });
    fbox(g,1.45,.84,.05,0,.75,-D/2+.08,'#141416',{ roughness:.25 }); fbox(g,1.41,.8,.004,0,.77,-D/2+.106,'#06080b',{ roughness:.08, metalness:.4 });
    fbox(g,.8,.07,.09,0,.56,-D/2+.15,'#1b1b1d');
    fbox(g,W-2*sw,.4,D*.8,0,1.75,-D*.1,C,{ roughness:.4 }); fbox(g,.5,.4,D*.8,.4,1.75,-D*.1+.002,wood);
    [-1,1].forEach(s => { const x = s*(W/2-sw/2);
      fbox(g,sw,.75,D,x,.12,0,C,{ roughness:.4 });
      fbox(g,sw,H-.87,.02,x,.87,-D/2+.01,wood); fbox(g,.02,H-.87,D,x-sw/2+.01,.87,0,C); fbox(g,.02,H-.87,D,x+sw/2-.01,.87,0,C); fbox(g,sw,.03,D,x,H-.03,0,C);
      for (let k=0;k<3;k++){ const y = .87+.02+k*(H-.9)/3; fbox(g,sw-.04,.025,D-.03,x,y,0,wood); gbox(g,sw-.06,.008,.01,x,y+(H-.9)/3-.05,D/2-.03,led);
        fbox(g,.12,.18-.05*k,.1,x-.08*s,y+.025,0,['#d9d2c4','#8c9a8a','#b8a58c'][k]); } }); } },
  tavolinomarmo:{ n:'Tavolino in marmo', cat:'Tavoli e scrivanie', w:1.1, d:.65, h:.4, c:'#f2f0ec', draw:(g,W,D,H,C) => {
    fbox(g,W,.03,D,0,H-.03,0,C,{ roughness:.2 }); const k = '#8d8a85';
    LEGS4.forEach(p => fbox(g,.02,H-.03,.02,p[0]*(W/2-.02),0,p[1]*(D/2-.02),k,INOX));
    [-1,1].forEach(s => { fbox(g,W-.04,.02,.02,0,.05,s*(D/2-.02),k,INOX); fbox(g,.02,.02,D-.04,s*(W/2-.02),.05,0,k,INOX); });
    fcyl(g,.12,.05,0,H,0,'#cfc6b8'); } },
  tavolomarmo:{ n:'Tavolo in marmo', cat:'Tavoli e scrivanie', w:2, d:1.0, h:.76, c:'#eeece8', n1:'piano', c2:'#5d5f62', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1,1,1,40), fm(C,{ roughness:.18 }));
    top.scale.set(W/2,.03,D/2); top.position.y = H-.015; top.castShadow = top.receiveShadow = true; g.add(top);
    fbox(g,W*.86,.03,D*.86,0,H-.06,0,C,{ roughness:.18 }).scale.set(1,1,.7);
    const k = C2; [-1,1].forEach(s => { [-1,1].forEach(t => { const l = rod(g,.035,[s*W*.12,H-.06,0],[s*W*.33,0,t*D*.3],k,{ metalness:.5, roughness:.4 }); l.castShadow = true; }); }); } },
  sediaimb: { n:'Sedia imbottita', cat:'Divani e sedute', w:.5, d:.55, h:.86, c:'#ddd3c4', n1:'seduta', c2:'#1d1d1f', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    const k = C2;
    [[-1,-1],[1,-1],[-1,1],[1,1]].forEach(p => rod(g,.012,[p[0]*(W/2-.08),.44,p[1]*(D/2-.1)],[p[0]*(W/2-.03),0,p[1]*(D/2-.03)],k));
    sbox(g,W,.09,D-.04,0,.43,.02,C,{ roughness:.95 });
    const b = sbox(g,W,.44,.07,0,.5,-D/2+.06,C,{ roughness:.95 }); b.rotation.x = -.12; } },
  sgabelloimb:{ n:'Sgabello imbottito', cat:'Divani e sedute', w:.45, d:.48, h:1.0, c:'#d9cdbd', n1:'seduta', c2:'#3b2a20', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    const k = C2;
    LEGS4.forEach(p => rod(g,.014,[p[0]*(W/2-.08),.66,p[1]*(D/2-.1)],[p[0]*(W/2-.04),0,p[1]*(D/2-.04)],k));
    rod(g,.01,[-W/2+.06,.25,D/2-.07],[W/2-.06,.25,D/2-.07],k);
    sbox(g,W,.08,D-.06,0,.64,.02,C); const b = sbox(g,W,.32,.06,0,.72,-D/2+.06,C); b.rotation.x = -.12; } },
  globo:    { n:'Lampada a sfera di vetro', cat:'Illuminazione', w:.3, d:.3, h:.32, z:1.75, c:'#6e6b6a', draw:(g,W,D,H,C) => {
    const s = new THREE.Mesh(new THREE.SphereGeometry(W/2,24,16), fm(C,{ transparent:true, opacity:.55, roughness:.08, metalness:.3, depthWrite:false }));
    s.position.y = W/2; g.add(s);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.035,12,8), gm('#fff6e0','#ffcf8a',2,true)); b.position.y = W/2; g.add(b);
    fcyl(g,.03,.05,0,W-.02,0,'#2a2a2c'); fbox(g,.006,Math.max(.05, ceilH() - 1.75 - W),.006,0,W+.03,0,'#2a2a2c'); } },
  lampadageo:{ n:'Lampadario geometrico', cat:'Illuminazione', w:.55, d:.55, h:.6, z:1.9, c:'#c9a45a', draw:(g,W,D,H,C) => {
    const geo = new THREE.OctahedronGeometry(1,0), e = new THREE.EdgesGeometry(geo);
    const l = new THREE.LineSegments(e, new THREE.LineBasicMaterial({ color:C })); l.scale.set(W/2,H/2,D/2); l.position.y = H/2; g.add(l);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.05,12,8), gm('#fff6e0','#ffcf8a',2,true)); b.position.y = H/2; g.add(b);
    fbox(g,.006,Math.max(.05, ceilH() - 1.9 - H),.006,0,H,0,C); } },
  piantana:{ n:'Lampada da terra', cat:'Illuminazione', w:.3, d:.3, h:1.6, c:'#1d1d1f', draw:(g,W,D,H,C) => {
    fcyl(g,.13,.02,0,0,0,C); rod(g,.01,[0,0,0],[0,H-.15,0],C); rod(g,.01,[0,H-.15,0],[.12,H-.1,0],C);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.11,20,14), gm('#fbf8f2','#ffe2b0',1.2,true)); b.position.set(.14,H-.12,0); g.add(b); } },
  mobileled:{ n:'Mobile con nicchie e LED', cat:'Armadi e contenitori', w:.9, d:.42, h:2.1, c:'#f1ece4', draw:(g,W,D,H,C) => {
    const wood = '#c49a6c', led = gm('#fff0d8','#ffcf8f',1.3,false);
    fbox(g,W,.85,D,0,0,0,C,{ roughness:.4 }); fbox(g,.006,.8,.01,0,.03,D/2+.002,shade(C,.8));
    fbox(g,W,.55,D,0,.85,-.01,wood); fbox(g,W,.03,D,0,.85,0,C); fbox(g,W-.04,.012,.01,0,1.36,D/2-.03,led);
    fcyl(g,.05,.16,-.2,.88,0,'#efe9df'); fcyl(g,.04,.1,.15,.88,0,'#cbbfa8');
    fbox(g,W,H-1.4,D,0,1.4,0,C,{ roughness:.4 }); fbox(g,.006,H-1.44,.01,0,1.42,D/2+.002,shade(C,.8)); } },
  penisolamarmo:{ n:'Penisola in marmo', cat:'Cucina', w:1.8, d:.7, h:.92, c:'#f0eeea', n1:'piano', draw:(g,W,D,H,Tinta,C2,o) => {
    const { c:C, o:mm } = finPiano(Tinta,o.mp,{ roughness:.2 }); fbox(g,W,.05,D,0,H-.05,0,C,mm);
    fbox(g,.05,H-.05,D,-W/2+.025,0,0,C,mm); fbox(g,.05,H-.05,D,W/2-.025,0,0,C,mm); fbox(g,W-.1,H-.05,.04,0,0,-D/2+.02,C,mm);
    fbox(g,W-.1,H-.05,D-.35,0,0,-.1,'#bdb3a7'); } },
  pensilevetro:{ n:'Pensili con vetrina', cat:'Cucina', w:1.6, d:.35, h:.9, z:1.45, c:'#1b1b1d', n1:'telaio', draw:(g,W,D,H,Tinta,C2,o) => {
    const { c:C, o:co } = o.ma ? finAnte(Tinta,o.ma) : { c:Tinta };
    fbox(g,W,H,D-.03,0,0,-.015,'#2b2a29');
    const n = Math.max(1, Math.round(W/.4)), led = gm('#fff0d8','#ffcf8f',1.6,false);
    for (let k=0;k<n;k++){ const x = -W/2+(k+.5)*W/n;
      fbox(g,W/n-.05,H-.05,.006,x,.025,D/2,'#cfdbe0',{ transparent:true, opacity:.3, roughness:.05, depthWrite:false });
      [[-1,0],[1,0]].forEach(q => fbox(g,.02,H,.02,x+q[0]*(W/n/2-.01),0,D/2,C,co));
      fbox(g,W/n-.03,.015,D-.06,x,H*.5,0,'#cfdbe0',{ transparent:true, opacity:.5 });
      [.18,H*.5+.03].forEach(y => { fcyl(g,.03,.12,x-.06,y,0,'#f4f4f2'); fcyl(g,.03,.12,x+.06,y,0,'#f4f4f2'); });
      gbox(g,W/n-.05,.01,.01,x,H-.03,D/2-.05,led); }
    fbox(g,W,.02,D,0,H-.02,0,C,co); fbox(g,W,.02,D,0,0,0,C,co);
    gbox(g,W-.04,.01,.01,0,-.012,D/2-.05,led); } },
  /* terrazzo */
  pergola:  { n:'Pergola bioclimatica', cat:'Esterno', w:4, d:3, h:2.6, c:'#e6e3dd', draw:(g,W,D,H,C) => {
    const p = .12;
    LEGS4.forEach(q => fbox(g,p,H,p,q[0]*(W/2-p/2),0,q[1]*(D/2-p/2),C,{ roughness:.5 }));
    [-1,1].forEach(s => { fbox(g,W,.2,p,0,H-.2,s*(D/2-p/2),C,{ roughness:.5 }); fbox(g,p,.2,D,s*(W/2-p/2),H-.2,0,C,{ roughness:.5 }); });
    const n = Math.round((W-2*p)/.2);
    for (let k=0;k<n;k++){ const l = fbox(g,.16,.02,D-2*p,-W/2+p+(k+.5)*(W-2*p)/n,H-.1,0,C,{ roughness:.5 }); l.rotation.z = .5; }
    const led = gm('#fff1d6','#ffcf8a',1.8,true);
    [-1,1].forEach(s => { gbox(g,W-2*p,.015,.015,0,H-.21,s*(D/2-p-.01),led); gbox(g,.015,.015,D-2*p,s*(W/2-p-.01),H-.21,0,led); });
    const bulbs = gm('#fff6e0','#ffd28a',2.2,true);
    for (let k=0;k<4;k++) for (let j=0;j<14;j++){ const x = -W/2+p+(j+.5)*(W-2*p)/14, z = -D/2+p+(k+.5)*(D-2*p)/4;
      const b = new THREE.Mesh(new THREE.SphereGeometry(.02,6,4), bulbs); b.position.set(x,H-.35-Math.sin((j+.5)/14*Math.PI)*.15,z); g.add(b); } } },
  tavoloesterno:{ n:'Tavolo da esterno', cat:'Esterno', w:2.2, d:.95, h:.75, c:'#a97e55', draw:(g,W,D,H,C) => {
    const n = 6; for (let k=0;k<n;k++) fbox(g,W,.035,D/n-.01,0,H-.035,-D/2+(k+.5)*D/n,shade(C,k%2 ? 1 : .94),{ roughness:.8 });
    const k = '#3a3a3c'; [-1,1].forEach(s => { fbox(g,.06,H-.035,D-.15,s*(W/2-.2),0,0,k); });
    [-.6,-.2,.2,.6].forEach((x,i) => { fcyl(g,.03,.08,x*W/2,H,(i%2 ? .15 : -.15),'#f3efe6'); fcyl(g,.13,.01,x*W/2,H,(i%2 ? -.25 : .25),'#f6f3ee'); });
    const c = new THREE.Mesh(new THREE.SphereGeometry(.025,8,6), gm('#fff3dc','#ffc878',2,true)); c.position.set(0,H+.06,0); g.add(c); fcyl(g,.04,.04,0,H,0,'#e9e2d3'); } },
  sediaesterna:{ n:'Sedia da esterno', cat:'Esterno', w:.52, d:.55, h:.82, c:'#cfc5b6', draw:(g,W,D,H,C) => {
    const k = '#7a6a58'; LEGS4.forEach(p => rod(g,.015,[p[0]*(W/2-.07),.44,p[1]*(D/2-.08)],[p[0]*(W/2-.03),0,p[1]*(D/2-.03)],k));
    fbox(g,W,.07,D-.05,0,.42,.02,C,{ roughness:.95 }); const b = fbox(g,W,.4,.06,0,.48,-D/2+.05,C,{ roughness:.95 }); b.rotation.x = -.15;
    [-1,1].forEach(s => fbox(g,.05,.18,D-.1,s*(W/2-.025),.48,0,C,{ roughness:.95 })); } },
  lettino:  { n:'Lettino prendisole', cat:'Esterno', w:.7, d:1.95, h:.4, c:'#d9d3c8', draw:(g,W,D,H,C) => {
    const k = '#a07a52'; fbox(g,W,.08,D,0,.18,0,k,{ roughness:.7 }); LEGS4.forEach(p => fbox(g,.05,.18,.05,p[0]*(W/2-.05),0,p[1]*(D/2-.08),k));
    sbox(g,W-.06,.08,D*.66,0,.26,D*.17,C,{ roughness:.95 });
    const b = sbox(g,W-.06,.08,D*.36,0,.3,-D*.32,C,{ roughness:.95 }); b.rotation.x = .6; b.position.y += .17;
    sbox(g,W*.5,.1,.2,0,.55,-D*.4,'#efebe3',{ roughness:.95 }).rotation.x = .6; } },
  barbecue: { n:'Barbecue a gas', cat:'Esterno', w:1.3, d:.6, h:.95, c:'#b9bdc1', draw:(g,W,D,H,C) => {
    fbox(g,W,.85,D,0,0,0,'#3a3b3d'); fbox(g,W-.4,.8,.02,0,.03,D/2,C,INOX); fbox(g,.006,.75,.03,0,.06,D/2+.005,'#7e8286');
    fbox(g,W,.03,D,0,.85,0,'#2a2b2d');
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(.22,.22,W-.42,20,1,false,0,Math.PI), fm(C,INOX)); lid.rotation.z = Math.PI/2; lid.position.set(0,.88,-.02); lid.castShadow = true; g.add(lid);
    fbox(g,W-.5,.02,.03,0,1.05,.22,'#d0d3d6',INOX); } },
  vasopianta:{ n:'Pianta in vaso grande', cat:'Piante', w:.6, d:.6, h:1.6, c:'#3e7a3a', draw:(g,W,D,H,C) => {
    /* strelitzia: steli dritti dal vaso e foglie a pala, alte e un po' piegate */
    const pt = new THREE.Mesh(new THREE.CylinderGeometry(W*.42,W*.32,H*.3,24), fm('#8d8172',{ roughness:.95 }));
    pt.position.y = H*.15; pt.castShadow = true; pt.receiveShadow = true; g.add(pt);
    fcyl(g,W*.39,.012,0,H*.3-.03,0,'#4a3a2c',{ roughness:1 });
    for (let i=0;i<13;i++){
      const a = i*2.4, f = ((i*37)%10)/10, rr = W*(.08 + .26*f), y = H*(.48 + .3*((i*53)%10)/10);
      const tip = [Math.cos(a)*rr, y, Math.sin(a)*rr];
      rod(g,.009,[Math.cos(a)*.02,H*.29,Math.sin(a)*.02],tip,'#5a7b35');
      blade(g,tip,a,1.05 + .35*(1-f),H*(.26 + .12*((i*71)%10)/10),W*(.2 + .06*f),'pala',.28,i%2 ? C : shade(C,1.22)); } } },
};

/* ---------- catalogo ampliato ---------- */
/* quadri: tre stampe con una fronda ciascuna, o una tela sola a campiture morbide. Cornice nera sottile, passepartout, disegno */
function stampe(g, W, D, H, tema){
  /* spesso 3 cm, contro il muro, qualunque sia la profondità scritta nella scheda */
  const T = Math.min(D,.03), F = T - D/2, fr = '#2a2826', piano = (forma, x, y, z, c) => { const m = new THREE.Mesh(new THREE.ShapeGeometry(forma, 10), fm(c, { roughness:.9 })); m.receiveShadow = true; m.position.set(x, y, z); g.add(m); };
  if (tema === 'tela' || tema === 'archi'){
    fbox(g,W,H,T-.004,0,0,F-.004-(T-.004)/2,fr); fbox(g,W-.03,H-.03,.005,0,.015,F-.0025,'#ece5d9',{ roughness:.95 });
    if (tema === 'archi'){
      /* due archi pieni che si toccano, uno più alto dell'altro */
      [['#9a9f8b',-.13,.72,.34],['#c2a878',.19,.5,.26]].forEach(q => { const [c, x, h, l] = /** @type {[string,number,number,number]} */ (q), r = W*l/2, s = new THREE.Shape(), a = Math.max(.01, H*h - r); s.moveTo(-r,0); s.lineTo(-r,a); s.absarc(0,a,r,Math.PI,0,true); s.lineTo(r,0); piano(s, W*x, .025, F+(x > 0 ? .0075 : .0035), c); });
      return;
    }
    /* colline una dietro l'altra, sempre più scure, e un sole pallido */
    const w = W - .05, h = H - .05, sole = new THREE.Shape(); sole.absarc(0, 0, Math.min(W,H)*.13, 0, Math.PI*2, false); piano(sole, W*.2, H*.69, F+.0035, '#cdb48a');
    [{ c:'#c9c9b8', q:.56, a:.07, f:.4 },{ c:'#9a9f8b', q:.4, a:.09, f:2.3 },{ c:'#5f675a', q:.22, a:.06, f:4.4 }].forEach(({ c, q, a, f }, k) => { const s = new THREE.Shape(); s.moveTo(-w/2,0);
      for (let i=0;i<=24;i++) s.lineTo(-w/2 + w*i/24, h*(q + a*Math.sin(f + i/24*4.2)) ); s.lineTo(w/2,0); piano(s, 0, .025, F+.007+k*.0035, c); });
    return;
  }
  const n = 3, fw = (W - .06*(n-1))/n, verdi = ['#6f7a5c','#8a907b','#5f675a'];
  for (let k=0;k<n;k++){ const x = -W/2 + fw/2 + k*(fw+.06), z = F;
    fbox(g,fw,H,T-.004,x,0,F-.004-(T-.004)/2,fr); fbox(g,fw-.024,H-.024,.005,x,.012,z-.0025,'#f3eee4',{ roughness:.95 });
    /* un ramo appena curvo con le foglie ai due lati */
    const L = H*.66, y0 = H*.17, curva = (k-1)*.12 || .05, gambo = new THREE.Shape(); gambo.moveTo(-.004,0); gambo.quadraticCurveTo(-.004, L*.5, curva*L, L); gambo.quadraticCurveTo(.004, L*.5, .004, 0); piano(gambo, x, y0, z+.0035, verdi[k]);
    const m = k === 1 ? 5 : 7; for (let i=1;i<=m;i++) [-1,1].forEach(s => { const t = i/(m+.4), len = fw*(k === 1 ? .3 : .26)*(1.05-.5*t), lar = len*(k === 1 ? .32 : .2), a = Math.PI/2 - s*(1.05-.35*t), f = new THREE.Shape(), c = Math.cos(a), q = Math.sin(a), P = (u, v) => new THREE.Vector2(u*c - v*q, u*q + v*c), A = P(len*.5,lar), B = P(len,0), E = P(len*.5,-lar);
      f.moveTo(0,0); f.quadraticCurveTo(A.x, A.y, B.x, B.y); f.quadraticCurveTo(E.x, E.y, 0, 0); piano(f, x + curva*L*t*t, y0 + L*t, z+.0035, verdi[k]); });
  }
}
/* disco verticale che guarda il fronte (+z): oblò, griglie, manopole */
function fdisc(g, r, t, x, y, z, c, o){
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, t, 24), fm(c, o));
  m.rotation.x = Math.PI/2; m.position.set(x, y, z); g.add(m); return m;
}
/* foglia: un'ellisse schiacciata */
/* pezzo minuto, ripetuto tante volte: la forma la dà chi chiama, con pochi triangoli */
function minuto(g, geo, x, y, z, c){ const m = new THREE.Mesh(geo, fm(c)); m.position.set(x, y, z); m.castShadow = true; g.add(m); return m; }
const FOGLIOLINA = new THREE.SphereGeometry(1, 6, 4);
function leaf(g, x, y, z, sx, sy, sz, rx, ry, c){
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 6), fm(c, { roughness:.55, side:THREE.DoubleSide }));
  m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); m.castShadow = true; g.add(m); return m;
}
/* Letto: struttura su piedini, materasso, piumone che ricade sui lati, cuscini morbidi e testiera imbottita */
function bed(g, W, D, H, C, frame, pillows){
  LEGS4.forEach(p => fbox(g,.05,.1,.05,p[0]*(W/2-.08),0,p[1]*(D/2-.08),shade(frame,.8)));
  sbox(g,W,.16,D,0,.1,0,frame,{ roughness:.6 });
  sbox(g,W-.06,H-.28,D-.1,0,.26,.02,'#f2efe9');
  sbox(g,W-.02,.05,D*.68,0,H-.06,D*.15,C);
  [-1,1].forEach(s => sbox(g,.03,.2,D*.68,s*(W/2-.005),H-.22,D*.15,C));
  sbox(g,W-.02,.2,.03,0,H-.21,D/2-.005,C);
  sbox(g,W-.02,.06,.28,0,H-.06,-D*.2+.02,shade(C,1.15));
  const pw = pillows > 1 ? (W-.2)/2 : Math.min(.6, W-.2);
  for (let i=0;i<pillows;i++){ const x = pillows > 1 ? (i ? 1 : -1)*(pw/2+.04) : 0, pl = sbox(g,pw,.13,.38,x,H-.04,-D/2+.32,'#f5f1ea'); pl.rotation.x = -.18; }
  sbox(g,W+.04,.95,.1,0,.1,-D/2+.05,frame,{ roughness:.9 });
  sbox(g,W-.06,.48,.06,0,.5,-D/2+.13,shade(frame,1.25));
}
/* Cassetti: fronti con la fuga fra l'uno e l'altro e una maniglia per ciascuno */
function drawers(g, W, h, D, y0, n, C){
  const dh = h / n;
  for (let k=0;k<n;k++){ const y = y0 + k*dh;
    fbox(g,W-.01,dh-.006,.015,0,y+.003,D/2,C,{ roughness:.5 });
    fbox(g,Math.min(.16,W*.35),.012,.02,0,y+dh*.62,D/2+.012,'#c9ccd0',INOX); }
}
/* ---- Cucina: basi componibili con lavelli, piani cottura, cassettoni ed elettrodomestici integrati ---- */
/* Piano in un pezzo solo con i fori (estruso): le scatole accostate lascerebbero fessure. holes = [[x,z,w,d],…] */
function counter(g, W, D, t, x0, y, z0, holes, c, o){
  const sh = new THREE.Shape(), r = .01;
  sh.moveTo(-W/2, -D/2); sh.lineTo(W/2, -D/2); sh.lineTo(W/2, D/2 - r); sh.quadraticCurveTo(W/2, D/2, W/2 - r, D/2);
  sh.lineTo(-W/2 + r, D/2); sh.quadraticCurveTo(-W/2, D/2, -W/2, D/2 - r); sh.lineTo(-W/2, -D/2);
  (holes || []).forEach(h => { const p = new THREE.Path(), [x, z, w, d] = h;
    p.moveTo(x-w/2, z-d/2); p.lineTo(x-w/2, z+d/2); p.lineTo(x+w/2, z+d/2); p.lineTo(x+w/2, z-d/2); p.lineTo(x-w/2, z-d/2); sh.holes.push(p); });
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth:t, bevelEnabled:false, curveSegments:2 }), fm(c, o || { roughness:.35 }));
  /* le coordinate dell'estruso sono già in metri: per il legno le scambio, così la venatura corre lungo il piano */
  if (c.isMaterial && o && o.lungo){ const uv = m.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); }
  m.rotation.x = Math.PI/2; m.position.set(x0, y, z0); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
/* Vasca del lavello: una scatola vista dall'interno (BackSide) sotto il foro, un po' più larga così il bordo non si vede */
function basin(g, x, y, z, w, d, dep, l){
  const m = new THREE.Mesh(new THREE.BoxGeometry(w + .03, dep, d + .03), fm(l.v, Object.assign({}, l.vo, { side:THREE.BackSide })));
  m.position.set(x, y - dep/2, z); m.receiveShadow = true; g.add(m);
  fcyl(g,.035,.004,x,y-dep+.002,z+d*.2,'#6d7176',INOX);
}
/* Lavello incassato: 1 = vasca singola, 2 = doppia vasca, g = vasca con gocciolatoio. Restituisce i fori del piano */
function sinkHoles(t, x, z){
  if (t === '2') return [[x-.21,z,.38,.4],[x+.2,z,.3,.4]];
  if (t === 'g') return [[x-.2,z,.4,.4]];
  return [[x,z,.5,.4]];
}
function sink(g, t, x, y, z, o){
  const hs = sinkHoles(t, x, z), l = finLavello(o), r = finRubinetto(o);
  /* bordo attorno alle vasche (e il gocciolatoio rigato) */
  const bw = t === 'g' ? .92 : (t === '2' ? .84 : .56), bx = t === 'g' ? x + .02 : x - (t === '2' ? .005 : 0);
  counter(g, bw, .46, .004, bx, y + .004, z, hs.map(h => [h[0]-bx, h[1]-z, h[2], h[3]]), l.c, l.o);
  hs.forEach(h => basin(g, h[0], y, h[1], h[2], h[3], t === '2' && h === hs[1] ? .16 : .19, l));
  if (t === 'g') for (let k=0;k<6;k++) fbox(g,.3,.003,.008,x+.24,y+.004,z-.15+k*.06,l.riga,l.o);
  /* miscelatore dietro la vasca grande */
  const mx = t === '2' ? x - .21 : (t === 'g' ? x - .2 : x);
  fcyl(g,.028,.03,mx,y,z-.24,r.c,r.o);
  rod(g,.013,[mx,y+.03,-.24+z],[mx,y+.3,-.24+z],r.c,r.o); rod(g,.011,[mx,y+.3,-.24+z],[mx,y+.27,-.06+z],r.c,r.o);
  rod(g,.006,[mx+.03,y+.06,-.24+z],[mx+.07,y+.09,-.24+z],r.c,r.o);
  return hs;
}
/* Piano cottura: induzione (vetro nero con le zone serigrafate e i comandi touch) o gas (griglie in ghisa) */
function hob(g, t, x, y, z){
  if (t === 'gas'){
    fbox(g,.6,.008,.5,x,y,z,'#c3c7cb',INOX);
    [[-.15,-.1,.05],[.15,-.1,.04],[-.15,.11,.04],[.15,.11,.06]].forEach(q => {
      fcyl(g,q[2],.02,x+q[0],y+.008,z+q[1],'#1c1c1e',{ roughness:.5 }); fcyl(g,q[2]*.6,.008,x+q[0],y+.028,z+q[1],'#3a3b3e');
      [0,1].forEach(k => fbox(g,k ? .022 : .2,.02,k ? .2 : .022,x+q[0],y+.03,z+q[1],'#141416',{ roughness:.6 })); });
    [-.21,-.07,.07,.21].forEach(dx => fcyl(g,.018,.02,x+dx,y+.008,z+.22,'#2a2b2d'));
    return;
  }
  fbox(g,.6,.006,.52,x,y,z,'#0d0d0f',{ roughness:.06, metalness:.2 });
  [[-.14,-.1,.09],[.14,-.1,.075],[-.14,.1,.075],[.14,.1,.1]].forEach(q => {
    const c = new THREE.Mesh(new THREE.TorusGeometry(q[2],.0025,3,28), fm('#55585c')); c.rotation.x = Math.PI/2; c.position.set(x+q[0],y+.007,z+q[1]); g.add(c); });
  fbox(g,.3,.001,.03,x,y+.006,z+.225,'#3c3f43');
  gbox(g,.012,.001,.012,x+.12,y+.007,z+.225,gm('#ffd9c4','#ff6a3a',1,false));
}
/* maniglia nella finitura scelta (acciaio se non si dice niente); «senza» non la disegna. mf: barra, barra lunga, pomello, conchiglia.
   z è 1 cm davanti all'anta; verso = da che parte guarda */
const POMO = [[.0055,0],[.0055,.009],[.013,.013],[.0155,.019],[.012,.025],[.0005,.027]].map(p => new THREE.Vector2(...p));
function maniglia(g, w, h, d, x, y, z, o, verso = 1){
  const m = MANIGLIE[o.man]; if (o.man === 'no' || m && m.gola) return;
  const c = m && m.c || '#c9ccd0', op = m && m.o || INOX;
  if (o.mf === 'pom' || o.mf === 'con'){
    const p = o.mf === 'pom', q = new THREE.Mesh(p ? new THREE.LatheGeometry(POMO, 12).rotateX(Math.PI/2) : new THREE.SphereGeometry(1, 12, 5, 0, Math.PI, 0, Math.PI/2).scale(.046,.03,.024), fm(c, p ? op : Object.assign({ side:THREE.DoubleSide }, op)));
    q.position.set(x, y + h/2 - (p ? 0 : .012), z - verso*.01); if (verso < 0) q.rotation.y = Math.PI; q.castShadow = true; g.add(q); return;
  }
  if (o.mf === 'lun'){ if (h > w){ y -= h*.25; h *= 1.5; } else w *= 1.55; }
  fbox(g, w, h, d, x, y, z, c, op);
}
/* un'anta (o il frontale di un cassetto) spessa 2 cm nello stile scelto: liscia, a telaio, bugnata, a doghe, cannettata */
function anta(g, w, h, x, y, z, a, o, verso = 1){
  if (!o.sti || w < .15 || h < .08) return fbox(g, w, h, .02, x, y, z, a.c, a.o);
  const metti = (geo, dy, dz) => { const m = new THREE.Mesh(venato(geo), fm(a.c, a.o)), uv = m.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + x, uv.getY(i) + y);      /* ogni anta ha la sua venatura */
    m.position.set(x, y + dy, z + verso*dz); if (verso < 0) m.rotation.y = Math.PI; m.castShadow = m.receiveShadow = true; g.add(m); };
  if (o.sti === 'can' || o.sti === 'dog'){
    let P; if (o.sti === 'can') P = cannelli(w, .024, Math.max(3, Math.round(w/.034)), .011, 4);
    else { const n = Math.max(2, Math.round(w/.09)), q = w/n; P = [[-w/2,-.01],[w/2,-.01]]; for (let k = n; k > 0; k--){ const X = -w/2 + k*q; P.push([X - (k < n ? .003 : 0),.01,1],[X - q + (k > 1 ? .003 : 0),.01,1]); if (k > 1) P.push([X - q,.003,1]); } }
    metti(giro(P, [[0,0],[0,h]]), 0, o.sti === 'can' ? .002 : 0); return;
  }
  /* telaio con il pannello rientrato; bugnata: bordo smussato e il centro in rilievo */
  const t = Math.min(.062, h*.26, w*.2), bug = o.sti === 'bug', ret = (W, H, Q = THREE.Shape) => { const s = new Q(); s.moveTo(-W/2,-H/2); s.lineTo(W/2,-H/2); s.lineTo(W/2,H/2); s.lineTo(-W/2,H/2); s.closePath(); return s; };
  const s = /** @type {THREE.Shape} */ (ret(w, h)); s.holes.push(ret(w - 2*t, h - 2*t, THREE.Path));
  metti(new THREE.ExtrudeGeometry(s, bug ? { depth:.014, bevelEnabled:true, bevelThickness:.006, bevelSize:.007, bevelOffset:-.007, bevelSegments:1 } : { depth:.02, bevelEnabled:false }), h/2, bug ? -.01 : -.01);
  const e = t - .008; metti(new THREE.BoxGeometry(w - 2*e, h - 2*e, .008), h/2, -.005);
  if (bug && h - 2*t > .07) metti(new THREE.ExtrudeGeometry(/** @type {THREE.Shape} */ (ret(w - 2*t - .03, h - 2*t - .03)), { depth:.001, bevelEnabled:true, bevelThickness:.007, bevelSize:.018, bevelOffset:-.018, bevelSegments:1 }), h/2, -.002);
}
/* la maniglia di un'anta: pomelli e conchiglie vanno in mezzo ai cassetti, e sul lato che si apre delle ante */
function presa(g, w, h, hw, x, y, z, hy, o, verso){
  if (o.mf !== 'pom' && o.mf !== 'con') return maniglia(g, hw, .012, .02, x, hy, z + verso*.02, o, verso);
  if (h < .4) return maniglia(g, hw, .012, .02, x, y + h/2 - .006, z + verso*.02, o, verso);
  const lato = Math.floor(x/w + 100.25) % 2 ? -1 : 1, su = hy > y + h/2;
  maniglia(g, hw, .012, .02, x + lato*(w/2 - .032), su ? y + h - .1 : y + .09, z + verso*.02, o.mf === 'con' ? Object.assign({}, o, { mf:'pom' }) : o, verso);
}
/* un'anta o un cassetto con la sua maniglia (larga hw, all'altezza hy) o con la gola sopra. a = finAnte, verso = da che parte guarda */
function fronte(g, w, h, hw, x, y, z, hy, a, o, verso){
  const m = MANIGLIE[o.man], q = m && m.gola ? .03 : 0;
  anta(g, w, h - q, x, y, z, a, o, verso);
  if (q) fbox(g, w + .005, q, .01, x, y + h - q, z - verso*.008, m.c, m.o); else presa(g, w, h, hw, x, y, z, hy, o, verso);
}
/* striscia LED sotto un pensile, una mensola o un piano: il tono lo dice l'opzione led */
function ledCucina(g, w, x, y, z, o){ if (o && o.led !== '0') gbox(g, w, .008, .014, x, y, z, gm('#fff0d8','#ffcf8f',1.6,false)); }
/* pensili: una fila di ante alte, o due file larghe a ribalta; microonde incassato in basso e striscia LED sotto, a scelta */
function wallCab(g, W, D, H, C, o){
  const a = finAnte(C, o.ma), due = o.file === '2', n = Math.max(1, Math.round(W/(due ? .85 : .5))), dw = W/n, z = D/2 - .01;
  fbox(g,W,H,D-.02,0,0,-.01,a.c.isMaterial ? a.c : shade(a.base,.8));
  const mi = { sx:0, cen:Math.floor(n/2), dx:n-1 }[o.mw], hm = due ? H/2 : Math.min(.4, H*.5);
  for (let k=0;k<n;k++){ const x = -W/2 + (k+.5)*dw, file = due || k === mi ? [[0,due ? H/2 : hm],[due ? H/2 : hm,H-(due ? H/2 : hm)]] : [[0,H]];
    file.forEach(([y, h], r) => {
      if (k === mi && !r){
        fbox(g,dw-.006,h-.006,.022,x,.003,z,'#1a1b1d',{ roughness:.25, metalness:.3 });
        const vw = (dw-.006)*.72; fbox(g,vw,h-.07,.004,x-(dw-.006-vw)/2+.02,.035,z+.012,'#07080a',{ roughness:.05 });
        gbox(g,.05,.014,.002,x+dw/2-.07,h-.075,z+.012,gm('#cfe6ff','#7fb8ff',.8,false)); return;
      }
      anta(g,dw-.006,h-.006,x,y+.003,z,a,o); presa(g,dw,h,dw*.5,x,y+.003,z,y+.03,o,1);
    }); }
  ledCucina(g,W-.06,0,-.01,D/2-.06,o);
}
/* Basi cucina: zoccolo, fianchi, ante o cassettoni, lavastoviglie e forno integrati, piano con i fori.
   o: lav (1|2|g|0), cot (ind|gas|0), fr (mix|ante|cass), lst (1|0), forno (1|0) */
const DRAWER_SPLIT = { 2:[[0,.5],[.5,.5]], 3:[[0,.22],[.22,.32],[.54,.46]], 4:[[0,.25],[.25,.25],[.5,.25],[.75,.25]] };
function kitchen(g, W, D, H, C, C2, o){
  const n = Math.max(1, Math.round(W/.6)), dw = W/n, y = H - .04, an = finAnte(C, o.ma), wood = an.o, pi = finPiano(C2, o.mp, { roughness:.35 }), steel = '#c9ccd0';
  const lav = o.lav || '0', cot = o.cot || '0';
  let si = lav !== '0' ? (cot !== '0' && n > 1 ? Math.min(n-2, Math.floor(n/4)) : Math.floor((n-1)/2)) : -1;
  let hi = cot !== '0' ? (lav !== '0' && n > 1 ? n - 1 - Math.floor(n/4) : Math.floor((n-1)/2)) : -1;
  if (o.ord === 'dx' && si >= 0 && hi >= 0 && si !== hi){ const q = si; si = hi; hi = q; }
  /* se sopra c'è una cappa, il piano cottura va sotto la cappa e il lavello dall'altra parte */
  if (o.cappa !== undefined && hi >= 0){
    hi = clamp(Math.floor((o.cappa + W/2) / dw), 0, n - 1);
    if (si >= 0 && n > 1 && Math.abs(si - hi) < 2) si = hi < n/2 ? Math.min(n - 1, n - 1 - Math.floor(n/4)) : Math.min(n - 2, Math.floor(n/4));
    if (si === hi) si = hi + 1 < n ? hi + 1 : hi - 1;
  }
  let di = -1; if (o.lst === '1' && si >= 0){ di = si + 1 < n && si + 1 !== hi ? si + 1 : (si - 1 >= 0 && si - 1 !== hi ? si - 1 : -1); }
  const oi = o.forno === '1' && hi >= 0 ? hi : -1;
  const mx = k => -W/2 + (k + .5) * dw;
  /* lavello: centrato nel suo modulo, oppure dove ci sta (il gocciolatoio è più lungo di un modulo da 60) */
  const sx = si >= 0 ? Math.max(-W/2 + .3, Math.min(W/2 - (lav === 'g' ? .62 : .45), mx(si) + (lav === 'g' ? .12 : (lav === '2' ? .1 : 0)))) : 0;
  const zo = finZoccolo(o, an); fbox(g,W-.02,.1,D-.08,0,0,-.04,zo.c,zo.o);
  fbox(g,W-.04,H-.36,D-.05,0,.1,-.025,shade(an.base,.8));
  [-1,1].forEach(s => fbox(g,.018,H-(o.zoc ? .14 : .04),D-.04,s*(W/2-.009),o.zoc ? .1 : 0,-.02,an.c.isMaterial ? an.c : shade(an.base,.92),o.ma ? wood : undefined));
  fbox(g,W-.04,H-.14,.018,0,.1,-D/2+.009,shade(an.base,.7));
  for (let k=0;k<n;k++){ const x = mx(k), fw = dw - .006, fh = H - .15, z = D/2 - .02;
    if (k === oi){
      anta(g,fw,.11,x,.1,z,an,o);
      fbox(g,fw,fh-.12,.02,x,.215,z,'#1a1b1d',{ roughness:.15, metalness:.3 });
      fbox(g,fw-.08,.3,.004,x,.27,z+.011,'#08090a',{ roughness:.05 });
      maniglia(g,fw-.1,.014,.03,x,fh+.03,z+.025,{ man:/^gola|^no$/.test(o.man || '') ? '' : o.man });
      [-1,1].forEach(s => fbox(g,.012,.012,.02,x+s*(fw/2-.08),fh+.031,z+.012,'#1a1b1d',{ roughness:.35 }));      /* gli attacchi della barra */
      gbox(g,.07,.016,.002,x,fh+.065,z+.011,gm('#ffe9cf','#ffc98a',.9,false)); [-1,1].forEach(s => fdisc(g,.014,.014,x+s*fw*.3,fh+.073,z+.016,'#2b2c2f',{ roughness:.35 }));
      continue;
    }
    if (k === di){ fronte(g,fw,fh,fw*.6,x,.1,z,H-.1,an,o,1); continue; }
    if (k === si && lav === 'v'){      /* la vasca a vista: sotto resta un'anta più bassa */
      const l = finLavello(o), sw = Math.min(dw - .004, .62); fronte(g,fw,fh-.2,fw*.6,x,.1,z,H-.3,an,o,1);
      sbox(g,sw,.245,.075,sx,H-.236,D/2-.006,l.c,l.o); continue;
    }
    const cass = o.fr === 'cass' || (o.fr === 'mix' && k !== si && (k === hi || x > 0));
    if (cass && k !== si){
      DRAWER_SPLIT[o.nc || '3'].forEach(q => { const h0 = fh*q[0], h1 = fh*q[1];
        fronte(g,fw,h1-.006,fw*.55,x,.1+h0,z,.1+h0+h1-.05,an,o,1); });
    } else {
      fronte(g,fw,fh,fw*.6,x,.1,z,H-.1,an,o,1);
    }
  }
  let holes = [];
  if (si >= 0) holes = sink(g, lav, sx, y + .04, .02, o);
  counter(g, W + .02, D + .03, .04, 0, y + .04, .005, holes.map(h => [h[0], h[1]-.005, h[2], h[3]]), pi.c, pi.o);
  /* schienale fra il piano e i pensili */
  if (o.sch && o.sch !== '0'){ const sc = finSchienale(C2, o.sch, pi); fbox(g,W,.49,.012,0,H+.002,-D/2+.007,sc.c,sc.o); }
  if (hi >= 0) hob(g, cot, Math.max(-W/2+.32, Math.min(W/2-.32, o.cappa !== undefined ? o.cappa : mx(hi))), y + .04, .02);
}
/* ---- Studio: monitor, portatile, tastiera e mouse ---- */
/* Monitor su piede: base, collo, cornice sottile con il rigonfiamento dietro, schermo acceso.
   (x, y, z) = centro della base sul piano; ry = rotazione; curvo = ultrawide incurvato */
function monitorAt(g, x, y, z, w, h, ry, curvo){
  const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.y = ry || 0; g.add(m);
  const k = '#17181b', sy = .1 + h/2 + .02, screen = gm('#101830','#3d63d8',.85,false);
  sbox(m, .24, .012, .17, 0, 0, 0, k, { roughness:.4, metalness:.3 });
  fbox(m, .045, sy, .025, 0, .012, -.05, k, { roughness:.4, metalness:.3 });
  if (curvo){
    /* sei spicchi lungo un arco di raggio 1,1 m, concavo verso chi guarda */
    const n = 6, R = 1.1, a = w / R, sw = w / n + .004;
    for (let i=0;i<n;i++){ const t = -a/2 + (i + .5) * a/n, px = Math.sin(t) * R, pz = R - Math.cos(t) * R;
      const sh = fbox(m, sw, h, .022, px, sy - h/2, pz - .02, k, { roughness:.35 }); sh.rotation.y = -t;
      const sc = gbox(m, sw + .004, h - .02, .002, px, sy - h/2 + .01, pz - .002, screen); sc.rotation.y = -t; }
    sbox(m, w*.3, h*.55, .05, 0, sy - h*.3, -.06, k, { roughness:.4 });
    return m;
  }
  sbox(m, w*.45, h*.55, .045, 0, sy - h*.28, -.055, k, { roughness:.4 });
  fbox(m, w, h, .014, 0, sy - h/2, -.025, k, { roughness:.35 });
  gbox(m, w - .016, h - .03, .002, 0, sy - h/2 + .022, -.017, screen);
  return m;
}
/* Portatile aperto: base con la tastiera e lo schermo inclinato all'indietro */
function laptopAt(g, x, y, z, ry){
  const m = new THREE.Group(); m.position.set(x, y, z); m.rotation.y = ry || 0; g.add(m);
  const al = { metalness:.6, roughness:.35 };
  fbox(m, .32, .014, .22, 0, 0, 0, '#a9adb2', al); fbox(m, .27, .002, .1, 0, .014, -.03, '#1c1d20');
  fbox(m, .1, .001, .06, 0, .014, .065, '#9a9ea3', al);
  const lid = new THREE.Group(); lid.position.set(0, .014, -.11); lid.rotation.x = -.3; m.add(lid);
  fbox(lid, .32, .21, .008, 0, 0, -.004, '#a9adb2', al);
  gbox(lid, .3, .18, .002, 0, .016, .001, gm('#101830','#3d63d8',.85,false));
  return m;
}
/* Tastiera con le file di tasti e mouse */
function keysAt(g, x, y, z, rgb){
  sbox(g, .44, .022, .14, x, y, z, '#ececef', { roughness:.45 });
  const km = rgb ? gm('#f6dcef','#ff6ad5',.45,false) : fm('#d2d3d8', { roughness:.6 });
  for (let r=0;r<5;r++){ const k = new THREE.Mesh(new THREE.BoxGeometry(r === 4 ? .22 : .4, .004, .018), km); k.position.set(x, y + .024, z - .05 + r*.025); g.add(k); }
  const ms = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), fm('#ececef', { roughness:.4 })); ms.scale.set(.032, .018, .055); ms.position.set(x + .34, y + .004, z + .01); ms.castShadow = true; g.add(ms);
}
/* ---- Bagno: sanitari a terra, filo muro o sospesi e doccia con colonna, soffione e vetri ---- */
/* Pianta ovale della tazza, un po' più stretta davanti (+z) */
function eggShape(w, d, hole){
  const sh = hole ? new THREE.Path() : new THREE.Shape(), n = 16;
  for (let i=0;i<=n;i++){ const a = (hole ? -1 : 1) * i / n * Math.PI * 2, x = w/2 * Math.cos(a) * (1 - .14 * Math.sin(a)), z = d/2 * Math.sin(a);
    if (i) sh.lineTo(x, z); else sh.moveTo(x, z); }
  return sh;
}
/* Scocca in ceramica: estrusa dalla pianta ovale con il bordo arrotondato (top = quota del bordo, h = altezza) */
function eggBody(g, w, d, h, x, top, z, c, holeW){
  const sh = /** @type {THREE.Shape} */ (eggShape(w - .03, d - .03)), bv = Math.min(.015, h * .3);
  if (holeW) sh.holes.push(eggShape(holeW[0], holeW[1], true));
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth:h - 2*bv, bevelEnabled:true, bevelThickness:bv, bevelSize:.015, bevelSegments:1, curveSegments:4 }), fm(c, { roughness:.18 }));
  m.rotation.x = Math.PI/2; m.position.set(x, top - bv, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
/* Placca di scarico a muro (per i sanitari filo muro e sospesi): due tasti */
function flushPlate(g, z, C2){
  fbox(g,.24,.16,.012,0,.95,z,C2 || '#e9eaec',{ roughness:.3, metalness:.3 });
  fbox(g,.13,.1,.006,-.035,.98,z+.009,'#d3d6da',INOX); fbox(g,.06,.1,.006,.07,.98,z+.009,'#d3d6da',INOX);
}
/* tipo: mono (con cassetta), terra (filo muro), sosp (sospeso). Il retro è contro il muro (-z) */
function toilet(g, W, D, H, C, tipo, bidet){
  const sosp = tipo === 'sosp', back = -D/2, bz = tipo === 'mono' ? .17 : 0, bd = D - bz, zc = back + bz + bd/2;
  if (sosp){
    eggBody(g, W, bd, .26, 0, H, zc + .01, C);
    sbox(g, W*.82, .26, .22, 0, H - .28, back + .11, C, { roughness:.18 });
  } else {
    eggBody(g, W, bd, .13, 0, H, zc + .01, C);
    eggBody(g, W*.62, bd*.62, H - .12, 0, H - .12, zc - bd*.08, C);
    if (tipo === 'terra') sbox(g, W*.74, H - .02, .24, 0, 0, back + .12, C, { roughness:.18 });
    else sbox(g, W*.55, H - .14, .2, 0, 0, back + bz + .1, C, { roughness:.18 });
  }
  if (bidet){
    /* catino interno e miscelatore monoforo */
    eggBody(g, W*.72, bd*.72, .02, 0, H + .002, zc + .03, shade(C, .9));
    const m = '#c9ccd0';
    rod(g,.014,[0,H,back+.07],[0,H+.09,back+.07],m,INOX); rod(g,.011,[0,H+.09,back+.07],[0,H+.08,back+.17],m,INOX);
    rod(g,.006,[0,H+.1,back+.07],[0,H+.11,back+.02],m,INOX);
    return;
  }
  /* acqua, sedile e coperchio sollevato */
  eggBody(g, W*.72, bd*.7, .015, 0, H + .003, zc + .02, '#dfe8ec');
  eggBody(g, W*.98, bd*.92, .02, 0, H + .025, zc + .025, shade(C, .98), [W*.62, bd*.6]);
  const lid = eggBody(g, W*.96, bd*.9, .015, 0, 0, 0, shade(C, .98));
  const lg = new THREE.Group(); lg.add(lid); lid.position.set(0, 0, bd*.45); lg.position.set(0, H + .03, zc - bd*.45 + .02); lg.rotation.x = -1.45; g.add(lg);
  if (tipo === 'mono'){ sbox(g,W*.95,.38,.17,0,H - .05,back + .09,C,{ roughness:.18 }); fcyl(g,.025,.012,0,H + .33,back + .09,'#c9ccd0',INOX); }
}
/* Lavabo in ceramica: catino ovale con bordo, scarico e miscelatore (per colonna e sospeso) */
function lavaboTop(g, W, D, H, C){
  eggBody(g,W,D-.02,.16,0,H,.01,C);
  eggBody(g,W*.78,(D-.02)*.7,.01,0,H+.002,.04,shade(C,.88));
  const m = '#c9ccd0';
  rod(g,.014,[0,H,-D/2+.07],[0,H+.14,-D/2+.07],m,INOX); rod(g,.011,[0,H+.14,-D/2+.07],[0,H+.12,-D/2+.17],m,INOX);
  rod(g,.006,[0,H+.15,-D/2+.07],[0,H+.16,-D/2+.02],m,INOX);
}
/* Doccia: piatto, vetri (angolo, nicchia o walk-in), profili, colonna con soffione, doccetta su asta e miscelatore.
   C = piatto, C2 = rubinetteria e profili */
function shower(g, W, D, H, C, C2, box, lato){
  const t = .03, gh = Math.min(H - .05, 1.95), m = { metalness:.7, roughness:.25 }, glass = '#cfe6ee';
  sbox(g, W, t, D, 0, 0, 0, C, { roughness:.55 });
  /* scarico: tondo al centro nei box chiusi, canalina lungo il muro negli altri */
  if (box === 'nic' || box === 'scorr') fcyl(g, .05, .003, 0, t, 0, '#8f9499', INOX);
  else fbox(g, Math.min(.6, W - .3), .003, .045, 0, t, -D/2 + .1, '#8f9499', INOX);
  const gl = (w, d, x, z) => fbox(g, w, gh, d, x, t, z, glass, GLS);
  if (box === 'ang'){
    /* scorrevole: anta fissa dietro, anta mobile davanti; lato fisso */
    gl(W*.52, .008, -W/4 + .01, D/2 - .03); gl(W*.52, .008, W/4 - .01, D/2 - .012);
    gl(.008, D - .04, W/2 - .012, -.01);
    fbox(g, W, .02, .02, 0, t + gh - .02, D/2 - .02, C2, m); fbox(g, .02, .02, D, W/2 - .02, t + gh - .02, 0, C2, m);
    fbox(g, .02, gh, .02, -W/2 + .01, t, D/2 - .03, C2, m); fbox(g, .02, gh, .02, W/2 - .02, t, -D/2 + .01, C2, m);
    rod(g, .01, [W/4 - .2, .9, D/2 + .01], [W/4 - .2, 1.3, D/2 + .01], C2, m);
  } else if (box === 'scorr'){
    /* in nicchia con il fronte a quattro lastre: due fisse ai lati e due ante scorrevoli al centro, con le maniglie */
    const q = W/4 + .02;
    [-1,1].forEach(s => { gl(q, .008, s*(W/2 - q/2), D/2 - .012); gl(q, .008, s*(q/2 - .01), D/2 - .03);
      fbox(g, .02, gh, .03, s*(W/2 - .01), t, D/2 - .02, C2, m);
      rod(g, .009, [s*.045, .85, D/2 - .045], [s*.045, 1.35, D/2 - .045], C2, m); rod(g, .009, [s*.045, .85, D/2 + .005], [s*.045, 1.35, D/2 + .005], C2, m); });
    fbox(g, W, .03, .045, 0, t + gh - .03, D/2 - .02, C2, m); fbox(g, W, .015, .045, 0, t, D/2 - .02, C2, m);
  } else if (box === 'nic'){
    /* in nicchia: anta a battente e lato fisso, profili sui due muri */
    gl(W*.42, .008, -W/2 + W*.21, D/2 - .012); gl(W*.58, .008, W/2 - W*.29, D/2 - .012);
    [-1,1].forEach(s => fbox(g, .02, gh, .02, s*(W/2 - .01), t, D/2 - .012, C2, m));
    [-.3,.3].forEach(y => fbox(g, .03, .05, .02, -W/2 + W*.42, t + gh/2 + y*gh, D/2 - .012, C2, m));
    rod(g, .01, [W*.05, .9, D/2 + .01], [W*.05, 1.3, D/2 + .01], C2, m);
  } else {
    /* walk-in: una lastra fissa con il profilo a muro e il braccio di rinforzo */
    gl(W*.6, .008, -W*.2, D/2 - .02);
    fbox(g, .02, gh, .02, -W/2 + .01, t, D/2 - .02, C2, m);
    rod(g, .009, [W*.1 - .02, t + gh - .05, D/2 - .02], [W*.1 - .02, t + gh - .05, -D/2], C2, m);
  }
  /* colonna doccia: disegnata con il muro in z = 0, poi girata sul muro scelto (fondo, destro o sinistro guardando la doccia) */
  const cg = new THREE.Group(); g.add(cg);
  if (lato === 'dx'){ cg.position.set(W/2, 0, -D*.1); cg.rotation.y = -Math.PI/2; }
  else if (lato === 'sx'){ cg.position.set(-W/2, 0, -D*.1); cg.rotation.y = Math.PI/2; }
  else cg.position.set(-W*.15, 0, -D/2);
  const zw = .05, top = Math.min(H, 2.05);
  fbox(cg, .3, .06, .06, 0, 1.0, zw, C2, m);
  [-1,1].forEach(s => { const k = new THREE.Mesh(new THREE.CylinderGeometry(.03, .03, .05, 16), fm(C2, m)); k.rotation.z = Math.PI/2; k.position.set(s*.175, 1.03, zw); cg.add(k); });
  rod(cg, .012, [0, 1.06, zw], [0, top, zw], C2, m);
  rod(cg, .01, [0, top, zw], [0, top, zw + .3], C2, m);
  fbox(cg, .25, .01, .25, 0, top - .015, zw + .3, C2, m);
  fbox(cg, .23, .002, .23, 0, top - .017, zw + .3, '#4b4f54', { roughness:.6 });
  /* doccetta appoggiata sul supporto, con il flessibile che scende al miscelatore */
  const hx = .2;
  fbox(cg, .03, .04, .03, hx, 1.45, zw, C2, m);
  rod(cg, .011, [hx, 1.32, zw + .03], [hx, 1.5, zw + .04], C2, m);
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(.045, .04, .025, 16), fm(C2, m)); hd.position.set(hx, 1.53, zw + .05); hd.rotation.x = 1.2; cg.add(hd);
  const hose = new THREE.CatmullRomCurve3([[hx, 1.32, zw + .03], [hx + .02, 1.05, zw + .06], [.12, .92, zw + .04], [.1, .98, zw + .02]].map(q => new THREE.Vector3(...q)));
  cg.add(new THREE.Mesh(new THREE.TubeGeometry(hose, 10, .007, 4, false), fm('#b8bcc0', m)));
  /* mensolina porta flaconi sul muro di fondo */
  fbox(g, .3, .015, .1, lato === 'sx' ? W/2 - .2 : -W/2 + .2, 1.2, -D/2 + .05, '#2a2a2c', { roughness:.4 });
}
/* Gatto bianco e nero accucciato "a pagnotta": schiena arrotondata con le anche, petto e zampine bianche
   davanti, testa tonda con guance, muso bianco e lista bianca sulla fronte, orecchie con l'interno rosa,
   occhi verdi a mandorla con la pupilla, baffi, coda avvolta sul fianco. Guarda verso +x. */
function cat(g, x, y, z, ry){
  const c = new THREE.Group(), blk = fm('#16161a', { roughness:.85 }), wht = fm('#f1f0ec', { roughness:.85 });
  const SPH = new THREE.SphereGeometry(1, 12, 9);
  const ell = (p, m, sx, sy, sz, px, py, pz, rz) => { const o = new THREE.Mesh(SPH, m); o.scale.set(sx,sy,sz); o.position.set(px,py,pz); if (rz) o.rotation.z = rz; o.castShadow = true; p.add(o); return o; };
  /* corpo: schiena, anche, spalle e petto */
  ell(c, blk, .15, .095, .1, -.01, .09, 0, -.06);
  [-1,1].forEach(s => ell(c, blk, .08, .075, .05, -.09, .075, s*.055));
  ell(c, blk, .07, .085, .085, .08, .1, 0);
  ell(c, wht, .055, .075, .065, .115, .09, 0, .25);
  /* zampine anteriori bianche che spuntano davanti */
  [-1,1].forEach(s => ell(c, wht, .05, .02, .024, .17, .02, s*.035));
  /* testa */
  const head = new THREE.Group(); head.position.set(.16, .2, 0); head.rotation.set(0, .2, -.08); c.add(head);
  ell(head, blk, .068, .062, .075, 0, 0, 0);
  [-1,1].forEach(s => ell(head, blk, .045, .04, .04, .02, -.02, s*.04));
  ell(head, wht, .036, .03, .046, .05, -.024, 0);
  ell(head, wht, .03, .028, .012, .055, .012, 0, .5);
  ell(head, fm('#e49aa0', { roughness:.6 }), .008, .006, .011, .084, -.006, 0);
  [-1,1].forEach(s => {
    /* orecchie: triangoli schiacciati con l'interno rosa */
    const ear = new THREE.Group(); ear.position.set(-.01, .052, s*.042); ear.rotation.set(s*.32, 0, .08); head.add(ear);
    const o = new THREE.Mesh(new THREE.ConeGeometry(.032, .052, 8), blk); o.scale.set(.45, 1, 1); o.position.y = .022; o.castShadow = true; ear.add(o);
    const i = new THREE.Mesh(new THREE.ConeGeometry(.022, .045, 8), fm('#d98f98', { roughness:.7 })); i.scale.set(.3, 1, 1); i.position.set(.008, .022, 0); ear.add(i);
    /* occhi: mandorla verde e pupilla verticale */
    const eg = new THREE.Group(); eg.position.set(.058, .014, s*.03); eg.rotation.y = -s*.45; head.add(eg);
    ell(eg, fm('#a3c93a', { roughness:.15 }), .006, .011, .016, 0, 0, 0);
    ell(eg, fm('#0b0b0c', { roughness:.15 }), .004, .009, .004, .003, 0, 0);
    /* baffi */
    [-.012, 0, .012].forEach(dy => rod(head, .0008, [.07, -.02, s*.025], [.09, -.02 + dy*1.6, s*(.09 + Math.abs(dy))], '#f7f7f7'));
  });
  /* coda avvolta sul fianco, verso le zampe */
  const tail = new THREE.CatmullRomCurve3([[-.15,.06,.04],[-.19,.035,.09],[-.1,.02,.13],[.03,.02,.125],[.12,.025,.09]].map(q => new THREE.Vector3(...q)));
  const t = new THREE.Mesh(new THREE.TubeGeometry(tail,16,.019,6,false), blk); t.castShadow = true; c.add(t);
  ell(c, blk, .019, .019, .019, .12, .025, .09);
  c.position.set(x, y, z); c.rotation.y = ry || 0; g.add(c); return c;
}
/* Foglia: una lamina sottile piegata a V lungo la nervatura e incurvata verso il basso, come una foglia vera
   (prima erano sfere schiacciate). at = attacco, az = direzione, el = quanto sale (radianti),
   len e wid in metri, kind = forma, bend = quanto ricade la punta. */
const LEAF_W = {
  pala: t => Math.pow(Math.sin(Math.PI * Math.min(1, t * 1.05)), .55),
  cuore: t => Math.pow(Math.sin(Math.PI * t), .5) * (1.15 - .45 * t),
  lancia: t => Math.sin(Math.PI * Math.pow(t, .7)),
  lama: t => t < .85 ? 1 - t * .15 : (1 - t) / .15 * .87
};
function leafGeo(kind, bend){
  const n = 6, pos = [], idx = [], f = LEAF_W[kind] || LEAF_W.pala;
  for (let i = 0; i <= n; i++){
    const t = i / n, w = Math.max(.002, f(t)) / 2, y = -bend * t * t, fold = w * .22;
    pos.push(t, y + fold, -w,  t, y, 0,  t, y + fold, w);
  }
  for (let i = 0; i < n; i++){ const a = i * 3; idx.push(a, a + 1, a + 3,  a + 1, a + 4, a + 3,  a + 1, a + 2, a + 4,  a + 2, a + 5, a + 4); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function blade(g, at, az, el, len, wid, kind, bend, c){
  const m = new THREE.Mesh(leafGeo(kind, bend), fm(c, { roughness:.5, side:THREE.DoubleSide }));
  m.scale.set(len, len, wid); m.position.set(at[0], at[1], at[2]);
  m.rotation.order = 'YZX'; m.rotation.set((((az * 7.3) % 1 + 1) % 1 - .5) * .6, -az, el);
  m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
}
function pot(g, rt, rb, h, c){
  const p = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 24), fm(c, { roughness:.9 }));
  p.position.y = h/2; p.castShadow = true; p.receiveShadow = true; g.add(p);
  const rh = Math.min(.04, h * .14), rim = new THREE.Mesh(new THREE.CylinderGeometry(rt * 1.06, rt * 1.04, rh, 24), fm(c, { roughness:.9 }));
  rim.position.y = h - rh / 2 + .005; rim.castShadow = true; g.add(rim);
  fcyl(g, rt*.92, .012, 0, h-.03, 0, '#4a3a2c', { roughness:1 }); return p;
}
/* lavatrice e asciugatrice hanno lo stesso corpo; cambia l'oblò */
function laundry(g, W, D, H, C, y0, dry){
  fbox(g,W,H,D,0,y0,0,C,{ roughness:.4 });
  fbox(g,W-.04,.1,.012,0,y0+H-.13,D/2+.002,shade(C,.92));
  fbox(g,.16,.05,.012,-W/2+.13,y0+H-.11,D/2+.008,'#cfd6dc');
  fdisc(g,.03,.02,W/2-.12,y0+H-.085,D/2+.01,'#9aa0a6',INOX);
  gbox(g,.06,.025,.008,-.02,y0+H-.1,D/2+.014,gm('#bfe9ff','#5fc8ff',1.1,false));
  const cy = y0 + (H-.15)*.48;
  fdisc(g,.19,.03,0,cy,D/2+.012,dry ? '#d6d9dc' : '#a9b0b6',INOX);
  fdisc(g,.145,.03,0,cy,D/2+.022,dry ? '#3a3d41' : '#2d3a46',{ transparent:true, opacity:.75, roughness:.1 });
}
const ARIA = '#f6f7f8';
const FURN2 = {
  /* sedute */
  divanoang:{ n:'Divano angolare', cat:'Divani e sedute', w:2.7, d:1.7, h:.85, c:'#8b8f94', n1:'tessuto', c2:'#222', n2:'piedini', draw:(g,W,D,H,C,C2) => {
    const s = .95;
    sbox(g,W,.4,s,0,.08,-D/2+s/2,C); sbox(g,s,.4,D-s,W/2-s/2,.08,s/2,C);
    sbox(g,W,H-.4,.22,0,.4,-D/2+.11,C); sbox(g,.22,H-.4,D,W/2-.11,.4,0,C);
    sbox(g,.18,.28,s-.1,-W/2+.09,.4,-D/2+s/2,shade(C,.88));
    const n = Math.max(1, Math.round((W-s)/.75)), sw = (W-s-.18)/n;
    for (let i=0;i<n;i++) sbox(g,sw-.03,.13,s-.3,-W/2+.18+sw*(i+.5),.48,-D/2+s/2+.1,shade(C,1.12));
    sbox(g,s-.3,.13,s-.3,W/2-s/2-.1,.48,-D/2+s/2+.1,shade(C,1.12));
    sbox(g,s-.3,.13,D-s-.05,W/2-s/2-.1,.48,s/2-.02,shade(C,1.12));
    [[-W/2+.1,-D/2+.1],[-W/2+.1,-D/2+s-.1],[W/2-.1,-D/2+.1],[W/2-.1,D/2-.1],[W/2-s+.1,D/2-.1]].forEach(p => fbox(g,.05,.08,.05,p[0],0,p[1],C2)); } },
  panca:    { n:'Panca', cat:'Divani e sedute', w:1.2, d:.38, h:.46, c:'#a57c55', draw:(g,W,D,H,C) => {
    fbox(g,W,.05,D,0,H-.05,0,C,{ roughness:.7 }); [-1,1].forEach(s => fbox(g,.05,H-.05,D-.04,s*(W/2-.1),0,0,shade(C,.8)));
    fbox(g,W-.3,.02,.04,0,.12,0,shade(C,.8)); } },
  chaise:   { n:'Poltrona relax', cat:'Divani e sedute', w:.8, d:1.5, h:.9, c:'#c7b9a6', n1:'tessuto', c2:'#3a2c22', n2:'piedini', draw:(g,W,D,H,C,C2) => {
    sbox(g,W,.3,D-.4,0,.1,.2,C,{ roughness:.95 }); const b = sbox(g,W,.6,.22,0,.3,-D/2+.25,C,{ roughness:.95 }); b.rotation.x = -.35;
    sbox(g,W-.1,.1,D-.5,0,.4,.22,shade(C,1.1),{ roughness:.95 });
    [[-1,-D/2+.42],[1,-D/2+.42],[-1,D/2-.06],[1,D/2-.06]].forEach(p => fbox(g,.04,.1,.04,p[0]*(W/2-.08),0,p[1],C2)); } },
  /* tavoli */
  tavolotondo:{ n:'Tavolo rotondo', cat:'Tavoli e scrivanie', w:1.2, d:1.2, h:.75, c:'#c9a57e', n1:'piano', c2:'#2c2c2e', n2:'base', draw:(g,W,D,H,C,C2) => {
    fcyl(g,W/2,.04,0,H-.04,0,C,{ roughness:.55 }); fcyl(g,.05,H-.08,0,.04,0,C2); fcyl(g,.25,.04,0,0,0,C2); } },
  consolle:{ n:'Consolle', cat:'Tavoli e scrivanie', w:1.1, d:.35, h:.8, c:'#5b4636', n1:'piano', c2:'#1f1f21', n2:'gambe', draw:(g,W,D,H,C,C2) => {
    fbox(g,W,.04,D,0,H-.04,0,C); fbox(g,W-.06,.1,D-.04,0,H-.14,0,C);
    LEGS4.forEach(p => fbox(g,.03,H-.14,.03,p[0]*(W/2-.04),0,p[1]*(D/2-.04),C2)); } },
  /* letti */
  lettopiazza:{ n:'Letto a una piazza e mezza', cat:'Letti', w:1.2, d:2.05, h:.5, c:'#6f8a7a', n1:'coperta', c2:'#d9d2c6', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    bed(g,W,D,H,C,C2,1); } },
  culla:    { n:'Culla / lettino bimbo', cat:'Letti', w:.7, d:1.3, h:.9, c:'#f1ece4', draw:(g,W,D,H,C) => {
    fbox(g,W,.08,D,0,.3,0,C); fbox(g,W-.1,.1,D-.1,0,.38,0,'#e8f0f4');
    [-1,1].forEach(s => { fbox(g,W,.05,.05,0,H-.05,s*(D/2-.025),C); fbox(g,.05,.05,D,s*(W/2-.025),H-.05,0,C); });
    LEGS4.forEach(p => fbox(g,.05,H,.05,p[0]*(W/2-.025),0,p[1]*(D/2-.025),C));
    for (let k=1;k<12;k++){ const z = -D/2+k*D/12; [-1,1].forEach(s => fbox(g,.02,H-.43,.02,s*(W/2-.025),.38,z,C)); }
    for (let k=1;k<6;k++){ const x = -W/2+k*W/6; [-1,1].forEach(s => fbox(g,.02,H-.43,.02,x,.38,s*(D/2-.025),C)); } } },
  /* contenitori */
  madia:    { n:'Madia', cat:'Armadi e contenitori', w:1.8, d:.45, h:.8, c:'#6e5442', draw:(g,W,D,H,C) => {
    fbox(g,W,H-.12,D,0,.12,0,C); const n = Math.max(2, Math.round(W/.45));
    for (let k=1;k<n;k++) fbox(g,.01,H-.16,.01,-W/2+k*W/n,.14,D/2+.002,shade(C,.6));
    LEGS4.forEach(p => rod(g,.015,[p[0]*(W/2-.08),.12,p[1]*(D/2-.08)],[p[0]*(W/2-.04),0,p[1]*(D/2-.04)],'#222')); } },
  scarpiera:{ n:'Scarpiera', cat:'Armadi e contenitori', w:.8, d:.3, h:1.1, c:'#f3f1ec', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D-.04,0,0,-.02,C); for (let k=0;k<3;k++){ const y = k*H/3;
      const a = fbox(g,W-.02,H/3-.02,.025,0,y+.01,D/2-.02,shade(C,.97)); a.rotation.x = -.06;
      fbox(g,.14,.012,.02,0,y+H/3-.06,D/2+.005,'#8a8d90'); } } },
  appendiabiti:{ n:'Appendiabiti', cat:'Armadi e contenitori', w:.45, d:.45, h:1.8, c:'#3a2c22', draw:(g,W,D,H,C) => {
    fcyl(g,.18,.03,0,0,0,C); rod(g,.018,[0,0,0],[0,H,0],C);
    for (let k=0;k<6;k++){ const a = k*Math.PI/3; rod(g,.01,[0,H-.12,0],[Math.cos(a)*.17,H-.04,Math.sin(a)*.17],C); }
    leaf(g,.08,H-.5,.06,.12,.35,.06,0,.5,'#4b5560'); } },
  /* tv */
  tvpiedistallo:{ n:'TV su supporto', cat:'TV e multimedia', w:1.45, d:.4, h:1.45, c:'#121315', draw:(g,W,D,H,C) => {
    fbox(g,.5,.03,.35,0,0,0,'#2b2c2f',INOX); fbox(g,.08,H-.85,.04,0,.03,-.05,'#2b2c2f',INOX);
    fbox(g,W,.82,.05,0,H-.84,0,C,{ roughness:.25 }); gbox(g,W-.04,.78,.006,0,H-.82,.031,gm('#20262d','#3a4c63',.35,false)); } },
  soundbar: { n:'Soundbar', cat:'TV e multimedia', w:.95, d:.1, h:.07, z:.45, c:'#1d1e21', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.9 }); fbox(g,W-.04,H-.02,.004,0,.01,D/2,'#2c2e31',{ roughness:1 }); } },
  casse:    { n:'Casse da terra', cat:'TV e multimedia', w:.25, d:.3, h:1, c:'#2a2623', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.5 }); [.25,.55,.82].forEach((y,i) => fdisc(g,i===2 ? .03 : .08,.02,0,H*y,D/2+.005,'#111'));
  } },
  console:  { n:'Console da gioco', cat:'TV e multimedia', w:.3, d:.25, h:.08, z:.45, c:'#f2f2f2', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W*.3,.003,D-.02,0,H,0,'#1b1b1d'); gbox(g,.02,.005,.003,W/2-.04,H*.5,D/2+.001,gm('#cfe8ff','#4aa8ff',1.3,false)); } },
  /* elettrodomestici */
  asciugatrice:{ n:'Asciugatrice', cat:'Elettrodomestici', w:.6, d:.6, h:.85, c:'#f0f0f0', draw:(g,W,D,H,C) => laundry(g,W,D,H,C,0,true) },
  colonnabucato:{ n:'Colonna lavatrice + asciugatrice', cat:'Elettrodomestici', w:.6, d:.65, h:1.75, c:'#f0f0f0', draw:(g,W,D,H,C) => {
    const h = (H-.05)/2; laundry(g,W,D,h,C,0,false); fbox(g,W,.05,D,0,h,0,'#c9ccd0'); laundry(g,W,D,h,C,h+.05,true); } },
  lavastoviglie:{ n:'Lavastoviglie', cat:'Elettrodomestici', w:.6, d:.6, h:.85, c:'#c3c7cb', draw:(g,W,D,H,C) => {
    fbox(g,W,H-.1,D,0,.1,0,C,INOX); fbox(g,W-.04,.1,D-.06,0,0,-.03,'#2a2b2d');
    fbox(g,W-.02,.08,.01,0,H-.1,D/2+.004,'#2a2b2d'); fbox(g,W-.16,.02,.025,0,H-.18,D/2+.012,'#9aa0a6',INOX);
    gbox(g,.05,.02,.006,W/2-.08,H-.06,D/2+.01,gm('#d6ffd9','#4be06a',1,false)); } },
  frigoamericano:{ n:'Frigo side by side', cat:'Elettrodomestici', w:.92, d:.72, h:1.78, c:'#9fa4a9', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ metalness:.5, roughness:.3 }); fbox(g,.008,H-.04,.01,0,.02,D/2+.003,'#55595d');
    [-1,1].forEach(s => fbox(g,.022,.9,.03,s*.05,H*.35,D/2+.02,'#3d4044',INOX));
    fbox(g,.2,.32,.012,-W/4,H*.5,D/2+.006,'#3a3d41'); } },
  microonde:{ n:'Forno a microonde', cat:'Elettrodomestici', w:.5, d:.38, h:.3, z:.92, c:'#2a2b2d', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W*.7,H-.06,.01,-W*.12,.03,D/2+.003,'#111316',{ roughness:.1 });
    fbox(g,W*.2,H-.06,.01,W*.38,.03,D/2+.003,'#3a3b3e'); gbox(g,.06,.02,.004,W*.38,H-.08,D/2+.01,gm('#fff0d8','#7bdcff',1,false)); } },
  tostapane:{ n:'Tostapane', cat:'Elettrodomestici', w:.28, d:.17, h:.19, z:.92, c:'#e8e4dc', draw:(g,W,D,H,C) => {
    sbox(g,W,H,D,0,0,0,C,{ roughness:.35 }); [-1,1].forEach(s => fbox(g,W*.62,.004,.03,0,H,s*D*.18,'#1b1b1d'));
    fbox(g,.02,.04,.03,W/2+.005,H*.5,0,'#c9ccd0',INOX); } },
  bollitore:{ n:'Bollitore', cat:'Elettrodomestici', w:.22, d:.16, h:.25, z:.92, c:'#e8e4dc', draw:(g,W,D,H,C) => {
    fcyl(g,.09,.02,0,0,0,'#2a2b2d'); const b = new THREE.Mesh(new THREE.CylinderGeometry(.065,.08,H-.05,20), fm(C,{ roughness:.35 })); b.position.y = .02+(H-.05)/2; b.castShadow = true; g.add(b);
    fcyl(g,.06,.015,0,H-.03,0,shade(C,.9)); fbox(g,.025,H-.09,.025,-.095,.05,0,'#2a2b2d');
    rod(g,.008,[.07,H-.1,0],[.11,H-.06,0],C); } },
  planetaria:{ n:'Impastatrice', cat:'Elettrodomestici', w:.22, d:.36, h:.35, z:.92, c:'#b8452e', draw:(g,W,D,H,C) => {
    sbox(g,W,.06,D,0,0,0,C,{ roughness:.3 }); sbox(g,W*.6,H-.06,.11,0,.06,-D/2+.06,C,{ roughness:.3 });
    sbox(g,W*.8,.1,D*.75,0,H-.1,-D*.05,C,{ roughness:.3 });
    const b = new THREE.Mesh(new THREE.CylinderGeometry(.09,.06,.14,20), fm('#c9ccd0',INOX)); b.position.set(0,.13,.04); b.castShadow = true; g.add(b); } },
  friggitrice:{ n:"Friggitrice ad aria", cat:'Elettrodomestici', w:.28, d:.32, h:.32, z:.92, c:'#1d1d1f', draw:(g,W,D,H,C) => {
    sbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W*.8,H*.45,.01,0,.03,D/2-.002,shade(C,1.4),{ roughness:.3 });
    fbox(g,.04,.03,.06,0,H*.28,D/2+.02,'#2a2b2d'); fbox(g,W*.5,.004,D*.35,0,H,-.02,'#0b0b0c',{ roughness:.1 }); } },
  caffe:    { n:'Macchina del caffè', cat:'Elettrodomestici', w:.22, d:.35, h:.33, z:.92, c:'#1d1d1f', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D*.7,0,0,-D*.15,C,{ roughness:.35 }); fbox(g,W,.05,D*.3,0,0,D*.35,C); fbox(g,W,.08,D*.3,0,H-.08,D*.35,C);
    fcyl(g,.035,.07,0,.05,D*.33,'#f4f2ec'); fbox(g,W*.7,.012,D*.25,0,.05,D*.35,'#9aa0a6',INOX); } },
  robot:    { n:'Robot aspirapolvere con base', cat:'Elettrodomestici', w:.45, d:.5, h:.12, c:'#26282b', draw:(g,W,D,H,C) => {
    fbox(g,.32,.11,.13,0,0,-D/2+.065,'#e9eaec',{ roughness:.4 }); fbox(g,.3,.06,.08,0,0,-D/2+.17,'#dfe1e3');
    gbox(g,.03,.01,.004,0,.08,-D/2+.134,gm('#d6ffd9','#4be06a',1.4,false));
    const r = Math.min(W, D-.15)/2-.01, z = D/2-r-.02;
    fcyl(g,r,.08,0,.01,z,C,{ roughness:.35 }); fcyl(g,r*.96,.004,0,.09,z,'#3a3d42',{ roughness:.2, metalness:.3 });
    fcyl(g,.045,.02,0,.09,z-r*.35,'#5b6067'); fbox(g,r*1.4,.04,.02,0,.02,z+r-.02,'#4a4d52');
    gbox(g,.03,.004,.01,0,.096,z+r*.4,gm('#cfe8ff','#4aa8ff',1.4,false));
    [-1,1].forEach(s => { const b = fcyl(g,.03,.004,s*r*.62,.004,z+r*.62,'#8a8f95'); b.scale.set(1,1,1); }); } },
  aspirapolvere:{ n:'Scopa elettrica con base', cat:'Elettrodomestici', w:.28, d:.25, h:1.15, c:'#5b4a8f', draw:(g,W,D,H,C) => {
    fbox(g,W,.03,D,0,0,0,'#d9dbde'); fbox(g,.06,H-.1,.03,0,0,-D/2+.02,'#d9dbde');
    fbox(g,W-.02,.05,.08,0,.03,.03,C); rod(g,.014,[0,.08,.03],[0,H-.3,.02],'#a5a9ae',INOX);
    fbox(g,.09,.22,.1,0,H-.32,.03,C); fbox(g,.03,.12,.04,0,H-.12,.0,'#2a2b2d'); } },
  cantinetta:{ n:'Cantinetta vini', cat:'Elettrodomestici', w:.6, d:.57, h:.85, c:'#1d1e21', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W-.06,H-.1,.01,0,.05,D/2+.002,'#9a8a80',{ transparent:true, opacity:.28, roughness:.05, depthWrite:false });
    gbox(g,W-.1,.008,.008,0,H-.08,D/2-.03,gm('#fff0d8','#ffb35a',1.2,false));
    for (let r=0;r<5;r++) for (let k=0;k<5;k++) fdisc(g,.03,.02,-W/2+.1+k*(W-.2)/4,.12+r*(H-.25)/4,D/2-.04,'#4a1a22'); } },
  stendino: { n:'Stendino per il bucato', cat:'Elettrodomestici', w:1.75, d:.55, h:1, c:'#e8e8e8', draw:(g,W,D,H,C) => {
    [-1,1].forEach(s => { rod(g,.01,[-W/2+.05,0,s*D/2],[-W/2+.15,H,0],C); rod(g,.01,[W/2-.05,0,s*D/2],[W/2-.15,H,0],C); });
    for (let k=0;k<8;k++) rod(g,.004,[-W/2+.15,H,-D/2+.05+k*(D-.1)/7],[W/2-.15,H,-D/2+.05+k*(D-.1)/7],C);
    rod(g,.008,[-W/2+.15,H,0],[W/2-.15,H,0],C);
    [['#7ea2c6',-.4],['#e8dcc6',.1],['#c66a5a',.5]].forEach(t => { const m = fbox(g,.35,.4,.006,t[1],H-.4,-.1,t[0],{ roughness:1, side:THREE.DoubleSide }); m.castShadow = true; }); } },
  /* clima */
  split:    { n:'Condizionatore (split a parete)', cat:'Clima', w:.85, d:.22, h:.3, z:2.3, c:ARIA, draw:(g,W,D,H,C) => {
    fbox(g,W,H-.06,D,0,.06,0,C,{ roughness:.35 }); fbox(g,W,.06,D-.05,0,0,-.025,shade(C,.94),{ roughness:.35 });
    const fl = fbox(g,W-.06,.012,.07,0,.03,D/2-.05,shade(C,.85)); fl.rotation.x = .5;
    fbox(g,W-.1,.006,.004,0,H*.62,D/2+.001,shade(C,.9));
    gbox(g,.04,.018,.004,W/2-.1,.1,D/2+.004,gm('#d6f5ff','#5fd0ff',1.2,false)); } },
  splitpavimento:{ n:'Climatizzatore portatile', cat:'Clima', w:.45, d:.38, h:.75, c:ARIA, draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,.02,0,C,{ roughness:.4 }); for (let k=0;k<6;k++) fbox(g,W-.1,.008,.01,0,H-.18+k*.025,D/2+.004,shade(C,.82));
    LEGS4.forEach(p => fcyl(g,.02,.02,p[0]*(W/2-.05),0,p[1]*(D/2-.05),'#555'));
    rod(g,.06,[0,.4,-D/2],[0,.5,-D/2-.25],'#d9dcdf'); } },
  unitaesterna:{ n:'Unità esterna condizionatore', cat:'Clima', w:.8, d:.3, h:.6, c:'#e9e9e6', draw:(g,W,D,H,C) => {
    [-1,1].forEach(s => fbox(g,.06,.05,D+.04,s*(W/2-.08),0,0,'#7c8086'));
    fbox(g,W,H-.05,D,0,.05,0,C,{ roughness:.5 }); const cx = -W*.14, cy = .05+(H-.05)/2;
    fdisc(g,.22,.01,cx,cy,D/2+.002,'#2a2c2f'); for (let k=0;k<4;k++) fdisc(g,.22-k*.05,.004,cx,cy,D/2+.012,'#c9ccd0').scale.set(1,1,1);
    for (let k=0;k<3;k++){ const b = fbox(g,.02,.004,.36,cx,cy,D/2+.014,'#9aa0a6'); b.rotation.set(Math.PI/2,0,k*Math.PI/3); b.position.y = cy; }
    fbox(g,.14,.1,.02,W/2-.12,.12,D/2+.005,'#cfd2d4');
    [.16,.22].forEach(y => { rod(g,.01,[W/2,y,D/2-.06],[W/2+.06,y,D/2-.06],'#c38d58',INOX); rod(g,.01,[W/2+.06,y,D/2-.06],[W/2+.06,y,-D/2],'#c38d58',INOX); }); } },
  ventilatore:{ n:'Ventilatore a piantana', cat:'Clima', w:.42, d:.42, h:1.25, c:'#f2f2f0', draw:(g,W,D,H,C) => {
    fcyl(g,.17,.03,0,0,0,'#cfd2d4'); rod(g,.018,[0,0,0],[0,H-.22,0],'#cfd2d4'); fbox(g,.09,.1,.14,0,H-.27,-.06,C);
    const hd = new THREE.Group(); hd.position.set(0,H-.2,.04); g.add(hd);
    const cage = new THREE.Mesh(new THREE.TorusGeometry(.2,.008,6,32), fm('#cfd2d4')); hd.add(cage);
    fdisc(hd,.2,.002,0,0,-.03,C,{ transparent:true, opacity:.25, depthWrite:false }); fdisc(hd,.04,.05,0,0,0,C);
    for (let k=0;k<3;k++){ const p = new THREE.Group(); p.rotation.z = k*Math.PI*2/3; hd.add(p);
      const b = new THREE.Mesh(new THREE.SphereGeometry(1,12,6), fm('#a9c3d6',{ transparent:true, opacity:.85 })); b.scale.set(.06,.1,.008); b.position.y = .11; b.rotation.y = .3; p.add(b); } } },
  ventsoffitto:{ n:'Ventilatore a soffitto', cat:'Clima', w:1.3, d:1.3, h:.4, z:2.55, c:'#f2f1ee', draw:(g,W,D,H,C) => {
    fbox(g,.02,Math.max(.05, ceilH() - 2.55 - .12),.02,0,.12,0,C);
    fcyl(g,.1,.1,0,.02,0,C); const b = new THREE.Mesh(new THREE.SphereGeometry(.09,16,10,0,Math.PI*2,Math.PI/2,Math.PI/2), gm('#fff8ea','#ffd9a0',1.4,true)); b.position.y = .02; g.add(b);
    for (let k=0;k<4;k++){ const a = k*Math.PI/2, bl = fbox(g,W/2-.1,.012,.13,Math.cos(a)*(W/4+.05),.08,Math.sin(a)*(W/4+.05),'#b08a62'); bl.rotation.y = -a; } } },
  deumidificatore:{ n:'Deumidificatore', cat:'Clima', w:.35, d:.25, h:.6, c:ARIA, draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W-.06,.2,.01,0,.06,D/2+.002,'#d9e4ec',{ transparent:true, opacity:.6 });
    for (let k=0;k<5;k++) fbox(g,W-.08,.008,.02,0,H-.02,-D/2+.04+k*.04,shade(C,.8));
    gbox(g,.05,.02,.004,0,H-.1,D/2+.004,gm('#d6f5ff','#5fd0ff',1.1,false)); } },
  termoarredo:{ n:'Scaldasalviette', cat:'Clima', w:.5, d:.08, h:1.2, z:.2, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    [-1,1].forEach(s => fcyl(g,.018,H,s*(W/2-.02),0,0,C,{ roughness:.3 }));
    for (let k=0;k<14;k++){ const y = .05 + k*(H-.1)/13 + (k>8 ? .06 : 0); if (y > H-.03) continue; const r = rod(g,.011,[-W/2+.02,y,.0],[W/2-.02,y,.0],C,{ roughness:.3 }); }
    fbox(g,W*.6,.2,.02,0,H*.6,.03,'#c9d8e0',{ roughness:1 }); } },
  radiatoreart:{ n:'Termosifone', cat:'Clima', w:.9, d:.1, h:.65, z:.12, c:'#f4f4f2', draw:(g,W,D,H,C) => {
    const n = Math.max(3, Math.round(W/.08)); for (let k=0;k<n;k++) fbox(g,W/n-.012,H,D,-W/2+(k+.5)*W/n,0,0,C,{ roughness:.4 });
    fcyl(g,.02,.06,-W/2-.03,.0,0,'#c9ccd0',INOX); } },
  stufapellet:{ n:'Stufa a pellet', cat:'Clima', w:.5, d:.5, h:1, c:'#2b2b2d', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.5, metalness:.3 }); fbox(g,W-.14,.35,.01,0,.35,D/2+.002,'#141416',{ roughness:.1 });
    gbox(g,W-.22,.12,.008,0,.38,D/2-.01,gm('#ffb060','#ff7a22',2.2,true)); fbox(g,W,.03,D,0,H-.03,0,'#3c3c3f'); } },
  /* piante */
  limone:   { n:'Limone in vaso', cat:'Piante', w:.7, d:.7, h:1.5, c:'#3d6e32', draw:(g,W,D,H,C) => {
    pot(g,W*.34,W*.28,.42,'#b2633e'); rod(g,.035,[0,.4,0],[0,H*.5,0],'#5c4a3a');
    for (let i=0;i<10;i++){ const a = i*2.4, r = W*(.08+.22*((i*37)%10)/10), y = H*(.58+.3*((i*53)%10)/10);
      const s = new THREE.Mesh(new THREE.IcosahedronGeometry(.13,0), fm(shade(C,i%2 ? 1 : 1.12),{ roughness:.7 })); s.position.set(Math.cos(a)*r, y, Math.sin(a)*r); s.castShadow = true; g.add(s); }
    for (let i=0;i<7;i++){ const a = i*1.9+.4; fsph(g,.04,Math.cos(a)*W*.3,H*(.58+.06*(i%4)),Math.sin(a)*W*.3,'#f2c62b'); } } },
  cactus:   { n:'Cactus', cat:'Piante', w:.35, d:.35, h:1, c:'#4c7d4a', draw:(g,W,D,H,C) => {
    pot(g,.15,.12,.25,'#c9b49a'); const m = { roughness:.8 };
    fcyl(g,.07,H-.4,0,.25,0,C,m); fsph(g,.07,0,H-.15,0,C);
    fcyl(g,.045,.25,.12,.55,0,C,m); fsph(g,.045,.12,.8,0,C); rod(g,.04,[0,.5,0],[.12,.55,0],C,m);
    fcyl(g,.04,.18,-.11,.45,.02,C,m); fsph(g,.04,-.11,.63,.02,C); rod(g,.035,[0,.42,0],[-.11,.45,.02],C,m); } },
  sansevieria:{ n:'Sansevieria', cat:'Piante', w:.35, d:.35, h:.85, c:'#3e6b3a', draw:(g,W,D,H,C) => {
    pot(g,.15,.13,.3,'#2f2f31');
    for (let i=0;i<13;i++){ const a = i*2.4, r = .015+.07*((i*37)%10)/10, h = (H-.32)*(.55+.45*((i*53)%10)/10);
      blade(g,[Math.cos(a)*r,.28,Math.sin(a)*r],a,1.32 + .18*((i*71)%10)/10,h,.07,'lama',.04,i%3 ? C : '#7e9a4f'); } } },
  ricadente:{ n:'Pianta ricadente (sospesa)', cat:'Piante', w:.4, d:.4, h:.7, z:1.5, c:'#4f8f3d', draw:(g,W,D,H,C) => {
    pot(g,.14,.1,.18,'#f1ece2'); [0,2.1,4.2].forEach(a => rod(g,.003,[Math.cos(a)*.13,.18,Math.sin(a)*.13],[0,Math.max(.4, ceilH()-1.5),0],'#d8c9a8'));
    for (let s=0;s<7;s++){ const a = s*.9; for (let k=0;k<6;k++){ const r = .12+k*.015, y = .16-k*.1;
      const q = minuto(g,FOGLIOLINA,Math.cos(a)*r,y,Math.sin(a)*r,k%2 ? C : shade(C,1.2)); q.scale.set(.035,.025,.035); q.rotation.set(.3,a,0); } } } },
  fioriera: { n:'Fioriera con lavanda', cat:'Piante', w:1, d:.35, h:.75, c:'#8a6bb8', draw:(g,W,D,H,C) => {
    fbox(g,W,.4,D,0,0,0,'#7c6a58',{ roughness:.95 }); fbox(g,W-.04,.02,D-.04,0,.38,0,'#3e3226');
    const n = Math.round(W*D*120);
    for (let i=0;i<n;i++){ const x = -W/2+.05+((i*.618)%1)*(W-.1), z = -D/2+.05+((i*.382+.13)%1)*(D-.1), h = .18+.14*((i*53)%10)/10, lx = ((i*7)%5-2)*.012;
      minuto(g,new THREE.CylinderGeometry(.004,.004,h,3,1,true),x+lx/2,.4+h/2,z,'#6c8a5a').rotation.z = -Math.atan2(lx,h); minuto(g,new THREE.CylinderGeometry(.008,.014,.08,5,1,true),x+lx,.44+h,z,i%3 ? C : shade(C,1.15)); }
    for (let i=0;i<Math.round(W*8);i++) minuto(g,new THREE.SphereGeometry(.06,7,5),-W/2+.08+((i*.618)%1)*(W-.16),.44,-D/2+.08+((i*.41)%1)*(D-.16),'#5f7d4f'); } },
  bonsai:   { n:'Piantina da tavolo', cat:'Piante', w:.2, d:.2, h:.3, z:.75, c:'#5e9a4c', draw:(g,W,D,H,C) => {
    pot(g,.07,.055,.1,'#d3c2ad'); for (let i=0;i<7;i++){ const a = i*2.4; leaf(g,Math.cos(a)*.04,.15+.03*(i%3),Math.sin(a)*.04,.03,.07,.012,Math.sin(a)*.5,-a,i%2 ? C : shade(C,1.15)); } } },
  /* luci */
  abatjour: { n:'Lampada da comodino', cat:'Illuminazione', w:.28, d:.28, h:.45, z:.5, c:'#efe6d6', draw:(g,W,D,H,C) => {
    fcyl(g,.07,.02,0,0,0,'#b08a5a',INOX); rod(g,.008,[0,0,0],[0,H-.18,0],'#b08a5a',INOX);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(.09,W/2,.2,20,1,true), gm(C,'#ffd9a0',.9,true)); s.position.y = H-.1; g.add(s); } },
  applique: { n:'Applique a parete', cat:'Illuminazione', w:.18, d:.12, h:.2, z:1.8, c:'#2a2a2c', draw:(g,W,D,H,C) => {
    fbox(g,.08,.12,.02,0,.04,-D/2+.01,C); rod(g,.008,[0,.1,-D/2+.02],[0,.1,D/2-.04],C);
    const s = new THREE.Mesh(new THREE.CylinderGeometry(.04,.055,.1,16,1,true), gm('#fbf6ec','#ffd9a0',1,true)); s.position.set(0,.1,D/2-.05); g.add(s); } },
  lampadarco:{ n:'Lampada ad arco', cat:'Illuminazione', w:1.5, d:.4, h:2, c:'#c9ccd0', draw:(g,W,D,H,C) => {
    fbox(g,.3,.06,.3,-W/2+.15,0,0,'#efece6',{ roughness:.3 });
    const N = 12; let prev = [-W/2+.15,.06,0];
    for (let k=1;k<=N;k++){ const t = k/N, x = -W/2+.15 + t*(W-.3), y = .06 + Math.sin(t*Math.PI*.75)*(H-.1); const p = [x, y, 0]; rod(g,.012,prev,p,C,INOX); prev = p; }
    const s = new THREE.Mesh(new THREE.SphereGeometry(.2,20,10,0,Math.PI*2,0,Math.PI/2), fm(C,{ metalness:.6, roughness:.3, side:THREE.DoubleSide })); s.position.set(prev[0],prev[1]-.12,0); g.add(s);
    const b = new THREE.Mesh(new THREE.SphereGeometry(.05,10,8), gm('#fff6e0','#ffcf8a',2,true)); b.position.set(prev[0],prev[1]-.1,0); g.add(b); } },
  striscialed:{ n:'Striscia LED', cat:'Illuminazione', w:2, d:.02, h:.02, z:2.6, c:'#ffe2b0', draw:(g,W,D,H,C) => {
    gbox(g,W,H,D,0,0,0,gm('#fff4e0',C,1.6,false)); } },
  /* bagno */
  piattodoccia:{ n:'Doccia walk-in', cat:'Bagno', w:1.4, d:.9, h:2, c:'#e9e6e1', n1:'piatto', c2:'#2a2a2c', n2:'rubinetteria', opts:{ box:{ n:'Box', v:[['walk','Walk-in vetro fisso'],['ang','Angolare scorrevole'],['nic','In nicchia con anta'],['scorr','In nicchia scorrevole']] }, lato:{ n:'Doccione', v:[['fondo','Sul muro di fondo'],['dx','Sul muro destro'],['sx','Sul muro sinistro']] } },
    draw:(g,W,D,H,C,C2,o) => shower(g,W,D,H,C,C2,o.box,o.lato) },
  cesto:    { n:'Cesto biancheria', cat:'Bagno', w:.4, d:.35, h:.6, c:'#c9b48f', draw:(g,W,D,H,C) => {
    const c = new THREE.Mesh(new THREE.CylinderGeometry(W/2,W/2-.03,H,18,1,true), fm(C,{ roughness:1, side:THREE.DoubleSide })); c.position.y = H/2; c.castShadow = true; g.add(c);
    fcyl(g,W/2-.03,.01,0,0,0,shade(C,.8)); fcyl(g,W/2+.005,.03,0,H-.03,0,shade(C,.8)); } },
  mobilebagno:{ n:'Colonna bagno', cat:'Bagno', w:.35, d:.3, h:1.7, c:'#f3f1ec', draw:(g,W,D,H,C) => {
    fbox(g,W,H,D,0,0,0,C,{ roughness:.4 }); fbox(g,W-.02,.006,.01,0,H*.45,D/2+.002,shade(C,.8)); fbox(g,.012,.12,.016,W/2-.05,H*.55,D/2+.006,'#9aa0a6',INOX); } },
  /* esterno */
  ombrellone:{ n:'Ombrellone', cat:'Esterno', w:2.6, d:2.6, h:2.45, c:'#e8dfcc', draw:(g,W,D,H,C) => {
    fbox(g,.45,.08,.45,0,0,0,'#6d6f72'); rod(g,.025,[0,.08,0],[0,H-.05,0],'#8a7058');
    const c = new THREE.Mesh(new THREE.ConeGeometry(W/2,.4,8,1,true), fm(C,{ roughness:1, side:THREE.DoubleSide })); c.position.y = H-.25; c.castShadow = true; g.add(c); } },
  divanoesterno:{ n:'Divano da esterno', cat:'Esterno', w:1.9, d:.85, h:.7, c:'#e9e4da', draw:(g,W,D,H,C) => {
    const k = '#5a5f66'; sbox(g,W,.32,D,0,.06,0,k,{ roughness:.8 }); sbox(g,W,H-.06,.12,0,.06,-D/2+.06,k,{ roughness:.8 });
    [-1,1].forEach(s => sbox(g,.12,.55-.06,D,s*(W/2-.06),.06,0,k,{ roughness:.8 }));
    sbox(g,W-.26,.14,D-.18,0,.38,.06,C,{ roughness:1 }); sbox(g,W-.3,.32,.14,0,.45,-D/2+.18,C,{ roughness:1 });
    LEGS4.forEach(p => fbox(g,.04,.06,.04,p[0]*(W/2-.06),0,p[1]*(D/2-.06),'#333')); } },
  idromassaggio:{ n:'Minipiscina idromassaggio', cat:'Esterno', w:2.1, d:2.1, h:.85, c:'#6d5a48', draw:(g,W,D,H,C) => {
    fbox(g,W,H-.06,D,0,0,0,C,{ roughness:.85 });
    [-1,1].forEach(s => { fbox(g,W+.04,.06,.2,0,H-.06,s*(D/2-.08),'#d9d5cf'); fbox(g,.2,.06,D+.04,s*(W/2-.08),H-.06,0,'#d9d5cf'); });
    fbox(g,W-.3,.01,D-.3,0,H-.035,0,'#66c6d8',{ transparent:true, opacity:.8, roughness:.05 });
    gbox(g,W-.36,.006,D-.36,0,H-.45,0,gm('#c8f2ff','#3fbbe0',.6,true)); } },
  lavatoio: { n:'Piletta da lavanderia', cat:'Esterno', w:.9, d:.6, h:.88, c:'#dedbd4', n1:'vasca', c2:'#b9b3a8', n2:'sostegni',
    opts:{ str:{ n:'Asse per strofinare', v:[['dx','A destra'],['sx','A sinistra'],['0','Senza']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* vasca unica e profonda, vuota davvero (il fondo si vede), su due spalle con un ripiano; rubinetto sul bordo dietro */
    const dep = Math.min(.36, H*.45), pietra = { roughness:.6 }, w = W-.12, d = D-.2, z = .04, y0 = H-dep;
    counter(g,W,D,dep,0,H,0,[[0,z,w,d]],C,pietra);
    fbox(g,W-.01,.04,D-.01,0,y0-.038,0,C,pietra);
    fcyl(g,.035,.004,o.str === 'dx' ? -w*.25 : (o.str === 'sx' ? w*.25 : 0),y0+.002,z,'#8f9499',INOX);
    [-1,1].forEach(s => fbox(g,.09,y0-.042,D-.1,s*(W/2-.1),0,-.02,C2,{ roughness:.85 }));
    fbox(g,W-.3,.03,D-.16,0,.16,-.03,C2,{ roughness:.85 });
    rod(g,.02,[0,y0-.04,z],[0,y0-.2,z],'#c9ccd0',INOX); rod(g,.02,[0,y0-.2,z],[0,y0-.2,-D/2+.01],'#c9ccd0',INOX);
    if (o.str !== '0'){
      /* asse scanalata: parte dal bordo davanti e scende verso il fondo della vasca */
      const aw = w*.42, giu = dep*.62, L = Math.hypot(d-.02, giu), a = new THREE.Group();
      fbox(a,aw,.025,L,0,-.025,0,C,pietra);
      const n = Math.floor((L-.06)/.035);
      for (let k=0;k<n;k++) fbox(a,aw-.04,.008,.014,0,0,-L/2+.04+k*.035,shade(C,.9),pietra);
      a.rotation.x = -Math.atan2(giu, d-.02); a.position.set((o.str === 'dx' ? 1 : -1)*(w/2-aw/2-.004), H-.02-giu/2, z); g.add(a);
    }
    const m = '#c9ccd0', r = -D/2+.07;
    fcyl(g,.026,.02,0,H,r,m,INOX); rod(g,.014,[0,H+.02,r],[0,H+.24,r],m,INOX); rod(g,.013,[0,H+.235,r],[0,H+.21,r+.2],m,INOX);
    rod(g,.012,[0,H+.215,r+.195],[0,H+.18,r+.195],m,INOX); rod(g,.007,[.02,H+.09,r],[.08,H+.11,r],m,INOX); } },
  docciaesterna:{ n:'Doccia da esterno', cat:'Esterno', w:.5, d:.5, h:2.2, c:'#b9bdc1', draw:(g,W,D,H,C) => {
    fbox(g,W,.04,D,0,0,0,'#a97e55'); rod(g,.02,[0,.04,-D/2+.06],[0,H-.05,-D/2+.06],C,INOX);
    rod(g,.015,[0,H-.05,-D/2+.06],[0,H-.05,.05],C,INOX); fcyl(g,.1,.015,0,H-.08,.05,C,INOX); } },
  amaca:    { n:'Poltrona sospesa', cat:'Esterno', w:1, d:1, h:1.95, c:'#d8cbb4', draw:(g,W,D,H,C) => {
    fcyl(g,.38,.04,0,0,0,'#2a2a2c'); rod(g,.025,[0,.04,0],[0,H-.05,0],'#2a2a2c'); rod(g,.02,[0,H-.05,0],[.3,H-.15,0],'#2a2a2c');
    const s = new THREE.Mesh(new THREE.SphereGeometry(.42,22,14,Math.PI*.85,Math.PI*1.3), fm(C,{ roughness:1, side:THREE.DoubleSide }));
    s.scale.y = 1.25; s.position.set(.3,.95,0); s.castShadow = true; g.add(s); rod(g,.006,[.3,H-.15,0],[.3,.95+.52,0],'#2a2a2c');
    fcyl(g,.3,.1,.3,.62,.04,'#efe9de',{ roughness:1 }); } },
  /* decorazioni */
  specchioterra:{ n:'Specchio da terra', cat:'Decorazioni e tessili', w:.6, d:.3, h:1.7, c:'#b08a5a', draw:(g,W,D,H,C) => {
    const m = new THREE.Group(); m.position.set(0,0,-D/2+.15); m.rotation.x = -.12; g.add(m);
    fbox(m,W,H,.03,0,0,0,C,INOX); fbox(m,W-.06,H-.06,.01,0,.03,.016,'#c4ccd2',{ metalness:.3, roughness:.12 }); } },
  vasodeco: { n:'Vaso decorativo', cat:'Decorazioni e tessili', w:.3, d:.3, h:.7, c:'#d8cfc2', draw:(g,W,D,H,C) => {
    const pts = [[.0,0],[.1,0],[.14,.15],[.15,.35],[.08,.55],[.06,H]].map(p => new THREE.Vector2(p[0],p[1]));
    const v = new THREE.Mesh(new THREE.LatheGeometry(pts,20), fm(C,{ roughness:.6 })); v.castShadow = true; g.add(v);
    for (let i=0;i<5;i++){ const a = i*1.3; rod(g,.004,[0,H-.05,0],[Math.cos(a)*.15,H+.3+.1*(i%2),Math.sin(a)*.15],'#c9b58d'); } } },
  cuscinoterra:{ n:'Cuscini da terra', cat:'Decorazioni e tessili', w:1, d:.6, h:.18, c:'#b67e5c', draw:(g,W,D,H,C) => {
    const a = fbox(g,.55,H,.55,-W/2+.3,0,0,C,{ roughness:1 }); a.rotation.y = .2; const b = fbox(g,.45,H*.9,.45,W/2-.24,0,.05,shade(C,1.25),{ roughness:1 }); b.rotation.y = -.3; } },
  orologio:{ n:'Orologio da parete', cat:'Decorazioni e tessili', w:.4, d:.04, h:.4, z:1.9, c:'#f4f2ec', draw:(g,W,D,H,C) => {
    fdisc(g,W/2,D,0,H/2,0,'#2a2a2c'); fdisc(g,W/2-.02,D,0,H/2,.004,C);
    fbox(g,.012,.13,.006,0,H/2,D/2+.006,'#1b1b1d'); const m = fbox(g,.01,.1,.006,0,H/2,D/2+.01,'#1b1b1d'); m.rotation.z = -1.1; m.position.x = .045; } },
  /* animali */
  tiragraffi:{ n:'Tiragraffi per gatti', cat:'Animali', w:.55, d:.5, h:1.4, c:'#d9cbb3', draw:(g,W,D,H,C) => {
    fbox(g,W,.05,D,0,0,0,C,{ roughness:1 }); const sisal = '#c2a878';
    fcyl(g,.05,.56,-.12,.045,-.1,sisal,{ roughness:1 }); fcyl(g,.05,.86,.14,.045,.1,sisal,{ roughness:1 });
    fbox(g,.4,.04,.35,-.05,.6,-.05,C,{ roughness:1 }); fbox(g,.38,.05,.3,.08,.9,.08,C,{ roughness:1 });
    fcyl(g,.045,.46,.08,.945,.08,sisal,{ roughness:1 }); fcyl(g,.2,.06,.08,H-.06,.08,C,{ roughness:1 }); fsph(g,.04,-.2,.5,-.1,'#e86a5a'); } },
  lettiera:{ n:'Lettiera chiusa', cat:'Animali', w:.55, d:.42, h:.42, c:'#c3c6c9', draw:(g,W,D,H,C) => {
    /* vaschetta scura, cupolino arrotondato con l'apertura davanti, maniglia e filtro sopra */
    sbox(g,W,.15,D,0,0,0,shade(C,.6),{ roughness:.55 });
    sbox(g,W-.02,H-.16,D-.02,0,.14,0,C,{ roughness:.4 });
    fbox(g,.22,.17,.012,0,.15,D/2-.006,'#2a2c2f',{ roughness:.6 });
    fbox(g,.24,.012,.014,0,.32,D/2-.004,shade(C,.85));
    fbox(g,.16,.008,.1,0,H-.02,-.06,shade(C,.8));
    rod(g,.01,[-.08,H-.02,.06],[-.06,H+.03,.06],shade(C,.7)); rod(g,.01,[-.06,H+.03,.06],[.06,H+.03,.06],shade(C,.7)); rod(g,.01,[.06,H+.03,.06],[.08,H-.02,.06],shade(C,.7)); } },
  cuccia:   { n:'Cuccia / cuscino', cat:'Animali', w:.6, d:.5, h:.16, c:'#8a7a6c', draw:(g,W,D,H,C) => {
    const t = new THREE.Mesh(new THREE.TorusGeometry(.2,.07,10,24), fm(C,{ roughness:1 })); t.rotation.x = Math.PI/2; t.scale.set(W/.54,D/.54,1); t.position.y = .08; t.castShadow = true; g.add(t);
    fcyl(g,.2,.05,0,0,0,shade(C,1.25),{ roughness:1 }).scale.set(W/.5,1,D/.5); } },
  ciotole:  { n:'Ciotole', cat:'Animali', w:.35, d:.18, h:.07, c:'#c9ccd0', draw:(g,W,D,H,C) => {
    fbox(g,W,.015,D,0,0,0,'#e86a5a'); [-1,1].forEach(s => { const b = new THREE.Mesh(new THREE.CylinderGeometry(.07,.055,H-.015,18), fm(C,INOX)); b.position.set(s*W/4,(H-.015)/2+.015,0); g.add(b); fcyl(g,.055,.005,s*W/4,H-.02,0,s<0 ? '#7a5638' : '#a8d4e6'); }); } }
};
Object.assign(FURN, FURN2, ARREDI_CASA, ARREDI_SERVIZIO, ARREDI_CUCINA, ARREDI_NUOVI);
/* mobili di cucina di cui si scelgono i materiali: le parti, e in che campo sta il colore di ognuna */
const BASI = { maniglie:true, zoccolo:true }, SCHIENALE = { n:'Schienale', v:Object.keys(SCHIENALI).sort((a, b) => (b === '0' ? 1 : 0) - (a === '0' ? 1 : 0)).map(k => [k, SCHIENALI[k]]) };
['cucina','basecassetti','baselavello','basecottura'].forEach(k => { FURN[k].opts.sch = SCHIENALE; });
['basecassetti','basecottura'].forEach(k => conFiniture(FURN[k], { ante:'col', piano:'col2' }, BASI));
['cucina','penisola','baselavello'].forEach(k => conFiniture(FURN[k], { ante:'col', piano:'col2', lav:'col3' }, BASI));
['frigoincasso','colonnaforni'].forEach(k => { if (FURN[k]) conFiniture(FURN[k], { ante:'col' }, BASI); }); if (FURN.soprafrigo) conFiniture(FURN.soprafrigo, { ante:'col' }, { stile:true }); ['pensile','colonnaforno'].forEach(k => conFiniture(FURN[k], { ante:'col' }, { maniglie:true }));
conFiniture(FURN.pensilevetro, { ante:'col' }); conFiniture(FURN.pensilegiorno, { str:'col' }, { primo:'noce' }); conFiniture(FURN.penisolamarmo, { piano:'col' });
['dispensa','baseangolo','isola','mensolacucina','credenza'].forEach(k => { const d = FURN[k]; if (d) conFiniture(d, d.parti, d.con); });
/* ordine delle categorie nel catalogo (per tipo di arredo, non per stanza) */
const CATS = ['Divani e sedute','Tavoli e scrivanie','Letti','Armadi e contenitori','TV e multimedia','Cucina','Elettrodomestici','Clima',
  'Illuminazione','Piante','Bagno','Esterno','Decorazioni e tessili','Animali'];

/* Facce sovrapposte: molti arredi sono fatti di scatole che condividono una faccia (il bracciolo a filo
   del fianco del divano, le ante a filo del mobile…). Due facce nello stesso piano lampeggiano quando ci si muove
   («farfallio»), soprattutto sul telefono. Rimpicciolisco ogni scatola dopo la prima di pochi decimi di millimetro,
   un po’ diversi fra una e l’altra: a occhio non cambia niente, ma una faccia resta sempre davanti all’altra. */
const FACE_STEP = 0.001;
function separateFaces(g){
  let i = 0;
  g.traverse(o => {
    if (!o.isMesh || !o.geometry || !(o.geometry.type === 'BoxGeometry' || o.geometry.type === 'RoundedBoxGeometry')) return;
    const p = o.geometry.parameters, k = i++;
    if (!k) return;
    const e = FACE_STEP * (1 + (k - 1) % 7);
    const f = v => Math.max(0.5, (v - 2 * Math.min(e, v * 0.1)) / v);
    o.scale.x *= f(p.width * o.scale.x); o.scale.y *= f(p.height * o.scale.y); o.scale.z *= f(p.depth * o.scale.z);
  });
  return g;
}

export { anta, hob, ledCucina, CATS, FURN, GLOW, GLS, INOX, LEGS4, blade, bed, ceilH, counter, drawers, fbox, fcyl, fdisc, fm, fronte, fsph, furnOptions, gbox, gm, leaf, maniglia, pot, rod, sbox, separateFaces, shade, sink };
