// Walks the real capsule through the finished house, without a browser. Needs the built assets (npm run assets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importNavMesh, init, NavMeshQuery } from '@recast-navigation/core';
import * as THREE from 'three/webgpu';
import { Physics } from '../src/engine/physics.ts';
import { DOORS, PICKUPS, SPAWNS, SPOTS, START, type Vec3 } from '../src/data/house.ts';
import type { HouseIndex } from '../src/engine/house.ts';

const DIR = resolve(import.meta.dirname, '../public/house'), built = existsSync(resolve(DIR, 'nav_small.bin'));
test('every door, supply, machine and creature can be reached on foot', { skip: built ? false : 'house not built' }, async () => {
  await init(); const query = new NavMeshQuery(importNavMesh(new Uint8Array(readFileSync(resolve(DIR, 'nav_small.bin')))).navMesh), phys = new Physics(); await phys.load(JSON.parse(readFileSync(resolve(DIR, 'house.json'), 'utf8')) as HouseIndex);
  const far = { x: 2.6, y: 1.9, z: 2.6 }, /* the middle of these is out of reach on purpose; the parts Ines touches have their own spots */ CENTRE: Record<string, number> = { boiler: 2.4, flower: 1.8 }, obj = ([x, y, z]: Vec3) => ({ x, y, z }), targets: { id: string; at: Vec3; near: number }[] = [];
  for (const d of DOORS) if (d.rooms[0] !== 'lift' && d.kind !== 'cage') for (const s of [-1, 1]) targets.push({ id: `door ${d.id} side ${s}`, at: d.along === 'x' ? [d.at[0], d.at[1], d.at[2] + s * .75] : [d.at[0] + s * .75, d.at[1], d.at[2]], near: .6 });
  for (const p of PICKUPS) if (p.room !== 'well') targets.push({ id: p.id, at: p.at, near: 1.15 }); for (const [id, s] of Object.entries(SPOTS)) if ((s.room as string) !== 'lift') targets.push({ id, at: s.at, near: CENTRE[id] ?? 1.2 }); for (const s of SPAWNS) targets.push({ id: 'creature ' + s.id, at: s.at, near: s.habit === 'mounted' ? 1.2 : .6 });
  const feet = new THREE.Vector3(), out = new THREE.Vector3(), d = new THREE.Vector3(), failed: string[] = []; phys.place(new THREE.Vector3(...START.at)); let metres = 0, vy = 0, grounded = true;
  for (const t of targets) {
    phys.feet(feet); const goal = query.findClosestPoint(obj(t.at), { halfExtents: far }), flat = Math.hypot(goal.point.x - t.at[0], goal.point.z - t.at[2]); if (!goal.success || flat > t.near) { failed.push(`${t.id}: nearest floor is ${flat.toFixed(2)} m away`); continue; }
    const path = query.computePath({ x: feet.x, y: feet.y, z: feet.z }, goal.point, { halfExtents: far }); const last = path.path.at(-1); if (!path.success || !last || Math.hypot(last.x - goal.point.x, last.z - goal.point.z) > .3) { failed.push(`${t.id}: no way there from ${feet.toArray().map((v) => v.toFixed(1))}`); phys.place(new THREE.Vector3(goal.point.x, goal.point.y, goal.point.z)); continue; }
    for (const w of path.path) { let best = 1e9, stale = 0, stuck = false; for (;;) { phys.feet(feet); const dx = w.x - feet.x, dz = w.z - feet.z, l = Math.hypot(dx, dz); if (l < .1) break; if (l < best - .01) { best = l; stale = 0; } else if (++stale > 60) { stuck = true; break; } const v = Math.min(l, 4 / 60); vy = grounded ? 0 : vy - 9.81 / 60; grounded = phys.move(d.set(dx / l * v, vy / 60, dz / l * v), out); phys.step(1 / 60); metres += v; } if (stuck) { failed.push(`${t.id}: stuck at ${feet.toArray().map((v) => v.toFixed(2))} before ${w.x.toFixed(2)},${w.y.toFixed(2)},${w.z.toFixed(2)}`); phys.place(new THREE.Vector3(goal.point.x, goal.point.y, goal.point.z)); break; } }
  }
  console.log(`walked ${metres.toFixed(0)} m to ${targets.length} places`); assert.deepEqual(failed, []);
});
test('nothing on the floor of a doorway swallows a step', { skip: built ? false : 'house not built' }, async () => {
  const phys = new Physics(), out = new THREE.Vector3(), d = new THREE.Vector3(); await phys.load(JSON.parse(readFileSync(resolve(DIR, 'house.json'), 'utf8')) as HouseIndex); const lost: string[] = [];
  for (const door of DOORS) { if (door.kind === 'cage' || door.rooms.includes('well')) continue; const ax = door.along === 'x'; for (const speed of [1, 1.9, 4]) for (const s of [-1, 1]) { const at = new THREE.Vector3(...door.at); if (ax) at.z -= s * .5; else at.x -= s * .5; phys.place(at); const v = speed / 60; let n = 0; for (let i = 0; i < 1 / v; i++) { phys.move(d.set(ax ? 0 : s * v, 0, ax ? s * v : 0), out); phys.step(1 / 60); if (Math.hypot(out.x, out.z) < v * .5) n++; } if (n > 1) lost.push(`${door.id} at ${speed} m/s towards ${s}: ${n} frames lost`); } }
  assert.deepEqual(lost, []);
});
test('a closed door can be walked into and away from', { skip: built ? false : 'house not built' }, async () => {
  const phys = new Physics(), out = new THREE.Vector3(), d = new THREE.Vector3(), f = new THREE.Vector3(); await phys.load(JSON.parse(readFileSync(resolve(DIR, 'house.json'), 'utf8')) as HouseIndex); const leaf = phys.leaf(1, 2.1, .3); leaf.body.setTranslation({ x: 13, y: 4, z: -1.75 }, true); phys.step(1 / 60); const stuck: string[] = [];
  const walk = (a: number, v: number, n: number) => { for (let i = 0; i < n; i++) { phys.move(d.set(-Math.sin(a) * v / 60, 0, -Math.cos(a) * v / 60), out); phys.step(1 / 60); } phys.feet(f); return f.z; };
  for (let i = 0; i < 40; i++) for (const back of [-1.2, -.43, 0, .43, 1.2]) { phys.place(new THREE.Vector3(13.35 + i * .011, 4, -2.6 - i * .007)); const z = walk(Math.PI + (i % 7 - 3) * .16, i & 1 ? 4 : 1.9, 40), gone = z - walk(back, 1.9, 20); if (gone < .15) stuck.push(`start ${i}, away at ${back}: moved ${gone.toFixed(3)} m`); }
  assert.deepEqual(stuck, []);
});
