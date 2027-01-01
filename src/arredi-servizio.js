import * as THREE from 'three';
import { INOX, LEGS4, anta, counter, fbox, fcyl, fdisc, fm, fronte, gbox, gm, maniglia, pot, rod, sbox, shade } from './furniture.js';
import { finAnte, finZoccolo } from './cucina.js';
import { legnoMat } from './materials.js';

/* ------------------------- Arredi di servizio ed esterni -------------------------
   Lavanderia, colonna forno con vano caffè, sopra-frigo, lavabo cannettato; palma nana, graticcio, orto e bancone per il
   terrazzo. furniture.js importa questo file e questo file usa i suoi attrezzi: solo dentro i disegni, mai qui fuori. */

const NERO = '#1b1c1e', OPACO = { roughness:.45 };
/* numeri a caso ma sempre gli stessi: una pianta non cambia foglie a ogni ricostruzione */
const caso = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
/** aggiunge una forma con ombra. c: colore o materiale */
function pezzo(g, geo, c, o){
  const m = new THREE.Mesh(geo, fm(c, o)); m.castShadow = m.receiveShadow = true; g.add(m); return m;
}
/** solido di rivoluzione da un profilo [[r,y],…]; sx, sz lo schiacciano in ovale */
function tornito(g, pts, n, x, y, z, c, o, sx = 1, sz = 1){
  const geo = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), n);
  geo.scale(sx, 1, sz); geo.translate(x, y, z); return pezzo(g, geo, c, o);
}
/** contorno in pianta (x, z) con gli angoli davanti arrotondati di r, e quelli dietro di rd */
function pianta(w, z0, z1, r, rd = 0){
  const s = new THREE.Shape(), x = w/2;
  s.moveTo(-x + rd, -z0); s.lineTo(x - rd, -z0); if (rd) s.absarc(x - rd, -z0 - rd, rd, Math.PI/2, 0, true);
  s.lineTo(x, -z1 + r); s.absarc(x - r, -z1 + r, r, 0, -Math.PI/2, true);
  s.lineTo(-x + r, -z1); s.absarc(-x + r, -z1 + r, r, -Math.PI/2, -Math.PI, true);
  s.lineTo(-x, -z0 - rd); if (rd) s.absarc(-x + rd, -z0 - rd, rd, Math.PI, Math.PI/2, true);
  return s;
}
/** la pianta alzata da y per h, con un filo di smusso b */
function alzata(g, s, y, h, b, c, o){
  const geo = new THREE.ExtrudeGeometry(s, { depth:h - 2*b, bevelEnabled:b > 0, bevelThickness:b, bevelSize:b, bevelOffset:-b, bevelSegments:2, curveSegments:6 });
  geo.rotateX(-Math.PI/2); geo.translate(0, y + b, 0); return pezzo(g, geo, c, o);
}

/* ---- foglie: tante in una forma sola, invece di centinaia di pezzi ---- */
const chioma = () => ({ p:/** @type {number[]} */ ([]), i:/** @type {number[]} */ ([]) });
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function punti(k, ...vs){ const n = k.p.length / 3; vs.forEach(v => k.p.push(v.x, v.y, v.z)); return n; }
/** foglia piegata lungo la nervatura: da a verso d (lungo len), larga w, con la pagina rivolta a u; cade: quanto scende la punta */
function foglia(k, a, d, u, len, w, cade = 0){
  const D = d.clone().normalize(), S = D.clone().cross(u); if (S.lengthSq() < 1e-6) S.set(1, 0, 0); S.normalize();
  const N = S.clone().cross(D), q = (t, s, n) => a.clone().addScaledVector(D, t*len).addScaledVector(S, s*w/2).addScaledVector(N, n*w).add(V(0, -cade*t*t*len, 0));
  /* piccola: basta un rombo piegato, due triangoli; le altre hanno due punti per lato */
  if (len < .1 || w / len < .15){ const n = punti(k, q(0,0,0), q(.45,.95,.16), q(1,0,0), q(.45,-.95,.16)); k.i.push(n,n+1,n+2, n,n+2,n+3); return; }
  const n = punti(k, q(0,0,0), q(.28,.86,.16), q(.64,.8,.16), q(1,0,0), q(.64,-.8,.16), q(.28,-.86,.16));
  k.i.push(n,n+1,n+2, n,n+2,n+3, n,n+3,n+4, n,n+4,n+5);
}
/** ago o filo d'erba: un triangolo solo */
function ago(k, a, d, len, w){
  const D = d.clone().normalize(), S = V(-D.z, 0, D.x).normalize().multiplyScalar(w/2), n = punti(k, a.clone().sub(S), a.clone().add(S), a.clone().addScaledVector(D, len));
  k.i.push(n,n+1,n+2);
}
/** tralcio: un tubicino a tre facce lungo i punti pt, da r0 a r1 */
function tralcio(k, pt, r0, r1){
  let b = 0; pt.forEach((q, j) => { const R = r0+(r1-r0)*j/(pt.length-1), n = punti(k, ...[0,1,2].map(e => V(q[0]+Math.cos(e*2.094)*R, q[1], q[2]+Math.sin(e*2.094)*R)));
    if (j) for (let e = 0; e < 3; e++){ const f = (e+1)%3; k.i.push(b+e,n+e,n+f, b+e,n+f,b+f); } b = n; });
}
/** normali che escono dal centro c, e ogni triangolo girato verso fuori */
function tonda(geo, c){
  const p = geo.attributes.position, n = geo.attributes.normal, x = geo.index, q = [V(0,0,0),V(0,0,0),V(0,0,0)];
  for (let i = 0; i < p.count; i++){ q[0].fromBufferAttribute(p,i).sub(c).normalize(); n.setXYZ(i,q[0].x,q[0].y,q[0].z); }
  for (let i = 0; i < x.count; i += 3){ q.forEach((v, k) => v.fromBufferAttribute(p,x.getX(i+k))); const f = q[0].clone().sub(c);
    if (q[1].sub(q[0]).cross(q[2].sub(q[0])).dot(f) < 0){ const t = x.getX(i+1); x.setX(i+1,x.getX(i+2)); x.setX(i+2,t); } }
}
/** la chioma diventa un pezzo; dentro = [larghezza, altezza, profondità]: se sporge si stringe quanto basta */
function posa(g, k, c, dentro, o){
  if (!k.p.length) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(k.p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(k.p.length / 3 * 2), 2)); geo.setIndex(k.i);
  if (dentro){
    let [x, y, z] = [0, 0, 0]; for (let i = 0; i < k.p.length; i += 3){ x = Math.max(x, Math.abs(k.p[i])); y = Math.max(y, k.p[i+1]); z = Math.max(z, Math.abs(k.p[i+2])); }
    geo.scale(Math.min(1, dentro[0]/2/x), Math.min(1, dentro[1]/y), Math.min(1, dentro[2]/2/z));
  }
  geo.computeVertexNormals(); return pezzo(g, geo, c, o || { roughness:.6, side:THREE.DoubleSide });
}
/** ventaglio di palma: lamine a raggiera attaccate alla base, da a verso d, con la pagina rivolta a u */
function ventaglio(k, a, d, u, len, r){
  const D = d.clone().normalize(), S = D.clone().cross(u).normalize(), N = S.clone().cross(D), n = 9, giro = 1.42;
  for (let j = 0; j < n; j++){
    const f = j / (n - 1) * 2 - 1, an = f * giro + (r() - .5) * .07, L = len * (1 - .2 * f * f) * (.93 + r() * .12);
    const R = D.clone().multiplyScalar(Math.cos(an)).addScaledVector(S, Math.sin(an)), T = N.clone().cross(R);
    const q = (t, s, h) => a.clone().addScaledVector(R, t*L).addScaledVector(T, s).addScaledVector(N, h + .16*t*L).add(V(0, -.24*t*t*t*L, 0));
    const w = L * .078, o = punti(k, q(.04,-.004,0), q(.04,0,0), q(.04,.004,0), q(.5,-w,w*.5), q(.5,0,0), q(.5,w,w*.5), q(.8,-w*.55,w*.25), q(.8,0,0), q(.8,w*.55,w*.25), q(1,0,0));
    for (const b of [0, 3]) k.i.push(o+b,o+b+1,o+b+3, o+b+1,o+b+4,o+b+3, o+b+1,o+b+2,o+b+4, o+b+2,o+b+5,o+b+4);
    k.i.push(o+6,o+7,o+9, o+7,o+8,o+9);
  }
}

/* ---- pezzi comuni ---- */
/** rubinetto nero alto con la leva: canna dritta e bocca che si sporge di lb */
function rubinetto(g, x, y, z, h, lb){
  fcyl(g,.023,.008,x,y,z,NERO,OPACO); fcyl(g,.015,h,x,y,z,NERO,OPACO);
  const b = new THREE.CylinderGeometry(.0115,.0115,lb + .012,14); b.rotateX(Math.PI/2); b.translate(x, y+h-.022, z+lb/2+.002); pezzo(g,b,NERO,OPACO);
  fcyl(g,.0095,.02,x,y+h-.046,z+lb-.004,NERO,OPACO); rod(g,.0055,[x+.012,y+h*.42,z],[x+.06,y+h*.42+.018,z],NERO,OPACO);
}
/** barattolo di ceramica con il tappo di legno */
function barattolo(g, x, y, z, r, h, c){
  tornito(g,[[.001,0],[r*.9,0],[r,.01],[r,h*.82],[r*.9,h*.9],[.001,h*.9]],20,x,y,z,c,{ roughness:.4 });
  const t = new THREE.CylinderGeometry(r*.8,r*.8,h*.16,20); t.translate(x,y+h*.92,z); pezzo(g,t,legnoMat('fume'));
}
/** tazzina */
function tazza(g, x, y, z, c){
  tornito(g,[[.001,0],[.02,0],[.032,.018],[.036,.055],[.032,.055],[.028,.022],[.001,.014]],18,x,y,z,c,{ roughness:.3 });
  const m = new THREE.TorusGeometry(.015,.0035,6,12); m.rotateY(.5); m.translate(x+.04,y+.032,z-.02); pezzo(g,m,c,{ roughness:.3 });
}
/* il legno dentro i vani è più opaco: lì il cielo non arriva, e di taglio si specchierebbe azzurro */
let foderaMat = null;
function fodera(){ if (!foderaMat){ foderaMat = legnoMat('fume').clone(); foderaMat.roughness = 1; foderaMat.userData.legno = true; } return foderaMat; }
/** vano a giorno foderato di legno: fondo, fianchi, base e cielo si incastrano di 1 cm perché non resti luce fra i pezzi */
function vano(g, x, w, y0, y1, zf, zb, base = true){
  const l = fodera(), t = .02, d = zf - zb, z = (zf + zb)/2;
  fbox(g,w,y1-y0,.02,x,y0,zb+.01,l); [-1,1].forEach(s => fbox(g,t,y1-y0,d,x+s*(w/2-t/2),y0,z,l));
  if (base) fbox(g,w-.02,t,d-.004,x,y0,z,l,{ lungo:1 });
  fbox(g,w-.02,t,d-.004,x,y1-t,z,l,{ lungo:1 });
}
const LED = () => gm('#fff0d8','#ffcf8f',1.6,false);

export { barattolo, pezzo as solido, tazza, tornito, vano };
export const ARREDI_SERVIZIO = {
  lavanderia:{ n:'Armadio lavanderia', cat:'Elettrodomestici', w:1.8, d:.65, h:2.4, c:'#97a088', n1:'ante', draw:(g,W,D,H,C) => {
    /* tre moduli: colonna bucato (lavatrice e asciugatrice dietro l'anta), vano con il lavatoio, scope e detersivi */
    const k = Math.min(1, H/2.4), y0 = .08*k, yp = .9*k, yv = 1.55*k, u = W/1.8, zf = D/2-.02, in_ = shade(C,.42);
    const ante = { roughness:.5 }, G = .022, f = .006, x1 = -W/2+.66*u, x2 = x1+.72*u;
    fbox(g,W-.04,y0+.01,D-.09,0,0,-.03,'#17181a');
    const cassa = (a, b, y, h) => fbox(g,b-a,h,D-.022,(a+b)/2,y,-.011,in_);
    cassa(-W/2+.008,x1,y0,H-y0-.006); cassa(x2,W/2-.008,y0,H-y0-.006); cassa(x1-.01,x2+.01,y0,yp-.16-y0); cassa(x1-.01,x2+.01,yv,H-yv-.006);
    /* fianchi e cielo a vista del colore delle ante; la cassa scura resta 8 mm dentro */
    fbox(g,W-.02,.02,D-.012,0,H-.02,-.008,C,ante);
    [-1,1].forEach(s => fbox(g,.02,H-y0+.002,D-.004,s*(W/2-.01),y0,-.002,C,ante));
    const anta = (a, b, y, h) => fbox(g,b-a,h,.022,(a+b)/2,y,zf+.009,C,ante);
    anta(-W/2+.002,x1-G/2,y0+.004,H-y0-.004); anta(x2+G/2,W/2-.002,y0+.004,H-y0-.004);
    const xm = (x1+x2)/2;
    [[x1+G/2,xm-f/2],[xm+f/2,x2-G/2]].forEach(([a, b]) => { anta(a,b,y0+.004,yp-.062-y0); anta(a,b,yv+.008,H-yv-.008); });
    /* gole nere: in piedi fra i moduli, coricata sotto il piano */
    [x1,x2].forEach(x => fbox(g,G+.008,H-y0,.012,x,y0,zf-.004,'#17181a'));
    fbox(g,x2-x1,.03,.012,xm,yp-.066,zf-.006,'#17181a');
    /* il vano: noce scuro, piano chiaro con la vasca, striscia di luce */
    const zb = -D/2+.03, w = x2-x1+.004; vano(g,xm,w,yp-.05,yv+.003,zf+.012,zb,false);
    const vx = xm+.06*u, vz = .03, vw = Math.min(.45,w-.2), vd = Math.min(.38,D-.24), pi = '#ece6da', p = counter(g,w-.034,zf-zb-.012,.04,xm,yp,(zf+zb)/2+.014,[[vx-xm,vz-(zf+zb)/2-.014,vw,vd]],pi,{ roughness:.4 });
    p.castShadow = false;
    const vm = new THREE.Mesh(new THREE.BoxGeometry(vw+.034,.15,vd+.034), fm('#e2ddd2',{ roughness:.35, side:THREE.BackSide })); vm.position.set(vx,yp-.08,vz); vm.receiveShadow = true; g.add(vm);
    fcyl(g,.03,.004,vx,yp-.149,vz,'#8d9196',INOX);
    rubinetto(g,vx,yp,Math.max(zb+.05,vz-vd/2-.045),.27*k,.16);
    gbox(g,w-.09,.008,.016,xm,yv-.022,zf-.05,LED());
    const xb = x1+.085*u, zz = -.12; barattolo(g,xb,yp,zz,.044,.17*k,'#efe8dc'); barattolo(g,xb+.012,yp,zz+.115,.036,.12*k,'#b7bcab');
    /* asciugamani piegati */
    const ta = Math.min(.17,w*.24); sbox(g,ta,.034,.2,x1+.03+ta/2,yp,.17,'#e9e1d2'); sbox(g,ta-.008,.032,.19,x1+.03+ta/2,yp+.032,.17,'#858770');
  } },

  colonnaforni:{ n:'Colonna forno', cat:'Cucina', w:.6, d:.6, h:2.4, c:'#d8d2c6', n1:'ante',
    opts:{ va:{ n:'Sopra il forno', v:[['','Macchina del caffè'],['mic','Microonde da incasso']] } }, draw:(g,W,D,H,C,C2,o) => {
    const a = finAnte(C,o.ma), zo = finZoccolo(o,a), k = H/2.4, Y = v => v*k, z = D/2-.01, fianco = a.c.isMaterial ? a.c : shade(a.base,.85), oc = a.c.isMaterial ? undefined : a.o;
    fbox(g,W-.02,Y(.1)+.01,D-.08,0,0,-.04,zo.c,zo.o);
    /* due fianchi interi, sotto e sopra il vano due casse chiuse */
    [-1,1].forEach(s => fbox(g,.022,H-Y(.1),D-.022,s*(W/2-.011),Y(.1),-.011,fianco,oc));
    fbox(g,W-.02,Y(1.312)-Y(.1),D-.034,0,Y(.1),-.017,fianco,oc); fbox(g,W-.02,H-Y(1.788),D-.034,0,Y(1.788),-.017,fianco,oc);
    [.1,.4].forEach(y => fronte(g,W-.006,Y(.3)-.006,W*.5,0,Y(y)+.003,z,Y(y+.27),a,o,1));
    /* forno: cornice, comandi con il display, porta di vetro e barra nera */
    const fy = Y(.703), fh = Y(.597), hc = Y(.105);
    fbox(g,W-.008,fh,.022,0,fy,z,'#1d1d1f',{ roughness:.35, metalness:.3 });
    fbox(g,W-.03,hc-.012,.006,0,fy+fh-hc+.002,z+.012,'#0c0d0f',{ roughness:.12 });
    gbox(g,.09,.022,.003,0,fy+fh-hc/2-.014,z+.0165,gm('#ffe9cf','#ffc98a',.9,false));
    [-1,1].forEach(s => { fdisc(g,.02,.022,s*W*.33,fy+fh-hc/2-.002,z+.022,'#2b2c2f',{ metalness:.5, roughness:.35 }); });
    fbox(g,W-.03,fh-hc-.024,.01,0,fy+.012,z+.013,'#0b0c0d',{ roughness:.08, metalness:.2 });
    fbox(g,W*.68,(fh-hc)*.56,.003,0,fy+(fh-hc)*.16,z+.0195,'#1a1614',{ roughness:.05, metalness:.2 });
    const by = fy+fh-hc-.05; [-1,1].forEach(s => fbox(g,.012,.012,.03,s*(W/2-.075),by,z+.028,NERO,OPACO));
    const br = new THREE.CylinderGeometry(.008,.008,W-.1,12); br.rotateZ(Math.PI/2); br.translate(0,by+.006,z+.044); pezzo(g,br,NERO,OPACO);
    const alto = y => {      /* anta in alto: con la gola si apre dal bordo sotto */
      const go = o.man === 'gola' || o.man === 'golac'; if (go) fbox(g,W-.004,.03,.012,0,y,z-.006,o.man === 'gola' ? '#17181a' : '#c3c7cb',o.man === 'golac' ? INOX : OPACO);
      anta(g,W-.006,H-y-.004-(go ? .022 : 0),0,y+(go ? .022 : 0),z,a,o); maniglia(g,W*.5,.012,.02,0,y+.04,z+.02,o); };
    if (o.va === 'mic'){
      /* microonde da incasso, della stessa serie del forno: porta di vetro, maniglia in alto, comandi a destra */
      const y0 = Y(1.304), h = Y(.39), pw = (W-.03)*.74, px = -(W-.03)/2+pw/2;
      fbox(g,W-.02,Y(1.8)-y0,D-.034,0,y0,-.017,fianco,oc); fbox(g,W-.008,h,.022,0,y0,z,'#1d1d1f',{ roughness:.35, metalness:.3 });
      fbox(g,pw,h-.03,.01,px,y0+.015,z+.013,'#0b0c0d',{ roughness:.08, metalness:.2 }); fbox(g,pw*.78,h*.52,.003,px,y0+h*.2,z+.0195,'#1a1614',{ roughness:.05, metalness:.2 });
      fbox(g,W-.03-pw-.008,h-.03,.006,(W-.03)/2-(W-.03-pw-.008)/2,y0+.015,z+.012,'#0c0d0f',{ roughness:.12 });
      const cx = (W-.03)/2-(W-.03-pw)/2; gbox(g,.07,.02,.003,cx,y0+h-.075,z+.0165,gm('#ffe9cf','#ffc98a',.9,false)); fdisc(g,.021,.022,cx,y0+h*.42,z+.022,'#2b2c2f',{ metalness:.5, roughness:.35 });
      const my = y0+h-.055; [-1,1].forEach(s => fbox(g,.012,.012,.03,px+s*(pw/2-.05),my,z+.028,NERO,OPACO)); const b = new THREE.CylinderGeometry(.008,.008,pw-.05,12); b.rotateZ(Math.PI/2); b.translate(px,my+.006,z+.044); pezzo(g,b,NERO,OPACO);
      alto(y0+h+.004); return;
    }
    /* vano caffè */
    const v0 = Y(1.305), v1 = Y(1.795), zb = -D/2+.1, wi = W-.036; vano(g,0,wi,v0,v1,D/2-.004,zb);
    gbox(g,W-.12,.008,.014,0,v1-.03,D/2-.06,LED());
    /* macchina del caffè: corpo, testa sporgente col gruppo, griglia e due tazze */
    const s = Math.min(1,(v1-v0-.1)/.39,W/.6), mx = -W*.13, zm = D/2-.25, yb = v0+.018, lu = { roughness:.3 };
    const cor = (w, h, d, x, y, zz, c, op) => fbox(g,w*s,h*s,d*s,mx+x*s,yb+y*s,zm+zz*s,c,op);
    cor(.24,.31,.2,0,0,-.06,'#161719',lu); cor(.24,.12,.16,0,.19,.075,'#161719',lu); cor(.24,.035,.17,0,0,.085,'#161719',lu);
    cor(.2,.006,.13,0,.034,.09,'#8f9499',INOX); cor(.2,.05,.006,0,.235,.157,'#2a2b2e',{ roughness:.12 });
    gbox(g,.05*s,.016*s,.003,mx,yb+.252*s,zm+.163*s,gm('#ffe9cf','#ffc98a',.9,false));
    fcyl(g,.03*s,.03*s,mx,yb+.165*s,zm+.09*s,'#9da2a7',INOX); [-1,1].forEach(q => fcyl(g,.005*s,.024*s,mx+q*.012*s,yb+.146*s,zm+.09*s,'#9da2a7',INOX));
    cor(.2,.006,.17,0,.308,-.06,'#8f9499',INOX);
    tazza(g,mx,yb+.041*s,zm+.09*s,'#efe8dc'); tazza(g,W*.22,yb,D/2-.17,'#efe8dc'); barattolo(g,W*.27,yb,D/2-.3,.045,.17*s,'#858770');
    alto(Y(1.8));
  } },

  soprafrigo:{ n:'Pensile sopra il frigo', cat:'Cucina', w:.8, d:.6, h:.56, z:1.84, c:'#d8d2c6', n1:'ante', draw:(g,W,D,H,C,C2,o) => {
    /* cassa profonda come le colonne, due ante e la gola nera sul bordo basso */
    const a = finAnte(C,o.ma), dw = W/2;
    fbox(g,W,H,D-.024,0,0,-.012,a.c.isMaterial ? a.c : shade(a.base,.85),a.c.isMaterial ? undefined : a.o);
    fbox(g,W-.006,.03,.01,0,.002,D/2-.02,'#17181a',OPACO);
    [-1,1].forEach(s => anta(g,dw-.006,H-.026,s*dw/2,.023,D/2-.01,a,o));
  } },

  lavabocannettato:{ n:'Lavabo su mobile cannettato', cat:'Bagno', w:.85, d:.46, h:.85, c:'#5a4032', n1:'mobile', c2:'#ece6da', n2:'piano e bacinella',
    opts:{ ma:{ n:'Finitura del mobile', v:[['','Tinta unita'],['fume','Rovere fumé'],['rovere','Rovere'],['noce','Noce']] } }, draw:(g,W,D,H,C,C2,o) => {
    const k = H/.85, a = finAnte(C,o.ma), y0 = .38*k, y1 = .78*k, ym = (y0+y1)/2, w = W-.02, d1 = D/2-.01, z0 = -D/2, p0 = .025, r = .055;
    /* contorno su cui poggiano le cannette: davanti, girando anche attorno ai due spigoli */
    const bw = w-p0, zb = d1-p0/2, arco = r*Math.PI/2, dritto = bw-2*r, L = 2*arco+dritto, n = Math.round(L/p0), p = L/n;
    const lungo = t => { let x, z, an;
      if (t < arco){ an = -Math.PI/2 + t/r; x = -bw/2+r+Math.sin(an)*r; z = zb-r+Math.cos(an)*r; }
      else if (t <= arco+dritto){ an = 0; x = -bw/2+r+t-arco; z = zb; }
      else { an = (t-arco-dritto)/r; x = bw/2-r+Math.sin(an)*r; z = zb-r+Math.cos(an)*r; }
      return [x, z, an]; };
    const cannette = (ya, yb) => {
      const P = [], N = [], U = [], I = [], S = 6, R = p/2;
      for (let j = 0; j < n; j++){
        const [x, z, an] = lungo((j+.5)*p), c = Math.cos(an), s = Math.sin(an), b = P.length/3;
        for (let q = 0; q <= S; q++){
          const t = -Math.PI/2 + q/S*Math.PI, l = Math.sin(t), f = Math.cos(t), px = x+(l*c+f*s)*R, pz = z+(-l*s+f*c)*R;
          for (const y of [ya, yb]){ P.push(px,y,pz); N.push(l*c+f*s,0,-l*s+f*c); U.push((j+(l+1)/2)*p,y); }
          if (q < S) I.push(b+2*q,b+2*q+2,b+2*q+1, b+2*q+1,b+2*q+2,b+2*q+3);
        }
        /* teste, sopra e sotto */
        for (const [y, ny, off] of [[ya,-1,0],[yb,1,1]]){
          const e = P.length/3; for (let q = 0; q <= S; q++){ const v = b+2*q+off; P.push(P[3*v],y,P[3*v+2]); N.push(0,ny,0); U.push(P[3*v],P[3*v+2]); }
          for (let q = 1; q < S; q++) ny > 0 ? I.push(e,e+q,e+q+1) : I.push(e,e+q+1,e+q);
        }
      }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P,3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N,3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(U,2)); geo.setIndex(I);
      pezzo(g,geo,a.c,a.o);
    };
    /* due cassettoni, uno sull'altro, con la fuga scura in mezzo */
    [[y0,ym-.004],[ym+.004,y1-.008]].forEach(q => { alzata(g,pianta(bw,z0+.002,zb+.001,r),q[0],q[1]-q[0],0,a.c,a.o); cannette(q[0],q[1]); });
    alzata(g,pianta(bw-.024,z0+.006,zb-.012,r-.01),y0+.01,y1-y0-.008,0,'#17130f');
    alzata(g,pianta(W,z0,D/2,r+.012),y1,.03*k,.004,C2,{ roughness:.38 });
    /* bacinella ovale dal bordo sottile, piletta e rubinetto nero */
    const y = .81*k, bl = Math.min(.46,W-.12), bd = Math.min(.32,D-.075), R = bl/2, h = .1*k, zc = D/2-bd/2-.012;
    tornito(g,[[.001,0],[R*.62,0],[R*.8,h*.18],[R*.94,h*.6],[R,h*.96],[R-.003,h],[R-.007,h*.97],[R*.9,h*.6],[R*.74,h*.27],[R*.5,h*.16],[.001,h*.13]],44,0,y,zc,C2,{ roughness:.25 },1,bd/bl);
    fcyl(g,.018,.005,0,y+h*.14,zc,NERO,OPACO);
    const zr = z0+.036; rubinetto(g,0,y,zr,.27*k,Math.min(.15,zc-zr+.02));
  } },

  chamerope:{ n:'Palma nana', cat:'Piante', w:.7, d:.7, h:1.3, c:'#6f8a5e', draw:(g,W,D,H,C) => {
    /* tre fusti corti e fibrosi nello stesso vaso, ognuno col suo ciuffo di ventagli */
    const r = caso(77), m = Math.min(W,D), hv = Math.min(.38,H*.3), s = Math.min(m/.7,(H-hv)/.92), a = chioma(), b = chioma(), gb = chioma();
    pot(g,m*.33/1.06,m*.26,hv,'#b9a88f');
    [[.18,.9,.075],[.3,3.1,.07],[.42,5.1,.05]].forEach(([h, az, d]) => {
      const inc = .2, dir = V(Math.cos(az)*Math.sin(inc),Math.cos(inc),Math.sin(az)*Math.sin(inc)), base = V(Math.cos(az)*d*s,hv-.04,Math.sin(az)*d*s), top = base.clone().addScaledVector(dir,(h+.04)*s);
      /* fusto: più grosso in cima, a scaglie */
      const L = h*s+.04, n = Math.max(3,Math.round(L/.05)), pr = [[.001,0]]; for (let i = 0; i < n; i++){ const q = i/n*L, f = (.036+.012*i/n)*s; pr.push([f*1.18,q+.004],[f*.92,q+L/n*.95]); } pr.push([.02*s,L+.012],[.001,L+.02]);
      const geo = new THREE.LatheGeometry(pr.map(q => new THREE.Vector2(q[0],q[1])),8); geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0,1,0),dir)); geo.translate(base.x,base.y,base.z); pezzo(g,geo,'#6b5a48',{ roughness:1 });
      for (let j = 0; j < 10; j++){
        /* fuori quasi coricati, in mezzo dritti */
        const q = j < 5 ? 0 : j < 8 ? 1 : 2, az2 = az + j*2.4 + r()*.3, el = [.5,.95,1.35][q] + (r()-.5)*.22, lg = [.15,.2,.22][q]*s*(.9+r()*.25);
        const d2 = V(Math.cos(az2)*Math.cos(el),Math.sin(el),Math.sin(az2)*Math.cos(el)), e = top.clone().addScaledVector(d2,lg), u = V(-Math.cos(az2)*Math.sin(el),Math.cos(el),-Math.sin(az2)*Math.sin(el));
        const lato = d2.clone().cross(u).normalize().multiplyScalar(.005*s), n0 = punti(gb,top.clone().sub(lato),top.clone().add(lato),top.clone().addScaledVector(u,-.007*s),e.clone().sub(lato),e.clone().add(lato),e.clone().addScaledVector(u,-.006*s));
        gb.i.push(n0,n0+1,n0+4, n0,n0+4,n0+3, n0+1,n0+2,n0+5, n0+1,n0+5,n0+4, n0+2,n0,n0+3, n0+2,n0+3,n0+5);
        ventaglio(j%2 ? a : b,e,d2,u,.235*s*(.9+r()*.2),r);
      }
    });
    /* le tre parti si stringono insieme, altrimenti i ventagli si staccano dai gambi */
    const tutti = a.p.concat(b.p,gb.p); let mx = 0, my = 0, mz = 0; for (let i = 0; i < tutti.length; i += 3){ mx = Math.max(mx,Math.abs(tutti[i])); my = Math.max(my,tutti[i+1]); mz = Math.max(mz,Math.abs(tutti[i+2])); }
    const fx = Math.min(1,W/2/mx), fy = Math.min(1,H/my), fz = Math.min(1,D/2/mz); [a,b,gb].forEach(q => { for (let i = 0; i < q.p.length; i += 3){ q.p[i] *= fx; q.p[i+1] *= fy; q.p[i+2] *= fz; } });
    posa(g,a,C); posa(g,b,shade(C,1.15)); posa(g,gb,shade(C,.9));
  } },

  palma:    { n:'Palma Kentia', cat:'Piante', w:.9, d:.9, h:1.8, c:'#3f7a3c', draw:(g,W,D,H,C) => {
    /* fronde lunghe che salgono dritte e poi ricadono ad arco, con le foglioline appaiate lungo il gambo */
    const m = Math.min(W,D), hv = Math.min(.36,H*.24), r = caso(311), a = chioma(), b = chioma(), n = 11; pot(g,m*.24,m*.18,hv,'#e9e5de');
    for (let i=0;i<n;i++){
      const q = i/n, az = i*2.4 + r()*.4, X = Math.cos(az), Z = Math.sin(az), giu = q < .4, alto = (H - hv)*(giu ? .62 + r()*.14 : .82 + r()*.14), fuori = m*(giu ? .46 : .24 + r()*.16), k = i%2 ? a : b;
      const cur = new THREE.QuadraticBezierCurve3(V(X*.02,hv-.03,Z*.02), V(X*fuori*.22,hv+alto*1.12,Z*fuori*.22), V(X*fuori*.86,hv+alto*(giu ? .6 : .8),Z*fuori*.86));
      const st = new THREE.TubeGeometry(cur,7,.006,3,false); pezzo(g,st,'#5d7a3a',{ roughness:.7 });
      for (let j=0;j<13;j++){ const t = .4 + .6*j/12, p = cur.getPoint(t), d = cur.getTangent(t), lato = V(-Z,0,X), len = m*.27*(1 - .5*Math.abs(t-.62)/.38);
        [-1,1].forEach(s => foglia(k,p,d.clone().multiplyScalar(.75).addScaledVector(lato,s),V(0,1,0),len,.03,.45)); }
    }
    /* dentro l'ingombro */
    const tutti = a.p.concat(b.p); let mx = 0, my = 0; for (let i=0;i<tutti.length;i+=3){ mx = Math.max(mx,Math.abs(tutti[i]),Math.abs(tutti[i+2])); my = Math.max(my,tutti[i+1]); }
    const f = Math.min(1,m/2/mx), fy = Math.min(1,H/my); g.children.slice(3).concat([]).forEach(o => o.geometry.scale(f,fy,f)); [a,b].forEach(q => { for (let i=0;i<q.p.length;i+=3){ q.p[i] *= f; q.p[i+1] *= fy; q.p[i+2] *= f; } });
    posa(g,a,C); posa(g,b,shade(C,1.15));
  } },
  olivo:    { n:'Ulivo in vaso', cat:'Piante', w:.9, d:.9, h:2, c:'#7f8f62', draw:(g,W,D,H,C) => {
    /* tronco storto che si divide in tre, chioma leggera di foglie strette: il verde sopra, l'argento sotto */
    const m = Math.min(W,D), hv = Math.min(.5,H*.25), r = caso(907), a = chioma(), b = chioma(), co = '#75675a', k0 = V(0,hv-.03,0), k1 = V(m*.07,H*.42,m*.03), rami = []; pot(g,m*.31,m*.24,hv,'#b9a88f');
    const tubo = (P, r0) => pezzo(g,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P),6,r0,6,false),co,{ roughness:1 });
    tubo([k0,V(-m*.05,(hv+H*.42)/2,-m*.02),k1],m*.05);
    for (let i=0;i<4;i++){ const az = i*1.57 + .5, e = V(Math.cos(az)*m*.24,H*(.66 + .07*(i%2)),Math.sin(az)*m*.24); tubo([k1.clone().add(V(0,-.02,0)),k1.clone().lerp(e,.5).add(V(0,H*.02,0)),e],m*.022); rami.push(e); }
    rami.push(V(m*.03,H*.76,0));
    rami.forEach((c, i) => { const R = m*(i === 4 ? .27 : .25);
      for (let j=0;j<38;j++){ const u = r()*2 - 1, az = r()*6.283, q = Math.sqrt(1-u*u), n = V(q*Math.cos(az),u*.85,q*Math.sin(az)), p = c.clone().addScaledVector(n,R*(.2 + .7*r())), d = n.clone().add(V(r()-.5,r()*.9-.1,r()-.5)).normalize();
        /* un rametto con le foglie appaiate */
        const lat = V(-d.z,0,d.x).normalize(); for (let z=0;z<4;z++) [-1,1].forEach(s => foglia((j+z)%3 ? a : b,p.clone().addScaledVector(d,z*.034),d.clone().multiplyScalar(.8).addScaledVector(lat,s),V(0,1,0),.095,.036,.1)); } });
    /* luce presa come da una chioma piena, non foglia per foglia: foglie così piccole altrimenti tremolano */
    [posa(g,a,C), posa(g,b,shade(C,1.18))].forEach(q => q && tonda(q.geometry,V(m*.03,H*.62,0)));
  } },

  graticcio:{ n:'Graticcio con rampicante', cat:'Esterno', w:1.6, d:.35, h:1.7, c:'#4f6f45', n1:'foglie', c2:'#cfc8bb', n2:'cassetta e telaio', draw:(g,W,D,H,C,C2) => {
    const hc = Math.min(.42,H*.4), le = { roughness:.8 }, t = .025, r = caso(4242);
    /* cassetta a doghe su due piedini, con la terra dentro */
    [-1,1].forEach(s => fbox(g,.05,.035,D-.04,s*(W/2-.12),0,0,shade(C2,.6)));
    fbox(g,W-.03,hc-.06,D-.03,0,.025,0,shade(C2,.5));
    const n = 3, dh = (hc-.03)/n; for (let i = 0; i < n; i++){ const y = .03+i*dh; [-1,1].forEach(s => { fbox(g,W,dh-.007,t,0,y,s*(D/2-t/2),C2,le); fbox(g,t,dh-.007,D-.03,s*(W/2-t/2),y,0,C2,le); }); }
    fbox(g,W-.04,.02,D-.04,0,hc-.055,0,'#3e3226',{ roughness:1 });
    /* telaio e listelli: uguali davanti e dietro */
    const y0 = hc-.08; [-1,1].forEach(s => fbox(g,.04,H-y0,.04,s*(W/2-.045),y0,0,C2,le)); fbox(g,W-.06,.04,.044,0,H-.041,0,C2,le);
    const nv = Math.max(2,Math.round((W-.13)/.12)), x0 = -W/2+.065, pv = (W-.13)/nv; for (let i = 1; i < nv; i++) fbox(g,.02,H-y0-.02,.018,x0+i*pv,y0,.007,C2,le);
    for (let i = 0; i < 3; i++) fbox(g,W-.1,.02,.018,0,hc+.09+i*(H-hc-.13)/3,-.011,C2,le);
    /* tralci che salgono ondeggiando; le foglie seguono i tralci, più rade verso l'alto */
    const k1 = chioma(), k2 = chioma(), fi = chioma(), nt = Math.max(4,Math.round(W*7)), ra = chioma(), alto = H-hc, xm = W/2-.05, zm = D/2-.012;
    for (let i = 0; i < nt; i++){
      const bx = -W/2+.07+(i+.5)*(W-.14)/nt, am = .05+r()*.07, fa = r()*6, su = [.97,.72,.9,.55,.82,1][i%6]*(.95+r()*.05), fr = 3+r()*3, x = q => Math.max(-xm,Math.min(xm,bx+Math.sin(fa+q*fr)*am*(.3+q)+(r()-.5)*.004)), z = q => Math.sin(fa*2+q*9)*.03, pt = [];
      for (let j = 0; j <= 9; j++){ const q = j/9*su; pt.push([x(q),hc-.05+q*(alto+.01),z(q)]); }
      tralcio(ra,pt,.0045,.002);
      const nf = Math.round(82*su*alto/1.28);
      for (let j = 0; j < nf; j++){
        const q = Math.pow((j+r())/nf,1.25)*su, y = hc-.04+q*alto, lat = r() < .5 ? -1 : 1, fo = 1-q*.45, a = V(x(q)+(r()-.5)*.17*fo,y,z(q)+lat*(.012+r()*.05*fo));
        const d = V((r()-.5)*1.7,.25-r()*.9,lat*(.25+r()*.5)), u = V((r()-.5)*.7,.55,lat);
        a.y = Math.min(a.y,H-.045); foglia(r() < .6 ? k1 : k2,a,d,u,.056+r()*.024,.036+r()*.01,.2);
      }
      /* fiorellini bianchi a cinque petali */
      for (let j = 0; j < 2; j++){ const q = (.15+r()*.8)*su, lat = (i+j)%2 ? 1 : -1, c = V(x(q)+(r()-.5)*.06,Math.min(H-.03,hc+q*alto),lat*Math.min(zm-.012,.088-.02*q)), o = punti(fi,c);
        for (let e = 0; e < 5; e++) [-.42,0,.42].forEach(v => { const an = e*1.2566+v+i, R = v ? .015 : .021; punti(fi,V(c.x+Math.cos(an)*R,c.y+Math.sin(an)*R,c.z+lat*.004)); });
        for (let e = 0; e < 5; e++) fi.i.push(o,o+1+3*e,o+2+3*e, o,o+2+3*e,o+3+3*e); }
    }
    const lim = [W,H,D-.004]; posa(g,ra,'#6a5a42',lim); posa(g,k1,C,lim); posa(g,k2,shade(C,1.28),lim); posa(g,fi,'#f6f3ea',lim,{ roughness:.7, side:THREE.DoubleSide });
  } },

  orto:{ n:'Orto aromatico rialzato', cat:'Esterno', w:1.2, d:.45, h:.85, c:'#b9a88f', n1:'legno', draw:(g,W,D,H,C) => {
    const k = H/.85, yb = .65*k, hv = .28*k, y0 = yb-hv, le = { roughness:.8 }, r = caso(911), fe = '#2a2a2c';
    /* gambe nere, vasca a doghe con il bordo, ripiano */
    LEGS4.forEach(p => fbox(g,.04,yb-.02,.04,p[0]*(W/2-.035),0,p[1]*(D/2-.035),fe,OPACO));
    fbox(g,W-.03,hv-.05,D-.03,0,y0+.01,0,shade(C,.45));
    const dh = (hv-.02)/3; for (let i = 0; i < 3; i++){ const y = y0+i*dh; [-1,1].forEach(s => { fbox(g,W-.012,dh-.007,.022,0,y,s*(D/2-.017),C,le); fbox(g,.022,dh-.007,D-.03,s*(W/2-.017),y,0,C,le); }); }
    [-1,1].forEach(s => { fbox(g,W,.022,.05,0,yb-.022,s*(D/2-.025),shade(C,1.12),le); fbox(g,.05,.022,D-.08,s*(W/2-.025),yb-.0225,0,shade(C,1.12),le); });
    const yr = .15*k; [-1,1].forEach(s => fbox(g,.03,.03,D-.1,s*(W/2-.035),yr-.03,0,fe,OPACO));
    const nd = Math.max(3,Math.round((D-.05)/.085)), pd = (D-.05)/nd; for (let i = 0; i < nd; i++) fbox(g,W-.03,.018,pd-.012,0,yr,-D/2+.025+(i+.5)*pd,C,le);
    const yt = yb-.035; fbox(g,W-.05,.03,D-.05,0,yt-.03,0,'#3e3226',{ roughness:1 });
    /* annaffiatoio: corpo tornito, collo, cipolla e manico */
    const s = Math.min(1,(y0-yr-.03)/.2), ax = W*.2, ay = yr+.016, col = '#6f7a68', me = { metalness:.35, roughness:.5 };
    tornito(g,[[.001,0],[.078,0],[.082,.008],[.074,.13],[.05,.152],[.046,.152],[.044,.14],[.001,.135]].map(q => [q[0]*s,q[1]*s]),24,ax,ay,0,col,me);
    rod(g,.011*s,[ax-.065*s,ay+.03*s,0],[ax-.2*s,ay+.155*s,0],col,me);
    const ro = new THREE.CylinderGeometry(.027*s,.011*s,.03*s,16); ro.rotateZ(.82); ro.translate(ax-.207*s,ay+.161*s,0); pezzo(g,ro,col,me);
    const ma = new THREE.TorusGeometry(.055*s,.006*s,8,18,Math.PI*1.15); ma.rotateZ(-Math.PI*.55); ma.translate(ax+.078*s,ay+.09*s,0); pezzo(g,ma,col,me);
    /* cinque aromatiche in fila. T = quanto spazio c'è sopra la terra */
    const T = H-yt, ps = (W-.1)/5, X = i => -W/2+.05+(i+.5)*ps, md = D/2-.06, giro = () => r()*Math.PI*2, rag = Math.min(ps*.5,md);
    const cupola = (kk, i, n, R, h, len, wid) => { for (let j = 0; j < n; j++){ const an = giro(), v = Math.acos(1-r()), sv = Math.sin(v), d = V(Math.cos(an)*sv,Math.cos(v),Math.sin(an)*sv), f = .35+Math.sqrt(r())*.65;
      foglia(kk[j%kk.length],V(X(i)+d.x*R*f,yt+Math.max(.006,d.y*h*f),d.z*R*f),V(d.x+(r()-.5)*.8,d.y*.5+.1+r()*.35,d.z+(r()-.5)*.8),V(d.x*.3,1,d.z*.3),len*(.75+r()*.45),wid,.25); } };
    const ba = chioma(), ba2 = chioma(), ti = chioma(), sa = chioma(), rm = chioma(), st = chioma(), ec = chioma();
    cupola([ba,ba2],0,150,rag*.78,T*.72,.052,.034);
    cupola([ti],1,250,rag*.9,T*.38,.027,.015);
    /* rosmarino: rametti dritti con gli aghi tutt'attorno */
    for (let j = 0; j < 15; j++){ const an = j*2.4, q = Math.sqrt(j/15)*rag*.45, h = T*(.68+r()*.3), a = V(X(2)+Math.cos(an)*q,yt,Math.sin(an)*q), e = V(a.x+Math.cos(an)*q*.55,yt+h,a.z+Math.sin(an)*q*.55); tralcio(st,[a,e].map(v => [v.x,v.y,v.z]),.003,.0015);
      for (let v = 3; v < 40; v++){ const p = a.clone().lerp(e,v/40), b = v*2.4+j; ago(rm,p,V(Math.cos(b),.8+v/50,Math.sin(b)),.034,.0075); } }
    cupola([sa],3,120,rag*.8,T*.62,.07,.026);
    /* erba cipollina: fili */
    for (let j = 0; j < 70; j++){ const an = giro(), q = Math.sqrt(r())*rag*.4, h = T*(.6+r()*.38), pe = .15+r()*.3, a = V(X(4)+Math.cos(an)*q,yt,Math.sin(an)*q), w = .0024, tx = -Math.sin(an)*w, tz = Math.cos(an)*w, P = (v, m) => V(a.x+Math.cos(an)*pe*h*v*v*.75+tx*m,yt+h*v,a.z+Math.sin(an)*pe*h*v*v*.75+tz*m);
      const o = punti(ec,P(0,-1),P(0,1),P(.55,-1),P(.55,1),P(1,0)); ec.i.push(o,o+1,o+3, o,o+3,o+2, o+2,o+3,o+4); }
    [[ba,'#6fa04a'],[ba2,'#82b058'],[ti,'#7d8c6a'],[rm,'#5f7d5a'],[st,'#6f6a4c'],[sa,'#9aa88a'],[ec,'#5d8a45']].forEach(([q, c]) => posa(g,q,c,[W,H,D]));
  } },

  bancoringhiera:{ n:'Bancone alla ringhiera', cat:'Esterno', w:1.8, d:.3, h:1.05, c:'#8f7a62', n1:'piano', c2:'#2a2a2c', n2:'struttura', draw:(g,W,D,H,C,C2) => {
    /* tre doghe con gli angoli esterni tondi */
    const sp = .035, f = .007, dw = (D-2*f)/3, y = H-sp, R = Math.min(.03,dw*.45), le = { roughness:.6 };
    const doga = (z0, z1, r, rd) => alzata(g,pianta(W,z0,z1,r,rd),y,sp,.003,C,le);
    doga(-D/2,-D/2+dw,.004,R); doga(-dw/2,dw/2,.004,.004); doga(D/2-dw,D/2,R,.004);
    /* due cavalletti di piatto 5 x 1 cm, chiusi sotto da un piede; una traversa li lega */
    const xl = W/2-.15, zl = D/2-.035, fe = { metalness:.4, roughness:.5 };
    [-1,1].forEach(s => { [-1,1].forEach(q => fbox(g,.05,y,.012,s*xl,0,q*zl,C2,fe)); fbox(g,.05,.012,D-.074,s*xl,y-.0125,0,C2,fe); fbox(g,.05,.012,D-.074,s*xl,0,0,C2,fe); fbox(g,.046,.04,D-.074,s*xl,.13,0,C2,fe); });
    fbox(g,2*xl,.036,.014,0,.132,0,C2,fe); fbox(g,2*xl,.03,.014,0,y-.036,0,C2,fe);
    /* due bicchieri di vetro satinato con l'aperitivo e un piattino di olive */
    [[-.27,-.02],[-.13,.045]].forEach(([x, z]) => { tornito(g,[[.001,0],[.028,0],[.031,.006],[.036,.1],[.033,.1],[.031,.08],[.001,.08]],20,x*W/1.8,H,z,'#cbd8d2',{ roughness:.15 }); fcyl(g,.0305,.005,x*W/1.8,H+.079,z,'#d9822f',{ roughness:.12 }); });
    const px = .16*W/1.8; tornito(g,[[.001,0],[.045,0],[.078,.014],[.075,.017],[.044,.006],[.001,.005]],26,px,H,0,'#efe8dc',{ roughness:.3 });
    const r = caso(5); for (let i = 0; i < 7; i++){ const s = new THREE.SphereGeometry(.0095,8,6); s.scale(1.25,1,1); const an = i*2.4, q = .009*Math.sqrt(i)*1.35; s.rotateY(r()*3); s.translate(px+Math.cos(an)*q,H+.0145,Math.sin(an)*q); pezzo(g,s,i%3 ? '#7d8048' : '#4b3f45',{ roughness:.35 }); }
  } }
};
