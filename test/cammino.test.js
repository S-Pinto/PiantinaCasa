// Passeggiata: collisioni, aggirare gli ostacoli, trovare la strada. 
// Nella casa vera lo prova il collaudo (tools/collaudo/passeggiata.mjs).
import { describe, test, expect } from 'vitest';
import { doveGuardo, libero, passo, raggioArredo, strada } from '../src/cammino.js';

/* cammina con il joystick sempre nella stessa direzione per s secondi, 60 fotogrammi al secondo */
function cammina(ost, da, dir, s){
  let [x, z] = da; const d = Math.hypot(...dir), v = 2 / 60, mem = { lato:1 };
  for (let i = 0; i < s * 60; i++) [x, z] = passo(ost, x, z, dir[0] / d * v, dir[1] / d * v, mem);
  return [x, z];
}
const area = { x0:-5, x1:5, z0:-5, z1:5 };
/* muro lungo x con una porta di 80 cm al centro */
const porta = [{ x0:-4, x1:-.4, z0:-.05, z1:.05 }, { x0:.4, x1:4, z0:-.05, z1:.05 }];

describe('passo', () => {
  test('contro un muro ci si ferma senza entrarci', () => {
    const p = cammina([{ x0:-4, x1:4, z0:0, z1:.1 }], [0, -1], [0, 1], 3);
    expect(p[1]).toBeLessThanOrEqual(-.219); expect(Math.abs(p[0])).toBeLessThan(.1);
  });
  test('si passa dalla porta anche arrivando di sbieco o contro lo stipite', () => {
    for (const x of [-.45, -.3, 0, .3, .45]) expect(cammina(porta, [x, -1], [0, 1], 3)[1], 'da x = ' + x).toBeGreaterThan(.5);
  });
  test('un mobile basso in mezzo si aggira', () => {
    expect(cammina([{ x0:-.3, x1:.3, z0:0, z1:.6, r:.1, h:.5 }], [.05, -1], [0, 1], 3)[1]).toBeGreaterThan(1);
  });
  test('sedie e tende non fermano, i divani e gli armadi sì', () => {
    expect(raggioArredo('sedia', .9)).toBe(0); expect(raggioArredo('tende', 2.75)).toBe(0);
    expect(raggioArredo('divano', .85)).toBeGreaterThan(0); expect(raggioArredo('armadio', 2.4)).toBeGreaterThan(raggioArredo('divano', .85));
  });
});
describe('strada', () => {
  test('passa dalla porta', () => {
    const s = strada(porta, [-3, -2], [-3, 2], area);
    expect(s.at(-1)[0]).toBeCloseTo(-3, 0); expect(s.at(-1)[1]).toBeCloseTo(2, 0); expect(s.length).toBeGreaterThan(1);
  });
  test('verso un punto occupato si ferma accanto; chiuso fuori non parte', () => {
    const s = strada([{ x0:-.5, x1:.5, z0:1, z1:2, r:.1 }], [0, -1], [0, 1.2], area);
    expect(s.at(-1)[1]).toBeGreaterThan(.6); expect(s.at(-1)[1]).toBeLessThan(1);
    expect(strada([{ x0:-5, x1:5, z0:0, z1:.1 }], [0, -2], [0, 4], area)).toBeNull();
  });
});
describe('dove guardo', () => {
  const occhio = { x:0, y:1.6, z:0 };
  test('il pavimento, un muro davanti, sopra un mobile basso', () => {
    expect(doveGuardo([], occhio, { x:0, y:-1.6, z:3 })[1]).toBeCloseTo(3);
    expect(doveGuardo([{ x0:-1, x1:1, z0:2, z1:2.1 }], occhio, { x:0, y:-1.6, z:3 })[1]).toBeCloseTo(2);
    expect(doveGuardo([{ x0:-1, x1:1, z0:1, z1:1.2, h:.4 }], occhio, { x:0, y:-1.6, z:3 })[1]).toBeCloseTo(3);
    expect(doveGuardo([], occhio, { x:0, y:.1, z:1 })).toBeNull();
  });
});
