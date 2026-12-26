// Keyboard, mouse and gamepad folded into named actions with tap and hold.
import { HOLD } from '../data/balance.ts';
export type Action = 'fire' | 'sights' | 'reload' | 'shove' | 'use' | 'sprint' | 'crouch' | 'quickturn' | 'gun1' | 'gun2' | 'lamp' | 'heal' | 'plan' | 'notes' | 'satchel' | 'swap';
const KEYS: Record<string, Action> = { KeyR: 'reload', KeyV: 'shove', KeyE: 'use', ShiftLeft: 'sprint', ShiftRight: 'sprint', KeyC: 'crouch', KeyQ: 'quickturn', Digit1: 'gun1', Digit2: 'gun2', KeyF: 'lamp', KeyH: 'heal', KeyM: 'plan', KeyN: 'notes', Tab: 'satchel', Mouse0: 'fire', Mouse2: 'sights' };
const PAD: [number, Action][] = [[7, 'fire'], [6, 'sights'], [2, 'reload'], [5, 'shove'], [0, 'use'], [10, 'sprint'], [11, 'crouch'], [1, 'quickturn'], [4, 'swap'], [12, 'lamp'], [13, 'heal'], [14, 'plan'], [15, 'notes'], [3, 'satchel']];
interface Key { down: boolean; t: number; pressed: boolean; released: boolean; long: boolean }

export class Input {
  keys = new Map<Action, Key>(); dx = 0; dy = 0; wheel = 0; private held = new Set<string>(); private ax = 0; private ay = 0; private lx = 0; private ly = 0; enabled = false; onPause = () => {}; onUnlock = () => {}; private padWas = new Set<number>(); private el: HTMLElement; sensitivity = 1; toggles: Partial<Record<Action, boolean>> = {}; private latched = new Set<Action>();
  constructor(el: HTMLElement) {
    this.el = el; for (const a of new Set([...Object.values(KEYS), 'swap' as Action])) this.keys.set(a, { down: false, t: 0, pressed: false, released: false, long: false });
    addEventListener('keydown', (e) => { if (!this.enabled) return; if (KEYS[e.code] || /^Key[WASD]$|^Arrow|Space/.test(e.code)) e.preventDefault(); if (e.repeat) return; this.held.add(e.code); const a = KEYS[e.code]; if (a) this.set(a, true); }); addEventListener('keyup', (e) => { this.held.delete(e.code); const a = KEYS[e.code]; if (a) this.set(a, false); });
    addEventListener('mousedown', (e) => { if (!this.enabled) return; const a = KEYS['Mouse' + e.button]; if (a) this.set(a, true); }); addEventListener('mouseup', (e) => { const a = KEYS['Mouse' + e.button]; if (a) this.set(a, false); }); addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('mousemove', (e) => { if (this.enabled && document.pointerLockElement === this.el) { this.dx += Math.max(-220, Math.min(220, e.movementX)); this.dy += Math.max(-220, Math.min(220, e.movementY)); } }); addEventListener('wheel', (e) => { if (this.enabled) this.wheel += Math.sign(e.deltaY); }, { passive: true }); addEventListener('blur', () => this.clear()); document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement !== this.el && this.enabled) this.onUnlock(); });
  }
  /** Some browsers refuse raw mouse input, and all of them refuse to take the mouse back right after Esc; a click on the picture tries again. */
  lock() { const ask = (o?: object) => (this.el.requestPointerLock as (o?: object) => Promise<void> | undefined).call(this.el, o); Promise.resolve(ask({ unadjustedMovement: true })).catch(() => Promise.resolve(ask()).catch(() => {})); }
  set(a: Action, down: boolean) { const k = this.keys.get(a)!; if (this.toggles[a] && a !== 'fire' && a !== 'reload') { if (!down) return; if (this.latched.has(a)) { this.latched.delete(a); down = false; } else this.latched.add(a); } if (down === k.down) return; k.down = down; if (down) { k.pressed = true; k.t = 0; k.long = false; } else k.released = true; }
  clear() { this.held.clear(); this.latched.clear(); for (const k of this.keys.values()) { k.down = k.pressed = k.released = k.long = false; k.t = 0; } this.dx = this.dy = 0; }
  poll(dt: number) {
    const p = navigator.getGamepads?.().find((g) => g?.connected); this.ax = this.ay = this.lx = this.ly = 0; if (p && this.enabled) { const dz = (v: number) => Math.abs(v) < .14 ? 0 : Math.sign(v) * (Math.abs(v) - .14) / .86; this.ax = dz(p.axes[0]); this.ay = dz(p.axes[1]); const x = dz(p.axes[2]), y = dz(p.axes[3]); this.lx = x * Math.abs(x) * 1500 * dt; this.ly = y * Math.abs(y) * 1000 * dt; for (const [i, a] of PAD) { const on = (p.buttons[i]?.value ?? 0) > .4; if (on !== this.padWas.has(i)) { this.set(a, on); if (on) this.padWas.add(i); else this.padWas.delete(i); } } if (p.buttons[9]?.pressed) { if (!this.padWas.has(9)) { this.padWas.add(9); this.onPause(); } } else this.padWas.delete(9); }
    for (const k of this.keys.values()) if (k.down) { const was = k.t; k.t += dt; if (was < HOLD && k.t >= HOLD) k.long = true; }
  }
  /** Mouse travel since the last call, in radians. */
  look(): [number, number] { const k = .0011 * this.sensitivity, r: [number, number] = [(this.dx + this.lx) * k, (this.dy + this.ly) * k]; this.dx = this.dy = 0; return r; }
  axis(): [number, number] { const h = (c: string) => this.held.has(c) ? 1 : 0; return [Math.max(-1, Math.min(1, h('KeyD') + h('ArrowRight') - h('KeyA') - h('ArrowLeft') + this.ax)), Math.max(-1, Math.min(1, h('KeyW') + h('ArrowUp') - h('KeyS') - h('ArrowDown') - this.ay))]; }
  down(a: Action) { return this.keys.get(a)!.down; } pressed(a: Action) { return this.keys.get(a)!.pressed; } released(a: Action) { return this.keys.get(a)!.released; }
  /** Released before it counted as a hold. */
  tap(a: Action) { const k = this.keys.get(a)!; return k.released && k.t < HOLD; }
  /** True on the one frame a press turns into a hold. */
  hold(a: Action) { return this.keys.get(a)!.long; }
  end() { for (const k of this.keys.values()) k.pressed = k.released = k.long = false; this.wheel = 0; }
}
