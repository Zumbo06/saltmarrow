// GPU block compression: BC7 (mode 6), BC5 and BC6H (mode 11). Written for this project so textures need no
// transcoder at run time. Inputs are tightly packed, sizes must be multiples of 4 (or are padded by clamping).

const W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const NEAR = new Uint8Array(65); // interpolation weight 0..64 -> closest 4-bit index
for (let w = 0; w <= 64; w++) { let b = 0; for (let i = 1; i < 16; i++) if (Math.abs(W4[i] - w) < Math.abs(W4[b] - w)) b = i; NEAR[w] = b; }

const px = new Float64Array(64), mean = new Float64Array(4), dir = new Float64Array(4), cov = new Float64Array(16);
const e0 = new Float64Array(4), e1 = new Float64Array(4), q = new Int32Array(8), r = new Int32Array(8), idx = new Uint8Array(16);
const bq = new Int32Array(8), bidx = new Uint8Array(16);

/** Longest axis through the 16 points in px (n channels), written to e0 and e1. */
function axis(n: number, hi: number) {
  mean.fill(0); cov.fill(0);
  for (let i = 0; i < 16; i++) for (let c = 0; c < n; c++) mean[c] += px[i * 4 + c];
  for (let c = 0; c < n; c++) mean[c] /= 16;
  for (let i = 0; i < 16; i++) for (let a = 0; a < n; a++) { const da = px[i * 4 + a] - mean[a]; for (let b = a; b < n; b++) cov[a * 4 + b] += da * (px[i * 4 + b] - mean[b]); }
  for (let a = 1; a < n; a++) for (let b = 0; b < a; b++) cov[a * 4 + b] = cov[b * 4 + a];
  let m = 0; for (let c = 1; c < n; c++) if (cov[c * 5] > cov[m * 5]) m = c;
  for (let c = 0; c < n; c++) dir[c] = cov[m * 4 + c];
  for (let k = 0; k < 5; k++) {
    let l = 0; const t = [0, 0, 0, 0];
    for (let a = 0; a < n; a++) { for (let b = 0; b < n; b++) t[a] += cov[a * 4 + b] * dir[b]; l = Math.max(l, Math.abs(t[a])); }
    if (l < 1e-9) break;
    for (let a = 0; a < n; a++) dir[a] = t[a] / l;
  }
  let l2 = 0; for (let c = 0; c < n; c++) l2 += dir[c] * dir[c];
  let lo = 0, up = 0;
  if (l2 > 1e-12) for (let i = 0; i < 16; i++) { let t = 0; for (let c = 0; c < n; c++) t += (px[i * 4 + c] - mean[c]) * dir[c]; t /= l2; if (t < lo) lo = t; if (t > up) up = t; }
  for (let c = 0; c < n; c++) { e0[c] = Math.min(hi, Math.max(0, mean[c] + dir[c] * lo)); e1[c] = Math.min(hi, Math.max(0, mean[c] + dir[c] * up)); }
}

/** Picks an index per pixel for decoded endpoints r, returns the squared error. */
function indices(n: number, dec: (a: number, b: number, w: number) => number): number {
  let dd = 0; for (let c = 0; c < n; c++) dd += (r[4 + c] - r[c]) ** 2;
  let err = 0;
  for (let i = 0; i < 16; i++) {
    let t = 0; if (dd > 0) { for (let c = 0; c < n; c++) t += (px[i * 4 + c] - r[c]) * (r[4 + c] - r[c]); t = t / dd * 64; }
    const k = NEAR[t <= 0 ? 0 : t >= 64 ? 64 : Math.round(t)]; idx[i] = k;
    for (let c = 0; c < n; c++) { const d = dec(r[c], r[4 + c], W4[k]) - px[i * 4 + c]; err += d * d; }
  }
  return err;
}

/** Least-squares endpoints for the current indices. */
function refit(n: number, hi: number) {
  let a = 0, b = 0, d = 0; const x = [0, 0, 0, 0], y = [0, 0, 0, 0];
  for (let i = 0; i < 16; i++) { const w = W4[idx[i]] / 64, v = 1 - w; a += v * v; b += v * w; d += w * w; for (let c = 0; c < n; c++) { x[c] += v * px[i * 4 + c]; y[c] += w * px[i * 4 + c]; } }
  const det = a * d - b * b; if (Math.abs(det) < 1e-6) return false;
  for (let c = 0; c < n; c++) { e0[c] = Math.min(hi, Math.max(0, (d * x[c] - b * y[c]) / det)); e1[c] = Math.min(hi, Math.max(0, (a * y[c] - b * x[c]) / det)); }
  return true;
}

const lerp8 = (a: number, b: number, w: number) => ((64 - w) * a + w * b + 32) >> 6;

function quant7(e: Float64Array, o: number, pOut: number[]) {
  let best = Infinity, bp = 0;
  for (let p = 0; p < 2; p++) { let er = 0; for (let c = 0; c < 4; c++) { const v = Math.min(127, Math.max(0, Math.round((e[c] - p) / 2))); er += ((v << 1 | p) - e[c]) ** 2; } if (er < best) { best = er; bp = p; } }
  for (let c = 0; c < 4; c++) { const v = Math.min(127, Math.max(0, Math.round((e[c] - bp) / 2))); q[o + c] = v; r[o + c] = v << 1 | bp; }
  pOut[o >> 2] = bp;
}

export function encodeBC7(rgba: Uint8Array, w: number, h: number): Uint8Array {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), out = new Uint32Array(bw * bh * 4), p = [0, 0], bp = [0, 0];
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const s = (Math.min(h - 1, by * 4 + y) * w + Math.min(w - 1, bx * 4 + x)) * 4, d = (y * 4 + x) * 4; px[d] = rgba[s]; px[d + 1] = rgba[s + 1]; px[d + 2] = rgba[s + 2]; px[d + 3] = rgba[s + 3]; }
    axis(4, 255);
    let best = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      if (pass > 0 && !refit(4, 255)) break;
      quant7(e0, 0, p); quant7(e1, 4, p);
      const err = indices(4, lerp8);
      if (err >= best) break;
      best = err; bq.set(q); bidx.set(idx); bp[0] = p[0]; bp[1] = p[1];
      if (err < 16) break;
    }
    if (bidx[0] > 7) { for (let c = 0; c < 4; c++) { const t = bq[c]; bq[c] = bq[4 + c]; bq[4 + c] = t; } const t = bp[0]; bp[0] = bp[1]; bp[1] = t; for (let i = 0; i < 16; i++) bidx[i] = 15 - bidx[i]; }
    const o = (by * bw + bx) * 4;
    out[o] = 0x40 | bq[0] << 7 | bq[4] << 14 | bq[1] << 21 | (bq[5] & 15) << 28;
    out[o + 1] = bq[5] >> 4 | bq[2] << 3 | bq[6] << 10 | bq[3] << 17 | bq[7] << 24 | bp[0] << 31;
    let a = bp[1] | bidx[0] << 1, b = 0;
    for (let i = 1; i < 8; i++) a |= bidx[i] << (i * 4);
    for (let i = 8; i < 16; i++) b |= bidx[i] << ((i - 8) * 4);
    out[o + 2] = a; out[o + 3] = b;
  }
  return new Uint8Array(out.buffer);
}

export function decodeBC7(data: Uint8Array, w: number, h: number): Uint8Array {
  const b = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4), out = new Uint8Array(w * h * 4), bw = (w + 3) >> 2;
  for (let by = 0; by * 4 < h; by++) for (let bx = 0; bx < bw; bx++) {
    const o = (by * bw + bx) * 4, [a, c, d, e] = [b[o], b[o + 1], b[o + 2], b[o + 3]];
    if ((a & 127) !== 64) throw new Error('not mode 6');
    const p0 = c >>> 31, p1 = d & 1, E = [[a >> 7 & 127, a >> 21 & 127, c >> 3 & 127, c >> 17 & 127].map((v) => v << 1 | p0), [a >> 14 & 127, (a >>> 28) | (c & 7) << 4, c >> 10 & 127, c >> 24 & 127].map((v) => v << 1 | p1)];
    for (let i = 0; i < 16; i++) { const k = i === 0 ? d >> 1 & 7 : i < 8 ? d >>> (i * 4) & 15 : e >>> ((i - 8) * 4) & 15, x = bx * 4 + (i & 3), y = by * 4 + (i >> 2); if (x < w && y < h) for (let ch = 0; ch < 4; ch++) out[(y * w + x) * 4 + ch] = lerp8(E[0][ch], E[1][ch], W4[k]); }
  }
  return out;
}

/** Two independent channels, taken from channels a and b of an RGBA image. */
export function encodeBC5(rgba: Uint8Array, w: number, h: number, a = 0, b = 1): Uint8Array {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), out = new Uint8Array(bw * bh * 16), v = new Float64Array(16);
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) for (let s = 0; s < 2; s++) {
    const ch = s ? b : a, o = (by * bw + bx) * 16 + s * 8; let lo = 255, hi = 0;
    for (let i = 0; i < 16; i++) { const t = rgba[(Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 4 + ch]; v[i] = t; if (t < lo) lo = t; if (t > hi) hi = t; }
    if (hi === lo) { if (hi < 255) hi++; else lo--; }
    out[o] = hi; out[o + 1] = lo;
    let low = 0, high = 0; // 48 index bits as two 24-bit halves
    for (let i = 0; i < 16; i++) { const t = Math.round((hi - v[i]) / (hi - lo) * 7), code = t === 0 ? 0 : t === 7 ? 1 : t + 1; if (i < 8) low |= code << (i * 3); else high |= code << ((i - 8) * 3); }
    out[o + 2] = low; out[o + 3] = low >> 8; out[o + 4] = low >> 16; out[o + 5] = high; out[o + 6] = high >> 8; out[o + 7] = high >> 16;
  }
  return out;
}

const fbuf = new Float32Array(1), ibuf = new Uint32Array(fbuf.buffer);
export function toHalf(v: number): number {
  if (!(v > 0)) return 0; if (v > 65000) return 0x7bff;
  fbuf[0] = v; const b = ibuf[0], e = (b >>> 23) - 112, m = b & 0x7fffff;
  if (e <= 0) return e < -10 ? 0 : (m | 0x800000) >> (14 - e);
  return Math.min(0x7bff, (e << 10 | m >> 13) + ((m >> 12) & 1));
}
export function fromHalf(h: number): number { const e = h >> 10 & 31, m = h & 1023; return e === 0 ? m * 2 ** -24 : (1 + m / 1024) * 2 ** (e - 15); }
const lerp16 = (a: number, b: number, w: number) => (((64 - w) * a + w * b + 32) >> 6) * 31 >> 6;

/** HDR colour, unsigned. rgb holds 3 floats per pixel. */
export function encodeBC6H(rgb: Float32Array, w: number, h: number): Uint8Array {
  const bw = Math.max(1, (w + 3) >> 2), bh = Math.max(1, (h + 3) >> 2), out = new Uint32Array(bw * bh * 4), un = (v: number) => v === 0 ? 0 : v === 1023 ? 65535 : v * 64 + 32;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
    for (let i = 0; i < 16; i++) { const s = (Math.min(h - 1, by * 4 + (i >> 2)) * w + Math.min(w - 1, bx * 4 + (i & 3))) * 3; for (let c = 0; c < 3; c++) px[i * 4 + c] = toHalf(rgb[s + c]); }
    axis(3, 0x7bff);
    let best = Infinity;
    for (let pass = 0; pass < 3; pass++) {
      if (pass > 0 && !refit(3, 0x7bff)) break;
      for (let c = 0; c < 3; c++) { q[c] = Math.min(1023, Math.max(0, Math.round(e0[c] / 31 - .5))); q[4 + c] = Math.min(1023, Math.max(0, Math.round(e1[c] / 31 - .5))); }
      // project in decoded space, interpolate in 16-bit space
      for (let c = 0; c < 3; c++) { r[c] = un(q[c]) * 31 >> 6; r[4 + c] = un(q[4 + c]) * 31 >> 6; }
      let dd = 0; for (let c = 0; c < 3; c++) dd += (r[4 + c] - r[c]) ** 2;
      let err = 0;
      for (let i = 0; i < 16; i++) { let t = 0; if (dd > 0) { for (let c = 0; c < 3; c++) t += (px[i * 4 + c] - r[c]) * (r[4 + c] - r[c]); t = t / dd * 64; } const k = NEAR[t <= 0 ? 0 : t >= 64 ? 64 : Math.round(t)]; idx[i] = k; for (let c = 0; c < 3; c++) { const d = lerp16(un(q[c]), un(q[4 + c]), W4[k]) - px[i * 4 + c]; err += d * d; } }
      if (err >= best) break;
      best = err; bq.set(q); bidx.set(idx); if (err < 64) break;
    }
    if (bidx[0] > 7) { for (let c = 0; c < 3; c++) { const t = bq[c]; bq[c] = bq[4 + c]; bq[4 + c] = t; } for (let i = 0; i < 16; i++) bidx[i] = 15 - bidx[i]; }
    const o = (by * bw + bx) * 4;
    out[o] = 3 | bq[0] << 5 | bq[1] << 15 | (bq[2] & 127) << 25;
    out[o + 1] = bq[2] >> 7 | bq[4] << 3 | bq[5] << 13 | (bq[6] & 511) << 23;
    let a = bq[6] >> 9 | bidx[0] << 1, b = 0;
    for (let i = 1; i < 8; i++) a |= bidx[i] << (i * 4);
    for (let i = 8; i < 16; i++) b |= bidx[i] << ((i - 8) * 4);
    out[o + 2] = a; out[o + 3] = b;
  }
  return new Uint8Array(out.buffer);
}

export function decodeBC6H(data: Uint8Array, w: number, h: number): Float32Array {
  const b = new Uint32Array(data.buffer, data.byteOffset, data.byteLength / 4), out = new Float32Array(w * h * 3), bw = (w + 3) >> 2, un = (v: number) => v === 0 ? 0 : v === 1023 ? 65535 : v * 64 + 32;
  for (let by = 0; by * 4 < h; by++) for (let bx = 0; bx < bw; bx++) {
    const o = (by * bw + bx) * 4, [a, c, d, e] = [b[o], b[o + 1], b[o + 2], b[o + 3]], E = [[a >> 5 & 1023, a >> 15 & 1023, a >>> 25 | (c & 7) << 7], [c >> 3 & 1023, c >> 13 & 1023, c >>> 23 | (d & 1) << 9]];
    for (let i = 0; i < 16; i++) { const k = i === 0 ? d >> 1 & 7 : i < 8 ? d >>> (i * 4) & 15 : e >>> ((i - 8) * 4) & 15, x = bx * 4 + (i & 3), y = by * 4 + (i >> 2); if (x < w && y < h) for (let ch = 0; ch < 3; ch++) out[(y * w + x) * 3 + ch] = fromHalf(lerp16(un(E[0][ch]), un(E[1][ch]), W4[k])); }
  }
  return out;
}

// ---------------------------------------------------------------- mip levels

const TO_LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; TO_LIN[i] = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }
const TO_SRGB = new Uint8Array(4097); for (let i = 0; i <= 4096; i++) { const c = i / 4096; TO_SRGB[i] = Math.round(255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055)); }

/** kind: 'srgb' averages RGB in linear light, 'normal' renormalises xyz, 'linear' averages plainly. */
export function mips(rgba: Uint8Array, w: number, h: number, kind: 'srgb' | 'linear' | 'normal', levels = 99): { data: Uint8Array; w: number; h: number }[] {
  const out = [{ data: rgba, w, h }];
  while ((w > 4 || h > 4) && out.length < levels) {
    const s = out.at(-1)!.data, nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), d = new Uint8Array(nw * nh * 4);
    for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
      const a = (y * 2 * w + x * 2) * 4, b = a + (w > 1 ? 4 : 0), c = a + (h > 1 ? w * 4 : 0), e = c + (w > 1 ? 4 : 0), o = (y * nw + x) * 4;
      if (kind === 'srgb') for (let k = 0; k < 3; k++) d[o + k] = TO_SRGB[Math.round((TO_LIN[s[a + k]] + TO_LIN[s[b + k]] + TO_LIN[s[c + k]] + TO_LIN[s[e + k]]) * 1024)];
      else if (kind === 'normal') { let X = s[a] + s[b] + s[c] + s[e] - 510, Y = s[a + 1] + s[b + 1] + s[c + 1] + s[e + 1] - 510, Z = s[a + 2] + s[b + 2] + s[c + 2] + s[e + 2] - 510; const l = 127.5 / Math.max(1, Math.hypot(X, Y, Z)); d[o] = X * l + 128; d[o + 1] = Y * l + 128; d[o + 2] = Z * l + 128; }
      else for (let k = 0; k < 3; k++) d[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[e + k] + 2) >> 2;
      d[o + 3] = (s[a + 3] + s[b + 3] + s[c + 3] + s[e + 3] + 2) >> 2;
    }
    out.push({ data: d, w: nw, h: nh }); w = nw; h = nh;
  }
  return out;
}
