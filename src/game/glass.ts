// What sticks to the lens and what hurts the recording: water, blood, salt, white-outs, torn frames. Ines wipes the glass
// with her sleeve once she has stood still for two seconds.
import type * as THREE from 'three/webgpu';
import type { Game } from './game.ts';

type Stain = 'water' | 'blood' | 'salt'; const KIND: Record<Stain, number> = { water: 1, blood: 2, salt: 3 };
interface Drop { x: number; y: number; r: number; kind: number; life: number; fade: number; run: number }
export class Glass {
  g: Game; drops: Drop[] = []; private still = 0; private white = 0; private hold = 0; private fade = 9; private torn = 0; private fits = 0; steam = 0; /** picture fades out after the end */ dark = 0; dead = 0;
  constructor(g: Game) { this.g = g; }
  reset() { this.drops.length = 0; this.still = this.white = this.hold = this.torn = this.fits = this.steam = this.dark = this.dead = 0; }
  splash(kind: Stain, n: number, size = 1) { for (let i = 0; i < n; i++) { if (this.drops.length >= 20) this.drops.shift(); const a = Math.random() * 6.28, d = .12 + Math.sqrt(Math.random()) * .7; this.drops.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * .62, r: (.012 + Math.random() * .035) * size, kind: KIND[kind], life: .98, fade: kind === 'water' ? .12 : kind === 'salt' ? .2 : .012, run: kind === 'water' && Math.random() < .4 ? .03 + Math.random() * .1 : kind === 'blood' ? .004 : 0 }); } }
  /** One small drop that dries by itself; it is not worth wiping. */
  rain() { if (this.drops.length >= 12) return; const a = Math.random() * 6.28, d = .15 + Math.sqrt(Math.random()) * .75; this.drops.push({ x: Math.cos(a) * d, y: Math.sin(a) * d * .55, r: .004 + Math.random() * .011, kind: KIND.water, life: .9, fade: .3, run: Math.random() < .3 ? .05 + Math.random() * .1 : 0 }); }
  /** Blinds the camera: `k` is how white, `hold` how long before it recovers, `fade` how fast it does. */
  flash(k: number, hold = .033, fade = 9) { const soft = this.g.p.settings.reducedFlashes; if (k >= this.white) this.fade = fade; this.white = Math.max(this.white, soft ? k * .12 : k); this.hold = Math.max(this.hold, soft ? 0 : hold); }
  tear(seconds: number) { if (!this.g.p.settings.reducedFlashes) this.torn = Math.max(this.torn, seconds); }
  update(dt: number) {
    const u = this.g.p.pipeline.u, p = this.g.player, h = p.health, hands = this.g.guns.hands, out = this.g.p.pipeline.drops as THREE.Vector4[];
    this.still = p.speed < .1 && this.drops.some((d) => d.r > .016) ? this.still + dt : 0; if (this.still > 2 && hands.wiped < 0 && this.drops.some((d) => d.life > .3) && !this.g.held.busy && !this.g.care.busy && !this.g.guns.busy && p.sights < .1) { hands.wipe(); this.g.onSound('wipe', null, .8); } if (hands.wiped >= 0) { if (p.speed > .4 || p.sights > .3) hands.unwipe(); const x = 1.1 - (hands.wiped - .32) / .4 * 2.2; for (const d of this.drops) if (d.x > x) d.life = Math.min(d.life, .001); this.still = 0; }
    for (const d of this.drops) { d.life -= d.fade * dt; d.y += d.run * dt; } this.drops = this.drops.filter((d) => d.life > .01); out.forEach((v, i) => { const d = this.drops[i]; if (d) v.set(d.x, d.y, d.r, d.kind + Math.min(.99, d.life)); else v.set(0, 0, 0, 0); });
    if (this.hold > 0) this.hold -= dt; else this.white *= Math.exp(-dt * this.fade); u.flash.value = this.white < .003 ? 0 : this.white; this.torn = Math.max(0, this.torn - dt); if (h > 0 && h <= 20 && p.tonic <= 0 && (this.fits -= dt) < 0) { this.fits = .7 + Math.random() * 2.4; this.tear(.05 + Math.random() * .12); }
    u.torn.value = this.torn > 0 ? 1 : 0; const want = h > 45 ? 0 : Math.min(1, (45 - h) / 40) * .8; u.blood.value += (want - u.blood.value) * Math.min(1, dt * 1.6); this.steam = Math.max(0, this.steam - dt * .35); u.steam.value = Math.min(1, this.steam); u.fade.value = 1 - this.dark; u.dead.value = this.dead;
  }
}
