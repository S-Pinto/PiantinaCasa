// Gres della cucina: il disegno a codice e la foto preparata da tools/texture.py hanno la stessa posa, altrimenti
// quando la foto arriva le fughe si spostano sotto gli occhi.
import fs from 'node:fs';
import { test, expect } from 'vitest';
import { FLOORS } from '../src/materials.js';

const numeri = (file, nome) => fs.readFileSync(file, 'utf8').match(new RegExp(nome + ' = \\[([^\\]]+)\\]'))[1].split(',').map(Number);

test('stessa posa e stessa misura per disegno e foto', () => {
  expect(numeri('src/textures.js', 'SFALSO_GRES')).toEqual(numeri('tools/texture.py', 'GRES_SFALSO'));
  const m = JSON.parse(fs.readFileSync('textures/indice.json', 'utf8')).gres.m, map = FLOORS.gres.mk().map;
  expect(map.repeat.x).toBeCloseTo(1 / m); expect(map.repeat.y).toBeCloseTo(1 / m);
});
test('due file di listelli vicine non hanno i giunti allineati', () => {
  const s = numeri('src/textures.js', 'SFALSO_GRES');
  s.forEach((a, i) => { const d = Math.abs(a - s[(i + 1) % s.length]); expect(Math.min(d, 1 - d)).toBeGreaterThan(.15); });
});
