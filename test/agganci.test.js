import { describe, expect, it } from 'vitest';
import { FURN } from '../src/furniture.js';
import { asseDivano, postoCompagno, postoLibero } from '../src/agganci.js';

const S = .04, cm = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * S * 100;
let n = 0;
const arredo = (type, x, y, rot = 0, altro = {}) => ({ id:'f' + ++n, type, x, y, rot, w:FURN[type].w, d:FURN[type].d, h:FURN[type].h, ...altro });
/* una stanza vuota di 8 × 8 metri */
const casa = (...furniture) => ({ furniture, columns:[], rails:[], floors:[{ id:'s', name:'Stanza', pts:[[0, 0], [200, 0], [200, 200], [0, 200]] }],
  walls:[[0, 0, 200, 0], [0, 200, 200, 200], [0, 0, 0, 200], [200, 0, 200, 200]].map(([x1, y1, x2, y2], i) => ({ id:'w' + i, x1, y1, x2, y2, k:'i', ops:[] })) });

describe('agganci fra mobili', () => {
  it('il comodino va accanto al letto, a filo della testata, comunque sia girato il letto', () => {
    [0, 90, 180, 270].forEach(rot => {
      const letto = arredo('letto2', 100, 100, rot), t = rot * Math.PI / 180, lato = [Math.cos(t), Math.sin(t)], fronte = [-Math.sin(t), Math.cos(t)];
      const giusto = { x:100 + (lato[0] * 1.055 + fronte[0] * -.825) / S, y:100 + (lato[1] * 1.055 + fronte[1] * -.825) / S };
      const c = arredo('comodino', 0, 0), p = postoCompagno(casa(letto), c, giusto.x + 6, giusto.y - 5);      /* lasciato a 31 cm */
      expect(cm(p, giusto)).toBeLessThan(1); expect(p.rot).toBe(rot);
    });
  });
  it('da lontano non scatta', () => { expect(postoCompagno(casa(arredo('letto2', 100, 100)), arredo('comodino', 0, 0), 30, 30)).toBeNull(); });
  it('la sedia guarda sempre il tavolo e non va su un posto occupato', () => {
    const tavolo = arredo('tavolo', 100, 100, 0, { w:1.5, d:.85 }), plan = casa(tavolo), prese = [];
    for (let i = 0; i < 6; i++){
      const s = arredo('sedia', 0, 0), p = [[90, 85], [110, 85], [90, 115], [110, 115], [70, 100], [130, 100]].map(q => postoCompagno(plan, s, ...q)).find(Boolean);
      expect(p).toBeTruthy(); const t = p.rot * Math.PI / 180, versoTavolo = (100 - p.x) * -Math.sin(t) + (100 - p.y) * Math.cos(t);
      expect(versoTavolo).toBeGreaterThan(0); prese.forEach(q => expect(cm(p, q)).toBeGreaterThan(40));
      prese.push(p); plan.furniture.push({ ...s, x:p.x, y:p.y, rot:p.rot });
    }
  });
  it('un letto contro il muro di lato non offre il posto dentro il muro', () => {
    const letto = arredo('letto2', 22, 60); expect(postoCompagno(casa(letto), arredo('comodino', 0, 0), 1, 40)).toBeNull();
  });
  it('la copia di un comodino va dall’altro lato del letto, poi non c’è più posto', () => {
    const letto = arredo('letto2', 100, 100), a = arredo('comodino', 100 - 1.055 / S, 100 - .825 / S), plan = casa(letto, a), p = postoLibero(plan, a);
    expect(cm(p, { x:100 + 1.055 / S, y:a.y })).toBeLessThan(1);
    plan.furniture.push(arredo('comodino', p.x, p.y)); expect(postoLibero(plan, a)).toBeNull();
  });
  it('il tavolino sta davanti al divano, la TV in asse con il divano che la guarda', () => {
    const divano = arredo('divano', 100, 160, 180), plan = casa(divano), t = postoCompagno(plan, arredo('tavolino', 0, 0), 105, 130);
    expect(Math.abs(t.x - 100)).toBeLessThan(.01); expect(t.y).toBeCloseTo(160 - (.95 / 2 + .4 + .3) / S, 3);
    const tv = arredo('mobiletv', 104, 10); expect(asseDivano(plan, tv, 0, true, 104, 8).v).toBe(100); expect(asseDivano(plan, tv, 180, true, 104, 8)).toBeNull();
  });
  it('un lampadario va al centro del tavolo', () => { const p = postoCompagno(casa(arredo('tavolo', 100, 100, 90)), arredo('nuvola', 0, 0), 104, 97); expect([p.x, p.y]).toEqual([100, 100]); });
});
