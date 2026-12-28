// The big pieces that come as finished models in Assets/. The house builder places them; until a file exists, its own
// stand-in is built instead, so models can arrive in any order. Boxes are in the model's own space: x east, y up, front +z.
import type { RoomId } from './house.ts';

/** x0, y0, z0, x1, y1, z1 and what it sounds like: 0 stone, 1 wood, 2 metal, 3 soft, 4 glass. */
export type Solid = [number, number, number, number, number, number, number];
type Box = [number, number, number, number, number, number];
export interface SetModel {
  /** Nodes that never move and are drawn in one go. `Body` always is. */ still?: RegExp;
  /** Clip whose last frame is how the piece stands when the light is baked. */ pose?: string;
  /** Puts named parts elsewhere than the file has them: x, z and turn. */ place?: Record<string, [number, number, number]>;
  /** Boxes, lowest and highest corner: what stands still and lies wholly inside one is left out, because the game puts its own there. */ without?: Box[];
  /** Rooms it can be seen from, when that is more than the room it stands in. */ rooms?: RoomId[];
  solids: Solid[];
}
export const SET_MODELS: Record<string, SetModel> = {
  bellboard: { solids: [[-1.16, 0, -.51, 1.16, 2.93, .12, 1]] },
  recorder: { solids: [[-.51, 0, -.33, .51, .92, .33, 1], [-.42, .92, -.3, .42, 1.8, .24, 1]] },
  tideglobe: { solids: [[-.62, 0, -.45, .62, .9, .45, 1], [-.45, 0, -.6, .45, .9, .6, 1], [-.48, .9, -.42, .48, 1.95, .42, 2]] },
  steamarm: { solids: [[-1.03, 0, -.05, 1.03, 2.68, .16, 1], [-.95, .5, .1, .95, 1.75, .3, 2]] },
  flower: { solids: [[-.95, 0, -.42, .95, .46, .42, 0], [-.42, 0, -.95, .42, .46, .95, 0], [-.7, 0, -.7, .7, .46, .7, 0], [-.35, .46, -.35, .35, 1.3, .35, 6]] },
  cellardoor: { rooms: ['kitchen', 'cellarstair'], solids: [[-1.56, 0, -.45, -.76, 2.96, .02, 0], [.76, 0, -.45, 1.56, 2.96, .02, 0], [-.76, 2.12, -.45, .76, 2.96, .02, 0], [-.76, -.1, -.45, .76, .1, .4, 0]] },
  stormwindow: { pose: 'Shut', solids: [[-1.5, 0, 0, 1.5, .52, .47, 1], [-1.5, .52, -.29, 1.5, 4.3, .06, 2]] },
  voicelift: { rooms: ['hall', 'lift', 'well'], solids: [
    [-1.6, -.2, -1.3, 2.5, .1, 1.56, 0], [-1.42, .1, -1.25, 1.42, .2, 1.2, 1], [-1.42, .2, -1.25, 1.42, 2.8, -1.05, 1], [-1.44, .2, -1.05, -1.28, 2.8, .7, 2], [1.28, .2, -1.05, 1.44, 2.8, .7, 2],
    [-1.5, .1, .7, -1.06, 2.8, 1.15, 2], [1.06, .1, .7, 1.5, 2.8, 1.15, 2], [-1.42, 2.7, -1.25, 1.42, 2.95, 1.15, 1], [1.52, .1, -.12, 2.38, 1.2, .8, 1]] },
  operatingtable: { solids: [[-1.08, .62, -.4, 1.12, .98, .4, 2], [-.4, 0, -.35, .45, .62, .35, 2], [-1.6, 0, .1, -1, .85, .58, 2], [.42, 0, -.92, .82, .6, -.52, 2], [1.2, 0, -.5, 1.66, 1.75, .12, 2]] },
  // the blank place cards give way to the ones with names that Ines can pick up (src/game/cards.ts)
  diningtable: { still: /^(Setting\d|Chair[1-6]|Candelabra)/, without: [[-1.25, .236], [-.0315, .2565], [1.275, .236], [-1.2315, -.236], [0, -.2455], [1.2125, -.237]].map(([x, z]): Box => [x - .05, .774, z - .016, x + .05, .828, z + .016]), solids: [[-2.2, 0, -.68, 2.15, .8, .68, 1], ...[-1.25, 0, 1.25].flatMap((x): Solid[] => [[x - .27, 0, .6, x + .27, 1.2, 1.12, 1], [x - .27, 0, -1.12, x + .27, 1.2, -.6, 1]]), [2.45, 0, -.12, 3, 1.2, .44, 1]] },
  // on the chairs of the table, each under the bird of its place
  dinner_guests: { place: { GuestPryce: [-1.25, .86, 0], GuestThole: [0, .88, .04], GuestAshcombe: [1.25, .86, -.04], GuestMerrow: [-1.25, -.86, Math.PI], GuestLisle: [0, -.87, Math.PI], GuestVane: [1.25, -.86, Math.PI - .06] }, solids: [[-1.6, 0, -1, 1.6, .7, 1, 1]] },
  sickbed: { solids: [[-1.1, 0, -.6, 1.1, .72, .6, 3], [-1.12, .6, -.6, -.98, 1.25, .6, 2], [1.28, 0, -.38, 1.98, 1.45, .36, 1], [-1.3, 0, .62, -.72, .72, 1.02, 1], [-.95, 0, -.95, -.7, 1.7, -.7, 2]] },
  sluice: { solids: [[-1.66, 0, -.75, 1.72, 3.34, .12, 2], [-.8, 0, .1, -.4, 1.6, .62, 2], [1.6, 0, .1, 1.9, 2.2, .5, 2]] },
  boiler: { solids: [[-1.62, 0, -3.4, 1.62, 1.3, .1, 0], [-1.3, 1.3, -3.3, 1.3, 2.75, .1, 2], [-2.1, 0, -.1, -1.55, .5, .2, 6], [1.62, 0, -.02, 2.44, 1.05, .5, 2]] },
};
/** Furniture in named parts, each kit with one set of textures. tools/rooms.ts places the parts. */
/** Walls, floors, windows and railings in pieces, with tiling textures. */
export const BUILDING = 'building_kit';
export const KITS = ['furniture_hall_lodge', 'furniture_dining_kitchen', 'furniture_library_trophy', 'furniture_conservatory', 'furniture_bedroom_landing', 'furniture_cellar_boiler', 'furniture_theatre_well', 'doors', 'papers', 'story_bodies'] as const;
/** Parts of the kits that move. They are kept apart from the rooms and take their light from the probes. */
export const LOOSE = ['DoorHouse', 'DoorService', 'DoorHeronLock', 'DoorEelLock', 'DoorConservatory', 'DoorBarred', 'DoorBar', 'FrontDoorLeft', 'FrontDoorRight', 'TheatreDoorLeft', 'TheatreDoorRight', 'ShutterCurtain', 'ValveShutterPanel', 'BookcaseTall'];
/** The island with the house on it is not a set piece: its walls become part of the `outside` room. Metres to move it by. */
export const MANOR = { file: 'manor', at: [7, -1, -.25] as const };
