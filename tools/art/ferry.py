"""Build the Salt Verge ferry with Blender 5.2 and bake its two game assets.

blender -b --factory-startup -t 6 --python-exit-code 1 -P tools/art/ferry.py
Pass -- --preview to write only a smaller PNG in kibitz-runs/art-preview/.
"""

import base64
import math
import random
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector


ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "assets"
PREVIEW = "--preview" in sys.argv
REVIEW = ROOT / "kibitz-runs/art-preview"
TAU = math.tau
rng = random.Random(1218)
scene = bpy.context.scene
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
proxy = []
swatches = {}


def linear(color):
    return tuple(((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 3294.6 for v in color)


def finish(name, color, metal=.45, rough=.52, worn=False, glow=0):
    mat = bpy.data.materials.new(name)
    rgb = linear(color)
    swatches[mat.name] = (color, glow)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    surf = nodes.get("Principled BSDF")
    surf.inputs["Base Color"].default_value = (*rgb, 1)
    surf.inputs["Metallic"].default_value = metal
    surf.inputs["Roughness"].default_value = rough
    if glow:
        surf.inputs["Emission Color"].default_value = (*rgb, 1)
        surf.inputs["Emission Strength"].default_value = glow
    if worn:
        coords = nodes.new("ShaderNodeNewGeometry")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 7
        noise.inputs["Detail"].default_value = 4
        links.new(coords.outputs["Position"], noise.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = .26
        ramp.color_ramp.elements[0].color = (*linear((77, 68, 57)), 1)
        ramp.color_ramp.elements[1].position = .65
        ramp.color_ramp.elements[1].color = (*rgb, 1)
        ramp.color_ramp.elements.new(.32).color = (*(c * .64 for c in rgb), 1)
        links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        links.new(ramp.outputs["Color"], surf.inputs["Base Color"])
        fine = nodes.new("ShaderNodeTexNoise")
        fine.inputs["Scale"].default_value = 125
        fine.inputs["Detail"].default_value = 2
        links.new(coords.outputs["Position"], fine.inputs["Vector"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .20
        bump.inputs["Distance"].default_value = .004
        links.new(fine.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], surf.inputs["Normal"])
    return mat


cream = finish("Salt-stained ceramic enamel", (193, 185, 153), .38, .55, True)
bone = finish("Oxidized ivory hatch", (218, 202, 163), .35, .52, True)
petrol = finish("Deep petrol paint", (48, 88, 87), .5, .43, True)
oxide = finish("Faded persimmon", (179, 75, 39), .37, .53, True)
frame = finish("Gunmetal", (63, 70, 68), .66, .49)
shadow = finish("Rubber seal", (23, 31, 32), .2, .65)
brass = finish("Weathered brass", (163, 118, 73), .7, .41)
rail = finish("Scuffed rail", (179, 171, 143), .66, .46, True)
def glazed(name, key_color, warm=False):
    mat = finish(name, key_color, .46, .24, False, .22)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    surf = nodes.get("Principled BSDF")
    surf.inputs["Coat Weight"].default_value = .65
    surf.inputs["Coat Roughness"].default_value = .15
    gen = nodes.new("ShaderNodeTexCoord")
    axis = nodes.new("ShaderNodeSeparateXYZ")
    links.new(gen.outputs["Generated"],axis.inputs[0])
    ramp = nodes.new("ShaderNodeValToRGB")
    cr = ramp.color_ramp
    colors = [(22,32,35),(59,87,88),key_color,(39,54,60),(93,130,137)]
    if warm:
        colors = [(37,31,24),(96,66,43),key_color,(50,48,44),(108,128,127)]
    cr.elements[0].color = (*linear(colors[0]),1)
    cr.elements[1].color = (*linear(colors[-1]),1)
    for p,c in zip([.27,.46,.62],colors[1:-1]):
        cr.elements.new(p).color=(*linear(c),1)
    links.new(axis.outputs["Z"],ramp.inputs["Fac"])
    links.new(ramp.outputs["Color"],surf.inputs["Base Color"])
    links.new(ramp.outputs["Color"],surf.inputs["Emission Color"])
    return mat


glass = glazed("Frosted galley glass", (90,155,164))
darkglass = glazed("Unlit cabin glass", (62,110,120))
litglass = glazed("Galley task light through glass", (157,116,78),True)


def signal_window():
    # Hand-drawn strokes interrupt the condensate, revealing the dark glass
    # below. Bake this mask in memory so the game needs no font or texture file.
    w,h = 252,144
    wipe = [0.0]*(w*h)
    glyphs = [
        [[(.24,.08),(.69,.03),(.91,.23),(.86,.78),(.68,.96),(.26,.93),(.10,.69),(.12,.24),(.24,.08)]],
        [[(.12,.04),(.10,.66),(.24,.88),(.46,.95),(.70,.80),(.84,.02)]],
        [[(.03,.10),(.94,.02)],[(.50,.06),(.45,.93)]],
        [[(.90,.14),(.67,.03),(.24,.14),(.12,.36),(.29,.46),(.69,.50),(.85,.67),(.74,.86),(.30,.96),(.10,.84)]],
        [[(.55,.04),(.43,.95)]],
        [[(.10,.08),(.07,.95),(.53,.89),(.82,.67),(.90,.36),(.75,.17),(.49,.03),(.10,.08)]],
        [[(.87,.04),(.15,.12),(.08,.94),(.88,.87)],[(.15,.50),(.70,.46)]],
    ]
    for j,glyph in enumerate(glyphs):
        for stroke in glyph:
            pts = [(22+j*30+22*x+2*(1-y), 93-y*43+j%3) for x,y in stroke]
            for (ax,ay),(bx,by) in zip(pts,pts[1:]):
                dx,dy=bx-ax,by-ay
                for y in range(math.floor(min(ay,by)-4),math.ceil(max(ay,by)+4)):
                    for x in range(math.floor(min(ax,bx)-4),math.ceil(max(ax,bx)+4)):
                        t=max(0,min(1, ((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy)))
                        distance=math.hypot(x-ax-t*dx,y-ay-t*dy)
                        i=y*w+x
                        wipe[i]=max(wipe[i],min(1,max(0,3.1-distance)))
    from mathutils import noise
    pixels = []
    for y in range(h):
        for x in range(w):
            edge=min(x,w-1-x,y*1.3,(h-1-y)*1.3)
            fleck=noise.fractal(Vector((x*.045,y*.042,2.3)),.8,2.1,3)
            veil=.46+.37*math.exp(-edge/14)+.20*fleck+.045*math.sin(x*.72+y*.29+fleck*3)
            frost=max(0,min(1,veil))*(1-.96*wipe[y*w+x])
            pixels.extend((frost,frost,frost,1))
    mask=bpy.data.images.new("Condensation and finger marks",width=w,height=h,alpha=False)
    mask.colorspace_settings.name="Non-Color"
    mask.pixels.foreach_set(pixels)
    mat=glazed("Frosted signal pane",(133,166,170))
    nodes,links=mat.node_tree.nodes,mat.node_tree.links
    surf=nodes.get("Principled BSDF")
    ice=nodes.new("ShaderNodeTexImage")
    ice.image=mask
    coords=nodes.new("ShaderNodeCombineXYZ")
    axis=next(node for node in nodes if node.bl_idname=="ShaderNodeSeparateXYZ")
    links.new(axis.outputs["X"],coords.inputs["X"])
    links.new(axis.outputs["Z"],coords.inputs["Y"])
    links.new(coords.outputs[0],ice.inputs["Vector"])
    color=nodes.new("ShaderNodeMixRGB")
    links.new(ice.outputs["Color"],color.inputs[0])
    links.new(surf.inputs["Base Color"].links[0].from_socket,color.inputs[1])
    color.inputs[2].default_value=(*linear((185,201,196)),1)
    links.new(color.outputs[0],surf.inputs["Base Color"])
    links.new(color.outputs[0],surf.inputs["Emission Color"])
    links.new(ice.outputs["Color"],surf.inputs["Roughness"])
    return mat


frosted = signal_window()
lamp = finish("Amber suit lamps", (255, 186, 70), .12, .22, False, 7)
whitehot = finish("Lamp filaments", (255, 231, 165), .05, .18, False, 10)
LAMP_X = (-2.16, -1.09, .46)


def surface(obj, mat, detail, bevel, keep):
    obj.name = detail
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Machined edges", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = "ANGLE"
        mod.harden_normals = True
        normal = obj.modifiers.new("Panel normals", "WEIGHTED_NORMAL")
        normal.keep_sharp = True
    if keep:
        proxy.append(obj)
    return obj


def mesh(name, vertices, polygons, mat, bevel=0, keep=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], polygons)
    data.update()
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(data)
    bm.free()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return surface(obj, mat, name, bevel, keep)


def box(name, center, dims, mat, bevel=.016, keep=False, rot=None):
    x, y, z = (v / 2 for v in dims)
    verts = [(a, b, c) for a in (-x, x) for b in (-y, y) for c in (-z, z)]
    obj = mesh(name, verts, [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1),
                          (2, 3, 7, 6), (1, 5, 7, 3), (0, 2, 6, 4)], mat, bevel, keep)
    obj.location = center
    if rot:
        obj.rotation_euler = rot
    return obj


def beam(name, a, b, w, h, mat, keep=False):
    delta = Vector(b) - Vector(a)
    obj = box(name, (Vector(a) + Vector(b)) / 2, (w, h, delta.length), mat, min(w, h) * .15, keep)
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    return obj


def cylinder(name, a, b, r, mat, sides=16, keep=False, bevel=.008):
    delta = Vector(b) - Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=delta.length,
                                       location=(Vector(a) + Vector(b)) / 2)
    obj = bpy.context.object
    obj.rotation_euler = delta.to_track_quat("Z", "Y").to_euler()
    return surface(obj, mat, name, bevel, keep)


def fuselage(name, sections, mat, bevel, keep):
    # x, half-beam, floor and ceiling for a clipped-corner pressure shell.
    verts = []
    for x, w, lo, hi in sections:
        cut = min(.16, (hi-lo)*.20, w*.22)
        verts.extend((x,y,z) for y,z in [(-w+cut,lo),(-w,lo+cut),(-w,hi-cut),(-w+cut,hi),
                                        (w-cut,hi),(w,hi-cut),(w,lo+cut),(w-cut,lo)])
    faces = [tuple(range(8)), tuple(range(len(verts)-8,len(verts)))]
    for n in range(len(sections)-1):
        for j in range(8):
            k = (j+1) % 8
            faces.append((n*8+j,n*8+k,n*8+k+8,n*8+j+8))
    return mesh(name, verts, faces, mat, bevel, keep)


def collar(name, x, z, y, ro, ri, deep, mat, sides=20, keep=False):
    verts = [(x+r*math.cos(i*TAU/sides), yp, z+r*math.sin(i*TAU/sides))
             for yp,r in [(y,ro),(y-deep,ro),(y-deep,ri),(y,ri)] for i in range(sides)]
    faces = []
    for row in range(4):
        for i in range(sides):
            j = (i+1)%sides
            faces.append((row*sides+i,row*sides+j,((row+1)%4)*sides+j,((row+1)%4)*sides+i))
    return mesh(name, verts, faces, mat, .012, keep)


# Passenger cabin sits just above an underslung power deck. The raised forward
# wheelhouse and aft machinery leave two clear gaps in the ship's silhouette.
fuselage("Pressure keel", [(-3.40,.54,-.48,.04),(-2.91,.88,-.64,.17),(1.97,.94,-.63,.17),
                          (2.82,.79,-.42,.20),(3.55,.50,-.06,.25)], frame,.05, True)
fuselage("Lower hull", [(-3.08,.75,-.29,.25),(-2.77,.94,-.35,.36),(1.85,.97,-.32,.37),
                        (2.65,.85,-.13,.33),(3.57,.48,.12,.28)], petrol,.04, True)
fuselage("Main cabin", [(-2.91,.68,.22,.69),(-2.55,.85,.20,.91),(.86,.86,.20,.91),
                        (1.23,.77,.17,.80),(2.76,.69,.17,.68),(3.54,.41,.20,.42)], cream,.045, True)
fuselage("Bridge brow", [(1.14,.70,.58,.77),(1.43,.76,.58,1.03),(2.46,.61,.53,.94),
                         (3.33,.40,.36,.59)], bone,.04, True)
fuselage("Machinery blister", [(-3.49,.53,-.08,.35),(-3.14,.66,-.22,.52),(-2.62,.69,-.20,.53)],
         oxide,.034, True)

for side in [-1,1]:
    y = side*.899
    for j in range(8):
        x = -2.35 + .426*j
        box("Galley gasket",(x,y*.949,.67),(.34,.059,.283),shadow,.043,keep=False)
        glazing = [darkglass,glass,litglass,darkglass,glass,glass,litglass,darkglass][j]
        if j == 4 and side < 0:
            glazing = frosted
        box("Laminated galley pane",(x,y*.986,.675),(.275,.034,.209),glazing,.030,keep=side<0)
        if glazing != frosted:
            box("Galley mullion",(x+.045,side*.905,.671),(.012,.014,.184),frame,.003)
            box("Galley transom",(x,side*.906,.723),(.252,.018,.012),brass,.003)
        box("Recess upper lip",(x,y*.982,.812),(.322,.089,.024),cream,.006)
        box("Galley drip sill",(x,y*.982,.515),(.365,.070,.03),rail,.006)
    for j in range(8):
        x=-2.45+j*.58
        box("Belly armor",(x,side*.962,-.14),(.552,.06,.245),petrol if j%3 else frame,.013)
        box("Panel step",(x,side*.96,.235),(.552,.10,.072),bone if j not in (0,5) else oxide,.011)
        for t in [-1,1]:
            box("Lid fastener",(x+t*.228,side*.999,-.108),(.028,.024,.031),rail,.005)
    for j in range(4):
        x = 1.49+j*.40
        ywin = .749 - .154*j/3
        obj=box("Wheelhouse proxy glass",(x,side*ywin,.785-.035*j),(.309,.046,.15),glass,.018,keep=side<0)
        obj.rotation_euler.z=-side*.14
        obj.hide_render=True
    spans = [(1.39,.757,.711,.907),(1.75,.715,.699,.897),(2.12,.660,.677,.862),
             (2.46,.611,.653,.836),(2.76,.545,.582,.747),(3.02,.476,.503,.645)]
    for a,b in zip(spans,spans[1:]):
        pane = []
        for x,w,lo,hi in [a,b]:
            pane.extend([(x,side*(w+.012),lo),(x,side*(w+.012),hi)])
        mesh("Inset forward screen",pane,[(0,2,3,1)],darkglass)
        for n in [0,1]:
            beam("Bridge glazing seal",pane[n],pane[n+2],.034,.032,shadow)
        beam("Bridge pillar",pane[0],pane[1],.045,.054,frame)
        beam("Bridge brow",(a[0],side*(a[1]+.008),a[3]+.041),
             (b[0],side*(b[1]+.008),b[3]+.041),.082,.065,cream)
    # Aft radiator with visible gaps, service piping and heat-sink fins.
    for j in range(7):
        x=-3.46+.127*j
        box("Aft cooling fin",(x, side*.65,.12),(.054,.22,.60),frame,.012,keep=j in (0,3,6))
    cylinder("Aft coolant return",(-3.53,side*.72,-.20),(-2.60,side*.72,-.20),.045,brass,12)
    for j in range(3):
        box("Segmented stern fender",(-3.41,side*.6,-.19+j*.19),(.14,.13,.085),shadow,.025)
    for x in [-2.45, .00, 2.12]:
        box("Rail attachment",(x,side*.95,-.29),(.19,.13,.12),oxide,.012)
        beam("Belly sling",(x-.08,side*.87,-.47),(x+.03,side*.59,-.69),.065,.07,frame)

# Broad boarding gallery stands off the port flank. All three amber lamps are
# on this rail and share one electrical trunk. White windows stay visibly cool.
box("Boarding deck",(-.22,-1.02,-.095),(5.43,.54,.10),frame,.018,True)
for x in [-2.95,-1.91,-.88,.17,1.21,2.5]:
    beam("Gallery knee",(x,-.91,-.34),(x,-1.28,-.09),.066,.072,brass)
    beam("Gallery stanchion",(x,-1.285,-.055),(x,-1.285,.39),.042,.045,rail,True)
beam("Boarding handrail",(-2.98,-1.285,.39),(2.56,-1.285,.39),.057,.062,rail,True)
beam("Boarding midrail",(-2.98,-1.285,.165),(2.56,-1.285,.165),.030,.025,brass,True)
for x in LAMP_X:
    box("Lamp clip",(x,-1.302,.382),(.195,.12,.085),shadow,.015)
    box("Suit lamp shroud",(x,-1.348,.482),(.25,.205,.22),oxide,.027,True)
    box("Amber optic",(x,-1.458,.5),(.158,.045,.132),lamp,.024,True)
    box("Lamp filament",(x,-1.482,.503),(.111,.01,.052),whitehot,.009)
    box("Rain hood",(x,-1.37,.61),(.286,.26,.047),frame,.013)

collar("Outer pressure collar",1.74,.18,-.92,.505,.395,.22,oxide,20,True)
collar("Seal ring",1.74,.18,-1.12,.411,.32,.06,rail,20,True)
cylinder("Inner hatch",(1.74,-.90,.18),(1.74,-1.098,.18),.37,petrol,24,True)
collar("Black collar joint",1.74,.18,-1.101,.377,.328,.035,shadow)
for i in range(8):
    a=i*TAU/8
    obj=box("Radial dog",(1.74+.451*math.cos(a),-1.155,.18+.451*math.sin(a)),
            (.12,.074,.061),brass if i%2 else bone,.009)
    obj.rotation_euler.y=-a
for j in range(3):
    box("Hatch grip",(1.74,-1.123,.12+j*.075),(.29,.052,.027),frame,.007)

# Colored plate changes, repeated gasket spacing and human-scale service
# fittings give the cabin scale even when most of the roof is cropped away.
for side in (-1,1):
    for x in (-2.55,-1.75,-.91,-.07,.76):
        box("Cabin expansion seam",(x,side*.858,.545),(.017,.014,.405),frame,.003)
        box("Clipped panel cap",(x,side*.858,.812),(.039,.022,.054),rail,.004)
    box("Galley header",(-.82,side*.850,.83),(3.60,.10,.041),bone,.011)
    for i in range(14):
        x = -2.69+.368*i
        if x>1.55:
            continue
        box("Weld backing strip",(x,side*.969,-.22),(.013,.026,.18),frame,.003)
        box("Weld accent",(x+.016,side*.971,-.22),(.009,.026,.18),rail,.003)
    for x in (-2.58,-.04,.56):
        box("Deck service hatch",(x,side*.875,.375),(.39,.046,.17),frame,.012)
        box("Deck hatch face",(x,side*.907,.375),(.332,.027,.129),petrol,.008)
        box("Recessed latch",(x+.077,side*.924,.375),(.071,.017,.022),rail,.004)
    for x in (-1.85,-.32):
        for j in range(6):
            box("Air outlet",(x+j*.040,side*.884,.345),(.021,.022,.094),shadow,.004)
for x in (-2.65,-1.68,-.72,.27,1.13):
    for j in range(3):
        box("Grab tread",(x,-1.21+j*.075,-.033),(.38,.022,.018),rail,.003)
for j in range(5):
    x=2.06+j*.219
    z=.938-j*.035
    box("Bridge roof rib",(x,.0,z),(.022,.78,.045),frame,.005,rot=(0,.07,0))
for j in range(3):
    beam("Aft umbilical",(-3.04+j*.12,-.71,.39),(-2.90+j*.12,-.78,.12),.033,.026,brass)
for j in range(4):
    x = -1.83 + j*.66
    box("Galley header alternate", (x,-.884,.448),(.46,.024,.025),oxide,.003)

# Roof subassemblies. Deliberate gaps between roof plates, cowl vents and tank
# straps cast real shadows in the still. Only silhouette parts enter the proxy.
for x,w in [(-1.93,1.05),(-.76,.97),(.29,.86)]:
    box("Roof service bay",(x,0,.907),(w,1.16,.095),cream,.025)
    box("Galley roof blister",(x,.02,.986),(w*.76,.77,.12),petrol,.032)
    for j in range(6):
        box("Louvers",(x-w*.28+j*w*.11,.03,1.053),(.042,.50,.024),frame,.005)
for x in [-2.96,-2.77]:
    cylinder("Aft evaporator",(x,-.34,.68),(x,.43,.68),.19,frame,12,True)
for j in range(5):
    x=-2.98+j*.115
    box("Protected cable elbow",(x,.51,.64),(.057,.082,.18),brass,.012)
beam("Mast boom",(-2.10,.32,1.0),(-2.24,.32,1.50),.046,.045,rail,True)
beam("Radio yard",(-2.49,.32,1.46),(-1.99,.32,1.53),.034,.032,rail,True)
beam("Forward weather wand",(2.39,.34,.90),(2.70,.34,1.23),.030,.029,brass)
for x in [-1.85,.22]:
    cylinder("Keel reservoir",(x-.56,.18,-.53),(x+.56,.18,-.53),.25,brass,12,True)
    for d in [-.40,.40]:
        cylinder("Tank band",(x+d-.034,.18,-.53),(x+d+.034,.18,-.53),.263,frame,12)

# Bake only the clear, silhouette-scale shapes for the headset. Polygon colors
# have key/fill shading baked in. VR never loads Blender or a material graph.
def encode_proxy():
    bpy.context.view_layer.update()
    points, indices, triangle_bytes = [], {}, bytearray()
    key = Vector((-.6,-.65,1)).normalized()
    for obj in proxy:
        data = obj.data
        data.calc_loop_triangles()
        color, glow = swatches[obj.data.materials[0].name]
        transform = obj.matrix_world
        for tri in data.loop_triangles:
            normal = (transform.to_3x3() @ tri.normal).normalized()
            shade = 1 if glow else .56 + .48 * max(0, normal.dot(key)) + .06 * max(0,normal.z)
            rgb = tuple(min(255, round(c*shade)) for c in color)
            corners = []
            for i in tri.vertices:
                x,y,z = transform @ data.vertices[i].co
                # Game axes are +X bow, +Y up, +Z toward the boarding gallery.
                v = tuple(round(value*.44*4096) for value in (x,z-.24,-y))
                if v not in indices:
                    indices[v] = len(points)
                    points.append(v)
                corners.append(indices[v])
            triangle_bytes.extend(struct.pack("<HHHBBB", *corners, *rgb))
    def encode(buffer):
        return base64.b64encode(buffer).decode("ascii")
    xyz = encode(b"".join(struct.pack("<hhh",*p) for p in points))
    triangles = encode(triangle_bytes)
    js = ("// Generated by tools/art/ferry.py. XYZ int16 / 4096; triangles: 3 uint16 indices + RGB8.\n"
          + f'window.FerryMesh = Object.freeze({{vertices:"{xyz}",triangles:"{triangles}"}});\n')
    print(f"Ferry proxy: {len(points)} vertices, {len(triangle_bytes)//9} triangles")
    return js


proxy_source = None if PREVIEW else encode_proxy()

# Orthographic lens keeps the boarding gallery on one legible horizontal band.
bpy.ops.object.camera_add(location=(7.3, -15.8, 4.5))
cam = bpy.context.object
look = Vector((-.24, -.12, .19))
far = (look - cam.location).normalized()
cam.rotation_euler = far.to_track_quat("-Z", "Y").to_euler()
basis = cam.rotation_euler.to_matrix()
right, up = basis @ Vector((1,0,0)), basis @ Vector((0,1,0))
cam.data.type = "ORTHO"
cam.data.ortho_scale = 9.25
scene.camera = cam


def screenpoint(x, y, d):
    return look + x*right + y*up + d*far


def lamp_object(name, location, tint, power, size, target=None):
    data = bpy.data.lights.new(name, "AREA" if target is not None else "POINT")
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    data.energy = power
    data.color = tint
    if target is None:
        data.shadow_soft_size = size
    else:
        data.shape = "DISK"
        data.size = size
        obj.rotation_euler = (Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()


lamp_object("Low warm sun", (-6.4,-1.8,5.9), (1,.78,.54), 1350, 1.9, (0,0,0))
lamp_object("Blue reflected sky", (4,-6,2.5), (.46,.69,1), 330, 4, (0,0,0))
lamp_object("Salt horizon rim", (2.5,4.3,5.6), (1,.63,.33), 1950, 2.1, (0,0,.4))
for x in LAMP_X:
    lamp_object("Rail practical", (x,-1.51,.53), (1,.47,.15), 3, .06)
scene.world.use_nodes = True
world_sky = scene.world.node_tree.nodes.get("Background")
world_sky.inputs["Color"].default_value = (.15,.20,.25,1)
world_sky.inputs["Strength"].default_value = .23

# A broad luminous dust bank cuts diagonally across the sky. Spatial noise and
# narrow color stops break the bank into warm islands between the star fields.
sky = mesh("Salt orbit dust", [screenpoint(-7,-3,15),screenpoint(7,-3,15),
                               screenpoint(7,3,15),screenpoint(-7,3,15)],
           [(0,1,2,3)],shadow)
space = bpy.data.materials.new("Distant sunlit salt")
sky.data.materials.clear()
sky.data.materials.append(space)
space.use_nodes = True
nodes, links = space.node_tree.nodes, space.node_tree.links
nodes.clear()
tex = nodes.new("ShaderNodeTexNoise")
tex.inputs["Scale"].default_value = .33
tex.inputs["Detail"].default_value = 7
tex.inputs["Roughness"].default_value = .68
tex.inputs["Distortion"].default_value = .58
coords = nodes.new("ShaderNodeNewGeometry")
links.new(coords.outputs["Position"], tex.inputs["Vector"])
ramp = nodes.new("ShaderNodeValToRGB")
cr = ramp.color_ramp
cr.elements[0].position = .19
cr.elements[0].color = (.0015,.005,.009,1)
cr.elements[1].position = .79
cr.elements[1].color = (.47,.255,.084,1)
for pos,color in [(.36,(.005,.010,.014)),(.45,(.022,.021,.019)),
                  (.51,(.055,.038,.022)),(.58,(.11,.068,.031)),(.66,(.24,.14,.056))]:
    cr.elements.new(pos).color = (*color,1)
links.new(tex.outputs["Fac"],ramp.inputs["Fac"])
em = nodes.new("ShaderNodeEmission")
distance = nodes.new("ShaderNodeVectorMath")
distance.operation = "DISTANCE"
links.new(coords.outputs["Position"],distance.inputs[0])
distance.inputs[1].default_value=screenpoint(-5.45,2,15)
scale = nodes.new("ShaderNodeMath")
scale.operation = "MULTIPLY"
scale.inputs[1].default_value=.135
links.new(distance.outputs["Value"],scale.inputs[0])
sky_gradient = nodes.new("ShaderNodeValToRGB")
sky_gradient.color_ramp.elements[0].color=(.39,.21,.084,1)
sky_gradient.color_ramp.elements[1].color=(0,.001,.003,1)
sky_gradient.color_ramp.elements.new(.38).color=(.107,.054,.021,1)
sky_gradient.color_ramp.elements.new(.72).color=(.008,.006,.004,1)
links.new(scale.outputs[0],sky_gradient.inputs["Fac"])
glowmix = nodes.new("ShaderNodeMixRGB")
glowmix.blend_type = "ADD"
glowmix.inputs[0].default_value=1
links.new(ramp.outputs["Color"],glowmix.inputs[1])
links.new(sky_gradient.outputs["Color"],glowmix.inputs[2])
links.new(glowmix.outputs[0], em.inputs["Color"])
links.new(em.outputs[0],nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])

star = finish("Distant pin stars",(198,215,221),0,1,False,2.8)
verts, faces = [], []
for j in range(290):
    p=screenpoint(rng.uniform(-5.1,5.1),rng.uniform(-2.2,2.2),14)
    r = rng.uniform(.0018,.0068) if j>10 else .010
    verts.extend([p+right*r,p+up*r,p-right*r,p-up*r])
    faces.append(tuple(range(len(verts)-4,len(verts))))
mesh("Pin stars",verts,faces,star)

# The foreground salt has fractured facets, not smooth pebble silhouettes.
# Size, color and contrast recede towards the ferry's working orbit.
from mathutils import noise

stone = finish("Carbon and salt matrix",(92,80,65),.21,.84,True)
salt = finish("Exposed salt strata",(158,134,97),.18,.76,True)


def rock(j, x, y, size, depth, scale):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5 if size>.23 else 2, radius=1)
    obj=bpy.context.object
    obj.name="Salt clast"
    obj.location=screenpoint(x,y,depth)
    obj.scale=tuple(size*s for s in scale)
    obj.rotation_euler=tuple(rng.uniform(0,TAU) for _ in range(3))
    obj.data.materials.append(stone)
    obj.data.materials.append(salt)
    seed=Vector((2.7*j,.3*j,5))
    for v in obj.data.vertices:
        q=v.co.copy()
        v.co *= 1+.36*noise.fractal(q*1.8+seed,.8,2.1,5)+.08*noise.noise(q*7+seed)
    obj.data.update()
    for poly in obj.data.polygons:
        poly.use_smooth=True
        poly.material_index = int(poly.center.z+.32*poly.center.x>.39 and noise.noise(poly.center*4+seed)>-.15)


rock(0,-4.65,-1.97,.96,1.8,(1.43,.76,.87))
rock(1,4.80,2.01,.59,5.5,(1.38,.79,.83))
for j in range(2,44):
    x=rng.uniform(-5.4,5.2)
    y=.34*x+.93+rng.uniform(-.68,.64)
    rock(j,x,y,rng.uniform(.017,.10),rng.uniform(4,8),(.82,1.41,.73))

scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "OPTIX"
    prefs.refresh_devices()
    gpu = [dev for dev in prefs.devices if dev.type == "OPTIX"]
    if gpu:
        for dev in prefs.devices:
            dev.use = dev.type == "OPTIX"
        scene.cycles.device = "GPU"
        print("Rendering on",gpu[0].name)
except (TypeError,RuntimeError):
    pass
scene.cycles.samples = 12 if PREVIEW else 64
scene.cycles.max_bounces = 5
scene.cycles.use_denoising = True
scene.render.resolution_x, scene.render.resolution_y = (900,375) if PREVIEW else (1440,600)
scene.render.resolution_percentage = 100
scene.render.image_settings.color_mode = "RGB"
scene.render.image_settings.file_format = "PNG" if PREVIEW else "WEBP"
scene.render.image_settings.quality = 88
scene.view_settings.view_transform = "AgX"
composite = bpy.data.node_groups.new("Ferry lens", "CompositorNodeTree")
scene.compositing_node_group = composite
composite.interface.new_socket(name="Image",in_out="OUTPUT",socket_type="NodeSocketColor")
layers = composite.nodes.new("CompositorNodeRLayers")
bloom = composite.nodes.new("CompositorNodeGlare")
bloom.inputs["Type"].default_value="Fog Glow"
bloom.inputs["Threshold"].default_value=2.1
bloom.inputs["Strength"].default_value=.28
bloom.inputs["Size"].default_value=.17
composite.links.new(layers.outputs["Image"],bloom.inputs["Image"])
composite.links.new(bloom.outputs["Image"],composite.nodes.new("NodeGroupOutput").inputs["Image"])
if PREVIEW:
    REVIEW.mkdir(parents=True, exist_ok=True)
    scene.render.filepath = str(REVIEW/"board-ferry-preview.png")
    bpy.ops.render.render(write_still=True)
else:
    # Complete both builds on the destination volume before publishing either.
    # Restore the previous mesh if the final still cannot be installed.
    with tempfile.TemporaryDirectory(prefix=".ferry-build-", dir=ASSETS) as work:
        stage = Path(work)
        mesh_target = ASSETS/"ferry-mesh.js"
        prior = stage/"previous.js"
        if mesh_target.exists():
            shutil.copyfile(mesh_target, prior)
        mesh_stage = stage/"ferry-mesh.js"
        mesh_stage.write_text(proxy_source,encoding="ascii",newline="\n")
        art_stage = stage/"ferry-rail.webp"
        scene.render.filepath = str(art_stage)
        result = bpy.ops.render.render(write_still=True)
        if "FINISHED" not in result or not art_stage.is_file() or not art_stage.stat().st_size:
            raise RuntimeError("Ferry render did not produce an image")
        mesh_stage.replace(mesh_target)
        try:
            art_stage.replace(ASSETS/"ferry-rail.webp")
        except OSError:
            if prior.exists():
                prior.replace(mesh_target)
            else:
                mesh_target.unlink()
            raise
