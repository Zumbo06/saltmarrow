// Pathfinding on the walkable surfaces made by tools/nav.ts.
import { importNavMesh, init, NavMeshQuery } from '@recast-navigation/core';
import * as THREE from 'three/webgpu';
import { bytes } from './textures.ts';

export type Size = 'small' | 'large';
export class Nav {
  private q = {} as Record<Size, NavMeshQuery>;
  async load(base = 'house/') { await init(); await Promise.all((['small', 'large'] as const).map(async (s) => { this.q[s] = new NavMeshQuery(importNavMesh(await bytes(`${base}nav_${s}.bin`)).navMesh); })); }
  /** The floor closest to a point, or null when there is none within `r` metres. */
  floor(p: THREE.Vector3, size: Size = 'small', r = 1.6, out = new THREE.Vector3()): THREE.Vector3 | null { const f = this.q[size].findClosestPoint(p, { halfExtents: { x: r, y: 1.5, z: r } }); return f.success && f.polyRef ? out.set(f.point.x, f.point.y, f.point.z) : null; }
  /** Corners of the way from one point to another, without the start. Null when there is no complete way. */
  path(from: THREE.Vector3, to: THREE.Vector3, size: Size = 'small'): THREE.Vector3[] | null { const goal = this.floor(to, size, 2.6, _g); if (!goal) return null; const r = this.q[size].computePath(from, goal, { halfExtents: { x: 1, y: 1.2, z: 1 } }), last = r.path?.at(-1); if (!r.success || !last || Math.hypot(last.x - goal.x, last.z - goal.z) > .35 || Math.abs(last.y - goal.y) > .8) return null; return r.path.slice(r.path.length > 1 ? 1 : 0).map((p) => new THREE.Vector3(p.x, p.y, p.z)); }
  /** Keeps a creature on the floor: slides along the edge of the walkable surface. */
  slide(from: THREE.Vector3, to: THREE.Vector3, size: Size, out: THREE.Vector3): THREE.Vector3 { const q = this.q[size], s = q.findNearestPoly(from, { halfExtents: { x: .5, y: 1, z: .5 } }); if (!s.success || !s.nearestRef) return out.copy(from); const m = q.moveAlongSurface(s.nearestRef, from, to); if (!m.success) return out.copy(from); out.set(m.resultPosition.x, m.resultPosition.y, m.resultPosition.z); const h = q.getPolyHeight(m.visited.at(-1) ?? s.nearestRef, out); if (h.success) out.y = h.height; return out; }
}
const _g = new THREE.Vector3();
