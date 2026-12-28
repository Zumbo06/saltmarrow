// Combat, movement and camera numbers. All of them come from the design document unless a comment says otherwise.
import type { EnemyKind } from './house.ts';

export const PLAYER = {
  health: 100, walk: 1.9, crouch: 1.0, sprint: 4.0, sprintSeconds: 5,
  /** her eyes; the design document has the camera on her chest, at 1.35 and .85 */ camera: { stand: 1.62, crouch: .93 }, /** how tall she is for walls and ceilings */ tall: { stand: 1.72, crouch: .98 }, reach: 1.2, /** highest and lowest thing she can touch, from the eyes */ up: .65, down: 1.95,
  shove: { push: 1.5, recovery: 1.2 },
} as const;

export const AIM = { zoneX: 18, zoneY: 12, limit: 26, sights: 5, drift: 1.5 } as const; // degrees, seconds

export const LENS = { fov: 98, min: 75, max: 120, fisheye: 1, rollingShutter: .012, exposure: .8, whiteBalance: 1.5, lampAngle: 45 } as const;
export const STABILISER = { lag: .09, absorb: 6, breath: .3, bob: .01, hitTilt: 15 } as const;

export type Ammo = 'lead' | 'steel' | 'buckshot' | 'phosphor';
export const AMMO: Record<Ammo, { flesh: number; brass: number; pellets: number; pierce?: true; burn?: { perSecond: number; seconds: number } }> = {
  lead: { flesh: 25, brass: 6, pellets: 1 }, steel: { flesh: 25, brass: 37, pellets: 1, pierce: true },
  buckshot: { flesh: 18, brass: 4, pellets: 8 }, phosphor: { flesh: 90, brass: 90, pellets: 1, burn: { perSecond: 15, seconds: 4 } },
};
export const PROVOST = { capacity: 8, interval: 1 / 3, reload: 2.4, check: 1.2, range: 15, afterCheck: .25 } as const;
export const HUNTSMAN = { capacity: 2, interval: .25, reload: 3.1, reloadLoops: 2.2, check: 1.6, range: 5, farRange: 9, afterCheck: .5 } as const;
export const HOLD = .35; // seconds before a tap becomes a hold

export const HEAL = {
  bandage: { amount: 25, over: 8, time: 3.5 }, salts: { amount: 50, over: 0, time: 1.2 },
  tonic: { seconds: 45, time: 1.5 }, surgeon: { amount: 100, time: 9 },
} as const;

export type RegionId = string;
/** k multiplies damage. Brass regions use the ammunition's brass column. */
export interface Region { k: number; brass?: true; weak?: true }
export const REGIONS: Record<EnemyKind | 'household', Record<RegionId, Region>> = {
  footman: { head: { k: 2.8 }, governor: { k: 0, weak: true }, body: { k: 1 }, forearm: { k: 1, brass: true }, arm: { k: .5 }, legL: { k: .5 }, legR: { k: .5 } },
  hound: { plate: { k: 2, brass: true }, jaws: { k: 2 }, lung: { k: 2, weak: true }, body: { k: 1 }, foreleg: { k: 2, brass: true }, hind: { k: .5 } }, // the GDD gives its brass no more than anybody else's (k 1), but it runs at her face first
  groom: { man: { k: 2 }, horse: { k: 1 }, spine: { k: 1, brass: true, weak: true }, canister: { k: 1, brass: true }, armL: { k: .5 }, armR: { k: .5 }, hands: { k: .5 }, body: { k: 1 } },
  household: { governor: { k: 1, brass: true, weak: true }, arm: { k: 1 }, flesh: { k: 1 }, orrin: { k: 1 }, iron: { k: 1, brass: true } }, // in the GDD arms take half, Orrin and the iron nothing
};
/** Damage of one projectile, before distance. The spine of the Groom is only soft after a missed charge. */
export function damage(kind: EnemyKind | 'household', region: RegionId, ammo: Ammo, exposed = false): number {
  const r = REGIONS[kind][region], a = AMMO[ammo];
  if (kind === 'footman' && region === 'governor') return 1e4;
  if (kind === 'household' && region === 'governor') return ammo === 'lead' ? 25 : ammo === 'steel' ? 37 : ammo === 'buckshot' ? 4 : 90; // GDD: 25 lead, 37 steel-core
  if (kind === 'groom' && region === 'spine' && exposed) return a.flesh * 2;
  return r.brass ? a.brass * (r.k || 1) : Math.floor(a.flesh * r.k);
}

export const ENEMY = {
  footman: { health: 130, speed: 1.2, lunge: 3, swing: 20, grab: 30, sight: 12 },
  hound: { health: 35, /* 70 in the GDD: three of them at once were too much */ speed: 6, limp: 2.5, bite: 12 },
  groom: { health: 520, speed: 2.5, charge: 7, hurtCharge: 5, hit: 45, /* close by, not in the GDD */ stamp: 30, door: 3 },
} as const;
export const BOSS = {
  // 75, 900 and 110 in the GDD: it took too long, so everything that has to be shot off it is about 30 % less
  governor: 50, health: 630, drive: 77, /** health at which it tears loose from the chains, whatever was hit until then */ tear: 420, /** how much more a hit on a governor takes */ weak: 2, armStop: 110, armLimp: 3, crawl: 3.2, warn: 1.2, valve: 150, valveStun: 3, turns: 3, turnSeconds: 4, /** share of the walkway the arms reach */ sweepTo: 2 / 3,
  // not in the GDD, which only says that nothing kills from full health
  sweep: 30, slam: 34, /** pause between two sweeps, shorter with every governor that is gone */ rest: [2.3, 3.6], /** health at which each guest pulls free */ leave: { guest_lisle: 280, guest_ashcombe: 140 }, /** seconds it leaves her alone with a guest that got up, and seconds its chains hold it high after a governor broke */ away: 11, high: 6.5, /** seconds it stays out of the water when nobody drives it back */ stay: 14, sea: 15, /** seconds with nothing left to shoot or to pick up until something falls down the shaft */ alms: 4,
} as const;
/** What a hit takes from the health of the Household: the same wherever it lands and from whichever side, and more on a governor. `damage` is what a governor itself takes. */
export function bossHarm(region: RegionId, ammo: Ammo): number { return AMMO[ammo].flesh * (region === 'governor' ? BOSS.weak : 1); }
export const MAX_ACTIVE = 5;
export const NOISE = { crouch: 0, walk: 5, sprint: 12, shove: 6, provost: 30, huntsman: 40, steam: 24, clicks: 3 } as const; // metres; not in the GDD, tuned here
