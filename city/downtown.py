"""Downtown at golden hour. Builds the whole scene from code and renders one still.

  Blender app :  blender -b --factory-startup -P downtown.py -- --out downtown.png --gpu
  Python (bpy):  python downtown.py --out downtown.png
"""
import argparse
import math
import os
import sys
import time

import bpy
import bmesh  # the pip build only finds bmesh after bpy
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import geo  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument('--out', default='downtown.png')
ap.add_argument('--width', type=int, default=2560)
ap.add_argument('--height', type=int, default=1440)
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--seed', type=int, default=11)
ap.add_argument('--gpu', action='store_true', help='render on the GPU (OptiX, CUDA, HIP, Metal or oneAPI)')
ap.add_argument('--blend', help='also save the scene as a .blend file')
ap.add_argument('--region', type=float, nargs=4, help='render only x0 x1 y0 y1 (0..1), for close checks')
ap.add_argument('--no-post', action='store_true')
ap.add_argument('--set', nargs='*', default=[], metavar='NAME=VALUE', help='override a look setting, e.g. SUN_EL=20 CAM=-3,-150,95')
A = ap.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else (sys.argv[1:] if 'blender' not in os.path.basename(sys.argv[0]).lower() else []))
OUT = os.path.abspath(A.out)
T0 = time.time()


def log(*a):
    print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)


# ------------------------------------------------------------------ look
LOOKS = dict(
    CAM=(-1.5, -112.0, 64.0), TARGET=(13.0, 300.0, 9.0), LENS=26.0,
    SUN_EL=14.0, SUN_AZ=-29.0,              # degrees; azimuth from the avenue axis, negative = left of frame
    SUN_STRENGTH=15.0, SUN_COLOUR=(1, .58, .28), SKY_STRENGTH=.085,
    FOG_DENSITY=.0008, FOG_HEIGHT=150.0, FOG_LEVEL=.56,
    LIGHTS=.45,                             # lit windows, shops, headlights
    LEFT_TOWERS=.35)                        # fewer towers on the sun side lets light reach the street
for kv in A.set:
    k, v = kv.split('=')
    v = [float(q) for q in v.split(',')]
    LOOKS[k] = v if len(v) > 1 else v[0]
CAM, LOOK, LENS = np.array(LOOKS['CAM'], float), np.array(LOOKS['TARGET'], float), LOOKS['LENS']
SUN_EL, SUN_AZ = math.radians(LOOKS['SUN_EL']), math.radians(LOOKS['SUN_AZ'])
SUN = np.array([math.sin(SUN_AZ) * math.cos(SUN_EL), math.cos(SUN_AZ) * math.cos(SUN_EL), math.sin(SUN_EL)])
SUN_STRENGTH, SKY_STRENGTH = LOOKS['SUN_STRENGTH'], LOOKS['SKY_STRENGTH']
FOG_DENSITY, FOG_HEIGHT, FOG_LEVEL = LOOKS['FOG_DENSITY'], LOOKS['FOG_HEIGHT'], LOOKS['FOG_LEVEL']
FOG_WARM, FOG_COOL, FOG_GLOW = (1.0, .60, .33), (.56, .56, .62), (1.0, .62, .30)

bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
rng = np.random.default_rng(A.seed)


# ------------------------------------------------------------------ node helpers
class NT:
    def __init__(self, tree):
        self.t = tree

    def n(self, kind, **kw):
        node = self.t.nodes.new(kind)
        for k, v in kw.items():
            setattr(node, k, v)
        return node

    def put(self, sock, v):
        if isinstance(v, bpy.types.NodeSocket):
            self.t.links.new(v, sock)
        elif v is not None:
            if hasattr(sock.default_value, '__len__') and not hasattr(v, '__len__'):
                v = [v] * len(sock.default_value)
            if hasattr(sock.default_value, '__len__') and len(sock.default_value) == 4 and len(v) == 3:
                v = (*v, 1)
            sock.default_value = v

    def m(self, op, a, b=None, c=None, clamp=False):
        n = self.n('ShaderNodeMath', operation=op, use_clamp=clamp)
        for s, v in zip(n.inputs, (a, b, c)):
            self.put(s, v)
        return n.outputs[0]

    def vm(self, op, a, b=None):
        n = self.n('ShaderNodeVectorMath', operation=op)
        self.put(n.inputs[0], a)
        if b is not None:
            self.put(n.inputs[3] if op == 'SCALE' else n.inputs[1], b)
        return n.outputs['Value'] if op in ('DOT_PRODUCT', 'LENGTH') else n.outputs[0]

    def mix(self, f, a, b, mode='MIX'):
        n = self.n('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        self.put(n.inputs[0], f)
        self.put(n.inputs[6], a)
        self.put(n.inputs[7], b)
        return n.outputs[2]

    def noise(self, vec, scale, detail=3, rough=.55):
        n = self.n('ShaderNodeTexNoise')
        self.put(n.inputs['Vector'], vec)
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        return n.outputs[0]

    def step(self, v, lo, hi):
        n = self.n('ShaderNodeMapRange', interpolation_type='SMOOTHSTEP')
        for s, x in zip(n.inputs, (v, lo, hi, 0, 1)):
            self.put(s, x)
        return n.outputs[0]

    def xyz(self, v):
        n = self.n('ShaderNodeSeparateXYZ')
        self.put(n.inputs[0], v)
        return n.outputs

    def attr(self, name):
        return self.n('ShaderNodeAttribute', attribute_name=name).outputs['Fac']

    def rand(self, w):
        """white noise: value, colour channels"""
        n = self.n('ShaderNodeTexWhiteNoise', noise_dimensions='1D')
        self.put(n.inputs['W'], w)
        c = self.n('ShaderNodeSeparateColor')
        self.put(c.inputs[0], n.outputs['Color'])
        return n.outputs['Value'], c.outputs[0], c.outputs[1], c.outputs[2]


def haze_colour(N, d):
    """Colour of the lit haze in view direction d. Sky and buildings share it, so they meet at the horizon."""
    c = N.vm('DOT_PRODUCT', d, tuple(SUN))
    t = N.m('POWER', N.m('MULTIPLY_ADD', c, .5, .5, True), 3.0)
    col = N.mix(t, FOG_COOL, FOG_WARM)
    g = N.m('POWER', N.m('MAXIMUM', c, 0), 14.0)
    return N.mix(N.m('MULTIPLY', g, .9), col, FOG_GLOW, 'ADD')


def material(name, build):
    m = bpy.data.materials.new(name)
    if m.node_tree is None:
        m.use_nodes = True
    m.cycles.emission_sampling = 'NONE'  # half a million windows as light sources would drown out the sun
    m.node_tree.nodes.clear()
    N = NT(m.node_tree)
    surf = build(N)
    # aerial perspective, seen by the camera only
    g = N.n('ShaderNodeNewGeometry')
    dist = N.n('ShaderNodeCameraData').outputs['View Distance']
    zm = N.m('MULTIPLY', N.m('ADD', N.xyz(g.outputs['Position'])[2], CAM[2]), -.5 / FOG_HEIGHT)
    od = N.m('MULTIPLY', N.m('MULTIPLY', N.m('MAXIMUM', N.m('SUBTRACT', dist, 120), 0), FOG_DENSITY), N.m('EXPONENT', zm))
    fog = N.m('SUBTRACT', 1, N.m('EXPONENT', N.m('MULTIPLY', od, -1)))
    d = N.vm('SCALE', g.outputs['Incoming'], -1.0)
    em = N.n('ShaderNodeEmission')
    N.put(em.inputs[0], haze_colour(N, d))
    em.inputs[1].default_value = FOG_LEVEL
    mx = N.n('ShaderNodeMixShader')
    N.put(mx.inputs[0], N.m('MULTIPLY', fog, N.n('ShaderNodeLightPath').outputs['Is Camera Ray']))
    N.put(mx.inputs[1], surf)
    N.put(mx.inputs[2], em.outputs[0])
    out = N.n('ShaderNodeOutputMaterial')
    N.put(out.inputs[0], mx.outputs[0])
    return m


def pbr(N, col, rough=.8, spec=.5, metal=0.0, em=None, es=0.0, normal=None):
    b = N.n('ShaderNodeBsdfPrincipled')
    for k, v in (('Base Color', col), ('Roughness', rough), ('Specular IOR Level', spec), ('Metallic', metal), ('Normal', normal)):
        if v is not None:
            N.put(b.inputs[k], v)
    if em is not None:
        N.put(b.inputs['Emission Color'], em)
        N.put(b.inputs['Emission Strength'], N.m('MULTIPLY', es, LOOKS['LIGHTS']))
    return b.outputs[0]


def simple(name, col, rough=.7, spec=.4, metal=0.0, em=None, es=0.0):
    return material(name, lambda N: pbr(N, col, rough, spec, metal, em, es))


def grime(N, col, amount=.5):
    """large blotches plus vertical rain streaks"""
    g = N.n('ShaderNodeNewGeometry').outputs['Position']
    mp = N.n('ShaderNodeMapping')
    N.put(mp.inputs[0], g)
    mp.inputs['Scale'].default_value = (1.3, 1.3, .06)
    a = N.step(N.noise(mp.outputs[0], 1.0, 4), .35, .7)
    b = N.step(N.noise(g, .09, 5), .3, .7)
    f = N.m('MULTIPLY_ADD', N.m('MULTIPLY_ADD', a, .5, N.m('MULTIPLY', b, .5)), amount, 1 - amount * .6)
    return N.vm('SCALE', col, f)


def obj_info(N):
    n = N.n('ShaderNodeObjectInfo')
    return n.outputs['Color'], n.outputs['Random']


def b_wall(N):
    """walls run along x or y, so x + y is a coordinate along any of them. Object alpha 1 = brick, 0 = stone blocks"""
    c, _ = obj_info(N)
    al = N.n('ShaderNodeObjectInfo').outputs['Alpha']
    p = N.xyz(N.n('ShaderNodeNewGeometry').outputs['Position'])
    h = N.m('ADD', p[0], p[1])

    def bond(w, t, gap):
        row = N.m('DIVIDE', p[2], t)
        col = N.m('ADD', N.m('DIVIDE', h, w), N.m('MULTIPLY', N.m('FLOOR', row), .5))
        tone = N.rand(N.m('ADD', N.m('FLOOR', col), N.m('MULTIPLY', N.m('FLOOR', row), 71.7)))[0]
        joint = N.m('MAXIMUM', N.m('LESS_THAN', N.m('FRACT', row), gap), N.m('LESS_THAN', N.m('FRACT', col), gap * t / w))
        return tone, joint
    bt, bj = bond(.23, .085, .2)
    st, sj = bond(1.3, .58, .05)
    brick = N.m('MULTIPLY', N.m('MULTIPLY_ADD', bt, .75, .62), N.m('MULTIPLY_ADD', bj, .25, 1))
    stone = N.m('MULTIPLY', N.m('MULTIPLY_ADD', st, .22, .89), N.m('MULTIPLY_ADD', sj, -.35, 1))
    f = N.m('ADD', N.m('MULTIPLY', brick, al), N.m('MULTIPLY', stone, N.m('SUBTRACT', 1, al)))
    return pbr(N, grime(N, N.vm('SCALE', c, f), .55), .88, .25)


def b_trim(N):
    c, r = obj_info(N)
    return pbr(N, grime(N, N.mix(N.m('MULTIPLY_ADD', r, .5, .3), c, (.52, .46, .38)), .5), .8, .3)


def b_glass(curtain):
    def f(N):
        c, ro = obj_info(N)
        w = N.m('MULTIPLY_ADD', N.attr('rnd'), 977.0, N.m('MULTIPLY', ro, 313.0))
        v0, r, g, b = N.rand(w)
        uv = N.xyz(N.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0])
        u, v = uv[0], uv[1]
        fw, fh = (.025, .02) if curtain else (.055, .06)
        eu = N.m('MINIMUM', u, N.m('SUBTRACT', 1, u))
        ev = N.m('MINIMUM', v, N.m('SUBTRACT', 1, v))
        frame = N.m('MAXIMUM', N.m('LESS_THAN', eu, fw), N.m('LESS_THAN', ev, fh))
        drop = N.m('MULTIPLY', N.m('MAXIMUM', N.m('SUBTRACT', g, .45), 0), 1.3 if curtain else 1.8)
        blind = N.m('GREATER_THAN', v, N.m('SUBTRACT', 1, drop))
        inside = N.mix(N.m('MULTIPLY', blind, .55 if curtain else .8), (.012, .014, .018), (.40, .36, .30))
        lit = N.m('LESS_THAN', r, .12 if curtain else .10)
        lamp = N.mix(b, (1.0, .50, .19), (1.0, .74, .45))
        es = N.m('MULTIPLY', N.m('MULTIPLY', lit, N.m('SUBTRACT', 1, frame)),
                 N.m('MULTIPLY', N.m('MULTIPLY_ADD', v, .7, .35), N.m('MULTIPLY_ADD', v0, 1.6, .5)))
        fc = N.mix(.6, c, (.05, .05, .055)) if curtain else N.mix(N.m('GREATER_THAN', ro, .5), (.30, .28, .25), (.045, .042, .04))
        rough = N.m('MULTIPLY_ADD', frame, .45, .03 if curtain else .06)
        return pbr(N, N.mix(frame, inside, fc), rough, 1.0 if curtain else .6, 0, lamp, es)
    return f


def b_roof(N):
    _, r = obj_info(N)
    p = N.n('ShaderNodeNewGeometry').outputs['Position']
    base = N.mix(N.step(r, .35, .65), (.075, .07, .068), (.30, .285, .265))
    a = N.step(N.noise(p, .22, 6, .65), .38, .66)
    b = N.step(N.noise(p, 1.6, 3), .45, .75)
    x = N.xyz(p)
    seam = N.m('LESS_THAN', N.m('FRACT', N.m('MULTIPLY_ADD', N.noise(p, .5, 1), .06, N.m('MULTIPLY', x[1], .55))), .035)
    vor = N.n('ShaderNodeTexVoronoi', distance='CHEBYCHEV')
    N.put(vor.inputs['Vector'], p)
    vor.inputs['Scale'].default_value = .28
    vc = N.n('ShaderNodeSeparateColor')
    N.put(vc.inputs[0], vor.outputs['Color'])
    k = N.m('MULTIPLY', N.m('MULTIPLY_ADD', seam, -.4, 1), N.m('MULTIPLY_ADD', N.m('GREATER_THAN', vc.outputs[0], .8), -.35, 1))
    c = N.mix(N.m('MULTIPLY', b, .35), N.mix(a, base, N.vm('SCALE', base, .5)), (.20, .17, .14))
    return pbr(N, N.vm('SCALE', c, k), N.m('MULTIPLY_ADD', a, -.35, .95), .35)


def b_metal(N):
    r = N.attr('rnd')
    return pbr(N, grime(N, N.mix(r, (.022, .022, .024), (.46, .46, .45)), .45), .5, .5, .25)


def b_wood(N):
    _, r = obj_info(N)
    return pbr(N, grime(N, N.mix(r, (.17, .085, .045), (.27, .19, .13)), .6), .85, .2)


def b_shop(N):
    r = N.rand(N.m('MULTIPLY_ADD', N.attr('rnd'), 531.0, N.m('MULTIPLY', obj_info(N)[1], 97.0)))
    uv = N.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0]
    v = N.xyz(uv)[1]
    u = N.xyz(uv)[0]
    pane = N.m('GREATER_THAN', N.m('FRACT', N.m('MULTIPLY_ADD', u, 4, .02)), .05)
    goods = N.m('MAXIMUM', N.step(N.noise(uv, 9.0, 3, .7), .42, .6), N.m('GREATER_THAN', v, .62))
    es = N.m('MULTIPLY', N.m('MULTIPLY', N.m('MULTIPLY_ADD', r[0], 1.5, .25), pane), N.m('MULTIPLY', N.m('MULTIPLY_ADD', v, .8, .3), N.m('MULTIPLY_ADD', goods, .8, .2)))
    return pbr(N, (.02, .02, .02), .08, .6, 0, N.mix(r[1], (1.0, .55, .24), (1.0, .82, .62)), es)


def palette(N, r, stops):
    n = N.n('ShaderNodeValToRGB')
    n.color_ramp.interpolation = 'CONSTANT'
    e = n.color_ramp.elements
    while len(e) < len(stops):
        e.new(0)
    for i, c in enumerate(stops):
        e[i].position, e[i].color = i / len(stops), (*c, 1)
    N.put(n.inputs[0], r)
    return n.outputs[0]


def b_sign(N):
    r = N.rand(N.m('MULTIPLY_ADD', N.attr('rnd'), 711.0, N.m('MULTIPLY', obj_info(N)[1], 57.0)))
    c = palette(N, r[1], [(.55, .03, .02), (.02, .10, .32), (.6, .55, .48), (.02, .16, .09), (.75, .30, .03), (.03, .03, .035), (.35, .02, .12)])
    return pbr(N, c, .5, .4, 0, c, N.m('MULTIPLY', N.m('GREATER_THAN', r[2], .4), 1.6))


def b_awning(N):
    r = N.rand(N.m('MULTIPLY_ADD', N.attr('rnd'), 411.0, N.m('MULTIPLY', obj_info(N)[1], 157.0)))
    return pbr(N, palette(N, r[1], [(.30, .02, .02), (.02, .09, .05), (.02, .04, .13), (.42, .36, .27), (.05, .05, .05), (.40, .14, .03)]), .8, .2)


def b_leaf(ramp):
    def f(N):
        r = N.rand(N.m('MULTIPLY', N.attr('rnd'), 991.0))
        c = N.mix(r[0], *ramp)
        c = N.mix(N.m('MULTIPLY', obj_info(N)[1], .35), c, (.38, .15, .02))
        d, t = N.n('ShaderNodeBsdfDiffuse'), N.n('ShaderNodeBsdfTranslucent')
        N.put(d.inputs[0], c)
        N.put(t.inputs[0], N.vm('SCALE', c, 1.5))
        m = N.n('ShaderNodeMixShader')
        m.inputs[0].default_value = .4
        N.put(m.inputs[1], d.outputs[0])
        N.put(m.inputs[2], t.outputs[0])
        return m.outputs[0]
    return f


def b_asphalt(N):
    p = N.n('ShaderNodeNewGeometry').outputs['Position']
    x = N.xyz(p)
    mp = N.n('ShaderNodeMapping')
    N.put(mp.inputs[0], p)
    mp.inputs['Scale'].default_value = (1.0, .05, 1)
    wear = N.step(N.noise(mp.outputs[0], .55, 3), .4, .65)
    a = N.noise(p, .12, 6, .6)
    patch = N.n('ShaderNodeTexVoronoi')
    patch.distance = 'CHEBYCHEV'
    N.put(patch.inputs['Vector'], p)
    patch.inputs['Scale'].default_value = .11
    pr = N.n('ShaderNodeSeparateColor')
    N.put(pr.inputs[0], patch.outputs['Color'])
    dark = N.m('GREATER_THAN', pr.outputs[0], .8)
    v = N.m('MULTIPLY_ADD', a, .05, N.m('MULTIPLY_ADD', wear, .022, .022))
    v = N.m('MULTIPLY', v, N.m('MULTIPLY_ADD', dark, -.4, 1))
    c = N.n('ShaderNodeCombineColor')
    for i, k in enumerate((1.0, .96, .92)):
        N.put(c.inputs[i], N.m('MULTIPLY', v, k))
    return pbr(N, c.outputs[0], N.m('MULTIPLY_ADD', a, .25, .45), .4)


def b_pave(N):
    p = N.n('ShaderNodeNewGeometry').outputs['Position']
    x = N.xyz(p)

    def joint(c):
        return N.m('LESS_THAN', N.m('FRACT', N.m('MULTIPLY', c, 1 / 1.5)), .035)
    j = N.m('MAXIMUM', joint(x[0]), joint(x[1]))
    slab = N.rand(N.m('ADD', N.m('FLOOR', N.m('MULTIPLY', x[0], 1 / 1.5)), N.m('MULTIPLY', N.m('FLOOR', N.m('MULTIPLY', x[1], 1 / 1.5)), 57.31)))[0]
    v = N.m('MULTIPLY', N.m('MULTIPLY_ADD', slab, .05, .17), N.m('MULTIPLY_ADD', N.noise(p, .3, 5), .9, .5))
    v = N.m('MULTIPLY', v, N.m('MULTIPLY_ADD', j, -.45, 1))
    c = N.n('ShaderNodeCombineColor')
    for i, k in enumerate((1.0, .95, .88)):
        N.put(c.inputs[i], N.m('MULTIPLY', v, k))
    return pbr(N, c.outputs[0], .85, .3)


def b_paint(col):
    def f(N):
        p = N.n('ShaderNodeNewGeometry').outputs['Position']
        w = N.step(N.noise(p, 1.4, 5, .7), .36, .52)
        return pbr(N, N.mix(w, (.07, .067, .063), col), .7, .3)
    return f


def b_car(N):
    return pbr(N, obj_info(N)[0], .22, .7)


def b_coat(N):
    r = obj_info(N)[1]
    return pbr(N, palette(N, r, [(.02, .02, .025), (.05, .05, .06), (.13, .09, .06), (.03, .05, .10), (.22, .20, .17), (.20, .03, .03), (.05, .06, .04), (.38, .36, .33)]), .9, .2)


def b_board(N):
    """abstract billboard artwork in three layouts: rings, diagonal bands, stacked blocks"""
    x = N.xyz(N.n('ShaderNodeUVMap', uv_map='UVMap').outputs[0])
    al = N.n('ShaderNodeObjectInfo').outputs['Alpha']          # layout number / 10
    bg = N.vm('SCALE', obj_info(N)[0], 1.0)
    hi, cream = N.vm('ADD', N.vm('SCALE', bg, .25), (.80, .38, .08)), (.88, .82, .70)
    d = N.m('SQRT', N.m('ADD', N.m('POWER', N.m('MULTIPLY', N.m('SUBTRACT', x[0], .72), 2.0), 2), N.m('POWER', N.m('SUBTRACT', x[1], .15), 2)))
    one = N.mix(N.m('LESS_THAN', N.m('FRACT', N.m('MULTIPLY', d, 3.2)), .5), bg, hi)
    q = N.m('FRACT', N.m('MULTIPLY', N.m('ADD', x[0], N.m('MULTIPLY', x[1], .35)), 1.6))
    two = N.mix(N.m('GREATER_THAN', q, .55), bg, N.mix(N.m('GREATER_THAN', q, .8), hi, cream))
    cell = N.rand(N.m('ADD', N.m('FLOOR', N.m('MULTIPLY', x[0], 6)), N.m('MULTIPLY', N.m('FLOOR', N.m('MULTIPLY', x[1], 3)), 7.3)))
    three = N.mix(N.m('GREATER_THAN', cell[1], .55), bg, N.mix(N.m('GREATER_THAN', cell[2], .5), hi, cream))
    c = N.mix(N.m('GREATER_THAN', al, .15), one, N.mix(N.m('GREATER_THAN', al, .25), two, three))
    edge = N.m('LESS_THAN', N.m('MINIMUM', N.m('MINIMUM', x[0], N.m('SUBTRACT', 1, x[0])), N.m('MULTIPLY', N.m('MINIMUM', x[1], N.m('SUBTRACT', 1, x[1])), .5)), .012)
    c = N.mix(edge, c, (.03, .03, .03))
    return pbr(N, c, .4, .4, 0, c, 1.1)


def b_bus(N):
    z = N.xyz(N.n('ShaderNodeNewGeometry').outputs['Position'])[2]
    return pbr(N, N.mix(N.m('LESS_THAN', N.m('ABSOLUTE', N.m('SUBTRACT', z, .85)), .22), (.60, .61, .60), (.02, .09, .30)), .35, .5)


log('materials')
M = {}
for n, b in dict(wall=b_wall, trim=b_trim, glass=b_glass(False), metal=b_metal, roof=b_roof, wood=b_wood, shop=b_shop, curtain=b_glass(True),
                 sign=b_sign, awning=b_awning, green=b_leaf(((.02, .05, .012), (.05, .09, .02))), leaf=b_leaf(((.09, .14, .02), (.34, .23, .03))),
                 asphalt=b_asphalt, pave=b_pave, white=b_paint((.62, .60, .55)), yellow=b_paint((.62, .36, .04)), buslane=b_paint((.21, .045, .03)),
                 car=b_car, coat=b_coat, board=b_board).items():
    M[n] = material(n, b)
M['spandrel'] = material('spandrel', lambda N: pbr(N, N.mix(.45, obj_info(N)[0], (.03, .035, .04)), .18, .8))
M['bark'] = simple('bark', (.05, .035, .025), .9)
M['dark'] = simple('dark', (.02, .02, .022), .5)
M['tyre'] = simple('tyre', (.012, .012, .012), .85)
M['window'] = simple('window', (.008, .009, .011), .05, .8)
M['head'] = simple('head', (.8, .8, .8), .2, .5, 0, (1, .84, .62), 45)
M['tail'] = simple('tail', (.3, .01, .01), .3, .5, 0, (1, .035, .015), 9)
M['lamp'] = simple('lamp', (.8, .8, .8), .4, .5, 0, (1, .62, .30), 25)
M['red'] = simple('red', (.3, .02, .02), .4, .5, 0, (1, .03, .015), 14)
M['greenlight'] = simple('greenlight', (.02, .3, .2), .4, .5, 0, (.05, 1, .45), 10)
M['jeans'] = simple('jeans', (.022, .026, .04), .9)
M['skin'] = simple('skin', (.16, .085, .055), .7)
M['bus'] = material('bus', b_bus)
M['van'] = simple('van', (.62, .61, .58), .4)
BUILDING = [M[k] for k in ('wall', 'trim', 'glass', 'metal', 'roof', 'wood', 'shop', 'spandrel', 'curtain', 'sign', 'green', 'awning')]


# ------------------------------------------------------------------ meshes to Blender
def to_mesh(name, mb, mats):
    q, m, r = mb.arrays()
    n = len(q)
    me = bpy.data.meshes.new(name)
    me.vertices.add(n * 4)
    me.vertices.foreach_set('co', q.reshape(-1).astype(np.float32))
    me.loops.add(n * 4)
    me.loops.foreach_set('vertex_index', np.arange(n * 4, dtype=np.int32))
    me.polygons.add(n)
    me.polygons.foreach_set('loop_start', np.arange(0, n * 4, 4, dtype=np.int32))
    for x in mats:
        me.materials.append(x)
    me.polygons.foreach_set('material_index', m)
    me.attributes.new('rnd', 'FLOAT', 'FACE').data.foreach_set('value', r)
    uv = me.uv_layers.new(name='UVMap')
    uv.data.foreach_set('uv', np.tile(np.array([0, 0, 1, 0, 1, 1, 0, 1], np.float32), n))
    me.update(calc_edges=True)
    return me


COLL = S.collection


def place(me, x, y, z=0.0, rot=0.0, col=None, scale=1.0, brick=1.0):
    o = bpy.data.objects.new(me.name, me)
    o.location, o.rotation_euler = (x, y, z), (0, 0, rot)
    if scale != 1.0:
        o.scale = (scale,) * 3
    if col is not None:
        o.color = (*col, brick)
    COLL.objects.link(o)
    return o


def vehicle(name, L, W, H, belt, cab, paint, hood=.72, roofbar=None, box=False):
    """cab = (rear base, rear top, front top, front base) along the length"""
    bm = bmesh.new()

    def hull(prof, w0, w1, zsplit, mat):
        vs = []
        for s in (-1, 1):
            vs.append([bm.verts.new((s * (w0 if z <= zsplit else w1) / 2, y, z)) for y, z in prof])
        fs = [bm.faces.new(vs[0]), bm.faces.new(vs[1][::-1])]
        k = len(prof)
        for i in range(k):
            fs.append(bm.faces.new([vs[0][i], vs[0][(i + 1) % k], vs[1][(i + 1) % k], vs[1][i]]))
        for f in fs:
            f.material_index = mat
        return fs
    l = L / 2
    if box:
        body = hull([(-l, .35), (-l, H), (l - .9, H), (l - .05, belt + .15), (l, .4)], W, W, 9, 0)
    else:
        body = hull([(-l, .32), (-l + .04, belt - .06), (-l + .5, belt), (l - 1.0, belt - .04), (l - .08, hood), (l, .34)], W, W, 9, 0)
    bmesh.ops.bevel(bm, geom=list({e for f in body for e in f.edges}), offset=.09, segments=2, affect='EDGES', profile=.6)
    for f in bm.faces:
        f.smooth = True
    if not box:
        a, b, c, d = cab
        hull([(a, belt - .05), (b, H - .05), (c, H - .05), (d, belt - .05)], W * .93, W * .74, belt, 1)
        rf = hull([(b - .02, H - .07), (b + .05, H), (c - .05, H), (c + .02, H - .07)], W * .75, W * .72, H - .05, 0)
        for t in (.36, .68):  # pillars
            y = a + (d - a) * t
            hull([(y - .04, belt - .04), (y - .04, H - .05), (y + .04, H - .05), (y + .04, belt - .04)], W * .94, W * .75, belt, 0)
    else:
        for y0, y1 in ([(-l + .4 + i * 1.5, -l + 1.75 + i * 1.5) for i in range(int((L - 1.6) // 1.5))] if L > 8 else [(l - 2.1, l - 1.1)]):
            hull([(y0, belt), (y0, H - .55), (y1, H - .55), (y1, belt)], W + .02, W + .02, 99, 1)
        hull([(l - .86, H - .3), (l - .88, H - .3), (l - .06, belt + .2), (l - .02, belt + .2)], W * .88, W * .88, 99, 1)
        for i in range(3 if L > 8 else 0):
            hull([(-l + 1.5 + i * 3.6, H - .01), (-l + 1.5 + i * 3.6, H + .22), (-l + 3.3 + i * 3.6, H + .22), (-l + 3.3 + i * 3.6, H - .01)], W * .6, W * .6, 99, 0)
    lights = []
    if roofbar:
        hull([(-.15, H), (-.12, H + .16), (.12, H + .16), (.15, H)], .75, .7, 99, 4)
    for sx in (-1, 1):
        for y in ((-l + .85, l - .85) if L < 8 else (-l + 2.6, l - 2.4)):
            r = bmesh.ops.create_cone(bm, cap_ends=True, segments=18, radius1=.34 if L < 8 else .5, radius2=.34 if L < 8 else .5, depth=.24)
            bmesh.ops.rotate(bm, verts=r['verts'], cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi / 2, 3, 'Y'))
            bmesh.ops.translate(bm, verts=r['verts'], vec=(sx * (W / 2 - .1), y, .34 if L < 8 else .5))
            for f in {f for v in r['verts'] for f in v.link_faces}:
                f.material_index = 2
        z = hood - .12 if not box else .75
        for y, sgn, mat in ((l + .015, 1, 3), (-l - .015, -1, 5)):
            x, w = sx * (W / 2 - .28), .17
            q = [bm.verts.new((x + sgn * a, y, z + b)) for a, b in ((w, -.07), (-w, -.07), (-w, .07), (w, .07))]
            lights.append((bm.faces.new(q), mat))
    bmesh.ops.recalc_face_normals(bm, faces=[f for f in bm.faces if f not in {q for q, _ in lights}])
    for f, mat in lights:
        f.material_index = mat
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for k in (paint, 'window', 'tyre', 'head', 'lamp', 'tail'):
        me.materials.append(M[k])
    return me


log('vehicles')
sedan = vehicle('sedan', 4.7, 1.85, 1.45, .95, (-1.75, -1.0, .35, 1.25), 'car')
taxi = vehicle('taxi', 4.8, 1.88, 1.52, .98, (-1.9, -1.2, .4, 1.25), 'car', roofbar=True)
suv = vehicle('suv', 4.9, 1.98, 1.78, 1.08, (-2.3, -2.0, .45, 1.3), 'car', .92)
van = vehicle('van', 6.2, 2.1, 2.6, 1.25, None, 'van', box=True)
bus = vehicle('bus', 12.2, 2.6, 3.1, 1.25, None, 'bus', box=True)
PAINT = [(.012, .012, .014), (.012, .012, .014), (.05, .05, .055), (.42, .42, .42), (.62, .62, .60), (.62, .62, .60), (.20, .21, .22), (.03, .05, .12), (.24, .02, .02), (.10, .09, .075)]
CAB = (.78, .36, .015)


def drive(x, y, rot):
    k = rng.random()
    if k < .27:
        place(taxi, x, y, 0, rot, CAB)
        return 4.8
    if k < .60:
        place(sedan, x, y, 0, rot, PAINT[rng.integers(len(PAINT))])
        return 4.7
    if k < .90:
        place(suv, x, y, 0, rot, PAINT[rng.integers(len(PAINT))])
        return 4.9
    place(van, x, y, 0, rot)
    return 6.2


# ------------------------------------------------------------------ street plan
AVE, STR = 21.0, 11.0           # kerb to kerb
WA, WS = 6.0, 4.0               # pavement widths
BX, BY = 116.0, 62.0            # building area of one block
PX, PY = BX + AVE + 2 * WA, BY + STR + 2 * WS
X0 = AVE / 2 + WA               # first building line right of the main avenue
NEAR_Y = 760.0

BRICK = [(.24, .095, .055), (.30, .14, .085), (.17, .075, .05), (.36, .24, .155), (.42, .33, .235), (.27, .19, .14), (.33, .115, .07), (.13, .075, .055)]
STONE = [(.46, .40, .31), (.40, .345, .27), (.50, .45, .37), (.34, .28, .215), (.30, .21, .15), (.42, .36, .29)]
STEEL = [(.05, .075, .09), (.03, .035, .045), (.09, .075, .055), (.06, .09, .085), (.12, .13, .14), (.035, .055, .085)]

log('buildings')
PROTO = {'low': [], 'mid': [], 'tower': []}


def add(kind, res, w, d, pal):
    me = to_mesh(f'{kind}{len(PROTO[kind])}', res[0], BUILDING)
    PROTO[kind].append((me, w, d, res[1], pal))


for i in range(14):
    w, d = float(rng.choice([7.5, 7.5, 9, 12, 15])), float(rng.uniform(19, 27))
    add('low', geo.low_rise(rng, w, d, int(rng.integers(4, 8))), w, d, BRICK)
for i in range(16):
    w, d = float(rng.choice([16, 20, 24, 30])), float(rng.uniform(26, 30.5))
    st = ('setback', 'plain', 'setback', 'grid')[i % 4]
    add('mid', geo.mid_rise(rng, w, d, int(rng.integers(9, 21)), st), w, d, STONE if st == 'grid' or i % 3 == 0 else BRICK)
for i in range(16):
    st = ('glass', 'deco', 'step', 'deco', 'grid', 'glass', 'deco', 'step')[i % 8]
    w, d = float(rng.choice([34, 42, 50])), float(rng.choice([40, 52, 60]))
    add('tower', geo.tower(rng, w, d, int(rng.integers(30, 62)), st), w, d, STONE if st in ('deco', 'grid') else STEEL)
log('faces in unique buildings:', sum(len(p[0].polygons) for v in PROTO.values() for p in v))


def tint(pal):
    c = np.array(pal[rng.integers(len(pal))]) * rng.uniform(.8, 1.2)
    return tuple(np.clip(c * rng.uniform(.95, 1.05, 3), 0, 1))


def fits(x, y, h):
    """keep the view down the avenue open and the camera out of the masonry"""
    if y < 20 and abs(x - CAM[0]) < 70:
        return h < CAM[2] - 22
    if y < 200 and abs(x) < 110:
        return h < CAM[2] + 2
    if y < 480 and -190 < x < 60:
        return h < CAM[2] + 28
    return True


def pick(kind, x, y, room, dmax):
    for _ in range(12):
        p = PROTO[kind][rng.integers(len(PROTO[kind]))]
        if p[1] <= room and p[2] <= dmax and fits(x, y, p[3]):
            return p
    return None


boxes_pave, count = [], 0
for ix in range(-13, 13):
    for iy in range(-3, 44):
        bx0 = X0 + ix * PX
        by0 = iy * PY
        cx, cy = bx0 + BX / 2, by0 + BY / 2
        v = np.array([cx, cy]) - CAM[:2]
        ang = abs(math.atan2(v[0], v[1]) - math.atan2(*(LOOK - CAM)[:2]))
        far = np.hypot(*v)
        if ang > math.radians(41) and far > 260:
            continue
        boxes_pave.append((cx, cy, BX + 2 * WA, BY + 2 * WS))
        core = math.exp(-((cy - 1250) / 700) ** 2) * math.exp(-((cx - 60) / 700) ** 2)
        ptower = (.10 + .75 * core) * (LOOKS['LEFT_TOWERS'] if cx < 0 and cy < 1000 else 1)
        x = bx0
        while x < bx0 + BX - 7:
            room = bx0 + BX - x
            edge = x < bx0 + 30 or room < 45
            if rng.random() < ptower * (1.4 if edge else .75) and (p := pick('tower', x + 20, cy, room, BY)):
                rot = 0 if rng.random() < .5 else math.pi
                y = by0 + (BY - p[2]) / 2
                place(p[0], x + p[1] / 2, y if rot == 0 else y + p[2], .15, rot, tint(p[4]), 1.0, p[4] is BRICK)
                x += p[1] + .02
                count += 1
                continue
            # two back to back rows until the next tower
            run = min(room, rng.uniform(30, 60))
            for side in (0, 1):
                xx = x
                while xx < x + run - 7:
                    r = x + run - xx
                    p = pick('mid' if rng.random() < (.62 if edge or far > 900 else .38) else 'low', xx, cy, r, 31) or pick('low', xx, cy, r, 31)
                    if not p:
                        break
                    place(p[0], xx + p[1] / 2, by0 if side == 0 else by0 + BY, .15, 0 if side == 0 else math.pi, tint(p[4]), 1.0, p[4] is BRICK)
                    xx += p[1] + .02
                    count += 1
            x += run
log('buildings placed:', count)

# ------------------------------------------------------------------ ground
g = geo.Mesh()
g.quads([[(-9000, -2000, 0), (9000, -2000, 0), (9000, 16000, 0), (-9000, 16000, 0)]], 0)
b = np.array(boxes_pave)
g.boxes(np.c_[b[:, :2], np.zeros(len(b))], np.c_[b[:, 2:], np.full(len(b), .15)], 1)
AX = [ix * PX for ix in range(-6, 7)]
for ax in AX:
    main = abs(ax) < 1
    for lane in (-1, 1):
        for k in (1, 2):
            y = np.arange(-240, 1500 if main else 900, 9.0)
            g.boxes(np.c_[np.full(len(y), ax + lane * k * 3.4), y, np.full(len(y), .0)], [.14, 3.0, .012], 2)
    y = np.arange(-240, 1500, PY)
    for s in (-.18, .18):
        g.boxes([ax + s, 600, 0], [.12, 1700, .012], 3)
    if main:
        g.boxes([ax + 9.0, 600, 0], [2.9, 1700, .008], 4)
for iy in range(-3, 18):
    yc = iy * PY - WS - STR / 2          # centre line of the cross street south of block iy
    for ax in AX:
        if abs(ax) > 2 * PX and iy > 8:
            continue
        g.boxes([ax, yc, 0], [AVE, STR, .016], 0)
        for s in (-1, 1):
            x = np.arange(ax - AVE / 2 + .6, ax + AVE / 2 - .3, 1.15)
            g.boxes(np.c_[x, np.full(len(x), yc + s * (STR / 2 + 2.0)), np.zeros(len(x))], [.55, 3.2, .02], 2)
            y = np.arange(yc - STR / 2 + .5, yc + STR / 2 - .2, 1.15)
            g.boxes(np.c_[np.full(len(y), ax + s * (AVE / 2 + 2.0)), y, np.zeros(len(y))], [3.2, .55, .02], 2)
            g.boxes([ax + s * 5.2, yc + s * -1 * (STR / 2 + 4.6), 0], [9.6, .45, .02], 2)
place(to_mesh('ground', g, [M[k] for k in ('asphalt', 'pave', 'white', 'yellow', 'buslane')]), 0, 0)

# ------------------------------------------------------------------ traffic
log('traffic, trees, people')
for ax in AX:
    if abs(ax) > 4 * PX:
        continue
    for lane in (-2.5, -1.5, -.5, .5, 1.5, 2.5):
        y = -260 + rng.uniform(0, 20)
        up = lane > 0
        while y < (1700 if abs(ax) < 1 else 1000):
            yc = (y + WS + STR / 2) % PY
            if min(yc, PY - yc) < 11:      # leave crossings clear
                y += 4
                continue
            red = (int((y + WS + STR / 2) // PY) % 5) in (1, 2)
            if lane == 2.5 and rng.random() < .10:
                y += 5
                place(bus, ax + 9, y, 0, 0)
                y += 14
                continue
            L = drive(ax + lane * 3.4 + rng.normal(0, .15), y, 0 if up else math.pi)
            y += L + (rng.uniform(1.6, 3.5) if red else rng.exponential(13) + 5)
for iy in range(-3, 16):
    yc = iy * PY - WS - STR / 2
    way = -math.pi / 2 if iy % 2 else math.pi / 2
    for ix in range(-4, 4):
        a, bnd = X0 + ix * PX + 6, X0 + ix * PX + BX - 6
        for off, gap in ((-STR / 2 + 1.2, 1.0), (STR / 2 - 1.2, 1.0), (0, 14)):
            x = a + rng.uniform(0, 5)
            while x < bnd:
                if gap == 1.0 and rng.random() < .12:
                    x += 6
                    continue
                x += drive(x, yc + off, way) + (rng.uniform(.6, 1.6) if gap == 1.0 else rng.exponential(18) + 5)

trees = [to_mesh(f'tree{i}', geo.tree(rng), [M['bark'], M['leaf']]) for i in range(7)]
folk = [to_mesh(f'person{i}', geo.person(rng), [M['coat'], M['jeans'], M['skin']]) for i in range(14)]
lamp = to_mesh('lamp', geo.lamp_post(), [M['dark'], M['lamp']])
light = to_mesh('signal', geo.signal(), [M['metal'], M['red'], M['greenlight']])
for ax in AX[3:10]:
    for s in (-1, 1):
        kerb = ax + s * (AVE / 2 + 1.0)
        for y in np.arange(-240, 1300 if abs(ax) < 1 else 800, 9.5):
            yc = (y + WS + STR / 2) % PY
            if min(yc, PY - yc) < 12:
                continue
            if rng.random() < .62:
                place(trees[rng.integers(7)], kerb + s * .4, y + rng.normal(0, .6), .15, rng.uniform(0, 6.28), None, rng.uniform(.75, 1.15))
            elif rng.random() < .6:
                place(lamp, kerb - s * .5, y, .15, 0 if s < 0 else math.pi)
for iy in range(-3, 16):
    yc = iy * PY - WS - STR / 2
    for ax in AX[3:10]:
        place(light, ax - AVE / 2 - 1, yc + STR / 2 + 1, .15, 0)
        place(light, ax + AVE / 2 + 1, yc - STR / 2 - 1, .15, math.pi)
    for ix in range(-3, 3):
        for s in (-1, 1):
            for x in np.arange(X0 + ix * PX + 8, X0 + ix * PX + BX - 6, 10):
                if rng.random() < .5:
                    place(trees[rng.integers(7)], x, yc + s * (STR / 2 + .9), .15, rng.uniform(0, 6.28), None, rng.uniform(.6, .95))


def walk(x, y, rot, z=.15):
    place(folk[rng.integers(14)], x, y, z, rot + rng.normal(0, .25))


for ax in AX[4:9]:
    n = 1500 if abs(ax) < 1 else 320
    for _ in range(n):
        s = rng.choice([-1, 1])
        y = -230 + 1000 * rng.random() ** 1.5
        x = ax + s * rng.uniform(AVE / 2 + 1.8, AVE / 2 + WA - .5)
        yc = (y + WS + STR / 2) % PY
        z = 0.02 if min(yc, PY - yc) < STR / 2 else .15
        walk(x, y, rng.choice([0, math.pi]), z)
for iy in range(-3, 9):
    yc = iy * PY - WS - STR / 2
    for ax in AX[4:9]:
        for _ in range(rng.integers(4, 18) if abs(ax) < 1 else 4):
            walk(ax + rng.uniform(-AVE / 2, AVE / 2), yc + rng.choice([-1, 1]) * (STR / 2 + rng.uniform(.8, 3.2)), rng.choice([-1, 1]) * math.pi / 2, .02)
    for _ in range(110):
        walk(rng.uniform(-240, 240), yc + rng.choice([-1, 1]) * (STR / 2 + rng.uniform(1.6, 3.7)), rng.choice([-1, 1]) * math.pi / 2)
log('objects:', len(S.objects))

# ------------------------------------------------------------------ rooftop billboards
bb = geo.Mesh()
bb.quads([[(-6, -.3, 3), (6, -.3, 3), (6, -.3, 9), (-6, -.3, 9)]], 0)
bb.boxes([0, 0, 2.8], [12.4, .5, 6.4], 1, .1, 0, True)
for x in (-5, -1.7, 1.7, 5):
    bb.boxes([[x, .4, 0], [x, 2.6, 0]], [.2, .2, 3.4], 1, .1)
    bb.boxes([x, 1.5, 3], [.15, 2.6, .15], 1, .1)
board = to_mesh('board', bb, [M['board'], M['metal']])
dg = bpy.context.evaluated_depsgraph_get()
for i, (x, y, r, col) in enumerate(((27, 84, -.42, (.02, .16, .20)), (-27, 176, .42, (.42, .05, .03)), (31, 255, -.42, (.03, .07, .28)), (-27, 330, .35, (.10, .10, .10)))):
    hit, loc, *_ = S.ray_cast(dg, (x, y, 400), (0, 0, -1))
    if hit and loc.z < 110:
        place(board, x, y, loc.z, r, col, 1.0, (i % 3 + 1) / 10)

# ------------------------------------------------------------------ sky, sun, camera
W = S.world = bpy.data.worlds.new('sky')
if W.node_tree is None:
    W.use_nodes = True
W.node_tree.nodes.clear()
N = NT(W.node_tree)
d = N.n('ShaderNodeTexCoord').outputs['Generated']
sky = N.n('ShaderNodeTexSky', sky_type='MULTIPLE_SCATTERING', sun_disc=False, sun_elevation=SUN_EL, sun_rotation=SUN_AZ, altitude=100, aerosol_density=1.6)
e = N.xyz(d)
c = N.vm('SCALE', sky.outputs[0], SKY_STRENGTH)
cp = N.n('ShaderNodeCombineXYZ')
zz = N.m('ADD', N.m('MAXIMUM', e[2], 0), .10)
N.put(cp.inputs[0], N.m('DIVIDE', e[0], zz))
N.put(cp.inputs[1], N.m('MULTIPLY', N.m('DIVIDE', e[1], zz), .45))
cl = N.step(N.noise(cp.outputs[0], .75, 8, .6), .47, .74)
haze = haze_colour(N, d)
c = N.mix(N.m('MULTIPLY', cl, .55), c, N.vm('SCALE', haze, .95))
c = N.mix(N.m('EXPONENT', N.m('MULTIPLY', N.m('MAXIMUM', e[2], 0), -9.0)), c, N.vm('SCALE', haze, FOG_LEVEL))
bg = N.n('ShaderNodeBackground')
N.put(bg.inputs[0], c)
N.put(N.n('ShaderNodeOutputWorld').inputs[0], bg.outputs[0])

import mathutils  # noqa: E402
ld = bpy.data.lights.new('sun', 'SUN')
ld.energy, ld.color, ld.angle = SUN_STRENGTH, LOOKS['SUN_COLOUR'][:3], math.radians(.7)
lo = bpy.data.objects.new('sun', ld)
lo.rotation_euler = mathutils.Vector(SUN).to_track_quat('Z', 'Y').to_euler()
COLL.objects.link(lo)

cd = bpy.data.cameras.new('cam')
cd.lens, cd.clip_end = LENS, 30000
co = bpy.data.objects.new('cam', cd)
co.location = CAM
co.rotation_euler = mathutils.Vector(LOOK - CAM).to_track_quat('-Z', 'Y').to_euler()
COLL.objects.link(co)
S.camera = co

# ------------------------------------------------------------------ render
R = S.render
R.engine = 'CYCLES'
C = S.cycles
C.device = 'CPU'
if A.gpu:
    P = bpy.context.preferences.addons['cycles'].preferences
    for t in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            P.compute_device_type = t
            P.refresh_devices()
        except TypeError:
            continue
        if any(v.type == t for v in P.devices):
            for v in P.devices:
                v.use = v.type == t
            C.device = 'GPU'
            log('GPU:', t, [v.name for v in P.devices if v.use])
            break
    else:
        log('no GPU found, using the CPU')
C.samples, C.adaptive_threshold = A.samples, .02
C.use_denoising, C.denoiser = True, 'OPENIMAGEDENOISE'
C.max_bounces, C.diffuse_bounces, C.glossy_bounces, C.transmission_bounces = 5, 3, 3, 2
C.caustics_reflective = C.caustics_refractive = False
C.sample_clamp_indirect = 4
R.resolution_x, R.resolution_y = A.width, A.height
if A.region:
    R.use_border = R.use_crop_to_border = True
    R.border_min_x, R.border_max_x, R.border_min_y, R.border_max_y = A.region
R.image_settings.file_format = 'OPEN_EXR'
R.image_settings.color_depth = '16'
RAW = os.path.splitext(OUT)[0] + '.exr'
R.filepath = RAW
if A.blend:
    bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(A.blend), compress=True)
log('rendering')
bpy.ops.render.render(write_still=True)
log('rendered', RAW)
if not A.no_post:
    import post
    post.finish(RAW, OUT)
    log('saved', OUT)
