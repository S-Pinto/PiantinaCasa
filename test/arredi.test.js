// Il catalogo intero: ogni arredo con ogni sua scelta, anche piccolissimo o enorme, si disegna senza numeri rotti.
import * as THREE from 'three';
import { describe, test, expect } from 'vitest';
import { CATS, FURN, furnOptions, separateFaces } from '../src/furniture.js';
import { STILI_CUCINA, mettiStile, stileDi } from '../src/cucina.js';
import { normalize, sconosciuto } from '../src/model.js';

const disegna = (type, o = {}, k = 1) => { const d = FURN[type], g = new THREE.Group(); d.draw(g, d.w * k, d.d * k, d.h * k, d.c, d.c2, furnOptions({ type, o })); separateFaces(g); return g; };
const intero = (g, nome) => { let n = 0; g.traverse(m => { if (!m.geometry) return; n++; for (const q of ['position', 'normal']) if (m.geometry.attributes[q]) expect(Array.from(m.geometry.attributes[q].array).every(Number.isFinite), nome + ' ' + q).toBe(true); }); return n; };
const CASA = furniture => ({ walls:[{ id:'m', x1:0, y1:0, x2:100, y2:0 }], furniture });

describe('catalogo degli arredi', () => {
  test('ogni arredo con ogni scelta si disegna, senza numeri rotti', () => {
    for (const [type, d] of Object.entries(FURN)){
      expect(CATS, type).toContain(d.cat); expect(intero(disegna(type), type)).toBeGreaterThan(0);
      for (const [k, o] of Object.entries(d.opts || {})) for (const [v] of o.v) intero(disegna(type, { [k]:v }), type + ' ' + k + ' ' + v);
    }
  }, 60000);
  test('anche ridotto a metà o raddoppiato', () => { for (const type of Object.keys(FURN)) for (const k of [.5, 2]) intero(disegna(type, {}, k), type + ' × ' + k); }, 60000);
  test('le luci dichiarate dai mobili seguono la scelta del LED', () => {
    const con = Object.keys(FURN).filter(k => FURN[k].luci && FURN[k].opts && FURN[k].opts.led); expect(con.length).toBeGreaterThan(1);
    for (const k of con){ const d = FURN[k], l = led => d.luci(d.w, d.d, d.h, furnOptions({ type:k, o:{ led, mod:'vet' } })); expect(l('0'), k).toEqual([]); for (const q of l('1')) expect(q.lm, k).toBeGreaterThan(0); expect(l('1').length, k).toBeGreaterThan(0); }
  });
});

describe('stili di cucina', () => {
  const pezzi = () => ['cucina', 'pensile', 'cappa'].map((type, i) => ({ id:'k' + i, type, x:10 + i * 40, y:10, rot:0, w:FURN[type].w, d:FURN[type].d, h:FURN[type].h }));
  test('ogni stile veste tutti i mobili, si riconosce e si rilegge uguale', () => {
    for (const k of Object.keys(STILI_CUCINA)){
      const L = pezzi(); L.forEach(f => mettiStile(f, FURN[f.type], k)); expect(stileDi(L, FURN), k).toBe(k); L.forEach(f => intero(disegna(f.type, f.o), k));
      const p = normalize(CASA(L)); expect(sconosciuto(CASA(L)), k).toBe(''); expect(stileDi(p.furniture, FURN), k).toBe(k);
    }
  });
});
