// Tells her what to do next: a caption when it changes, the first line of the notebook, a ring on the plan, and a light at
// the thing itself. It speaks only when nobody else does and nothing is after her, except at the end of the fight in the Well,
// where nothing else says what to do. Can be switched off in the settings.
import { goal, TOLD, type Goal } from '../data/goals.ts';
import type { ItemId } from '../data/house.ts';
import type { Game } from './game.ts';

/** Seconds of quiet before it speaks, seconds that the caption stays, and quiet seconds after which it says the same again. */
const PAUSE = 2.5, STAYS = 7, AGAIN = 200, /** the same when it cannot wait */ SOON = { pause: 0, again: 25 };
export class Guide {
  g: Game; private now: Goal | null = null; private said = ''; private calm = 0; private look = 0; /** a key or the like that she has just picked up */ private got: ItemId | null = null;
  constructor(g: Game) { this.g = g; g.state.onItem = (i, n) => { if (n > 0 && TOLD[i] && !g.state.marks['told:' + i]) { g.state.marks['told:' + i] = 1; this.got = i; } }; }
  /** The next step, if she wants to be told. */
  get next(): Goal | null { return this.g.p.settings.guide ? this.now : null; }
  reset() { this.now = goal(this.g.state); this.said = ''; this.calm = 0; this.got = null; }
  private tell(text: string, step = this.said) { const m = this.g.state.marks; if (!m.guide) { m.guide = 1; text += ' (N: notes, M: plan)'; } this.said = step; this.calm = 0; this.g.say(text, STAYS); this.g.onSound('pencil', null, .4); }
  update(dt: number) {
    const g = this.g; if ((this.look -= dt) <= 0) { this.look = .3; const n = goal(g.state); if (n?.id !== this.now?.id) this.calm = 0; this.now = n; }
    const n = this.next; if (!n) { this.got = null; return; } if (g.over || g.ending.on || g.held.busy || g.puzzles.playing || g.foes.hunted && !g.foes.safe && !n.soon) return;
    if (this.got) { const t = TOLD[this.got]!; this.got = null; this.tell(t.text(g.state), t.step); return; } const fresh = n.id !== this.said;
    if (g.quiet > 0) { if (fresh) this.calm = 0; return; } this.calm += dt; if (this.calm >= (n.soon ? fresh ? SOON.pause : SOON.again : fresh ? PAUSE : AGAIN)) this.tell('Next: ' + n.text, n.id);
  }
}
