// The one thing that lives in the shaft, as a single sculpture. The sea carvings upstairs are pressings of it seen from
// different sides, each passed off as something ordinary; the pale shape under the grating is its flank. It is never
// shown whole, so nothing here is ever placed as it is.
import type { Verts } from './mesh.ts';
type V3 = [number, number, number];
const TAU = Math.PI * 2, { sin, cos, exp, hypot, min, max, abs, floor } = Math, clamp = (v: number, a = 0, b = 1) => min(b, max(a, v)), ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** The line through the middle of the body: straight at the mouth, then rolled up tighter and tighter, a little sideways. */
const LINE = (() => { const p: V3[] = [], n = 400; let x = 0, y = 0, a = .12; for (let i = 0; i <= n; i++) { const s = i / n; p.push([x, y, .5 * s * s]); const bend = .3 + 10.5 * s ** 2.2 / (1.06 - s * .84); a += bend / n * 1.7; x += cos(a) * 3.4 / n; y += sin(a) * 3.4 / n; } return p; })();
const line = (s: number): V3 => { const f = clamp(s) * (LINE.length - 1), i = min(LINE.length - 2, floor(f)), t = f - i; return [0, 1, 2].map((c) => LINE[i][c] + (LINE[i + 1][c] - LINE[i][c]) * t) as V3; };
/** How thick it is at `s`, and how pleats and leaflets move the skin in and out. `t` goes round, 0 is the back. */
function skin(s: number, t: number, curled = true): number {
  const body = curled ? (.56 * (1 - s) ** 1.25 + .014) * (1 - (1 - clamp(s / .24)) ** 2.4) ** .5 : .5 * ss(0, .22, s) ** .6 * (1 - ss(.55, 1, s) * .93), belly = ss(.15, .75, (1 - cos(t)) / 2), pleat = abs(sin(t * 8)) ** .75;
  const ribs = (pleat - .6) * .22 * (.35 + .65 * belly) * (1 - ss(.55, .95, s)), k = curled ? 34 : 52, leaf = abs(sin((s ** 1.15 + (curled ? .012 : .02) * abs(t > Math.PI ? t - TAU : t)) * k)) ** .6, crest = exp(-(((t > Math.PI ? t - TAU : t) / .62) ** 2)) * .55 * leaf * ss(.06, .3, s);
  return body * (1 + ribs + crest * (curled ? 1 : .35));
}
/** The curled body, about three units across. */
export function creature(nu = 420, nv = 150): Verts {
  const o: Verts = { p: [], n: [], uv: [], i: [] }; for (let i = 0; i <= nu; i++) { const s = i / nu, c = line(s), a = line(s - .004), b = line(s + .004), d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d), T = d.map((v) => v / l) as V3, N: V3 = [T[1], -T[0], 0], q = hypot(...N); N[0] /= q; N[1] /= q; const B: V3 = [T[1] * N[2] - T[2] * N[1], T[2] * N[0] - T[0] * N[2], T[0] * N[1] - T[1] * N[0]];
    for (let j = 0; j <= nv; j++) { const t = j / nv * TAU, r = skin(s, t), u = cos(t) * r, v = sin(t) * r * .86; o.p.push(c[0] + N[0] * u + B[0] * v, c[1] + N[1] * u + B[1] * v, c[2] + N[2] * u + B[2] * v); } }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; o.i.push(a, b, b + 1, a, b + 1, a + 1); } return o;
}
/** The four sides of it that hang upstairs, and what the family thought they had bought. */
export const SIDES = { fern: { yaw: 0, pitch: 0, roll: .5, crop: 1 }, shell: { yaw: 1.22, pitch: -.42, roll: -.12, crop: 1.02 }, whale: { yaw: .3, pitch: 1.2, roll: 3.05, crop: 1.06 }, wave: { yaw: -.55, pitch: -.3, roll: -.75, crop: 1.08 } } as const;
export type Side = keyof typeof SIDES;
/** Height of the carving over its board, 0..1, on a grid of `w` by `h` points, row 0 at the bottom. */
export function pressing(side: Side, w: number, h: number): Float32Array {
  const D = SIDES[side], m = creature(), S = 3, W = w * S, H = h * S, z = new Float32Array(W * H).fill(-1e9), cy = cos(D.yaw), sy = sin(D.yaw), cx = cos(D.pitch), sx = sin(D.pitch), cr = cos(D.roll), sr = sin(D.roll), q: V3[] = [], lo: V3 = [1e9, 1e9, 1e9], hi: V3 = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.p.length; i += 3) { const x = m.p[i], y = m.p[i + 1], zz = m.p[i + 2], x1 = x * cy + zz * sy, z1 = -x * sy + zz * cy, y2 = y * cx - z1 * sx, z2 = y * sx + z1 * cx, p: V3 = [x1 * cr - y2 * sr, x1 * sr + y2 * cr, z2]; q.push(p); for (let c = 0; c < 3; c++) { lo[c] = min(lo[c], p[c]); hi[c] = max(hi[c], p[c]); } }
  const k = min(W * .84 / (hi[0] - lo[0]), H * .84 / (hi[1] - lo[1])) * D.crop, ox = W / 2 - (lo[0] + hi[0]) / 2 * k, oy = H / 2 - (lo[1] + hi[1]) / 2 * k; for (const p of q) { p[0] = p[0] * k + ox; p[1] = p[1] * k + oy; }
  for (let t = 0; t < m.i.length; t += 3) { const [a, b, c] = [q[m.i[t]], q[m.i[t + 1]], q[m.i[t + 2]]], d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (abs(d) < 1e-9) continue; const x0 = max(0, Math.ceil(min(a[0], b[0], c[0]))), x1 = min(W - 1, floor(max(a[0], b[0], c[0]))), y0 = max(0, Math.ceil(min(a[1], b[1], c[1]))), y1 = min(H - 1, floor(max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const u = ((b[0] - x) * (c[1] - y) - (b[1] - y) * (c[0] - x)) / d, v = ((c[0] - x) * (a[1] - y) - (c[1] - y) * (a[0] - x)) / d, g = 1 - u - v; if (u < -1e-6 || v < -1e-6 || g < -1e-6) continue; const e = a[2] * u + b[2] * v + c[2] * g; if (e > z[y * W + x]) z[y * W + x] = e; } }
  // low relief: the far half is lost in the board, small forms are kept and large ones flattened
  const flat = new Float32Array(W * H), span = hi[2] - lo[2]; for (let i = 0; i < z.length; i++) flat[i] = z[i] < -1e8 ? 0 : .3 + .7 * clamp((z[i] - lo[2]) / span); const wide = blur(flat, W, H, 13), out = new Float32Array(w * h), tight = blur(flat, W, H, 1), rise = blur(flat.map((f, i) => f ? .45 * tight[i] + 3 * (tight[i] - wide[i]) + .18 : 0), W, H, 2);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0; for (let b = 0; b < S; b++) for (let a = 0; a < S; a++) { const i = (y * S + b) * W + x * S + a; s += rise[i]; } out[y * w + x] = clamp(s / (S * S)); } return out;
}
function blur(a: Float32Array, w: number, h: number, r: number): Float32Array { let s = a; for (let pass = 0; pass < 4; pass++) { const o = new Float32Array(w * h), across = pass % 2 === 0, n = across ? w : h, m = across ? h : w; for (let j = 0; j < m; j++) { const at = (i: number) => across ? j * w + i : i * w + j; let sum = 0; for (let i = -r; i <= r; i++) sum += s[at(clamp(i, 0, n - 1))]; for (let i = 0; i < n; i++) { o[at(i)] = sum / (2 * r + 1); sum += s[at(min(n - 1, i + r + 1))] - s[at(max(0, i - r))]; } } s = o; } return s; }
/** Its flank, stretched out along z and `long` metres from end to end; only a stretch of it is ever seen at once. */
export function flank(long: number, thick: number, nu = 300, nv = 72): Verts {
  const o: Verts = { p: [], n: [], uv: [], i: [] }, P = (s: number, t: number): V3 => { const r = skin(clamp(s), t, false) * thick * 2, sway = sin(s * 5.2) * .5; return [sin(t) * r * .92 + sway, cos(t) * r * .8 - .35 * sin(s * 3.1), (s - .5) * long]; };
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const s = i / nu, t = j / nv * TAU, p = P(s, t), a = P(s - .001, t), b = P(s + .001, t), c = P(s, t - .01), d = P(s, t + .01), u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]], n = [v[1] * u[2] - v[2] * u[1], v[2] * u[0] - v[0] * u[2], v[0] * u[1] - v[1] * u[0]], l = hypot(...n) || 1; o.p.push(...p); o.n.push(-n[0] / l, -n[1] / l, -n[2] / l); o.uv.push(t / TAU * 5, s * long / 2); }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; o.i.push(a, b + 1, a + 1, a, b, b + 1); } return o;
}
