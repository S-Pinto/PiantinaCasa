// Geometria 2D di core.js: punti nei poligoni, distanze dai segmenti, aree.
import { describe, test, expect } from 'vitest';
import { pointInPoly, segDist, polyArea, isRectPts, X, Z, S } from '../src/core.js';

const quadrato = [[0, 0], [10, 0], [10, 10], [0, 10]];
const elle = [[0, 0], [20, 0], [20, 10], [10, 10], [10, 20], [0, 20]];

describe('geometria', () => {
  test('punto dentro e fuori da un poligono', () => {
    expect(pointInPoly(5, 5, quadrato)).toBe(true);
    expect(pointInPoly(15, 5, quadrato)).toBe(false);
    expect(pointInPoly(15, 15, elle)).toBe(false);     /* nel buco della L */
    expect(pointInPoly(5, 15, elle)).toBe(true);
  });
  test('distanza da un segmento', () => {
    expect(segDist(5, 3, 0, 0, 10, 0)).toBeCloseTo(3);
    expect(segDist(13, 4, 0, 0, 10, 0)).toBeCloseTo(5);  /* oltre la fine: distanza dall'estremo */
    expect(segDist(2, 2, 1, 1, 1, 1)).toBeCloseTo(Math.SQRT2);  /* segmento lungo zero */
  });
  test('area dei poligoni, in qualunque verso', () => {
    expect(polyArea(quadrato)).toBe(100);
    expect(polyArea(quadrato.slice().reverse())).toBe(100);
    expect(polyArea(elle)).toBe(300);
  });
  test('rettangoli', () => {
    expect(isRectPts(quadrato)).toBe(true);
    expect(isRectPts([[0, 0], [10, 0], [12, 10], [0, 10]])).toBe(false);
  });
  test('scala: 1 px della piantina = 4 cm', () => {
    expect(S).toBe(0.04);
    expect(X(100) - X(0)).toBeCloseTo(4);
    expect(Z(25) - Z(0)).toBeCloseTo(1);
  });
});
