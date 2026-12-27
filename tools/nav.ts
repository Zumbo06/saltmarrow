// Walkable surfaces for the creatures, made from the same boxes the player collides with. Door leaves are not part of
// it: the game closes doors itself. Two sizes, because the Groom does not fit where a Footman walks.
import { exportNavMesh, init } from '@recast-navigation/core';
import { generateSoloNavMesh } from '@recast-navigation/generators';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CASE, DOORS, PLINTH } from '../src/data/house.ts';

const OUT = resolve(import.meta.dirname, '../public/house'), CS = .06, CH = .04;
export const AGENTS = { small: { radius: .24, height: 1.8, climb: .34 }, large: { radius: .5, height: 1.95, climb: .34 } } as const;
const CORNERS = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], FACES = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5];
export function boxes(colliders: number[][]): [Float32Array, Uint32Array] {
  const P = new Float32Array(colliders.length * 24), I = new Uint32Array(colliders.length * 36);
  colliders.forEach(([cx, cy, cz, hx, hy, hz, qx, qy, qz, qw], n) => { CORNERS.forEach(([a, b, c], i) => { const x = a * hx, y = b * hy, z = c * hz, tx = 2 * (qy * z - qz * y), ty = 2 * (qz * x - qx * z), tz = 2 * (qx * y - qy * x); P.set([cx + x + qw * tx + qy * tz - qz * ty, cy + y + qw * ty + qz * tx - qx * tz, cz + z + qw * tz + qx * ty - qy * tx], (n * 8 + i) * 3); }); FACES.forEach((f, i) => { I[n * 36 + i] = n * 8 + f; }); }); return [P, I];
}
/** Where the bookcase of the hidden stair stands when it is open. Ways lead around it, whether it is or not. */
function opened() { const d = DOORS.find((x) => x.kind === 'bookcase')!, a = Math.PI - CASE.swing, x = CASE.w / 2, z = CASE.off; return [d.at[0] + CASE.w / 2 + Math.cos(a) * x + Math.sin(a) * z, d.at[1] + 1.05, d.at[2] - Math.sin(a) * x + Math.cos(a) * z, CASE.w / 2, 1.05, CASE.deep / 2, 0, Math.sin(a / 2), 0, Math.cos(a / 2)]; }
/** Low enough to step onto, but nobody walks across the plinth of the Hound. */
function plinth() { const p = PLINTH, a = p.face + Math.PI / 2; return [p.at[0], p.at[1] + 1, p.at[2], p.long / 2, 1, p.wide / 2, 0, Math.sin(a / 2), 0, Math.cos(a / 2)]; }
export async function buildNav() {
  const t0 = performance.now(); await init(); const house = JSON.parse(readFileSync(resolve(OUT, 'house.json'), 'utf8')) as { rooms: Record<string, { colliders: number[][] }> }, [P, I] = boxes([...Object.values(house.rooms).flatMap((r) => r.colliders), opened(), plinth()]); const sizes: string[] = [];
  for (const [name, a] of Object.entries(AGENTS)) { const r = generateSoloNavMesh(P, I, { cs: CS, ch: CH, walkableSlopeAngle: 50, walkableHeight: Math.ceil(a.height / CH), walkableClimb: Math.floor(a.climb / CH), walkableRadius: Math.ceil(a.radius / CS), maxEdgeLen: Math.round(6 / CS), maxSimplificationError: 1.1, minRegionArea: 60, mergeRegionArea: 300, detailSampleDist: 6, detailSampleMaxError: 1 }); if (!r.success) throw new Error(`nav ${name}: ${r.error}`); const data = exportNavMesh(r.navMesh); writeFileSync(resolve(OUT, `nav_${name}.bin`), data); sizes.push(`${name} ${(data.byteLength / 1024).toFixed(0)} kB`); }
  console.log(`nav: ${sizes.join(', ')}, ${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
if (process.argv[1]?.endsWith('nav.ts')) await buildNav();
