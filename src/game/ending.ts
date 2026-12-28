// The last shot: the causeway, and Ines's injured hand lifted to the lens. Nothing is explained. If she ever used marrow
// salts the cut closes by itself and the tide is still in; if she never did, it bleeds and the way home is clear.
import * as THREE from 'three/webgpu';
import { loadActor } from '../engine/actor.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';

const CUT = 1.6, HAND = 4.4, LONG = 6, FADE = HAND + LONG + 1.4, END = FADE + 2.2, TIDE = { out: -8.2, in: -6.05 };
export class Ending {
  private g: Game; private rig = new THREE.Group(); private lit: Lit | null = null; private mixer: THREE.AnimationMixer | null = null; private clips = new Map<string, THREE.AnimationClip>(); private t = -1; private loading: Promise<void> | null = null; private there = false; private home = false;
  constructor(g: Game) { this.g = g; }
  get on() { return this.t >= 0; }
  /** Reads hand and causeway ahead of time. */
  load() { return this.loading ??= (async () => { const g = this.g, m = await loadActor('ines_wounded_hand', g.p.house.shared.reflections, g.held.lights as never); this.clips = m.clips; this.rig.add(m.scene); this.rig.userData.hidden = true; this.lit = g.actors.add(this.rig, 'outside', 0); g.guns.hands.own(m.scene); m.scene.traverse((o) => { const x = o as THREE.Mesh; if (x.isMesh) { x.userData.probe = this.lit!.probe; x.frustumCulled = false; } }); this.mixer = new THREE.AnimationMixer(m.scene); })(); }
  reset() { this.t = -1; this.there = false; this.rig.userData.hidden = true; this.g.outside.level.value = TIDE.out; this.mixer?.stopAllAction(); }
  start() { if (this.t >= 0) return; const g = this.g; this.t = 0; g.over = true; g.player.frozen = true; g.player.health = Math.max(g.player.health, 60); g.glass.tear(.4); g.onSound('cut', null, 1); this.prepare(); }
  prepare() { void this.load(); void this.g.p.house.ensure('outside').then(() => { this.home = true; }); }
  /** Somewhere on the way to the mainland, the camera still running. */
  private arrive() {
    const g = this.g, healed = g.state.doses > 0; this.there = true; g.outside.level.value = healed ? TIDE.in : TIDE.out; g.player.place(new THREE.Vector3(6.75, -5.7, 37.6), Math.PI); g.room = 'outside'; g.wade = 1; g.lampOn = true; g.player.pitch = g.player.aimPitch = -.1; g.glass.drops.length = 0; g.glass.splash('water', 7); g.guns.hands.rig.userData.hidden = true; this.rig.userData.hidden = false; g.actors.enter(this.lit!, 'outside'); g.p.pipeline.u.snap.value = 1;
    const a = this.mixer!.clipAction(this.clips.get(healed ? 'Final_Healed' : 'Final_Bleeding')!); a.reset().setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; a.play(); this.mixer!.update(0);
  }
  update(dt: number) {
    if (this.t < 0) return; const g = this.g, was = this.t; if (!this.there && was >= CUT - .2) { if (!this.mixer || !this.home) return; this.arrive(); } this.t += dt; const t = this.t, past = (s: number) => was < s && t >= s;
    g.glass.dark = t < CUT ? Math.min(1, t / .12) : t < FADE ? Math.max(0, 1 - (t - CUT) / 1.2) : Math.min(1, (t - FADE) / 1.3); if (past(CUT)) { g.glass.tear(.18); g.onSound('cut', null, .6); } if (past(CUT + 1)) { g.onSay('Ines: Order served.', 2.2); g.onSound('ines_end', null, 1); } if (past(HAND)) g.onSound(g.state.doses > 0 ? 'final_healed' : 'final_bleeding', null, 1); if (this.there) { this.mixer!.update(t > HAND ? dt : 0); this.rig.position.copy(g.player.eye); this.rig.quaternion.setFromEuler(_e.set(g.player.pitch, g.player.yaw, 0, 'YXZ')); } if (past(FADE)) { g.glass.tear(.12); g.onSound('spool', null, 1); } if (past(END)) g.onOver(true);
  }
}
const _e = new THREE.Euler();
