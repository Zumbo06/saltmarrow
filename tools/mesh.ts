// Small operations on plain triangle lists, shared by the model importer and the house builder.
export interface Verts { p: number[]; n: number[]; uv: number[]; i: number[] }

/** Adds `a`, moved by the matrix `m`, to the end of `o`. */
export function append(o: Verts, a: Verts, m: number[]) { const b = o.p.length / 3; for (let i = 0; i < a.p.length; i += 3) for (let c = 0; c < 3; c++) { o.p.push(m[c] * a.p[i] + m[4 + c] * a.p[i + 1] + m[8 + c] * a.p[i + 2] + m[12 + c]); o.n.push(m[c] * a.n[i] + m[4 + c] * a.n[i + 1] + m[8 + c] * a.n[i + 2]); } for (const v of a.uv) o.uv.push(v); for (const v of a.i) o.i.push(v + b); }
/** Halves every edge longer than `max` until none is left. Both sides of an edge agree on it, so no cracks open. */
export function cut(a: Verts, max: number): Verts {
  for (let pass = 0; pass < 8; pass++) {
    const mids = new Map<number, number>(), N = a.p.length / 3, out: number[] = []; let any = false;
    const mid = (x: number, y: number) => { const d = Math.hypot(a.p[x * 3] - a.p[y * 3], a.p[x * 3 + 1] - a.p[y * 3 + 1], a.p[x * 3 + 2] - a.p[y * 3 + 2]); if (d <= max) return -1; const k = Math.min(x, y) * N + Math.max(x, y); let i = mids.get(k); if (i === undefined) { i = a.p.length / 3; mids.set(k, i); for (let c = 0; c < 3; c++) { a.p.push((a.p[x * 3 + c] + a.p[y * 3 + c]) / 2); a.n.push((a.n[x * 3 + c] + a.n[y * 3 + c]) / 2); } for (let c = 0; c < 2; c++) a.uv.push((a.uv[x * 2 + c] + a.uv[y * 2 + c]) / 2); } return i; };
    for (let t = 0; t < a.i.length; t += 3) {
      const v = [a.i[t], a.i[t + 1], a.i[t + 2]], m = [mid(v[0], v[1]), mid(v[1], v[2]), mid(v[2], v[0])], n = m.filter((x) => x >= 0).length; if (!n) { out.push(...v); continue; } any = true;
      if (n === 3) { out.push(v[0], m[0], m[2], m[0], v[1], m[1], m[2], m[1], v[2], m[0], m[1], m[2]); continue; }
      const r = n === 1 ? m.findIndex((x) => x >= 0) : (m.findIndex((x) => x < 0) + 1) % 3, [A, B, C] = [v[r], v[(r + 1) % 3], v[(r + 2) % 3]], ab = m[r], bc = m[(r + 1) % 3]; if (n === 1) out.push(A, ab, C, ab, B, C); else out.push(ab, B, bc, A, ab, bc, A, bc, C);
    }
    a.i = out; if (!any) break;
  }
  for (let i = 0; i < a.n.length; i += 3) { const l = Math.hypot(a.n[i], a.n[i + 1], a.n[i + 2]) || 1; a.n[i] /= l; a.n[i + 1] /= l; a.n[i + 2] /= l; } return a;
}

/** Takes the part inside a box (x0, y0, z0, x1, y1, z1) out of a mesh, for example to open a doorway in a wall. */
export function carve(a: Verts, box: number[]): Verts {
  type V = number[]; const get = (i: number): V => [...a.p.slice(i * 3, i * 3 + 3), ...a.n.slice(i * 3, i * 3 + 3), ...a.uv.slice(i * 2, i * 2 + 2)], o: Verts = { p: a.p.slice(), n: a.n.slice(), uv: a.uv.slice(), i: [] };
  const split = (poly: V[], axis: number, at: number, keepBelow: boolean): [V[], V[]] => { const inn: V[] = [], out: V[] = []; for (let k = 0; k < poly.length; k++) { const p = poly[k], q = poly[(k + 1) % poly.length], dp = (p[axis] - at) * (keepBelow ? 1 : -1), dq = (q[axis] - at) * (keepBelow ? 1 : -1); (dp <= 0 ? inn : out).push(p); if (dp * dq < 0) { const t = dp / (dp - dq), m = p.map((v, c) => v + (q[c] - v) * t); inn.push(m); out.push(m); } } return [inn, out]; };
  for (let t = 0; t < a.i.length; t += 3) {
    const ids = [a.i[t], a.i[t + 1], a.i[t + 2]]; if ([0, 1, 2].some((c) => ids.every((i) => a.p[i * 3 + c] <= box[c]) || ids.every((i) => a.p[i * 3 + c] >= box[c + 3]))) { o.i.push(...ids); continue; }
    let poly = ids.map(get); for (let c = 0; c < 3 && poly.length > 2; c++) for (const below of [true, false]) { const [inn, out] = split(poly, c, box[below ? c + 3 : c], below); if (out.length > 2) { const b = o.p.length / 3; for (const v of out) { o.p.push(v[0], v[1], v[2]); o.n.push(v[3], v[4], v[5]); o.uv.push(v[6], v[7]); } for (let k = 1; k < out.length - 1; k++) o.i.push(b, b + k, b + k + 1); } poly = inn; if (poly.length < 3) break; }
  }
  return o;
}
/** The triangles that lie within `lo`..`hi` along one axis (0 x, 1 y, 2 z); those across an end are cut there. */
export function slab(a: Verts, axis: number, lo: number, hi: number): Verts {
  const o: Verts = { p: [], n: [], uv: [], i: [] }; let poly: number[][];
  for (let t = 0; t < a.i.length; t += 3) {
    poly = [0, 1, 2].map((c) => { const i = a.i[t + c]; return [...a.p.slice(i * 3, i * 3 + 3), ...a.n.slice(i * 3, i * 3 + 3), ...a.uv.slice(i * 2, i * 2 + 2)]; });
    for (const [at, s] of [[lo, 1], [hi, -1]]) { const out: number[][] = []; poly.forEach((p, k) => { const q = poly[(k + 1) % poly.length], d = (p[axis] - at) * s, e = (q[axis] - at) * s; if (d >= -1e-6) out.push(p); if (d > 1e-6 && e < -1e-6 || d < -1e-6 && e > 1e-6) out.push(p.map((v, c) => v + (q[c] - v) * d / (d - e))); }); poly = out; }
    if (poly.length < 3) continue; const b = o.p.length / 3; for (const v of poly) { o.p.push(v[0], v[1], v[2]); o.n.push(v[3], v[4], v[5]); o.uv.push(v[6], v[7]); } for (let k = 1; k < poly.length - 1; k++) o.i.push(b, b + k, b + k + 1);
  }
  return o;
}
/** Leaves out every separate piece that lies wholly inside one of the boxes, and the points only it used. */
export function without(a: Verts, boxes: number[][]): Verts {
  const spot = new Map<string, number>(), up: number[] = [], find = (x: number): number => { while (up[x] !== x) x = up[x] = up[up[x]]; return x; }, id: number[] = []; for (let i = 0; i < a.p.length / 3; i++) { const k = [0, 1, 2].map((c) => a.p[i * 3 + c].toFixed(5)).join(); let s = spot.get(k); if (s === undefined) { spot.set(k, s = up.length); up.push(s); } id[i] = s; }
  for (let t = 0; t < a.i.length; t += 3) for (const k of [1, 2]) up[find(id[a.i[t + k]])] = find(id[a.i[t]]); const bound = new Map<number, number[]>(); for (let i = 0; i < id.length; i++) { const g = find(id[i]), b = bound.get(g) ?? bound.set(g, [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]).get(g)!; for (let c = 0; c < 3; c++) { b[c] = Math.min(b[c], a.p[i * 3 + c]); b[c + 3] = Math.max(b[c + 3], a.p[i * 3 + c]); } }
  const gone = new Set([...bound].filter(([, b]) => boxes.some((o) => [0, 1, 2].every((c) => b[c] >= o[c] && b[c + 3] <= o[c + 3]))).map(([g]) => g)), o: Verts = { p: [], n: [], uv: [], i: [] }, at = new Map<number, number>();
  for (const i of a.i) { if (gone.has(find(id[i]))) continue; let k = at.get(i); if (k === undefined) { at.set(i, k = o.p.length / 3); o.p.push(...a.p.slice(i * 3, i * 3 + 3)); o.n.push(...a.n.slice(i * 3, i * 3 + 3)); o.uv.push(...a.uv.slice(i * 2, i * 2 + 2)); } o.i.push(k); }
  return o;
}
/** Height of a mesh under a point, or null. Steep faces do not count as ground. */
export function ground(a: { P: ArrayLike<number>; I: ArrayLike<number> }, x: number, z: number, below = Infinity): number | null { let best: number | null = null; const { P, I } = a; for (let t = 0; t < I.length; t += 3) { const [A, B, C] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3], d = (P[B + 2] - P[C + 2]) * (P[A] - P[C]) + (P[C] - P[B]) * (P[A + 2] - P[C + 2]); if (Math.abs(d) < 1e-6) continue; const u = ((P[B + 2] - P[C + 2]) * (x - P[C]) + (P[C] - P[B]) * (z - P[C + 2])) / d, v = ((P[C + 2] - P[A + 2]) * (x - P[C]) + (P[A] - P[C]) * (z - P[C + 2])) / d; if (u < 0 || v < 0 || u + v > 1) continue; const h = u * P[A + 1] + v * P[B + 1] + (1 - u - v) * P[C + 1]; if (h < below && (best === null || h > best)) best = h; } return best; }
