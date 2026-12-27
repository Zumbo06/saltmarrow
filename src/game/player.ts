// Ines: movement, free aim inside the picture, the lamp on her chest, stamina and health.
import * as THREE from 'three/webgpu';
import { AIM, NOISE, PLAYER } from '../data/balance.ts';
import type { Input } from './input.ts';
import type { Physics } from '../engine/physics.ts';
import type { Witness } from '../engine/witness.ts';

const rad = Math.PI / 180, wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a)), ease = (r: number, dt: number) => 1 - Math.exp(-r * dt);
export class Player {
  phys: Physics; input: Input; witness: Witness; feet = new THREE.Vector3(); velocity = new THREE.Vector3(); yaw = 0; pitch = 0; /** where the gun points */ aimYaw = 0; aimPitch = 0; health = PLAYER.health as number; stamina = PLAYER.sprintSeconds as number; tonic = 0; crouched = false; sprinting = false; sights = 0; stride = 0; speed = 0; grounded = true; stairs = 0; surface = 0; eye = new THREE.Vector3(); height = PLAYER.camera.stand as number; frozen = false; private vy = 0; private turn = 0; private winded = 0; /** frames in a row against a wall */ private blocked = 0; private lean = 0; /** 0..1 pace limit set by wounds, checks and bandages */ pace = 1; canSprint = true; noise = 0; /** what pushes her this frame */ drift = new THREE.Vector3(); /** thrown back by a blow: metres a second that wear off */ knock = new THREE.Vector3(); /** seconds for which something still has hold of her */ gripped = 0; /** she looks down into the satchel, and the mouse moves her hand */ bag = false; /** mouse travel that did not move the gun */ stolen: [number, number] = [0, 0]; private before: number | null = null;
  onStep: (surface: number, loud: number, left: boolean) => void = () => {}; onLand: (v: number) => void = () => {};
  constructor(p: Physics, i: Input, w: Witness) { this.phys = p; this.input = i; this.witness = w; }
  place(at: THREE.Vector3, yaw: number) { this.phys.place(at); this.phys.feet(this.feet); this.yaw = this.aimYaw = yaw; this.pitch = this.aimPitch = 0; this.velocity.set(0, 0, 0); this.vy = 0; this.witness.snap(); this.eye.copy(this.feet); this.eye.y += this.height; }
  reset(health: number, tonic: number) { this.health = health; this.tonic = tonic; this.stamina = PLAYER.sprintSeconds; this.frozen = this.bag = false; this.before = null; this.pace = 1; this.gripped = 0; this.knock.set(0, 0, 0); this.sights = this.speed = this.stride = this.turn = this.winded = 0; this.crouched = this.phys.crouch(false); this.height = PLAYER.camera.stand; }
  get state() { return this.health > 75 ? 'steady' : this.health > 45 ? 'hurt' : this.health > 20 ? 'bad' : 'dying'; }
  aimDir(out = new THREE.Vector3()) { return out.set(-Math.sin(this.aimYaw) * Math.cos(this.aimPitch), Math.sin(this.aimPitch), -Math.cos(this.aimYaw) * Math.cos(this.aimPitch)); }

  update(dt: number) {
    const i = this.input; let [mx, my] = i.look(); this.stolen = [0, 0]; this.noise = 0;
    if (this.bag) { this.stolen = [mx, my]; mx = my = 0; this.before ??= this.aimPitch; this.aimPitch += (-.98 - this.aimPitch) * ease(7, dt); this.pitch += (this.aimPitch - this.pitch) * ease(7, dt); } else if (this.before !== null) { this.aimPitch += (this.before - this.aimPitch) * ease(9, dt); if (my || Math.abs(this.aimPitch - this.before) < .02) this.before = null; }
    this.sights += ((i.down('sights') && !this.sprinting && !this.frozen ? 1 : 0) - this.sights) * ease(11, dt);
    // the mouse moves the gun; the picture follows by drifting, or at once when the gun reaches the edge of its zone
    if (!this.frozen) { const k = 1 - this.sights * .25; this.aimYaw -= mx * k; this.aimPitch = Math.max(-1.3, Math.min(1.3, this.aimPitch - my * k)); if (i.pressed('quickturn') && !this.turn) { this.turn = Math.PI; } }
    if (this.turn > 0) { const s = Math.min(this.turn, dt * 9.5 * (.25 + Math.sin(Math.min(1, this.turn / Math.PI) * Math.PI) * .9)); this.turn = this.turn - s < .01 ? 0 : this.turn - s; this.yaw += s; this.aimYaw += s; }
    const zx = (AIM.zoneX + (AIM.sights - AIM.zoneX) * this.sights) * rad, zy = (AIM.zoneY + (AIM.sights - AIM.zoneY) * this.sights) * rad, drift = ease(3 / AIM.drift, dt), axis = (view: number, aim: number, zone: number) => { let d = wrap(aim - view); view += d * drift; d = wrap(aim - view); if (Math.abs(d) > zone) { const over = d - Math.sign(d) * zone; view += over * ease(26, dt); d = wrap(aim - view); if (Math.abs(d) > AIM.limit * rad) view += d - Math.sign(d) * AIM.limit * rad; } return view; };
    this.yaw = axis(this.yaw, this.aimYaw, zx); this.pitch = axis(this.pitch, this.aimPitch, zy);
    // legs
    if (i.pressed('crouch') && !this.frozen) this.crouched = this.phys.crouch(!this.crouched); this.gripped = Math.max(0, this.gripped - dt); let [ax, ay] = this.frozen || this.gripped > 0 ? [0, 0] : i.axis(); const len = Math.hypot(ax, ay); if (len > 1) { ax /= len; ay /= len; }
    const want = i.down('sprint') && ay > .35 && this.canSprint && !this.frozen && this.pace > .9, tireless = this.tonic > 0; if (want && this.crouched) this.crouched = this.phys.crouch(false); this.sprinting = want && !this.crouched && this.winded <= 0 && this.health > 20 && this.speed > .5; if (this.sprinting && !tireless) { this.stamina -= dt; if (this.stamina <= 0) this.winded = 2.5; } else this.stamina = Math.min(PLAYER.sprintSeconds, this.stamina + dt * .7); this.winded = Math.max(0, this.winded - dt);
    const limp = this.tonic > 0 ? 1 : this.health <= 20 ? .72 : this.health <= 45 ? .85 : 1, top = (this.crouched ? PLAYER.crouch : this.sprinting ? PLAYER.sprint : PLAYER.walk * (1 - this.sights * .35)) * limp * this.pace, s = Math.sin(this.yaw), c = Math.cos(this.yaw), back = ay < 0 ? .8 : 1;
    const tx = (ax * c - ay * s) * top * back, tz = (-ax * s - ay * c) * top * back, acc = ease(len > .01 ? 9 : 13, dt); this.velocity.x += (tx - this.velocity.x) * acc; this.velocity.z += (tz - this.velocity.z) * acc; /* on the ground the snap of the controller holds the feet down; pressing into the floor loses frames where two floor boxes meet */ this.vy = this.grounded ? 0 : Math.max(-20, this.vy - 9.81 * dt); const was = this.vy;
    this.grounded = this.phys.move(_d.set(this.velocity.x * dt + this.drift.x, this.vy * dt, this.velocity.z * dt + this.drift.z), _m); this.knock.multiplyScalar(Math.exp(-6 * dt)); if (this.grounded && was < -4) { this.onLand(-was); this.witness.hit(-was * .8); } const flat = Math.hypot(_m.x, _m.z); this.speed += ((dt > 0 ? flat / dt : 0) - this.speed) * ease(16, dt); this.blocked = dt > 0 && flat < this.velocity.length() * dt * .4 ? this.blocked + 1 : 0; if (this.blocked > 3) { this.velocity.x = _m.x / dt; this.velocity.z = _m.z / dt; } this.stairs += ((flat > .001 && Math.abs(_m.y) > flat * .28 ? 1 : 0) - this.stairs) * ease(9, dt);
  }
  /** After the physics step: settle the eye, count steps, drive the camera. */
  late(dt: number) {
    this.phys.feet(this.feet); const h = this.crouched ? PLAYER.camera.crouch : PLAYER.camera.stand; this.height += (h - this.height) * ease(7, dt); const ground = this.phys.cast(_d.copy(this.feet).setY(this.feet.y + .3), _down, .8, 1 | 2); if (ground) this.surface = ground.surface;
    const stepLen = this.sprinting ? 1.28 : this.crouched ? .55 : .74, before = Math.floor(this.stride); if (this.grounded && this.speed > .15) this.stride += this.speed * dt / stepLen; if (Math.floor(this.stride) !== before) { const loud = this.sprinting ? 1 : this.crouched ? .16 : .45; this.noise = this.sprinting ? NOISE.sprint : this.crouched ? NOISE.crouch : NOISE.walk; this.onStep(this.surface, loud, !!(Math.floor(this.stride) & 1)); }
    // Ines leans in when she raises the sights
    this.lean += (this.sights - this.lean) * ease(8, dt); this.eye.copy(this.feet); this.eye.y += this.height - this.lean * .03; this.eye.x -= Math.sin(this.yaw) * this.lean * .05; this.eye.z -= Math.cos(this.yaw) * this.lean * .05; this.tonic = Math.max(0, this.tonic - dt);
    this.witness.update(dt, { yaw: this.yaw, pitch: this.pitch, eye: this.eye, speed: this.speed, sprint: this.sprinting, crouch: this.crouched, stride: this.stride, health: this.health, steady: this.tonic > 0, onStairs: this.stairs });
  }
}
const _d = new THREE.Vector3(), _m = new THREE.Vector3(), _down = new THREE.Vector3(0, -1, 0);
