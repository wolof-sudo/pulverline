# Gemeinsame Helfer für die Blender-Skripte (Low-Poly-Modelle für Pulverline).
import bpy, bmesh, math
from mathutils import Vector, Matrix

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)

_mats = {}
def mat(name, rgb=(0.8, 0.8, 0.8)):
    """Material nach Name; im Spiel werden Farben über den Namen ersetzt."""
    if name in _mats: return _mats[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*rgb, 1)
        bsdf.inputs['Roughness'].default_value = 0.8
    m.diffuse_color = (*rgb, 1)
    _mats[name] = m
    return m

def new_obj(name, bm, material=None, smooth=True, parent=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    if material is not None: me.materials.append(material)
    for p in me.polygons: p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent: ob.parent = parent
    return ob

def loft(rings, seg=10, cap_top=True, cap_bottom=True, rot=0.0):
    """rings: Liste (z, rx, ry[, dx, dy]) entlang Z. Gibt bmesh zurück."""
    bm = bmesh.new()
    loops = []
    for r in rings:
        z, rx, ry = r[0], r[1], r[2]
        dx = r[3] if len(r) > 3 else 0.0
        dy = r[4] if len(r) > 4 else 0.0
        vs = []
        for i in range(seg):
            a = rot + 2 * math.pi * i / seg
            vs.append(bm.verts.new((dx + math.cos(a) * rx, dy + math.sin(a) * ry, z)))
        loops.append(vs)
    for a, b in zip(loops, loops[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((a[i], a[j], b[j], b[i]))
    if cap_bottom: bm.faces.new(list(reversed(loops[0])))
    if cap_top: bm.faces.new(loops[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm

def box(sx, sy, sz, at=(0, 0, 0), bevel=0.0):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts)
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=list(bm.edges), offset=bevel, segments=1, affect='EDGES')
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return bm

def sphere(r, at=(0, 0, 0), scale=(1, 1, 1), sub=1):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=scale, verts=bm.verts)
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return bm

def cyl(r1, r2, h, seg=8, at=(0, 0, 0), axis='Z'):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
    if axis == 'X': bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
    if axis == 'Y': bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(math.pi / 2, 3, 'X'))
    bmesh.ops.translate(bm, vec=at, verts=bm.verts)
    return bm

def join(name, parts, parent=None, smooth=True):
    """parts: Liste (bmesh, material). Ein Objekt mit mehreren Materialien."""
    me = bpy.data.meshes.new(name)
    out = bmesh.new()
    mats = []
    for bm, m in parts:
        if m not in mats: mats.append(m)
        idx = mats.index(m)
        tmp = bpy.data.meshes.new('tmp'); bm.to_mesh(tmp); bm.free()
        for p in tmp.polygons: p.material_index = idx
        out.from_mesh(tmp)
        bpy.data.meshes.remove(tmp)
    out.to_mesh(me); out.free()
    for m in mats: me.materials.append(m)
    for p in me.polygons: p.use_smooth = smooth
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if parent: ob.parent = parent
    return ob

def export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True,
                              export_materials='EXPORT', export_normals=True, export_texcoords=False)
