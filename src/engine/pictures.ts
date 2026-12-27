// Model textures arrive as the small JPEGs they were made as. The graphics card makes their mip levels and packs them into
// BC7 and BC5 blocks right after loading: the download stays a fifth of ready-made blocks, and they cost the same memory.
import * as THREE from 'three/webgpu';
import { decoded } from './textures.ts';

/** colour and two-sided masks go to BC7, normals keep two channels in BC5 */
export type Kind = 'color' | 'normal' | 'orm';
const FORMAT: Record<Kind, GPUTextureFormat> = { color: 'bc7-rgba-unorm-srgb', normal: 'bc5-rg-unorm', orm: 'bc7-rgba-unorm' };

const SHRINK = /* wgsl */`
override kind: u32; @group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var into: texture_storage_2d<rgba8unorm, write>;
fn open(c: vec3f) -> vec3f { if (kind == 0u) { return select(pow((c + .055) / 1.055, vec3f(2.4)), c / 12.92, c <= vec3f(.04045)); } if (kind == 1u) { return c * 2. - 1.; } return c; }
fn shut(c: vec3f) -> vec3f { if (kind == 0u) { return select(1.055 * pow(c, vec3f(1. / 2.4)) - .055, c * 12.92, c <= vec3f(.0031308)); } if (kind == 1u) { return normalize(c + vec3f(0., 0., 1e-4)) * .5 + .5; } return c; }
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { let size = textureDimensions(into); if (any(id.xy >= size)) { return; } let last = textureDimensions(src) - 1u; var sum = vec3f(0.); for (var i = 0u; i < 4u; i++) { sum += open(textureLoad(src, min(id.xy * 2u + vec2u(i & 1u, i >> 1u), last), 0).rgb); } textureStore(into, id.xy, vec4f(shut(sum * .25), 1.)); }`;
const PACK = /* wgsl */`
override two: bool; @group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var<storage, read_write> out: array<vec4u>; /* blocks across, down, per row, first */ @group(0) @binding(2) var<uniform> to: vec4u;
const W = array<f32, 16>(0., 4., 9., 13., 17., 21., 26., 30., 34., 38., 43., 47., 51., 55., 60., 64.); var<private> px: array<vec3f, 16>;
struct Ends { a: vec3f, b: vec3f, p: vec2u } struct Fit { at: array<u32, 16>, miss: f32 }
/** The nearest colour whose three lowest bits agree. */
fn round7(e: vec3f) -> vec4f { let a = clamp(round(e * .5), vec3f(0.), vec3f(127.)) * 2.; let b = clamp(round((e - 1.) * .5), vec3f(0.), vec3f(127.)) * 2. + 1.; let da = a - e; let db = b - e; return select(vec4f(b, 1.), vec4f(a, 0.), dot(da, da) <= dot(db, db)); }
fn fit(a: vec3f, b: vec3f) -> Fit { var f: Fit; f.miss = 0.; let d = b - a; let dd = dot(d, d); for (var i = 0u; i < 16u; i++) { var k = 0u; if (dd > 0.) { k = u32(clamp(round(dot(px[i] - a, d) / dd * 15.), 0., 15.)); } f.at[i] = k; let m = mix(a, b, W[k] / 64.) - px[i]; f.miss += dot(m, m); } return f; }
fn bc7() -> vec4u {
  var mean = vec3f(0.); for (var i = 0u; i < 16u; i++) { mean += px[i]; } mean /= 16.; var c = mat3x3f(); for (var i = 0u; i < 16u; i++) { let d = px[i] - mean; c[0] += d * d.x; c[1] += d * d.y; c[2] += d * d.z; }
  var dir = c[0]; if (c[1].y > c[0].x && c[1].y >= c[2].z) { dir = c[1]; } else if (c[2].z > c[0].x) { dir = c[2]; } for (var i = 0; i < 6; i++) { let t = c * dir; let l = max(max(abs(t.x), abs(t.y)), abs(t.z)); if (l < 1e-6) { break; } dir = t / l; }
  let l2 = dot(dir, dir); var lo = 0.; var hi = 0.; if (l2 > 1e-9) { for (var i = 0u; i < 16u; i++) { let t = dot(px[i] - mean, dir) / l2; lo = min(lo, t); hi = max(hi, t); } }
  var e0 = clamp(mean + dir * lo, vec3f(0.), vec3f(255.)); var e1 = clamp(mean + dir * hi, vec3f(0.), vec3f(255.)); var best: Fit; best.miss = 1e20; var A = vec4f(0.); var B = vec4f(0.);
  for (var n = 0; n < 4; n++) {
    let a = round7(e0); let b = round7(e1); let f = fit(a.xyz, b.xyz); if (f.miss >= best.miss) { break; } best = f; A = a; B = b; if (f.miss < 6.) { break; }
    var aa = 0.; var ab = 0.; var bb = 0.; var x = vec3f(0.); var y = vec3f(0.); for (var i = 0u; i < 16u; i++) { let w = W[f.at[i]] / 64.; let v = 1. - w; aa += v * v; ab += v * w; bb += w * w; x += v * px[i]; y += w * px[i]; } let det = aa * bb - ab * ab; if (abs(det) < 1e-4) { break; } e0 = clamp((bb * x - ab * y) / det, vec3f(0.), vec3f(255.)); e1 = clamp((aa * y - ab * x) / det, vec3f(0.), vec3f(255.));
  }
  var flip = 0u; if (best.at[0] > 7u) { let t = A; A = B; B = t; flip = 15u; } let a = vec3u(A.xyz) >> vec3u(1u); let b = vec3u(B.xyz) >> vec3u(1u); let p = vec2u(u32(A.w), u32(B.w));
  var o = vec4u(0x40u | (a.x << 7u) | (b.x << 14u) | (a.y << 21u) | ((b.y & 15u) << 28u), (b.y >> 4u) | (a.z << 3u) | (b.z << 10u) | (127u << 17u) | (127u << 24u) | (p.x << 31u), p.y | ((best.at[0] ^ flip) << 1u), 0u); for (var i = 1u; i < 8u; i++) { o.z |= (best.at[i] ^ flip) << (i * 4u); } for (var i = 8u; i < 16u; i++) { o.w |= (best.at[i] ^ flip) << ((i - 8u) * 4u); } return o;
}
fn bc4(ch: u32) -> vec2u {
  var lo = 255.; var hi = 0.; for (var i = 0u; i < 16u; i++) { lo = min(lo, px[i][ch]); hi = max(hi, px[i][ch]); } lo = round(lo); hi = round(hi); if (lo == hi) { if (hi < 255.) { hi += 1.; } else { lo -= 1.; } } var low = 0u; var high = 0u;
  for (var i = 0u; i < 16u; i++) { let t = u32(round((hi - px[i][ch]) / (hi - lo) * 7.)); let code = select(select(t + 1u, 1u, t >= 7u), 0u, t == 0u); if (i < 8u) { low |= code << (i * 3u); } else { high |= code << ((i - 8u) * 3u); } } return vec2u(u32(hi) | (u32(lo) << 8u) | (low << 16u), (low >> 16u) | (high << 8u));
}
@compute @workgroup_size(8, 8) fn main(@builtin(global_invocation_id) id: vec3u) { if (any(id.xy >= to.xy)) { return; } let last = textureDimensions(src) - 1u; for (var i = 0u; i < 16u; i++) { px[i] = textureLoad(src, min(id.xy * 4u + vec2u(i & 3u, i >> 2u), last), 0).rgb * 255.; } let at = to.w + id.y * to.z + id.x; if (two) { out[at] = vec4u(bc4(0u), bc4(1u)); } else { out[at] = bc7(); } }`;

let gpu: GPUDevice | null = null; const shrink = new Map<Kind, GPUComputePipeline>(), pack = new Map<boolean, GPUComputePipeline>();
export function useDevice(d: GPUDevice) { gpu = d; const s = d.createShaderModule({ code: SHRINK }), p = d.createShaderModule({ code: PACK }); (['color', 'normal', 'orm'] as const).forEach((k, i) => shrink.set(k, d.createComputePipeline({ layout: 'auto', compute: { module: s, entryPoint: 'main', constants: { kind: i } } }))); for (const two of [false, true]) pack.set(two, d.createComputePipeline({ layout: 'auto', compute: { module: p, entryPoint: 'main', constants: { two: two ? 1 : 0 } } })); }
/** While somebody plays, only one picture is made in a frame. */
export const pace = { gentle: false }; let queue: Promise<unknown> = Promise.resolve();

/** `max` leaves out the levels that are larger. */
export async function loadPicture(url: string, kind: Kind, max = 4096): Promise<THREE.Texture> {
  const p = await decoded(url), turn = queue; let done!: () => void; queue = new Promise<void>((r) => { done = r; }); await turn;
  try { const t = new THREE.ExternalTexture(make(p, kind, max)); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 8; t.generateMipmaps = false; t.name = url; t.needsUpdate = true; return t; } finally { p.close(); if (pace.gentle) requestAnimationFrame(() => done()); else done(); }
}
function make(p: ImageBitmap, kind: Kind, max: number): GPUTexture {
  const d = gpu!, w = p.width, h = p.height, count = Math.floor(Math.log2(Math.max(w, h))) + 1, skip = Math.max(0, Math.ceil(Math.log2(Math.max(w, h) / max))), at = (n: number, l: number) => Math.max(1, n >> l);
  const raw = d.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: count, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT }), out = d.createTexture({ size: [at(w, skip), at(h, skip)], format: FORMAT[kind], mipLevelCount: count - skip, usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  d.queue.copyExternalImageToTexture({ source: p }, { texture: raw }, [w, h]); const view = (l: number) => raw.createView({ baseMipLevel: l, mipLevelCount: 1 }), e = d.createCommandEncoder(), small = shrink.get(kind)!, blocks = pack.get(kind === 'normal')!, spare: { destroy(): void }[] = [raw]; let pass = e.beginComputePass(); pass.setPipeline(small);
  for (let l = 1; l < count; l++) { pass.setBindGroup(0, d.createBindGroup({ layout: small.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(l - 1) }, { binding: 1, resource: view(l) }] })); pass.dispatchWorkgroups(Math.ceil(at(w, l) / 8), Math.ceil(at(h, l) / 8)); }
  const levels: { l: number; bx: number; by: number; row: number; first: number }[] = []; let total = 0; for (let l = skip; l < count; l++) { const bx = Math.ceil(at(w, l) / 4), by = Math.ceil(at(h, l) / 4), row = Math.ceil(bx / 16) * 16; levels.push({ l, bx, by, row, first: total }); total += row * by; }
  const buf = d.createBuffer({ size: total * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC }); spare.push(buf); pass.setPipeline(blocks);
  for (const { l, bx, by, row, first } of levels) { const u = d.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST }); d.queue.writeBuffer(u, 0, new Uint32Array([bx, by, row, first])); spare.push(u); pass.setBindGroup(0, d.createBindGroup({ layout: blocks.getBindGroupLayout(0), entries: [{ binding: 0, resource: view(l) }, { binding: 1, resource: { buffer: buf } }, { binding: 2, resource: { buffer: u } }] })); pass.dispatchWorkgroups(Math.ceil(bx / 8), Math.ceil(by / 8)); }
  pass.end(); for (const { l, bx, by, row, first } of levels) e.copyBufferToTexture({ buffer: buf, offset: first * 16, bytesPerRow: row * 16 }, { texture: out, mipLevel: l - skip }, [bx * 4, by * 4]); d.queue.submit([e.finish()]); for (const s of spare) s.destroy(); return out;
}
