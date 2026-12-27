// The thing in the shaft. It is never shown whole and it never notices Ines: water that heaves for no reason, a sound,
// and once, one pale shape that takes nine seconds to pass under the grating she stands on.
import * as THREE from 'three/webgpu';
import { DEEP, GRATE, WATER, WELL, wellAt } from '../data/house.ts';
import { prop, type Lit } from '../engine/prop.ts';
import { drownedSkin, Water } from '../engine/water.ts';
import type { Game } from './game.ts';

const AT = new THREE.Vector3(...wellAt(0, GRATE.r)), SPAN = DEEP.long + 2 * GRATE.half;
/** Nothing in the shaft is seen deeper than this below the surface. */
const MURK = 1.35;
export class Deep {
  g: Game; water: Water; private murk: THREE.Mesh; private body: Lit; private t = -1; /** water level above the walkway */ level = -WATER; private breath = 0;
  constructor(g: Game) {
    this.g = g; this.water = new Water(g.p.house.shared.reflections, WELL.outer - .05, WELL.inner, WELL.centre[1]); this.water.mesh.position.set(WELL.centre[0], WELL.centre[1] - WATER, WELL.centre[2]); g.actors.add(this.water.mesh, 'well', .6); this.murk = new THREE.Mesh(new THREE.CircleGeometry(WELL.inner - .02, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x010403, transparent: true, opacity: .96 })); this.murk.name = 'murk'; this.murk.position.copy(this.water.mesh.position); g.actors.add(this.murk, 'well', 0);
    const o = prop(g.p.house, 'flank'); (o.children[0] as THREE.Mesh).material = drownedSkin(g.p.house.shared.reflections, this.water.level); o.children[0].castShadow = false; o.userData.hidden = true; this.body = g.actors.add(o, 'well', 2.4);
  }
  reset() { this.t = -1; this.level = -WATER; this.body.root.userData.hidden = true; (this.water.swell.value as THREE.Vector4).w = 0; }
  /** Is it under her right now? */ get passing() { return this.t >= 0; }
  update(dt: number) {
    const g = this.g; if (g.room !== 'well') return; const p = g.player.feet, w = this.water; this.breath += dt; w.mesh.position.y = WELL.centre[1] + this.level + Math.sin(this.breath * .42) * .035; w.level.value = w.mesh.position.y; this.murk.position.y = w.mesh.position.y - MURK;
    if (this.t < 0) { if (!g.state.marks['deep'] && Math.hypot(p.x - AT.x, p.z - AT.z) < 2.3 && Math.abs(p.y - AT.y) < 1) { g.state.marks['deep'] = 1; this.t = 0; this.body.root.userData.hidden = false; g.onSound('deep', AT, 1); } return; }
    this.t += dt; const k = this.t / DEEP.seconds, o = this.body.root, s = w.swell.value as THREE.Vector4, up = Math.min(1, this.t / 1.2) * Math.max(0, Math.min(1, (DEEP.seconds + 1.5 - this.t) / 2)); // the first of it reaches the near edge at 0, the last of it leaves the far edge at 1
    o.position.set(AT.x - GRATE.half + SPAN * k - DEEP.long / 2, AT.y - DEEP.deep + Math.sin(k * 5) * .12, AT.z + Math.sin(k * 3.1) * .1); o.rotation.set(0, Math.PI / 2, 0); o.rotateZ(Math.sin(k * 4) * .3); s.set(AT.x, AT.z, 2.4, up * .8); w.mesh.position.y += up * .1; g.p.witness.shake(.012 * up);
    if (this.t > DEEP.seconds + 1.5) { this.t = -1; s.w = 0; o.userData.hidden = true; }
  }
}
