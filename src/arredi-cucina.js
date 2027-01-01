import * as THREE from 'three';
import { INOX, LEGS4, anta, ceilH, counter, fbox, fcyl, fdisc, fm, fronte, gbox, gm, hob, ledCucina, maniglia, rod, sbox, shade, sink } from './furniture.js';
import { contorno, giro, pezzo } from './arredi-casa.js';
import { finAnte, finPiano, finZoccolo } from './cucina.js';
import { solido, tazza, tornito, vano } from './arredi-servizio.js';
import { clamp } from './core.js';
import { legnoMat } from './materials.js';

/* Mobili di cucina in più: dispensa, angolo, isola, mensole, cucina a gas, banco da lavoro; e le cappe.
   parti e con dicono a furniture.js quali finiture hanno (conFiniture in cucina.js). */

const NERO = '#1b1c1e', OPACO = { roughness:.45 };
/** solido a tronco: rettangolo w0 × d0 alla quota y0, w1 × d1 alla quota y1, tutti e due con il retro in z */
function tronco(g, w0, d0, y0, w1, d1, y1, z, c, o){
  const q = (w, d, y) => [[-w/2,y,z],[w/2,y,z],[w/2,y,z+d],[-w/2,y,z+d]], a = q(w0, d0, y0), b = q(w1, d1, y1), pos = [];
  const faccia = (A, B, C, D) => pos.push(...A, ...B, ...C, ...A, ...C, ...D);
  for (let i = 0; i < 4; i++){ const j = (i + 1) % 4; faccia(a[j], a[i], b[i], b[j]); }
  faccia(a[0], a[1], a[2], a[3]); faccia(b[3], b[2], b[1], b[0]);
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); geo.computeVertexNormals();
  return pezzo(g, geo, fm(c, o));
}
/* stoviglie su un ripiano: pile di piatti, ciotole, bicchieri, barattoli */
const CERAMICA = ['#f1ede4', '#d9cfbe', '#a9b3a0', '#c98f6d'];
function stoviglie(g, x, y, z, w, h, s){
  let l = -w/2 + .03;
  for (let i = s; l < w/2 - .1; i++){
    const t = i % 4, c = CERAMICA[(i * 3 + s) % 4], q = { roughness:.35 };
    if (t === 0){ const r = Math.min(.105, w/2 - .02); if (l + 2*r > w/2) break; for (let k = 0; k < 4; k++) fcyl(g, r - .004*k, .008, x + l + r, y + k*.011, z, k % 2 ? '#f1ede4' : c, q); l += 2*r + .04; }
    else if (t === 1){ for (let k = 0; k < 3 && l + .08 < w/2; k++){ fcyl(g, .034, Math.min(.12, h * .5), x + l + .036, y, z + (k % 2 ? .05 : -.02), '#dfe6e4', { roughness:.15 }); l += .078; } l += .02; }
    else if (t === 2){ if (l + .13 > w/2) break; const v = new THREE.LatheGeometry([[.0005,.0],[.04,0],[.066,.03],[.072,.065],[.066,.065],[.045,.02],[.0005,.012]].map(p => new THREE.Vector2(p[0], p[1])), 18); pezzo(g, v, fm(c, q), x + l + .072, y, z); l += .18; }
    else { for (let k = 0; k < 2 && l + .1 < w/2; k++){ const a = Math.min(.17 - k*.04, h * .7); fcyl(g, .045, a, x + l + .047, y, z, k ? '#d9cfbe' : c, q); fcyl(g, .04, .016, x + l + .047, y + a, z, '#a9825a'); l += .1; } l += .03; }
  }
}
const LED = { n:'Luce sotto', v:[['0','No'],['1','Striscia LED']] };
const CAPPE = { n:'Modello', v:[['','A T con camino'],['cam','Camino lineare'],['ver','Vetro inclinato'],['inc','Nel pensile'],['mur','In muratura']] };

export const ARREDI_CUCINA = {
  dispensa:{ n:'Dispensa a colonna', cat:'Cucina', w:.9, d:.6, h:2.4, c:'#7a6a5d', n1:'ante', parti:{ ante:'col' }, con:{ maniglie:true, zoccolo:true },
    opts:{ mod:{ n:'Interno', v:[['ante','Tutta chiusa'],['vet','Vetrina in alto'],['gio','Vano a giorno al centro']] }, led:{ n:'Luce dentro', v:[['0','No'],['1','Striscia LED']] } },
    luci:(W,D,H,o) => o.led === '1' && o.mod !== 'ante' ? [{ x:0, y:H - (o.mod === 'vet' ? .05 : .92), z:D/2 - .08, len:W - .1, dir:[0,-1,0], lm:150 * W }] : [], draw:(g,W,D,H,C,C2,o) => {
    const a = finAnte(C,o.ma), zo = finZoccolo(o,a), z = D/2-.01, n = Math.max(1,Math.round(W/.5)), dw = W/n, fi = a.c.isMaterial ? a.c : shade(a.base,.85), oc = a.c.isMaterial ? undefined : a.o, t = .02;
    fbox(g,W-.02,.11,D-.08,0,0,-.04,zo.c,zo.o);
    const file = (y0, y1) => { for (let k=0;k<n;k++){ const x = -W/2+(k+.5)*dw; fronte(g,dw-.006,y1-y0-.006,dw*.5,x,y0+.003,z,y0 < 1 ? y1-.05 : y0+.03,a,o,1); } };
    const yb = o.mod === 'gio' ? Math.min(.9,H*.4) : H*.52, yt = o.mod === 'gio' ? H-.86 : H;
    fbox(g,W,yb-.1,D-.022,0,.1,-.011,fi,oc); file(.1,yb);
    if (o.mod === 'ante'){ fbox(g,W,H-yb,D-.022,0,yb,-.011,fi,oc); file(yb,H); return; }
    /* la parte aperta: cassa, ripiani e provviste */
    const y0 = yb, y1 = o.mod === 'gio' ? yt : H, l = o.mod === 'gio' ? legnoMat('rovere') : fi, r = Math.max(1,Math.round((y1-y0)/.38)), dy = (y1-y0-t)/r;
    [-1,1].forEach(s => fbox(g,t,y1-y0,D-.024,s*(W/2-t/2),y0,-.012,l)); fbox(g,W-2*t+.004,y1-y0,.012,0,y0,-D/2+.02,l);
    for (let k=0;k<=r;k++) fbox(g,W-2*t+.004,t,D-.05,0,y0+k*dy,-.012,l); for (let k=0;k<r;k++) stoviglie(g,0,y0+k*dy+t,-.04,W-.08,dy-.04,k+1);
    if (o.led === '1') ledCucina(g,W-.1,0,y1-.034,D/2-.08,o);
    if (o.mod === 'gio'){ if (yt < H-.1){ fbox(g,W,H-yt,D-.022,0,yt,-.011,fi,oc); file(yt,H); } return; }
    for (let k=0;k<n;k++){ const x = -W/2+(k+.5)*dw, h = H-yb-.006, b = .05;
      [-1,1].forEach(s => fbox(g,b,h,.02,x+s*(dw/2-.003-b/2),yb+.003,z,a.c,a.o)); [0,1].forEach(s => fbox(g,dw-.1,b,.018,x,yb+.003+s*(h-b),z,a.c,a.o));
      fbox(g,dw-.1,h-.09,.005,x,yb+.05,z,'#cfdbe0',{ transparent:true, opacity:.25, roughness:.05, depthWrite:false }); maniglia(g,.012,.16,.02,x+(k%2 ? -1 : 1)*(dw/2-.03),yb+.12,z+.02,o); }
  } },

  baseangolo:{ n:'Base ad angolo', cat:'Cucina', w:.95, d:.95, h:.9, c:'#7a6a5d', n1:'ante', c2:'#4b3e35', n2:'piano', parti:{ ante:'col', piano:'col2' }, con:{ maniglie:true, zoccolo:true },
    opts:{ verso:{ n:'Lato aperto', v:[['dx','A destra'],['sx','A sinistra']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* a L: un braccio lungo il muro di fondo, uno lungo il muro di lato; nell'angolo interno due ante a libro */
    const s = o.verso === 'sx' ? -1 : 1, p = Math.min(.6,W-.2,D-.2), a = finAnte(C,o.ma), zo = finZoccolo(o,a), pi = finPiano(C2,o.mp,{ roughness:.35 }), in_ = shade(a.base,.8);
    const L = (e, k = 0, f = 0) => contorno([[-s*W/2,-D/2,0],[s*(W/2-f),-D/2,0],[s*(W/2-f),-D/2+p-e,0],[-s*W/2+s*(p-e),-D/2+p-e,k],[-s*W/2+s*(p-e),D/2-f,0],[-s*W/2,D/2-f,0]]);
    const spigoli = geo => { const n = geo.toNonIndexed(); geo.dispose(); n.computeVertexNormals(); return n; }, solido = (P, y0, y1, m) => pezzo(g, spigoli(giro(P, [[0,y0],[0,y1]])), m);
    solido(L(.06,0,.012),0,.1,fm(zo.c,zo.c.isMaterial ? undefined : zo.o)); solido(L(.036,0,.012),.1,H-.045,fm(in_));
    const lx = W-p, lz = D-p, xi = -s*W/2+s*(p-.01), zi = -D/2+p-.01;
    fronte(g,lx-.006,H-.15,lx*.6,xi+s*(lx/2+.012),.1,zi-.002,H-.1,a,o,1);
    const q = new THREE.Group(); q.position.set(xi-s*.002,0,zi+lz/2+.012); q.rotation.y = s*Math.PI/2; g.add(q); fronte(q,lz-.006,H-.15,lz*.6,0,.1,0,H-.1,a,o,1);
    [[s*(W/2-.009),-D/2+p/2-.012,.018,p-.03],[-s*W/2+s*(p/2-.012),D/2-.009,p-.03,.018]].forEach(v => fbox(g,v[2],H-.14,v[3],v[0],.1,v[1],a.c,a.o));
    const geo = giro(L(-.02,.012), [[0,H-.04],[0,H]]), uv = geo.attributes.uv, P = geo.attributes.position; for (let i=0;i<uv.count;i++) uv.setXY(i,P.getZ(i)+P.getY(i),P.getX(i)); 
    pezzo(g,spigoli(geo),fm(pi.c,pi.c.isMaterial ? undefined : pi.o));
  } },

  isola:{ n:'Isola con fianchi a cascata', cat:'Cucina', hob:true, w:2.2, d:1, h:.92, c:'#7a6a5d', n1:'ante', c2:'#e9e6e0', n2:'piano', parti:{ ante:'col', piano:'col2', lav:'col3' }, con:{ maniglie:true, zoccolo:true },
    opts:{ cot:{ n:'Piano cottura', v:[['0','Senza'],['ind','Induzione'],['gas','Gas']] }, lav:{ n:'Lavello', v:[['0','Senza lavello'],['1','Vasca singola'],['2','Doppia vasca'],['g','Vasca e gocciolatoio']] }, retro:{ n:'Lato opposto', v:[['sed','Posto per gli sgabelli'],['gio','Vani a giorno'],['ante','Altre ante']] }, led:LED },
    luci:(W,D,H,o) => o.led === '1' ? [{ x:0, y:H-.07, z:D/2-(o.retro === 'sed' ? .3 : .02), len:W-.16, dir:[0,-1,0], lm:200 * W }] : [], draw:(g,W,D,H,C,C2,o) => {
    /* i piani scendono fino a terra ai due lati. Il lato cucina è dietro (-z), quello degli ospiti davanti */
    const a = finAnte(C,o.ma), p = finPiano(C2,o.mp,{ roughness:.35 }), zo = finZoccolo(o,a), t = .04, sed = o.retro === 'sed', z1 = sed ? D/2-.3 : D/2-.02, z0 = -D/2+.03, zm = (z0+z1)/2, wi = W-2*t, n = Math.max(1,Math.round(wi/.6)), dw = wi/n;
    fbox(g,wi-.01,.1,z1-z0-.1,0,0,zm,zo.c,zo.o); const gio = o.retro === 'gio', prof = gio ? .27 : 0; fbox(g,wi,H-.36,z1-z0-.045-prof,0,.1,zm-prof/2,shade(a.base,.8));
    [-1,1].forEach(s => fbox(g,t,H-t+.002,D,s*(W/2-t/2),0,0,p.c,p.c.isMaterial ? undefined : p.o));
    for (let k=0;k<n;k++){ const x = -wi/2+(k+.5)*dw;
      const cass = k === n-1 && n > 1; if (cass) [[0,.5],[.5,.5]].forEach(q => fronte(g,dw-.006,(H-.15)*q[1]-.006,dw*.55,x,.1+(H-.15)*q[0],z0+.012,.1+(H-.15)*(q[0]+q[1])-.05,a,o,-1)); else fronte(g,dw-.006,H-.15,dw*.6,x,.1,z0+.012,H-.1,a,o,-1);
      if (o.retro === 'gio' && k % 2 === 0){ const l = legnoMat('rovere'), zf = z1-.01, y0 = .1, y1 = H-.05;
        fbox(g,dw-.004,y1-y0,.012,x,y0,zf-prof+.01,l); [-1,1].forEach(s => fbox(g,.02,y1-y0,prof,x+s*(dw/2-.012),y0,zf-prof/2+.006,l)); [0,.5,1].forEach(v => fbox(g,dw-.03,.02,prof-.004,x,y0+v*(y1-y0-.02),zf-prof/2+.004,l));
        [0,.5].forEach((v, i) => stoviglie(g,x,y0+v*(y1-y0-.02)+.02,zf-prof/2+.01,dw-.08,.32,k+i)); }
      else { if (gio) fbox(g,dw-.004,H-.16,prof-.02,x,.1,z1-prof/2-.012,shade(a.base,.8)); anta(g,dw-.006,H-.15,x,.1,z1-.012,a,o); } }
    const zc = -D/2+.34, due = o.cot !== '0' && o.lav !== '0', hx = o.cappa !== undefined ? clamp(o.cappa,-W/2+.38,W/2-.38) : due ? W/4 : 0, sx = due ? (hx > 0 ? -W/4 : W/4) : 0, sg = new THREE.Group(); sg.rotation.y = Math.PI; g.add(sg);
    const holes = o.lav !== '0' ? sink(sg,o.lav,-sx,H,-zc,o).map(h => [-h[0],-h[1],h[2],h[3]]) : [];
    counter(g,W,D,t,0,H,0,holes,p.c,p.o); if (o.cot !== '0') hob(sg,o.cot,-hx,H,-zc);
    if (o.led === '1') ledCucina(g,W-.16,0,H-t-.012,z1+.02,o);
  } },

  mensolacucina:{ n:'Mensole da cucina', cat:'Cucina', w:1.2, d:.25, h:.62, z:1.45, c:'#7d5234', n1:'mensole', parti:{ str:'col' }, con:{ primo:'rovere' },
    opts:{ staffe:{ n:'Sostegni', v:[['nas','Nascosti'],['nere','Staffe nere'],['ott','Staffe in ottone']] }, led:LED },
    luci:(W,D,H,o) => o.led === '1' ? [{ x:0, y:-.01, z:0, len:W-.06, dir:[0,-1,0], lm:400 * W }] : [], draw:(g,W,D,H,C,C2,o) => {
    const a = finAnte(C,o.ma), n = Math.max(1,Math.round(H/.45)), t = .035, dy = Math.max(.16,(H-.24-t)/Math.max(1,n-1)), f = o.staffe === 'ott' ? '#b8935a' : NERO, fo = o.staffe === 'ott' ? INOX : OPACO, q = Math.max(2,n);
    for (let k=0;k<q;k++){ const y = k*dy; fbox(g,W,t,D-.004,0,y,0,a.c,a.c.isMaterial ? { lungo:1 } : a.o); stoviglie(g,0,y+t,0,W-.1,k === q-1 ? .24 : dy-t,k*2);
      if (o.staffe !== 'nas') [-1,1].forEach(s => { const x = s*(W/2-.12); fbox(g,.025,.006,D-.01,x,y-.007,0,f,fo); fbox(g,.025,.13,.006,x,y+t-.004,-D/2+.004,f,fo); fbox(g,.025,.03,.006,x,y,D/2+.001,f,fo); }); }
    if (o.led === '1') ledCucina(g,W-.06,0,-.012,0,o);
  } },

  cucinagas:{ n:'Cucina a gas con forno', cat:'Cucina', w:.9, d:.62, h:.92, c:'#c3c7cb', n1:'corpo', c2:'#b8935a', n2:'manopole', opts:{ stile:{ n:'Stile', v:[['pro','Professionale'],['epo','D’epoca, due forni']] } }, draw:(g,W,D,H,C,C2,o) => {
    const epo = o.stile === 'epo', acc = C === '#c3c7cb', m = acc ? INOX : { roughness:.35 }, z = D/2-.02, k = Math.max(4,Math.round(W/.15));
    LEGS4.forEach(p => fcyl(g,.022,.1,p[0]*(W/2-.05),0,p[1]*(D/2-.06),'#8f9499',INOX)); fbox(g,W-.02,.06,D-.1,0,.05,-.03,NERO,OPACO);
    fbox(g,W,H-.13,D-.03,0,.1,-.015,C,m); fbox(g,W,.02,D,0,H-.03,0,'#1f2022',{ roughness:.35 });
    /* cruscotto con le manopole e il corrimano */
    fbox(g,W,.1,.03,0,H-.14,D/2-.012,C,m); for (let i=0;i<k;i++){ const x = -W/2+(i+.5)*W/k; fdisc(g,.02,.03,x,H-.09,D/2+.014,C2,INOX); fdisc(g,.027,.006,x,H-.09,D/2+.004,'#2a2b2d',{ roughness:.35 }); }
    const forno = (x, w) => { const y = .13, h = H-.3; fbox(g,w,h,.02,x,y,z+.018,C,m); fbox(g,w*.68,h*.5,.006,x,y+h*.2,z+.029,'#0b0c0d',{ roughness:.08, metalness:.2 });
      rod(g,.011,[x-w*.42,y+h-.045,D/2+.045],[x+w*.42,y+h-.045,D/2+.045],epo ? C2 : '#c9ccd0',INOX); [-1,1].forEach(s => rod(g,.007,[x+s*w*.38,y+h-.045,D/2],[x+s*w*.38,y+h-.045,D/2+.045],'#c9ccd0',INOX)); };
    if (epo) [-1,1].forEach(s => forno(s*W/4,W/2-.012)); else forno(0,W-.012);
    /* fuochi: bruciatori e tre griglie di ghisa */
    const n = Math.max(2,Math.round(W/.3)), w = W/n, gh = { roughness:.6 };
    for (let i=0;i<n;i++){ const x = -W/2+(i+.5)*w; [-1,1].forEach(s => { const r = (i+(s > 0 ? 1 : 0))%2 ? .042 : .03; fcyl(g,r,.014,x,H-.01,s*D*.21,'#6d7176',INOX); fcyl(g,r*.75,.01,x,H+.004,s*D*.21,NERO,OPACO); [0,1].forEach(q => fbox(g,q ? .012 : w*.72,.014,q ? .2 : .012,x,H+.018,s*D*.21,'#141416',gh)); });
      [-1,1].forEach(s => { fbox(g,.012,.03,D-.12,x+s*(w/2-.016),H-.01,0,'#141416',gh); fbox(g,w-.03,.03,.012,x,H-.01,s*(D/2-.062),'#141416',gh); }); }
    if (epo){ fbox(g,W,.05,.02,0,H-.01,-D/2+.01,C,m); }
  } },

  bancolavoro:{ n:'Banco da lavoro su ruote', cat:'Cucina', w:1.2, d:.6, h:.9, c:'#2a2b2e', n1:'telaio', opts:{ pi:{ n:'Piano', v:[['rovere','Legno di rovere'],['acc','Acciaio'],['marmo','Marmo bianco']] } }, draw:(g,W,D,H,C,C2,o) => {
    /* telaio in tubo quadro, piano spesso, un ripiano di doghe e uno con le ceste */
    const p = finPiano('#ffffff',o.pi), fe = { metalness:.4, roughness:.5 }, l = legnoMat('rovere'), t = .03;
    LEGS4.forEach(q => { const x = q[0]*(W/2-.04), z = q[1]*(D/2-.04); fbox(g,t,H-.125,t,x,.085,z,C,fe); const r = new THREE.CylinderGeometry(.036,.036,.024,16); r.rotateZ(Math.PI/2); pezzo(g,r,fm(NERO,OPACO),x,.036,z); fbox(g,.034,.03,.03,x,.06,z,'#8f9499',INOX); });
    counter(g,W,D,.045,0,H,0,[],p.c,p.o);
    [.2,.52].forEach(y => { [-1,1].forEach(s => { fbox(g,W-.1,t,.024,0,y,s*(D/2-.04),C,fe); fbox(g,.024,t,D-.1,s*(W/2-.04),y,0,C,fe); }); const n = Math.max(3,Math.round((D-.1)/.09)), q = (D-.1)/n; for (let i=0;i<n;i++) fbox(g,W-.1,.016,q-.014,0,y+t-.006,-D/2+.05+(i+.5)*q,l,{ lungo:1 }); });
    const y = .55-.01, nc = Math.max(1,Math.floor((W-.2)/.42)); for (let i=0;i<nc;i++){ const x = -W/2+.27+i*.42; pezzo(g,giro(contorno([[-.17,-D*.3,.04],[.17,-D*.3,.04],[.17,D*.3,.04],[-.17,D*.3,.04]],3),[[.02,0],[0,.19],[.012,.19],[.03,.02]]),fm('#c2a67e'),x,y,0); }
    stoviglie(g,0,.24,0,W-.2,.26,0); rod(g,.008,[-W/2+.08,H-.1,D/2+.03],[W/2-.08,H-.1,D/2+.03],C,fe); [-1,1].forEach(s => rod(g,.006,[s*(W/2-.1),H-.1,D/2-.03],[s*(W/2-.1),H-.1,D/2+.03],C,fe));
    sbox(g,.2,.26,.012,W*.2,H-.36,D/2+.035,'#d9cdb8');
  } },

  colonnapiccoli:{ n:'Colonna per i piccoli elettrodomestici', cat:'Cucina', w:.9, d:.6, h:2.4, c:'#7a6a5d', n1:'ante', parti:{ ante:'col' }, con:{ maniglie:true, zoccolo:true },
    /* il vano è alto da 92 a 148 cm: ci stanno gli elettrodomestici da appoggio, che nel catalogo nascono a 92 cm da terra */
    vano:(H) => [.9 * H/2.4, 1.5 * H/2.4],
    opts:{ an:{ n:'Vano', v:[['','Aperto'],['ch','Chiuso dalle ante']] }, led:{ n:'Luce dentro', v:[['1','Striscia LED'],['0','No']] } },
    luci:(W,D,H,o) => o.led === '1' && o.an !== 'ch' ? [{ x:0, y:1.44*H/2.4, z:D/2-.1, len:W-.1, asse:'x', dir:[0,-1,0], lm:260 * W }] : [], draw:(g,W,D,H,C,C2,o) => {
    /* sotto cassettoni, in mezzo il vano con la presa e la luce, sopra due ante */
    const a = finAnte(C,o.ma), zo = finZoccolo(o,a), k = H/2.4, z = D/2-.01, fi = a.c.isMaterial ? a.c : shade(a.base,.85), oc = a.c.isMaterial ? undefined : a.o, y0 = .9*k, y1 = 1.5*k, n = Math.max(1,Math.round(W/.5)), dw = W/n;
    fbox(g,W-.02,.11,D-.08,0,0,-.04,zo.c,zo.o);
    [-1,1].forEach(s => fbox(g,.022,H-.1,D-.022,s*(W/2-.011),.1,-.011,fi,oc));
    fbox(g,W-.02,y0-.1,D-.034,0,.1,-.017,fi,oc); fbox(g,W-.02,H-y1,D-.034,0,y1,-.017,fi,oc);
    [0,.5].forEach(q => { const h = y0-.1; fronte(g,W-.006,h/2-.006,W*.5,0,.103+q*h,z,.1+(q+.5)*h-.04,a,o,1); });
    for (let i=0;i<n;i++) fronte(g,dw-.006,H-y1-.006,dw*.5,-W/2+(i+.5)*dw,y1+.003,z,y1+.04,a,{ ...o, man:/^gola/.test(o.man) ? 'no' : o.man },1);
    if (o.an === 'ch'){ fbox(g,W-.03,y1-y0,D-.036,0,y0,-.018,fi,oc); for (let i=0;i<n;i++) fronte(g,dw-.006,y1-y0-.006,dw*.5,-W/2+(i+.5)*dw,y0+.003,z,y0+.04,a,o,1); return; }
    vano(g,0,W-.036,y0,y1+.004,D/2-.004,-D/2+.06);
    if (o.led === '1') ledCucina(g,W-.12,0,y1-.03,D/2-.1,o);
    fbox(g,.16,.08,.008,0,y0+.3*k,-D/2+.085,NERO,OPACO); [-1,1].forEach(s => fdisc(g,.021,.004,s*.04,y0+.34*k,-D/2+.091,'#2b2c2f',OPACO));
  } },

  /* ---- da appoggio, sul piano o nella colonna ---- */
  depuratore:{ n:'Depuratore d’acqua', cat:'Elettrodomestici', w:.1, d:.22, h:.3, z:.92, c:'#1b1c1e', opts:{ mod:{ n:'Modello', v:[['','Sotto il lavello, con rubinetto'],['ban','Da appoggio']] } }, draw:(g,W,D,H,C,C2,o) => {
    if (o.mod === 'ban'){      /* torre con il serbatoio trasparente dietro, il bicchiere sotto l'erogatore */
      const c = C === '#1b1c1e' ? '#efede8' : C, w = Math.max(W,.16), d = Math.max(D,.3); fbox(g,w,H,d*.45,0,0,-d*.05,c,{ roughness:.35 }); fbox(g,w-.01,H*.86,d*.26,0,.01,-d*.38,'#cfdbe0',{ transparent:true, opacity:.25, roughness:.05, depthWrite:false });
      fbox(g,w,.03,d*.36,0,0,d*.32,c,{ roughness:.35 }); fbox(g,w,H*.24,d*.3,0,H*.76,d*.3,c,{ roughness:.35 }); fcyl(g,.012,.02,0,H*.76-.02,d*.34,NERO,OPACO); fcyl(g,.03,.1,0,.03,d*.34,'#dfe6e4',{ roughness:.15 });
      gbox(g,.04,.012,.003,0,H*.88,d*.45+.001,gm('#cfe6ff','#7fb8ff',.8,false)); return;
    }
    /* colonnina con il collo a cigno e l'anello che dice se il filtro è buono; il depuratore sta nella base */
    const m = C === '#1b1c1e' ? OPACO : INOX, z = -D/2+.03, r = Math.min(.06,D*.28), y = H-r-.008, P = []; fcyl(g,.022,.012,0,0,z,C,m); fcyl(g,.014,.07,0,.012,z,C,m);
    const led = new THREE.CylinderGeometry(.0148,.0148,.006,18); led.translate(0,.066,z); const l = new THREE.Mesh(led,gm('#cfe6ff','#7fb8ff',.8,false)); g.add(l);
    P.push(new THREE.Vector3(0,.08,z),new THREE.Vector3(0,y*.75,z)); for (let i=0;i<=8;i++){ const t = Math.PI - i/8*Math.PI; P.push(new THREE.Vector3(0,y+Math.sin(t)*r,z+r+Math.cos(t)*r)); } P.push(new THREE.Vector3(0,y-.045,z+2*r));
    pezzo(g,new THREE.TubeGeometry(new THREE.CatmullRomCurve3(P,false,'centripetal'),28,.0075,8),fm(C,m)); fcyl(g,.0105,.02,0,y-.06,z+2*r,C,m); rod(g,.005,[.012,.045,z],[.045,.055,z],C,m);
  } },

  robotcucina:{ n:'Robot da cucina', cat:'Elettrodomestici', w:.34, d:.34, h:.36, z:.92, c:'#f4f3f0', draw:(g,W,D,H,C) => {
    /* base bassa con lo schermo davanti, boccale d'acciaio con il manico, coperchio e misurino */
    const k = Math.min(W,D)/.34, v = H/.36, hb = .1*v, lu = { roughness:.35 }, zb = -.035*k;
    pezzo(g,giro(contorno([[-W/2,-D/2,.05*k],[W/2,-D/2,.05*k],[W/2,D/2-.02*k,.05*k],[-W/2,D/2-.02*k,.05*k]],5),[[.004,0],[0,.008],[0,hb-.012],[.012,hb]]),fm(C,lu));
    fbox(g,.2*k,hb*.8,.006,0,hb*.1,D/2-.02*k+.001,'#0c0d0f',{ roughness:.12 }); gbox(g,.17*k,hb*.6,.002,0,hb*.2,D/2-.02*k+.007,gm('#cfe6ff','#7fb8ff',.8,false));
    tornito(g,[[.001,0],[.062*k,0],[.07*k,.012],[.088*k,.16*v],[.091*k,.165*v],[.001,.165*v]],26,0,hb-.002,zb,'#c9ccd0',INOX);
    tornito(g,[[.001,0],[.093*k,0],[.093*k,.02*v],[.07*k,.034*v],[.034*k,.036*v],[.001,.036*v]],26,0,hb+.162*v,zb,NERO,OPACO); fcyl(g,.03*k,.045*v,0,hb+.196*v,zb,'#dfe6e4',{ roughness:.15 });
    const m = new THREE.TorusGeometry(.055*v,.011*k,8,14,Math.PI); m.rotateZ(-Math.PI/2); solido(g,m.translate(.08*k,hb+.095*v,zb),NERO,OPACO);
  } },

  frullatore:{ n:'Frullatore', cat:'Elettrodomestici', w:.2, d:.2, h:.42, z:.92, c:'#1b1c1e', draw:(g,W,D,H,C) => {
    /* base con la manopola, bicchiere graduato e coperchio */
    const k = Math.min(W,D)/.2, hb = H*.33, r = .072*k, hv = H*.56; tornito(g,[[.001,0],[.092*k,0],[.095*k,.01],[.07*k,hb],[.001,hb]],24,0,0,0,C,{ roughness:.35 });
    fdisc(g,.022*k,.02,0,hb*.45,.088*k,'#c9ccd0',INOX); fcyl(g,.05*k,.02,0,hb,0,'#c9ccd0',INOX);
    const V = new THREE.Mesh(new THREE.LatheGeometry([[.05*k,0],[.058*k,.01],[r,hv]].map(p => new THREE.Vector2(p[0],p[1])),24),fm('#cfdbe0',{ transparent:true, opacity:.25, roughness:.05, depthWrite:false, side:THREE.DoubleSide })); V.position.y = hb+.018; g.add(V);
    fcyl(g,r+.003,.022,0,hb+.016+hv,0,NERO,OPACO); fcyl(g,.026*k,Math.max(.01,H-hb-hv-.038),0,hb+.036+hv,0,NERO,OPACO);
    const m = new THREE.TorusGeometry(hv*.3,.009*k,8,12,Math.PI); m.rotateZ(-Math.PI/2); solido(g,m.translate(r*.9,hb+.02+hv*.55,0),NERO,OPACO);
  } },

  friggitrice:{ n:'Friggitrice ad aria', cat:'Elettrodomestici', w:.28, d:.32, h:.32, z:.92, c:'#1d1d1f', draw:(g,W,D,H,C) => {
    /* corpo tondo, cestello estraibile con la finestra e la maniglia, comandi a sfioramento in alto */
    const r = Math.min(W,D)*.24, d = D-.045, z = -.022, P = contorno([[-W/2,-d/2,r],[W/2,-d/2,r],[W/2,d/2,r],[-W/2,d/2,r]],6), q = Math.min(.035,H*.11), zf = d/2+z, lu = { roughness:.35 }, hc = H*.56;
    pezzo(g,giro(P,[[.006,0],[0,.008],[0,H-q],[q*.3,H-q*.3],[q,H]]),fm(C,lu),0,0,z);
    fbox(g,W-2*r+.02,hc,.008,0,H*.06,zf-.001,shade(C,C === '#1d1d1f' ? 1.06 : .9),lu); fbox(g,(W-2*r)*.86,hc*.42,.003,0,H*.06+hc*.5,zf+.004,'#0b0c0d',{ roughness:.08, metalness:.2 });
    [-1,1].forEach(s => fbox(g,.014,.018,.03,s*.045,H*.06+hc*.22,zf+.015,'#8f9499',INOX)); fbox(g,.13,.024,.016,0,H*.06+hc*.22-.003,zf+.034,'#8f9499',INOX);
    fbox(g,W-2*r,H*.16,.004,0,H*.69,zf+.001,'#0c0d0f',{ roughness:.12 }); gbox(g,.05,.018,.002,0,H*.745,zf+.004,gm('#ffe9cf','#ffc98a',.9,false)); [-1,1].forEach(s => fdisc(g,.007,.002,s*.045,H*.77,zf+.004,'#8f9499',INOX));
  } },

  caffe:{ n:'Macchina del caffè', cat:'Elettrodomestici', w:.22, d:.35, h:.33, z:.92, c:'#1d1d1f', draw:(g,W,D,H,C) => {
    /* automatica: corpo, testa che sporge con l'erogatore, griglia con la tazzina, chicchi in alto */
    const lu = { roughness:.35 }, zd = D/2, ha = H*.36, f = D*.36;
    fbox(g,W,H-.012,D-f,0,0,-f/2,C,lu); fbox(g,W,ha,f+.004,0,H-.012-ha,zd-f/2-.002,C,lu); fbox(g,W,.035,f+.004,0,0,zd-f/2-.002,C,lu);
    fbox(g,W-.03,.005,f-.02,0,.034,zd-f/2,'#8f9499',INOX); fbox(g,W-.02,ha*.62,.004,0,H-.012-ha*.82,zd+.001,'#0c0d0f',{ roughness:.12 });
    gbox(g,W*.34,ha*.28,.002,0,H-.012-ha*.64,zd+.004,gm('#ffe9cf','#ffc98a',.9,false)); [-1,1].forEach(s => fdisc(g,.008,.004,s*W*.34,H-.012-ha*.5,zd+.004,'#8f9499',INOX));
    fbox(g,.055,.045,.05,0,H-.05-ha,zd-f*.45,'#8f9499',INOX); [-1,1].forEach(s => fcyl(g,.005,.018,s*.013,H-.066-ha,zd-f*.45,'#8f9499',INOX));
    fbox(g,W-.05,.012,(D-f)*.7,0,H-.012,-f/2,'#26272a',{ roughness:.35 }); tazza(g,0,.039,zd-f*.45,'#efe8dc');
  } },

  cappa:{ n:'Cappa a parete', cat:'Cucina', cappa:true, w:.6, d:.5, h:.12, z:1.6, c:'#c3c7cb', opts:{ tipo:CAPPE }, draw:(g,W,D,H,C,C2,o) => {
    const su = Math.max(H+.2, ceilH()-1.6), r = -D/2, acc = C === '#c3c7cb', m = acc ? INOX : { roughness:.5 }, filtro = (w, d, y, z) => fbox(g,w,.004,d,0,y,z,'#8a8f94',INOX);
    const luci = (y, z) => [-1,1].forEach(s => fbox(g,.05,.003,.05,s*W*.32,y,z,'#fff6e0',OPACO));
    if (o.tipo === 'mur'){
      /* intonacata, con la trave di legno sul bordo */
      const w = Math.max(W,.8), d = Math.max(D,.52), y1 = Math.min(.95,su-.2); fbox(g,w+.04,.11,d+.02,0,0,r+d/2+.01,legnoMat('rovere'),{ lungo:1 });
      tronco(g,w,d,.108,w*.52,d*.62,y1,r,C === '#c3c7cb' ? '#efece5' : C,{ roughness:.9 }); if (su > y1) fbox(g,w*.52,su-y1+.01,d*.62,0,y1-.005,r+d*.31,C === '#c3c7cb' ? '#efece5' : C,{ roughness:.9 }); filtro(w-.16,d-.16,-.004,r+d/2); luci(-.007,r+d/2); return;
    }
    if (o.tipo === 'inc'){ const h = Math.min(.8,su-.35); fbox(g,W,h,.33,0,.03,r+.165,C,m); fbox(g,W-.006,h-.006,.02,0,.033,r+.34,acc ? C : shade(C,1.02),m); fbox(g,W,.03,.36,0,0,r+.18,'#8f9499',INOX); fbox(g,W,.022,.03,0,.004,r+.375,'#c9ccd0',INOX); luci(-.005,r+.2); return; }
    if (o.tipo === 'ver'){
      /* lastra di vetro nero inclinata davanti a un corpo sottile */
      const v = fbox(g,W,.5,.02,0,-.25,0,acc ? '#0f1012' : C,{ roughness:.08, metalness:.2 }); v.position.set(0,.24,r+.26); v.rotation.x = -.62; tronco(g,W-.04,.36,.02,W-.04,.12,.42,r,'#26272a',{ roughness:.35 });
      fbox(g,.24,su-.4,.2,0,.4,r+.1,acc ? '#26272a' : C,{ roughness:.35 }); luci(.012,r+.2); gbox(g,.06,.004,.004,0,.13,r+.4,gm('#ffe9cf','#ffc98a',.9,false)); return;
    }
    if (o.tipo === 'cam'){ const w = Math.min(W,.4); fbox(g,w,su,.32,0,0,r+.16,C,m); fbox(g,W,.05,D,0,0,0,C,m); filtro(W-.1,D-.1,-.004,0); luci(-.007,0); return; }
    /* a T: piastra sottile, un gradino smussato e il camino in due pezzi che scorrono */
    fbox(g,W,.055,D,0,0,0,C,m); tronco(g,W-.06,D-.05,.05,.3,.29,H+.04,r,C,m); fbox(g,.27,Math.max(.1,su-H-.03),.26,0,H+.03,r+.13,C,m); if (su > .8) fbox(g,.255,su-.6,.245,0,.6,r+.1225,C,m);
    filtro(W-.12,D-.12,-.004,0); luci(-.007,.12); [-.05,0,.05].forEach(x => fdisc(g,.008,.006,x,.028,D/2+.002,'#4a4d52',INOX)); } },
  cappaisola:{ n:'Cappa a isola', cat:'Cucina', cappa:true, w:.9, d:.6, h:.08, z:1.65, c:'#c3c7cb', opts:{ tipo:{ n:'Modello', v:[['','Rettangolare con camino'],['cam','Camino lineare'],['cil','A cilindro']] } }, draw:(g,W,D,H,C,C2,o) => {
    const su = Math.max(.3,ceilH()-1.65), m = C === '#c3c7cb' ? INOX : { roughness:.5 }, luci = (x, y) => [-1,1].forEach(s => fbox(g,.06,.003,.06,s*x,y,0,'#fff6e0',OPACO));
    if (o.tipo === 'cil'){ const r = Math.min(.2,W/2,D/2); fcyl(g,r,su,0,0,0,C,m); fcyl(g,r-.02,.004,0,-.004,0,'#8a8f94',INOX); luci(r*.45,-.008); return; }
    if (o.tipo === 'cam'){ fbox(g,W*.62,su,D*.5,0,0,0,C,m); fbox(g,W,.05,D,0,0,0,C,m); } else { fbox(g,W,H,D,0,0,0,C,m); fbox(g,.3,Math.max(.1,su-H),.25,0,H,0,C,m); }
    fbox(g,W-.1,.003,D-.1,0,-.003,0,'#8a8f94',INOX); luci(W/4,-.008); } }
};
