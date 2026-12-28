// The names of the six at dinner. The bells want the guests in the order of the service card, so everything hangs on them: they
// stand in large letters on both sides of the place cards, which can be picked up, and once more on the back of each chair,
// right under its bird, where nobody's head can be in the way.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GUESTS } from '../data/house.ts';
import { ActorMaterial } from '../engine/material.ts';
import type { Lit } from '../engine/prop.ts';
import type { Game } from './game.ts';
import { Sheet } from './sheets.ts';

/** Metres: how wide and high a card is, and half of what it stands on. The table's top, and how far a card stands to the left of its place, clear of the wine glass. */
const W = .2, H = .095, D = .035, TOP = .777, ASIDE = .035;
/** The plates on the chairs, in the model of the table: height of their middle, how far the leather is from the middle of the table there, and how much the backs lean. */
const PLATE = { y: .925, z: [1.167, 1.188, 1.168, -1.168, -1.178, -1.169], lean: .135 } as const;
/** Where the table stands. */
const TABLE = [-5.8, 3] as const;
/** Pixels of one name on their common picture, two beside each other: black on paper for the table, and below that light on dark enamel for the chairs, where her lamp shines straight at them. */
const CELL = [512, 256] as const, SHEET = [1024, 1536] as const, PAPER = ['#b5a883', '#5b4426', '#0a0705'], ENAMEL = ['#11181b', '#b09155', '#eadfbd'], FONT = "Georgia,'Times New Roman',serif";

function draw(c: CanvasRenderingContext2D) {
  const [w, h] = CELL; for (const [n, [ground, line, ink]] of [PAPER, ENAMEL].entries()) GUESTS.forEach((g, i) => {
    const words = g.name.split(' '), last = words.pop()!.toUpperCase(), x = i % 2 * w, y = ((i >> 1) + n * 3) * h; c.fillStyle = ground; c.fillRect(x, y, w, h); c.strokeStyle = line; c.lineWidth = 5; c.strokeRect(x + 12, y + 12, w - 24, h - 24); c.lineWidth = 2; c.strokeRect(x + 20, y + 20, w - 40, h - 40);
    c.fillStyle = ink; c.textAlign = 'center'; c.font = `italic bold 58px ${FONT}`; c.fillText(words.join(' '), x + w / 2, y + 84);
    c.font = `bold 100px ${FONT}`; const size = Math.min(100, 43500 / c.measureText(last).width); c.save(); c.translate(x + w / 2, y + 206); c.scale(1, 118 / size); c.font = `bold ${size}px ${FONT}`; c.fillText(last, 0, 0); c.restore();
  });
}
/** A folded card: the name in front and behind, plain paper inside. */
function tent(i: number): THREE.BufferGeometry {
  const p: number[] = [], n: number[] = [], uv: number[] = [], id: number[] = [], l = Math.hypot(H, D), u0 = (i % 2) * CELL[0] / SHEET[0], v0 = 1 - ((i >> 1) + 1) * CELL[1] / SHEET[1], du = CELL[0] / SHEET[0], dv = CELL[1] / SHEET[1];
  for (const s of [1, -1]) for (const inside of [false, true]) {
    const b = p.length / 3, k = inside ? -1 : 1; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { p.push(x * s * W / 2, y * H, s * D * (1 - y)); n.push(0, k * D / l, k * s * H / l); uv.push(...inside ? [u0 + du * .012, v0 + dv * .5] : [u0 + du * (x + 1) / 2, v0 + dv * y]); }
    id.push(...(inside ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3]).map((v) => v + b));
  }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(id);
}
/** The same card once more, flat in a thin frame of brass. */
function plate(i: number): { card: THREE.BufferGeometry; frame: THREE.BufferGeometry } {
  const u0 = (i % 2) * CELL[0] / SHEET[0], v0 = 1 - ((i >> 1) + 4) * CELL[1] / SHEET[1], card = new THREE.PlaneGeometry(W, W / 2).translate(0, 0, .0035), uv = card.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * CELL[0] / SHEET[0], v0 + uv.getY(k) * CELL[1] / SHEET[1]);
  const z = PLATE.z[i], s = Math.sign(z), to = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-PLATE.lean, s > 0 ? 0 : Math.PI, 0, 'YXZ')).setPosition(GUESTS[i].seat[0] - TABLE[0], PLATE.y, z); return { card: card.applyMatrix4(to), frame: new THREE.BoxGeometry(W + .012, W / 2 + .012, .006).applyMatrix4(to) };
}
export class Cards {
  private lying: Lit[] = [];
  constructor(g: Game) {
    const refl = g.p.house.shared.reflections, sheet = new Sheet(SHEET), paper = (held: boolean) => { const m = new ActorMaterial(refl, { map: sheet.texture, roughness: .85 }); m.name = 'card'; if (held) m.lightsNode = g.held.lights as never; return m; }, stands = paper(false), held = paper(true); sheet.draw(draw);
    GUESTS.forEach((guest, i) => {
      const key = 'card:' + guest.name.split(' ').at(-1), shape = tent(i), make = (m: THREE.Material) => { const o = new THREE.Object3D(), mesh = new THREE.Mesh(shape, m); mesh.name = key; mesh.castShadow = mesh.receiveShadow = m === stands; o.name = key; return o.add(mesh); };
      const o = make(stands), side = guest.face ? -1 : 1; o.position.set(guest.card[0] + side * ASIDE, TOP, guest.card[1]); o.rotation.y = (guest.face ? 0 : Math.PI) + Math.sin(i * 7) * .07; const lit = g.actors.add(o, 'dining', .08), at = o.position.clone().setY(TOP + H * .55), over = at.clone().setY(TOP + H + .055); this.lying.push(lit); g.held.kinds.set(key, () => make(held));
      g.interact.add({ id: key, room: 'dining', at, reach: 1.5 /* across the middle of the table's edge, between two chairs */, slack: .9 /* the backs of the chairs */, glimpse: .3, mesh: () => [o], text: () => guest.name, tag: () => over, can: () => !lit.root.userData.hidden, use: () => { lit.root.userData.hidden = true; g.held.read(key, at, () => { lit.root.userData.hidden = false; }); g.onSay(guest.name + '.', 3); } });
    });
    const table = g.p.house.set('diningtable'); table.when('names', () => {
      const all = GUESTS.map((_, i) => plate(i)), brass = new ActorMaterial(refl, { color: 0xa9843f, metalness: 1, roughness: .38 }); brass.name = 'pointer';
      for (const [shape, m] of [[mergeGeometries(all.map((p) => p.card)), stands], [mergeGeometries(all.map((p) => p.frame)), brass]] as const) { const o = new THREE.Mesh(shape, m); o.name = 'chair names'; o.userData = { room: g.p.house.rooms.get('dining')!.data, probe: table.probe }; o.receiveShadow = true; table.root.add(o); }
    });
  }
  reset() { for (const l of this.lying) l.root.userData.hidden = false; }
}
