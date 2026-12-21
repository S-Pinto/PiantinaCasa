// Materiali fotografici (pbr.js): senza le foto (file scaricato, rete assente) il materiale resta com'era.
import { test, expect } from 'vitest';
import * as THREE from 'three';
import { pbr, pbrPronti, setPbr, fotoUrl } from '../src/pbr.js';

test('senza foto il materiale non cambia', async () => {
  const m = new THREE.MeshStandardMaterial({ color:'#ffffff', roughness:.7 });
  expect(pbr(m, 'gres', { col:true })).toBe(m);
  await new Promise(r => setTimeout(r, 20));
  expect(m.map).toBeNull(); expect(m.normalMap).toBeNull(); expect(m.roughness).toBe(.7);
  expect(pbrPronti()).toBe(0);
});
test('con la qualità Leggera niente miniature fotografiche', () => {
  setPbr(false);
  expect(fotoUrl('gres')).toBeNull();
  setPbr('alta');
  expect(fotoUrl('gres')).toMatch(/textures\/gres_col\.webp$/);
});
