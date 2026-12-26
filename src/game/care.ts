// Healing. The safe things are slow, the fast one has a price.
import * as THREE from 'three/webgpu';
import { HEAL, PLAYER } from '../data/balance.ts';
import { SPOTS, type ItemId, type Vec3 } from '../data/house.ts';
import { prop } from '../engine/prop.ts';
import type { Game } from './game.ts';

type Cure = 'bandage' | 'salts' | 'tonic';
export class Care {
  g: Game; doing: Cure | null = null; t = 0; /** health a bandage still has to give */ due = 0; private door: THREE.Object3D; private tools: THREE.Object3D; private sewing = 0;
  constructor(g: Game) {
    this.g = g; const at = SPOTS.surgeonCase.at as Vec3, lid = prop(g.p.house, 'surgeon_case'), tools = prop(g.p.house, 'case_tools'); lid.position.set(1.33, -2.5, -7.87); lid.rotation.y = -Math.PI / 2; tools.position.set(1.335, -2.5, -7.6); tools.rotation.y = -Math.PI / 2; g.actors.add(lid, 'theatre', .3); g.actors.add(tools, 'theatre', .3); this.door = lid; this.tools = tools;
    g.interact.add({ id: 'surgeon', room: 'theatre', at: new THREE.Vector3(at[0] - .12, -2.25, at[2]), slack: .5, can: () => !g.state.is('case_used') && g.player.health < PLAYER.health, use: () => { this.sewing = 0; g.onSound('case', new THREE.Vector3(...at), .6); }, held: (dt) => { if (g.player.speed > .25) { this.sewing = 0; return; } this.sewing += dt; if (Math.floor(this.sewing / 1.5) !== Math.floor((this.sewing - dt) / 1.5)) g.onSound('stitch', g.player.eye, .5); if (this.sewing >= HEAL.surgeon.time) { g.state.set('case_used'); g.player.health = PLAYER.health; this.due = 0; g.interact.drop(); } }, letGo: () => { this.sewing = 0; } });
  }
  get busy() { return this.doing !== null; }
  reset() { this.doing = null; this.t = this.due = this.sewing = 0; this.g.held.show(null); }
  /** Blood lost stops the treatment, and the thing is not used up. */
  stop() { if (!this.doing) return; this.doing = null; this.g.held.show(null); }
  start(c: Cure) { const g = this.g, h = g.player.health; if (this.doing || !g.state.has(c) || g.player.frozen) return; if (c !== 'tonic' && h + this.due >= PLAYER.health) return; if (c === 'tonic' && g.player.tonic > 5) return; this.doing = c; this.t = 0; g.held.show(c); g.onSound(c === 'bandage' ? 'linen' : c === 'salts' ? 'jar' : 'cork', null, .5); }
  /** Something chosen in the open satchel: it is used, or she turns it over in her hand. */
  fromBag(i: ItemId) { if (i === 'bandage' || i === 'salts' || i === 'tonic') this.start(i); else { this.g.held.toggle('satchel'); this.g.held.read(i, this.g.player.feet); } }
  private done(c: Cure) {
    const { state, player } = this.g; state.take(c); if (c === 'bandage') { this.due = Math.min(PLAYER.health - player.health, this.due + HEAL.bandage.amount); state.bandages++; }
    else if (c === 'salts') { player.health = Math.min(PLAYER.health, player.health + HEAL.salts.amount); state.doses++; this.g.onSound('salts', null, .8); this.g.p.witness.hit(1.4, 0, .6); } else player.tonic = HEAL.tonic.seconds; this.doing = null; this.g.held.show(null);
  }
  update(dt: number) {
    const { input } = this.g.p, p = this.g.player; if (!this.doing && !p.frozen) { if (input.hold('heal')) this.start('salts'); else if (input.tap('heal')) this.start('bandage'); }
    if (this.doing) { this.t += dt; if (this.t >= HEAL[this.doing].time) this.done(this.doing); } p.canSprint = !this.doing && !this.sewing; p.pace = this.doing ? .85 : 1;
    if (this.due > 0) { const n = Math.min(this.due, HEAL.bandage.amount / HEAL.bandage.over * dt); this.due -= n; p.health = Math.min(PLAYER.health, p.health + n); }
    const open = this.g.state.is('case_used') || this.sewing > 0 ? 1.9 : 0; this.door.rotation.y += (-Math.PI / 2 - open - this.door.rotation.y) * Math.min(1, dt * 5); this.tools.userData.hidden = this.door.rotation.y > -Math.PI / 2 - .05;
  }
  /** Where the thing is held in front of the lens, and how it is turned: x, y, z, rx, ry, rz. */
  pose(): [number, number, number, number, number, number] {
    const T = this.doing ? HEAL[this.doing].time : 1, k = Math.min(1, this.t / T), a = this.t * 7.2; if (this.doing === 'bandage') return [-.09 + k * .09, -.17 + Math.sin(a) * .045, -.3 + Math.cos(a) * .045, 0, a, Math.PI / 2]; const up = Math.min(1, k * 2.2); return [.02, -.19 + up * .08, -.3 + up * .1, .5 + (this.doing === 'tonic' ? -up * 1.5 : -up * .9), .2, .1];
  }
}
