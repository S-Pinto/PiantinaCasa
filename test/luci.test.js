import fs from 'node:fs';
import { describe, expect, test } from 'vitest';
import { FURN, furnOptions } from '../src/furniture.js';
import { LAMPADE, dilloLuce, lumen } from '../src/luci.js';
import { normalize, sconosciuto } from '../src/model.js';
import { X, Z } from '../src/core.js';
import { aggiungi, griglia, nuovoVolume, rimbalzi, scrivi } from '../src/volumeluce.js';

/* due stanze di 4 × 4 m divise da un muro con una porta (px: 1 px = 4 cm) */
const muro = (id, x1, y1, x2, y2, ops = []) => ({ id, x1, y1, x2, y2, k:'i', ops });
const casa = { floors:[{ name:'A', pts:[[300,150],[400,150],[400,250],[300,250]] }, { name:'B', pts:[[400,150],[500,150],[500,250],[400,250]] }], columns:[],
  walls:[muro('m', 400, 150, 400, 250, [{ id:'a', t:'door', p:170, w:20 }])] };
const passo = .15, g = griglia(casa, passo);
const luce = (v, px, py, y) => { const i = Math.floor((X(px) - g.ox) / passo), k = Math.floor((Z(py) - g.oz) / passo), j = Math.floor((y - g.oy) / passo); return v.r[((k * g.ny + j) * g.nx + i) * 6]; };
const con = (p, dir, n) => { const v = nuovoVolume(g); aggiungi(v, p, 5, [1, .7, .4], dir, n); return v; };

describe('luce delle lampade nella griglia', () => {
  const v = con([X(350), 2.4, Z(230)]);
  test('nella stanza cala con la distanza', () => {
    expect(luce(v, 350, 230, 1.2)).toBeGreaterThan(luce(v, 320, 170, 1.2)); expect(luce(v, 320, 170, 1.2)).toBeGreaterThan(.1);
  });
  test('un muro la ferma', () => { expect(luce(v, 430, 235, 1.2)).toBe(0); });
  test('dalla porta passa in basso, non sopra l’architrave', () => {
    const w = con([X(370), 1.5, Z(170)]); expect(luce(w, 430, 170, 1)).toBeGreaterThan(.1); expect(luce(w, 430, 170, 2.9)).toBe(0);
  });
  test('un faretto illumina sotto e non sopra', () => {
    const w = con([X(350), 1.8, Z(200)], [0, -1, 0], 4); expect(luce(w, 350, 200, .5)).toBeGreaterThan(1); expect(luce(w, 350, 200, 2.7)).toBe(0);
  });
  test('la luce rimbalzata resta nella sua stanza e i numeri scritti sono validi', () => {
    const r = rimbalzi(casa, [{ p:[X(350), 2.4, Z(200)], cd:5, col:[1, .7, .4] }]); expect(r[0][0]).toBeGreaterThan(.05); expect(r[1][0]).toBe(0);
    const n = g.nx * g.ny * g.nz * 4, l = new Uint16Array(n), d = new Uint8Array(n); scrivi(v, r, l, d, 0, g.nz);
    expect(l.every(q => q < 0x7c00)).toBe(true);
  });
});

describe('catalogo delle lampade', () => {
  test('ogni lampada fa luce, si sceglie e si spegne', () => {
    Object.keys(FURN).filter(k => FURN[k].cat === 'Illuminazione').forEach(k => {
      const d = FURN[k], f = { type:k, w:d.w, d:d.d, h:d.h }; expect(d.luce, k).toBeTruthy(); ['acc', 'lk', 'lm'].forEach(q => expect(d.opts[q], k + ' ' + q).toBeTruthy());
      const lm = lumen(f, d, furnOptions(f)); expect(lm, k).toBeGreaterThan(20); expect(lm, k).toBeLessThan(6000);
      expect(lumen(f, d, furnOptions({ ...f, o:{ acc:'0' } })), k).toBe(0); expect(dilloLuce(f, d, furnOptions(f))).toMatch(/lumen/);
    });
    Object.keys(LAMPADE).forEach(k => expect(FURN[k], k).toBeTruthy());
  });
  test('tono, potenza e interruttore si salvano; quelli predefiniti no', () => {
    const p = JSON.parse(fs.readFileSync('data/plan.json', 'utf8')), lampada = o => ({ id:'zz', type:'globo', x:100, y:200, w:.3, d:.3, h:.32, o });
    p.furniture.push(lampada({ lk:'neu', lm:'max', acc:'0' })); expect(sconosciuto(p)).toBe('');
    expect(normalize(p).furniture.at(-1).o).toEqual({ lk:'neu', lm:'max', acc:'0' });
    p.furniture[p.furniture.length - 1] = lampada({ lk:'', lm:'', acc:'1' }); expect(normalize(p).furniture.at(-1).o).toBeUndefined();
  });
});
