// Everything small that Ines can pick up, read or put into her satchel, cut from the three finished models that hold it.
import * as THREE from 'three/webgpu';
import { loadActor, part, type ActorModel } from '../engine/actor.ts';

export const FILES = ['items', 'items_large', 'papers'] as const;
/** What the game calls a thing, and which part of the models it is. Anything else goes by the name of its part. */
const PART: Record<string, string> = {
  lead: 'AmmoBox38Lead', steel: 'AmmoBox38Steel', buckshot: 'ShellBoxBuckshot', phosphor: 'ShellBoxPhosphor', bandage: 'LinenBandage', salts: 'MarrowSalts', tonic: 'NerveTonic', heron_key: 'HeronKey', eel_key: 'EelKey',
  crank_handle: 'CrankHandle', galvanic_cell: 'GalvanicCell', shell_loops: 'ShellLoops', cylinder1: 'VoiceCylinder1', cylinder2: 'VoiceCylinder2', cylinder3: 'VoiceCylinder3', service: 'ServiceCard', almanac: 'Almanac', gardener: 'GardenersNotes', watch: 'HalesWatch',
};
/** Half the length of a voice cylinder. */
const HALF = .09;
export class Things {
  private models: ActorModel[] = [];
  /** `lights` replaces the lamp for things that are held right in front of it. */
  async load(reflections: THREE.Texture, lights?: THREE.Node) { this.models = await Promise.all(FILES.map((f) => loadActor(f, reflections, lights))); return this; }
  /** A new copy, standing on its origin as the model has it. */
  get(name: string): THREE.Object3D {
    const n = PART[name] ?? name, m = this.models.find((x) => x.scene.getObjectByName(n)); if (!m) throw new Error('no thing called ' + name);
    const o = part(m, n); if (name === 'shell_loops') o.traverse((c) => { if (c.name.startsWith('LoopShell')) c.visible = false; }); return o; // the loops are found empty
  }
  /** The same, but a cylinder lies on its side around its own middle, and a crank points out of the wall it is put into. */
  lay(name: string): THREE.Object3D { const o = this.get(name), out = new THREE.Object3D(); out.name = name; if (name.startsWith('cylinder')) { o.rotation.z = -Math.PI / 2; o.position.x = -HALF; } else if (name === 'crank_handle') o.rotation.x = Math.PI / 2; out.add(o); return out; }
}
