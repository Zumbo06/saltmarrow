// Walks the real capsule through the finished house, without a browser. Needs the built assets (npm run assets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { importNavMesh, init, NavMeshQuery } from '@recast-navigation/core';
import * as THREE from 'three/webgpu';
import { Physics } from '../src/engine/physics.ts';
import { DOORS, PICKUPS, SPAWNS, SPOTS, type Vec3 } from '../src/data/house.ts';
import type { HouseIndex } from '../src/engine/house.ts';

const DIR = resolve(import.meta.dirname, '../public/house'), built = existsSync(resolve(DIR, 'nav_small.bin'));
test('every door, supply, machine and creature can be reached on foot', { skip: built ? false : 'house not built' }, async () => {
  await init(); const query = new NavMeshQuery(importNavMesh(new Uint8Array(readFileSync(resolve(DIR, 'nav_small.bin')))).navMesh), phys = new Physics(); await phys.load(JSON.parse(readFileSync(resolve(DIR, 'house.json'), 'utf8')) as HouseIndex);
  const far = { x: 2.6, y: 1.9, z: 2.6 }, /* the middle of these is out of reach on purpose; the parts Ines touches have their own spots */ CENTRE: Record<string, number> = { boiler: 2.4, flower: 1.8 }, obj = ([x, y, z]: Vec3) => ({ x, y, z }), targets: { id: string; at: Vec3; near: number }[] = [];
  for (const d of DOORS) if (d.rooms[0] !== 'lift' && d.kind !== 'cage') for (const s of [-1, 1]) targets.push({ id: `door ${d.id} side ${s}`, at: d.along === 'x' ? [d.at[0], d.at[1], d.at[2] + s * .75] : [d.at[0] + s * .75, d.at[1], d.at[2]], near: .6 });
  for (const p of PICKUPS) if (p.room !== 'well') targets.push({ id: p.id, at: p.at, near: 1.15 }); for (const [id, s] of Object.entries(SPOTS)) if ((s.room as string) !== 'lift') targets.push({ id, at: s.at, near: CENTRE[id] ?? 1.2 }); for (const s of SPAWNS) targets.push({ id: 'creature ' + s.id, at: s.at, near: s.habit === 'mounted' ? 1.2 : .6 });
  const feet = new THREE.Vector3(), out = new THREE.Vector3(), d = new THREE.Vector3(), failed: string[] = []; phys.place(new THREE.Vector3(7, -.46, 40)); let metres = 0, vy = 0, grounded = true;
  for (const t of targets) {
    phys.feet(feet); const goal = query.findClosestPoint(obj(t.at), { halfExtents: far }), flat = Math.hypot(goal.point.x - t.at[0], goal.point.z - t.at[2]); if (!goal.success || flat > t.near) { failed.push(`${t.id}: nearest floor is ${flat.toFixed(2)} m away`); continue; }
    const path = query.computePath({ x: feet.x, y: feet.y, z: feet.z }, goal.point, { halfExtents: far }); const last = path.path.at(-1); if (!path.success || !last || Math.hypot(last.x - goal.point.x, last.z - goal.point.z) > .3) { failed.push(`${t.id}: no way there from ${feet.toArray().map((v) => v.toFixed(1))}`); phys.place(new THREE.Vector3(goal.point.x, goal.point.y, goal.point.z)); continue; }
    for (const w of path.path) { let best = 1e9, stale = 0, stuck = false; for (;;) { phys.feet(feet); const dx = w.x - feet.x, dz = w.z - feet.z, l = Math.hypot(dx, dz); if (l < .1) break; if (l < best - .01) { best = l; stale = 0; } else if (++stale > 60) { stuck = true; break; } const v = Math.min(l, 4 / 60); vy = grounded ? -1.2 : vy - 9.81 / 60; grounded = phys.move(d.set(dx / l * v, vy / 60, dz / l * v), out); phys.step(1 / 60); metres += v; } if (stuck) { failed.push(`${t.id}: stuck at ${feet.toArray().map((v) => v.toFixed(2))} before ${w.x.toFixed(2)},${w.y.toFixed(2)},${w.z.toFixed(2)}`); phys.place(new THREE.Vector3(goal.point.x, goal.point.y, goal.point.z)); break; } }
  }
  console.log(`walked ${metres.toFixed(0)} m to ${targets.length} places`); assert.deepEqual(failed, []);
});
