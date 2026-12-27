// The few moving parts that no finished model has, each around its own origin. Names are used by the game code.
import { bend, Kit, reseed, type P3 } from './kit.ts';
import { wheel } from './shell.ts';
import { flank } from './shape.ts';
import { DEEP, DOORS, STALL } from '../src/data/house.ts';

const T = (r: number, g = r, b = g): P3 => [r, g, b], PI = Math.PI;
/** The iron door of the boiler room with its hinge at x = 0, reaching towards +x. All other leaves come from the kits. */
function leaf(k: Kit, w: number, h: number) {
  const c = w / 2;
  k.box(c, 0, 0, w, h, .03, 'iron', { b: .004, t: T(1.5, 1.4, 1.25) }); for (const y of [.12, h * .48, h - .22]) for (const s of [-1, 1]) { k.box(c, y, s * .021, w - .03, .1, .014, 'iron', { b: .004 }); for (let i = 0; i < 6; i++) k.ball(.07 + i * (w - .14) / 5, y + .05, s * .03, .012, 'iron', { seg: 6 }, .6); } for (const s of [-1, 1]) k.at(w - .1, 1, s * .02, s < 0 ? PI : 0, () => { k.box(0, -.1, .004, .07, .24, .01, 'iron', { b: .003 }); k.tube(bend([[0, -.06, .01], [0, -.06, .06], [0, .1, .06], [0, .1, .01]], .03, 4), .012, 'brass', { seg: 8 }); });
}

export function buildProps(): { kit: Kit; ranges: Record<string, [number, number]> } {
  const k = new Kit(), ranges: Record<string, [number, number]> = {}; reseed(7); const prop = (name: string, fn: () => void) => { const a = k.I.length; fn(); ranges[name] = [a, k.I.length - a]; };
  for (const d of DOORS) if (d.kind === 'iron' && !d.set) prop(`door:${d.id}`, () => leaf(k, d.w - .008, d.h - .008));
  prop('valve', () => { wheel(k, 0, 0, .05, .06, 'enamel'); k.cyl([0, 0, -.01], [0, 0, .05], .012, .012, 'brass'); }); // on the hot pipes of the conservatory
  // the two leaves of the stall in the theatre, hinges at x = 0
  for (const [name, s] of [['stall_l', 1], ['stall_r', -1]] as [string, number][]) prop(name, () => { const w = STALL.w / 2 - .01, c = s * w / 2; k.box(c, .02, 0, w, STALL.h - .03, .06, 'iron', { b: .012, t: T(1.4, 1.3, 1.15) }); for (const f of [1, -1]) { for (const h of [.3, 1.45, 2.6]) { k.box(c, h, f * .04, w - .05, .11, .03, 'iron', { b: .006 }); for (let i = 0; i < 6; i++) k.ball(s * (.1 + i * .19), h + .055, f * .058, .015, 'iron', { seg: 6 }); } k.at(s * (w - .09), 0, f * .03, f < 0 ? PI : 0, () => k.tube(bend([[0, 1.2, 0], [0, 1.2, .08], [0, 1.7, .08], [0, 1.7, 0]], .03, 3), .016, 'brass', { seg: 8 })); } });
  // a pillar of the shaft: whole, its stump, and what stays hanging from the roof
  prop('pillar', () => k.cast('WellPillar', (p) => { p.y = .3 + p.y * 9.3 / 6; }, { wet: .3 })); prop('pillar_stump', () => k.cast('WellPillarBroken', (p) => { p.y += .3; }, { wet: .3 })); prop('pillar_top', () => k.cast('WellPillarBroken', (p, n) => { const far = Math.hypot(p.x, p.z) > .78; p.y = far ? 9.6 : 9.62 - p.y * 1.1; if (far) { p.x *= .3; p.z *= .3; } p.z = -p.z; n.y = -n.y; n.z = -n.z; }, { wet: .3 }));
  prop('flank', () => k.mesh(flank(DEEP.long, DEEP.thick), 'enamel', { wet: .5, t: T(.95, .97, .86) })); // what passes under the grating
  return { kit: k, ranges };
}
