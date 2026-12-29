import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three/webgpu';
import { curve, Fade, Spring, type Keys } from '../src/engine/motion.ts';
import { Arms, pace } from '../src/game/arms.ts';

test('a curve goes through its rows, never past them, and never backwards between rising ones', () => {
  const k: Keys = [[0, 0], [.3, 1], [.5, 4], [1, 5]]; for (const [t, v] of k) assert.ok(Math.abs(curve(k, t)[0] - v) < 1e-9); let was = -1; for (let t = 0; t <= 1; t += .01) { const v = curve(k, t)[0]; assert.ok(v >= was - 1e-9 && v <= 5); was = v; } assert.equal(curve(k, 9)[0], 5);
});
test('hands may hurry, but rounds move when they always did', () => {
  for (const [clip, moments] of [['Pistol_Reload', [0, .3, .78, 1.5, 1.78, 2.4]], ['Shotgun_Reload', [0, .3, .8, 1.95, 2.25, 2.55, 3.1]], ['Shotgun_ReloadLoops', [.12, .62, 1.32, 1.62, 1.75, 2.2]]] as const) { for (const t of moments) assert.ok(Math.abs(pace(clip, t) - t) < 1e-9, `${clip} at ${t}`); let was = -1; for (let t = 0; t < 3; t += .02) { const p = pace(clip, t); assert.ok(p >= was); was = p; } }
});
test('a new pose never shows as a jump', () => {
  const o = new THREE.Object3D(), f = new Fade([o]); f.step(1 / 60); o.position.set(1, 0, 0); o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2); f.start(.2); f.step(1 / 60); assert.ok(o.position.x < .05); assert.ok(o.quaternion.w > .99);
  for (let i = 0; i < 14; i++) { o.position.set(1, 0, 0); o.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 2); f.step(1 / 60); } assert.equal(o.position.x, 1);
});
test('springs and arms come to rest, also when a frame takes long', () => {
  const s = new Spring(18, .4); s.v = 3; for (let i = 0; i < 60; i++) s.step(.05); assert.ok(Math.abs(s.x) < 1e-3); const a = new Arms(); a.update(1 / 60, 'Pistol', null, 0, 0, 0, 1.6, 0, 0, 1); for (const n of ['mag_in', 'blast', 'close'] as const) a.blow(n); let far = 0; for (let i = 0; i < 180; i++) { a.update(1 / 60, 'Pistol', null, 0, 0, 0, 1.6, 0, 0, 1); far = Math.max(far, a.offset.length()); } assert.ok(far > .01 && far < .2, `${far}`); assert.ok(a.offset.length() < 2e-3);
});
