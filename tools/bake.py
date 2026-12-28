# Light bake for the house. Run by tools/build-house.ts inside Blender.
# Set A is the storm outside the windows, set B is gaslight and fire. The game adds the two together.
import bpy, json, math, os, sys, time
import numpy as np

T0 = time.time()
QUICK = 'quick' in sys.argv
SPP, PANO = (40, 16) if QUICK else (384, 96)
D = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), '.cache', 'bake')
S = json.load(open(os.path.join(D, 'scene.json')))
load = lambda n, t: np.fromfile(os.path.join(D, n + '.bin'), dtype=t)
say = lambda *a: print('bake:', *a, f'{time.time() - T0:.1f}s', flush=True)
Z = lambda v: (v[0], -v[2], v[1])  # game axes (y up) to Blender axes (z up)

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
gpu = False
for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
    try:
        prefs.compute_device_type = kind; prefs.get_devices()
        on = [d for d in prefs.devices if d.type == kind]
        if on:
            for d in prefs.devices: d.use = d.type == kind
            sc.cycles.device = 'GPU'; gpu = True; say('device', on[0].name, kind); break
    except TypeError: pass
c = sc.cycles
c.use_adaptive_sampling = False; c.max_bounces = 6; c.diffuse_bounces = 6; c.glossy_bounces = 0; c.transmission_bounces = 0
c.sample_clamp_indirect = 1.5; c.caustics_reflective = False; c.caustics_refractive = False; c.use_light_tree = True
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0, 0, 0)
sc.render.use_persistent_data = True

def mesh(name, co, idx, uv=None, col=None, normals=None):
    me = bpy.data.meshes.new(name); n = len(idx) // 3
    me.vertices.add(len(co)); me.vertices.foreach_set('co', np.stack([co[:, 0], -co[:, 2], co[:, 1]], 1).ravel())
    me.loops.add(n * 3); me.loops.foreach_set('vertex_index', idx.astype(np.int32)); me.polygons.add(n); me.polygons.foreach_set('loop_start', np.arange(0, n * 3, 3, dtype=np.int32))
    me.update(calc_edges=True)
    if uv is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', uv[idx].ravel().astype(np.float32))
    if col is not None: a = me.attributes.new('alb', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([col, np.ones((len(col), 1), np.float32)], 1).ravel().astype(np.float32))
    ob = bpy.data.objects.new(name, me); sc.collection.objects.link(ob); return ob

def material(name, attr=True, color=(.3, .3, .3)):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); b = nt.nodes.new('ShaderNodeBsdfDiffuse'); nt.links.new(b.outputs[0], o.inputs[0])
    if attr: a = nt.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'alb'; nt.links.new(a.outputs['Color'], b.inputs['Color'])
    else: b.inputs['Color'].default_value = (*color, 1)
    t = nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active = t; m['tex'] = t.name; return m

P = load('p', np.float32).reshape(-1, 3); C = load('c', np.float32).reshape(-1, 3); UV = load('uv', np.float32).reshape(-1, 2); I = load('i', np.uint32).reshape(-1, 3); M = load('m', np.uint8).astype(bool)
def part(name, mask):
    idx = I[mask].ravel(); u, inv = np.unique(idx, return_inverse=True); return mesh(name, P[u], inv.astype(np.int64), UV[u], C[u])
shell, props = part('shell', M), part('props', ~M)
mat = material('house'); shell.data.materials.append(mat); props.data.materials.append(material('props'))

# closed doors, so that no light runs between rooms
q, k = [], []
for d in S['doors']:
    x, y, z = d['at']; w, h = d['w'] / 2, d['h']; a = (1, 0, 0) if d['along'] == 'x' else (0, 0, 1); b = len(q)
    for s, t in ((-1, 0), (1, 0), (1, 1), (-1, 1)): q.append((x + a[0] * w * s, y + h * t, z + a[2] * w * s))
    k += [b, b + 1, b + 2, b, b + 2, b + 3]
dm = mesh('doors', np.array(q, np.float32), np.array(k)); dm.data.materials.append(material('door', False, (.06, .03, .02)))

# sample points: one tiny square per texel, seen by no ray
SP = load('sp', np.float32).reshape(-1, 3); SN = load('sn', np.float32).reshape(-1, 3); n = len(SP); SN = SN / np.maximum(1e-6, np.linalg.norm(SN, axis=1, keepdims=True))
ref = np.where(np.abs(SN[:, 1:2]) < .9, np.array([[0, 1, 0]], np.float32), np.array([[1, 0, 0]], np.float32)); tx = np.cross(ref, SN); tx /= np.linalg.norm(tx, axis=1, keepdims=True); ty = np.cross(SN, tx); e = .0008
sw, sh = S['strip']; px, py = np.arange(n) % sw, np.arange(n) // sw
co = np.empty((n, 4, 3), np.float32); uv = np.empty((n, 4, 2), np.float32)
for i, (a, b) in enumerate(((-1, -1), (1, -1), (1, 1), (-1, 1))): co[:, i] = SP + tx * e * a + ty * e * b; uv[:, i, 0] = (px + (a + 1) / 2) / sw; uv[:, i, 1] = (py + (b + 1) / 2) / sh
base = np.arange(n)[:, None] * 4; idx = np.concatenate([base, base + 1, base + 2, base, base + 2, base + 3], 1).ravel()
strip = mesh('strip', co.reshape(-1, 3), idx, uv.reshape(-1, 2)); strip.data.materials.append(material('strip', False, (.5, .5, .5)))
for f in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'): setattr(strip, f, False)
say('scene ready', len(I), 'triangles', n, 'samples')

# ---- lights
sets = {'a': [], 'b': []}
def light(kind, loc, power, color, st, size=None, rot=None, radius=.06):
    l = bpy.data.lights.new('l', kind); l.energy = power; l.color = color; o = bpy.data.objects.new('l', l); o.location = Z(loc); sc.collection.objects.link(o); sets[st].append(o)
    if size: l.shape = 'RECTANGLE'; l.size, l.size_y = size
    else: l.shadow_soft_size = radius
    if rot: o.rotation_euler = rot
    return o
from mathutils import Matrix, Vector
def pane(center, u, v, su, sv, radiance, color=(.36, .52, .74), st='a'):
    # an area light spans local x/y and shines along local -z; u x v points where the light goes
    U, V = Vector(Z(u)).normalized(), Vector(Z(v)).normalized(); N = U.cross(V); o = light('AREA', center, radiance * math.pi * su * sv, color, st, (su, sv)); m = Matrix((U, -V, -N)).transposed().to_4x4(); m.translation = Vector(Z(center)); o.matrix_world = m; return o
SKY = 3.2
MOON = .85
for r in S['rooms']:
    x0, y0, z0, x1, y1, z1 = r['box']
    for w in r['windows']:
        if w.get('shutter'): continue
        y = y0 + w['sill'] + w['h'] / 2; o = .285
        if w['wall'] == 'n': pane((w['at'], y, z0 - o), (1, 0, 0), (0, 1, 0), w['w'], w['h'], SKY)
        if w['wall'] == 's': pane((w['at'], y, z1 + o), (-1, 0, 0), (0, 1, 0), w['w'], w['h'], SKY)
        if w['wall'] == 'e': pane((x1 + o, y, w['at']), (0, 0, 1), (0, 1, 0), w['w'], w['h'], SKY)
        if w['wall'] == 'w': pane((x0 - o, y, w['at']), (0, 0, -1), (0, 1, 0), w['w'], w['h'], SKY)
    if r['id'] == 'conservatory':
        zm, h, rd = (z0 + z1) / 2, 4.7, 5.75; L = math.hypot(4.5, rd - h); sl = (rd - h) / 4.5; g = (.34, .55, .66)
        pane(((x0 + x1) / 2, (h + rd) / 2 + .12, zm + 2.25), (1, 0, 0), (0, sl, -1), x1 - x0, L, 1.1, g); pane(((x0 + x1) / 2, (h + rd) / 2 + .12, zm - 2.25), (-1, 0, 0), (0, sl, 1), x1 - x0, L, 1.1, g)
        pane((x0 - .1, 2.7, zm), (0, 0, -1), (0, 1, 0), z1 - z0, 3.9, .9, g); pane(((x0 + x1) / 2, 2.7, z1 + .1), (-1, 0, 0), (0, 1, 0), x1 - x0, 3.9, .9, g); pane((x1 + .1, 2.7, (10.3 + z1) / 2), (0, 0, 1), (0, 1, 0), z1 - 10.3, 3.9, .9, g)
    if r['id'] == 'outside':  # an overcast dusk: a wide ceiling of cloud, and a paler band all around the horizon
        cx = (x0 + x1) / 2; pane((cx, 70, 30), (1, 0, 0), (0, 0, 1), 260, 260, .5)
        for u, dx, dz in (((-1, 0, 0), 0, 1), ((1, 0, 0), 0, -1), ((0, 0, 1), 1, 0), ((0, 0, -1), -1, 0)): pane((cx + dx * 130, 20, 30 + dz * 130), u, (0, 1, 0), 260, 60, .26)
        # and the moon behind it, high over the sea to the left of whoever walks up to the house. Its cone is too narrow to reach the rooms, which are baked 500 m away
        frm, to = Vector(Z((cx - 62, 74, 104))), Vector(Z((cx, -2, 26))); m = light('SPOT', (cx - 62, 74, 104), MOON * 4 * math.pi ** 2 * (to - frm).length_squared, (.6, .76, 1), 'a', radius=5); m.data.spot_size = 1.35; m.data.spot_blend = .4; m.rotation_euler = (to - frm).to_track_quat('-Z', 'Y').to_euler()
    for l in r['lamps']:
        k, at, pw = l['kind'], l['at'], l['power']; warm = (1, .64, .33)
        if k == 'gasolier':
            m = 8 if pw > 80 else 6 if pw > 40 else 4; R = .62 if pw > 80 else .42
            for i in range(m): a = i / m * math.tau + .3; light('POINT', (at[0] + math.sin(a) * R, at[1] + .06, at[2] + math.cos(a) * R), pw * 2.4 / m, warm, 'b', radius=.065)
        elif k == 'fire': light('POINT', (at[0], at[1], at[2] + (.28 if r['id'] == 'boiler' else .2)), pw * 1.6, (1, .38, .11), 'b', radius=.14)
        elif k == 'pipe': light('POINT', at, pw * 5, (1, .27, .07), 'b', radius=.3)
        elif k == 'xray': light('SPOT', at, pw * 5, (.72, 1, .92), 'b', radius=.25).data.spot_size = 2.2
        else: light('POINT', at, pw * 2.2, warm, 'b', radius=.05)

for o in [shell, props, dm, strip]: o.select_set(False)
def bake(ob, st, w, h, spp, out):
    for s, ls in sets.items():
        for l in ls: l.hide_render = s != st
    im = bpy.data.images.new(out, w, h, alpha=True, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; im.generated_color = (0, 0, 0, 0)
    for m in ob.data.materials: m.node_tree.nodes[m['tex']].image = im
    c.samples = spp; bpy.context.view_layer.objects.active = ob; ob.select_set(True)
    bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=0, use_clear=True, target='IMAGE_TEXTURES')
    ob.select_set(False); a = np.empty(w * h * 4, np.float32); im.pixels.foreach_get(a); a = a.reshape(h, w, 4)
    for m in ob.data.materials: m.node_tree.nodes[m['tex']].image = None
    bpy.data.images.remove(im); say(out, 'max', round(float(a[..., :3].max()), 2), 'mean', [round(float(v), 4) for v in a[a[..., 3] > .5][:, :3].mean(0)] if (a[..., 3] > .5).any() else 'EMPTY'); return a

def smooth(a):
    # small edge-aware blur inside each chart: removes grain, keeps shadow edges
    w = a[..., 3] > .5; out = a.copy(); s = a[..., :3].sum(-1) * w  # first drop single hot texels to the level of their third brightest neighbour
    near = np.sort(np.stack([np.roll(np.roll(s, y, 0), x, 1) for y in (-1, 0, 1) for x in (-1, 0, 1) if x or y]), 0)[-3]; k = np.where((s > near * 1.15) & (near > 0), near * 1.05 / np.maximum(s, 1e-6), 1); out[..., :3] *= k[..., None]; lum = np.log(out[..., :3].sum(-1) + 1e-3)
    for step in (1, 2):
        acc = out[..., :3] * w[..., None]; wt = w.astype(np.float32); src = out[..., :3].copy()
        for dy in (-1, 0, 1):
            for dx in (-1, 0, 1):
                if not dx and not dy: continue
                q = lambda x: np.roll(np.roll(x, dy * step, 0), dx * step, 1); k = np.exp(-((lum - q(lum)) / .22) ** 2) * q(w) * w * (.7 if dx and dy else 1); acc += q(src) * k[..., None]; wt += k
        out[..., :3] = acc / np.maximum(wt, 1e-6)[..., None]; lum = np.log(out[..., :3].sum(-1) + 1e-3)
    return out

aw, ah = S['atlas']
for st in 'ab':
    smooth(bake(shell, st, aw, ah, SPP, 'atlas_' + st)).tofile(os.path.join(D, f'atlas_{st}.f32'))
    bake(strip, st, sw, sh, SPP, 'strip_' + st).tofile(os.path.join(D, f'strip_{st}.f32'))

# ---- reflection panoramas
cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.type = 'PANO'; cam.clip_start = .02
holder = cam if hasattr(cam, 'panorama_type') else cam.cycles; holder.panorama_type = 'EQUIRECTANGULAR'
sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 256, 128, 100; sc.render.image_settings.file_format = 'OPEN_EXR'; sc.render.image_settings.color_depth = '16'; sc.view_settings.view_transform = 'Raw' if 'Raw' in [v.identifier for v in type(sc.view_settings).bl_rna.properties['view_transform'].enum_items] else 'Standard'
c.samples = PANO; c.use_denoising = True; strip.hide_render = True
for st in 'ab':
    for s, ls in sets.items():
        for l in ls: l.hide_render = s != st
    for r in S['rooms']:
        b = r['box']; at = [(b[0] + b[3]) / 2, b[1] + 1.4, (b[2] + b[5]) / 2]
        if r['id'] == 'well': at = [at[0] + 6.5, b[1] + 2, at[2] - 6.5]
        if r['id'] == 'hall': at = [4, 1.6, 7]
        if r['id'] == 'boiler': at = [-14, b[1] + 1.5, -6.6]
        if r['id'] == 'outside': at = [at[0], 1.5, 30]
        co.location = Z(at); co.rotation_euler = (math.pi / 2, 0, 0); path = os.path.join(D, 'pano.exr'); sc.render.filepath = path; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(path); im.colorspace_settings.name = 'Non-Color'; a = np.empty(256 * 128 * 4, np.float32); im.pixels.foreach_get(a); bpy.data.images.remove(im); a = a.reshape(128, 256, 4)[::-1]
        a.tofile(os.path.join(D, f'pano_{r["id"]}_{st}.f32'))
say('done')
