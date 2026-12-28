// The scales of the Tide Globe, drawn large enough to read from where she stands: every foot of water, the hours as plain
// numbers, and the moons as the almanac prints them. All of them share one picture and lie on the rings of the model.
import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// light figures on dark enamel: they stay readable in the middle of her lamp and next to it
const W = 4096, H = 400, ENAMEL = '#10171a', INK = '#eadfbd', FONT = "'Times New Roman',Georgia,serif";
/** Rows of the picture: top and height in pixels. The moons stand side by side in the third, `MOON` wide each. */
const WATER = [0, 128], HOUR = [136, 112], MOON = 136, MOONS_AT = 256;
type V3 = THREE.Vector3; const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** The middle of the three rings in the model. */
export const CENTRE = V(0, 1.46, 0);
/** Each ring turns about `axis`; the mark that counts is the one at `front`. */
export const DIAL = {
  moon: { axis: V(0, .978, .208), front: V(0, -.208, .978), r: .578 },
  hour: { axis: V(0, 0, 1), front: V(0, 1, 0), r: .5 },
  water: { axis: V(0, .951, -.309), front: V(0, .309, .951), r: .4325 },
} as const;
/** Half the height of the water scale, the hour scale from its inner to its outer edge, and the moons: size, and how far they stand above and outside of their ring. */
const BAND = .043, FACE = [.462, .538] as const, COIN = { r: .045, up: .075, out: .594 } as const;

/** One phase as the almanac draws it: dark where the moon is dark. 0 is new, 4 full, and it grows from the right. */
function phase(c: CanvasRenderingContext2D, x: number, y: number, r: number, k: number) {
  const lit = '#a99c78', dark = '#050506'; c.save(); c.translate(x, y); c.fillStyle = k === 0 ? dark : lit; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  if (k % 4) { const grows = k < 4, thin = k === 1 || k === 7, half = k === 2 || k === 6, w = half ? 0 : r * .62; if (!grows) c.scale(-1, 1); c.fillStyle = dark; c.beginPath(); c.arc(0, 0, r, Math.PI / 2, Math.PI * 1.5); c.ellipse(0, 0, w, r, 0, -Math.PI / 2, Math.PI / 2, !thin && !half); c.fill(); }
  c.strokeStyle = dark; c.lineWidth = r * .09; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); c.restore();
}
export function drawDials(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H; const c = canvas.getContext('2d')!; c.fillStyle = ENAMEL; c.fillRect(0, 0, W, H); c.textAlign = 'center';
  const mark = (x: number, y: number, w: number, h: number) => c.fillRect(x - w / 2, y, w, h), round = (x: number, fn: (x: number) => void) => { fn(x); if (x < 200) fn(x + W); };
  { const [y, h] = WATER, step = W / 24; c.fillStyle = INK; c.fillRect(0, y, W, 5); c.fillRect(0, y + h - 5, W, 5); for (let i = 0; i < 24; i++) round(i * step, (x) => { mark(x, y + h - 30, 9, 30); mark(x + step / 2, y + h - 16, 4, 16); c.font = `bold 104px ${FONT}`; const n = String(i), w = c.measureText(n).width; c.font = `italic 40px ${FONT}`; const f = c.measureText('ft').width; c.textAlign = 'left'; c.fillText('ft', x + (w - f) / 2 + 6, y + 86); c.font = `bold 104px ${FONT}`; c.fillText(n, x - (w + f) / 2 - 2, y + 86); }); }
  { const [y, h] = HOUR, step = W / 12; c.textAlign = 'center'; c.fillRect(0, y, W, 5); c.fillRect(0, y + h - 5, W, 5); for (let i = 0; i < 12; i++) round(i * step, (x) => { mark(x, y, 11, 18); for (let k = 1; k < 4; k++) mark(x + step * k / 4, y, 5, k === 2 ? 26 : 14); c.save(); c.translate(x, y + 101); c.scale(1.05, 1); c.font = `bold 100px ${FONT}`; c.fillText(String(i || 12), 0, 0); c.restore(); }); }
  for (let i = 0; i < 8; i++) phase(c, MOON * (i + .5), MOONS_AT + MOON / 2, MOON * .46, i);
  const t = new THREE.CanvasTexture(canvas); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}
/** Turns an upright shape so that its height runs along `axis` and its front faces `front`. */
const seat = (axis: V3, front: V3, at: V3) => new THREE.Matrix4().makeBasis(axis.clone().cross(front), axis, front).setPosition(at);
const cell = (g: THREE.BufferGeometry, x: number, y: number, w: number, h: number) => { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / W, 1 - (y + (1 - uv.getY(i)) * h) / H); return g; };

/** What lies on each ring, as it stands at rest, in the space of the model. `brass` is only there for the moons: the rims they are set in. */
export function dialShapes(): Record<keyof typeof DIAL, { scale: THREE.BufferGeometry; brass?: THREE.BufferGeometry }> {
  const { water: w, moon: m } = DIAL, band = cell(new THREE.CylinderGeometry(w.r, w.r, BAND * 2, 96, 1, true), 0, WATER[0], W, WATER[1]).applyMatrix4(seat(w.axis, w.front, CENTRE));
  const N = 96, p: number[] = [], uv: number[] = [], n: number[] = [], id: number[] = []; for (let i = 0; i <= N; i++) { const a = i / N * Math.PI * 2; FACE.forEach((r, k) => { p.push(Math.sin(a) * r, CENTRE.y + Math.cos(a) * r, .0437); uv.push(i / N, k); n.push(0, 0, 1); }); if (i < N) { const b = i * 2; id.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } }
  const face = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(id); cell(face, 0, HOUR[0], W, HOUR[1]);
  const coins: THREE.BufferGeometry[] = [], rims: THREE.BufferGeometry[] = []; for (let i = 0; i < 8; i++) {
    const out = m.front.clone().applyAxisAngle(m.axis, i * Math.PI / 4), at = CENTRE.clone().addScaledVector(m.axis, COIN.up).addScaledVector(out, COIN.out), to = seat(m.axis, out, at);
    coins.push(cell(new THREE.CircleGeometry(COIN.r, 36).translate(0, 0, .0042), MOON * i, MOONS_AT, MOON, MOON).applyMatrix4(to)); rims.push(new THREE.CylinderGeometry(COIN.r + .002, COIN.r + .002, .008, 36).rotateX(Math.PI / 2).applyMatrix4(to), new THREE.TorusGeometry(COIN.r + .002, .0032, 8, 36).translate(0, 0, .003).applyMatrix4(to), new THREE.CylinderGeometry(.005, .007, .02, 8).translate(0, -COIN.r - .006, -.004).applyMatrix4(to));
  }
  return { water: { scale: band }, hour: { scale: face }, moon: { scale: mergeGeometries(coins), brass: mergeGeometries(rims) } };
}
/** The pointers, which stand still: a bow over the top with a needle at the hour, and a fork that goes round the moon in front and ends under the water. */
export function pointers(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [new THREE.TorusGeometry(.685, .0055, 8, 72, Math.PI).translate(0, CENTRE.y, 0)], cone = (from: V3, to: V3, r: number) => { const d = to.clone().sub(from), g = new THREE.ConeGeometry(r, d.length(), 14).translate(0, d.length() / 2, 0); return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize())).translate(from.x, from.y, from.z); };
  const top = CENTRE.y + FACE[1]; parts.push(new THREE.SphereGeometry(.013, 14, 10).translate(0, CENTRE.y + .685, 0), cone(V(0, CENTRE.y + .682, .012), V(0, top + .006, .044), .0125));
  const low = CENTRE.clone().addScaledVector(DIAL.water.front, DIAL.water.r + .006).addScaledVector(DIAL.water.axis, -BAND), base = low.clone().addScaledVector(DIAL.water.axis, -.042).add(V(0, 0, .012)); parts.push(cone(base, low, .011));
  for (const s of [1, -1]) parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([V(0, 1.302, .62), V(s * .033, 1.322, .626), V(s * .06, 1.37, .63), V(s * .064, 1.415, .618), V(s * .043, 1.468, .568), base.clone().add(V(s * .004, 0, 0))]), 40, .0042, 7)); return mergeGeometries(parts);
}
