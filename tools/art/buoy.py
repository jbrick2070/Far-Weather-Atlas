"""Bake the Silent Buoy's two plates and seated VR mesh.

blender -b --factory-startup -t 6 --python-exit-code 1 -P tools/art/buoy.py
Add -- --preview to render only into kibitz-runs/art-preview.
Add -- --mesh-only to update just the offline headset mesh without rendering.
"""

import base64
import math
import random
import shutil
import struct
import sys
import tempfile
from pathlib import Path

import bpy
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "assets"
PREVIEW = "--preview" in sys.argv
MESH_ONLY = "--mesh-only" in sys.argv
if PREVIEW and MESH_ONLY:
    raise ValueError("Choose one of --preview or --mesh-only.")
rng = random.Random(6081)
TAU = math.tau
bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
parts = []
palette = {}


def linear(color):
    return tuple(((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 3294.6 for v in color)


def material(name, color, metal=.35, rough=.55, salt=False, emission=0):
    mat = bpy.data.materials.new(name)
    palette[name] = (color, emission)
    mat.diffuse_color = (*linear(color), 1)
    mat.use_nodes = True
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    surf = nodes.get("Principled BSDF")
    surf.inputs["Base Color"].default_value = mat.diffuse_color
    surf.inputs["Metallic"].default_value = metal
    surf.inputs["Roughness"].default_value = rough
    if emission:
        surf.inputs["Emission Color"].default_value = mat.diffuse_color
        surf.inputs["Emission Strength"].default_value = emission
        surf.inputs["Coat Weight"].default_value = .45
    if salt:
        coord = nodes.new("ShaderNodeNewGeometry")
        grains = nodes.new("ShaderNodeTexNoise")
        grains.inputs["Scale"].default_value = 9
        grains.inputs["Detail"].default_value = 5
        links.new(coord.outputs["Position"], grains.inputs["Vector"])
        ramp = nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = .27
        ramp.color_ramp.elements[0].color = (*linear((72,60,40)), 1)
        ramp.color_ramp.elements[1].position = .76
        ramp.color_ramp.elements[1].color = (*linear(tuple(round(.72*v+63) for v in color)), 1)
        ramp.color_ramp.elements.new(.32).color = (*linear((128,110,77)), 1)
        ramp.color_ramp.elements.new(.37).color = mat.diffuse_color
        links.new(grains.outputs["Fac"], ramp.inputs[0])
        links.new(ramp.outputs[0], surf.inputs["Base Color"])
        grit = nodes.new("ShaderNodeTexNoise")
        grit.inputs["Scale"].default_value = 160
        links.new(coord.outputs["Position"], grit.inputs["Vector"])
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Strength"].default_value = .20
        bump.inputs["Distance"].default_value = .003
        links.new(grit.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], surf.inputs["Normal"])
    return mat


ceramic = material("Weathered salt enamel", (187,186,148), salt=True)
shell = material("Faded marine lacquer", (94,135,123), salt=True)
blue = material("Oxidized fitting", (60,106,100), .54, .5, True)
steel = material("Pitted steel", (75,83,79), .73, .42, True)
rubber = material("Compressed rubber", (36,44,42), .05, .8)
brass = material("Tarnished joinery", (168,132,80), .65, .4, True)
lightmetal = material("Machined corners", (214,201,169), .69, .38, True)
glass = material("Lamp perimeter", (36,255,147), .19, .2, emission=1.45)
lensline = material("Concentric molded glass", (157,255,184), .12, .19, emission=1.13)
red = material("Scarlet filter glass", (204,20,25), .18, .26, emission=.22)
rededge = material("Clipped filter edge", (249,69,52), .20, .28, emission=.27)
tape = material("Gummed cloth tape", (243,214,158), .04, .76)
pouch = material("Rubberized mustard canvas", (170,111,47), .04, .89)
flap = material("Waxed ochre flap", (212,152,71), .04, .74)
web = material("Dark ocean webbing", (55,62,48), .04, .87)
stitch = material("Waxed twine", (225,203,145), .04, .8)
yellow = material("Old warning paint", (214,155,63), .20, .55, True)

for cloth in (pouch,flap):
    nodes,links=cloth.node_tree.nodes,cloth.node_tree.links
    surf=nodes.get("Principled BSDF")
    grain=nodes.new("ShaderNodeTexNoise")
    grain.inputs["Scale"].default_value=96
    grain.inputs["Detail"].default_value=2.7
    bump=nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value=.31
    bump.inputs["Distance"].default_value=.009
    links.new(grain.outputs["Fac"],bump.inputs["Height"])
    links.new(bump.outputs["Normal"],surf.inputs["Normal"])
    surf.inputs["Sheen Weight"].default_value=.22

# A creased filter picks up a stripe of the survey light. Tint the reflection
# and emission together to preserve the saturated red when viewed at 52px.
nodes,links=red.node_tree.nodes,red.node_tree.links
surf=nodes.get("Principled BSDF")
coord=nodes.new("ShaderNodeTexCoord")
direction=nodes.new("ShaderNodeVectorMath")
direction.operation="DOT_PRODUCT"
direction.inputs[1].default_value=(.40,0,.80)
links.new(coord.outputs["Generated"],direction.inputs[0])
stripe=nodes.new("ShaderNodeValToRGB")
stripe.color_ramp.elements[0].color=(*linear((148,13,20)),1)
stripe.color_ramp.elements[1].color=(*linear((207,24,20)),1)
for at, rgb in ((.40,(174,18,21)),(.44,(229,39,35)),(.50,(186,21,25)),(.87,(210,33,26))):
    stripe.color_ramp.elements.new(at).color=(*linear(rgb),1)
links.new(direction.outputs["Value"],stripe.inputs[0])
# The optic's molded rings remain visible through the dyed gel. Project the
# radius in object-space XZ so the darker red arcs line up with the green glass.
axis=nodes.new("ShaderNodeSeparateXYZ")
links.new(coord.outputs["Object"],axis.inputs[0])
plane=nodes.new("ShaderNodeCombineXYZ")
links.new(axis.outputs["X"],plane.inputs["X"])
links.new(axis.outputs["Z"],plane.inputs["Z"])
radius=nodes.new("ShaderNodeVectorMath")
radius.operation="LENGTH"
links.new(plane.outputs[0],radius.inputs[0])
frequency=nodes.new("ShaderNodeMath")
frequency.operation="MULTIPLY_ADD"
frequency.inputs[1].default_value=9.40
frequency.inputs[2].default_value=-.57
links.new(radius.outputs["Value"],frequency.inputs[0])
repeat=nodes.new("ShaderNodeMath")
repeat.operation="FRACT"
links.new(frequency.outputs[0],repeat.inputs[0])
ridge=nodes.new("ShaderNodeValToRGB")
ridge.color_ramp.elements[0].color=(.58,.48,.42,1)
ridge.color_ramp.elements[1].color=(.56,.48,.42,1)
for at,val in ((.11,.95),(.25,.35),(.37,.54),(.85,.57)):
    ridge.color_ramp.elements.new(at).color=(val,val,val,1)
links.new(repeat.outputs[0],ridge.inputs[0])
through=nodes.new("ShaderNodeMixRGB")
through.blend_type="MULTIPLY"
through.inputs[0].default_value=.79
links.new(stripe.outputs[0],through.inputs[1])
links.new(ridge.outputs[0],through.inputs[2])
links.new(through.outputs[0],surf.inputs["Base Color"])
links.new(through.outputs[0],surf.inputs["Emission Color"])


def finish(obj, name, mat, lod=True, bevel=0):
    obj.name = name
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new("Worn corners", "BEVEL")
        mod.width, mod.segments = bevel, 3
        mod.harden_normals = True
        obj.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    parts.append((obj, lod))
    return obj


def box(name, center, size, mat, lod=True, bevel=.015, rotation=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    for vertex in obj.data.vertices:
        vertex.co = Vector(tuple(vertex.co[i]*size[i] for i in range(3)))
    if rotation:
        obj.rotation_euler = rotation
    return finish(obj, name, mat, lod, bevel)


def rod(name, a, b, radius, mat, lod=True, facets=10):
    a, b = Vector(a), Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=facets, radius=radius, depth=(b-a).length, location=(a+b)/2)
    obj = bpy.context.object
    obj.rotation_euler = (b-a).to_track_quat("Z", "Y").to_euler()
    return finish(obj, name, mat, lod, min(.012,radius*.14))


def mesh(name, verts, faces, mat, lod=True):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    return finish(obj, name, mat, lod)


def revolved(name, profile, mat, count=32, lod=True):
    """Open or closed radial profile swept around the pressure vessel's Y axis."""
    points = [(r*math.cos(i*TAU/count),y,r*math.sin(i*TAU/count))
              for y,r in profile for i in range(count)]
    faces = []
    for j in range(len(profile)-1):
        for i in range(count):
            k = (i+1)%count
            faces.append((j*count+i,j*count+k,(j+1)*count+k,(j+1)*count+i))
    # Order the winding on a front-to-back profile so the outer wall faces out.
    return mesh(name, points, [tuple(reversed(f)) for f in faces], mat, lod)


def band(name, y, radius, width, mat, lod=True):
    return revolved(name,[(y-width/2,radius-.034),(y-width*.38,radius),
                          (y+width*.38,radius),(y+width/2,radius-.034)],mat,lod=lod)


def disc(name, y, radius, thickness, mat, lod=True, facets=42):
    return rod(name,(0,y,0),(0,y+thickness,0),radius,mat,lod,facets)


# The cargo drum has three broad strap rings and external load rails. A stepped
# endcap leaves a clearly separate optical head at the left in the final pose.
revolved("Drum bell and end plates", [(-1.16,.65),(-1.11,.78),(-.97,.84),
         (-.77,.89),(.70,.89),(.90,.86),(1.08,.77),(1.19,.52),(1.22,.29)], ceramic)
for y in (-.80,-.53,.37,.78):
    band("Gasket shadow",y,.906,.082,rubber)
    band("Raised strapping",y-.005,.924,.050,blue if y in (-.80,.78) else steel)
band("Aft service stripe",.56,.897,.20,shell)
band("Counterweight caution band",.92,.86,.075,yellow)
disc("Aft metal plug",1.17,.53,.060,steel)
disc("Aft rubber cover",1.223,.34,.035,rubber)

def enamel_panel(name,y0,y1,a0,a1,mat,lod=True,rad=.898):
    arc=[a0+(a1-a0)*i/6 for i in range(7)]
    pts=[(rad*math.cos(a),y,rad*math.sin(a)) for y in (y0,y1) for a in arc]
    return mesh(name,pts,[(i,7+i,8+i,i+1) for i in range(6)],mat,lod)

for a0,a1 in ((.17,.71),(-.50,.04)):
    enamel_panel("Curved telemetry hatch",-.46,.30,a0,a1,shell)
    enamel_panel("Stencilled identification bar",-.455,-.357,a0+.03,a1-.03,yellow,True,.901)
for j in range(4):
    enamel_panel("Service scale",-.30+j*.076,-.273+j*.076,.40,.60,lightmetal,False,.902)
for i in range(9):
    a = i*TAU/9 + .11
    x,z = math.cos(a),math.sin(a)
    rod("Axial tie rail",(x*.895,-.90,z*.895),(x*.895,.84,z*.895),.042,steel,True,8)
    for y in (-.83,.77):
        obj = box("Rail keeper",(x*.909,y,z*.909),(.081,.17,.103),lightmetal,False,.012)
        obj.rotation_euler.y = -a
    if i % 2 == 0:
        for y in (-.31,.04):
            obj=box("Recessed access cover",(x*.88,y,z*.88),(.037,.23,.29),shell,False)
            obj.rotation_euler.y=-a

# Worn attachment foot with raised machining marks and a perpendicular loop.
for y in (-.43,.12):
    box("Service stud",(.667,y,.627),(.19,.22,.13),ceramic,False,.023,(0,.71,0))
    rod("Hatch grip",(.62,y-.07,.71),(.62,y+.07,.71),.035,brass,False)
for y in (-.36,-.24,-.12,0):
    box("Latch rib",(.788,y,.485),(.045,.038,.115),brass,False,.004,(0,.58,0))

# A broad green stepped optic sits below a visibly improvised, offset scarlet
# gel plate. Both tape strips physically cross its edge and the lamp surround.
disc("Backing gasket",-1.165,.79,.10,rubber)
revolved("Bezel shoulders",[(-1.285,.65),(-1.271,.76),(-1.224,.81),(-1.145,.79)],blue)
revolved("Bright retaining lip",[(-1.29,.665),(-1.283,.735),(-1.253,.751)],lightmetal)
lamp_disc=disc("Signal glass",-1.314,.666,.055,glass)
for r in (.27,.38,.49,.585,.638):
    revolved("Molded optical ridge",[(-1.317,r-.013),(-1.331,r),(-1.317,r+.012)],lensline,48,lod=False)
for i in range(8):
    a = TAU*(i+.5)/8
    x,z = .746*math.cos(a),.746*math.sin(a)
    rod("Bezel dog",(x,-1.27,z),(x,-1.307,z),.035,rubber,False,8)
    rod("Hex screws",(x,-1.306,z),(x,-1.321,z),.019,brass,False,6)


def front_plate(name, cx,cz,w,h,cut,roll, y,depth,mat,lod=True,raised=0):
    silhouette = [(-w/2+cut,-h/2),(w/2-cut,-h/2),(w/2,-h/2+cut),(w/2,h/2-cut),
                  (w/2-cut,h/2),(-w/2+cut,h/2),(-w/2,h/2-cut),(-w/2,-h/2+cut)]
    def point(x,z,py):
        lift=raised if x<-.25*w and z>.25*h else 0
        return (cx+x*math.cos(roll)-z*math.sin(roll),py-lift,cz+x*math.sin(roll)+z*math.cos(roll))
    points = [point(x,z,py) for py in (y,y+depth) for x,z in silhouette]
    faces = [tuple(range(8)),tuple(reversed(range(8,16)))]
    faces += [(i,i+8,(i+1)%8+8,(i+1)%8) for i in range(8)]
    return mesh(name,points,faces,mat,lod)


front_plate("Filter perimeter",.12,-.035,1.00,.88,.07,-.16,-1.35,.038,rededge,raised=.058)
gel_plate=front_plate("Improvised red filter",.12,-.035,.945,.827,.046,-.16,-1.366,.012,red,raised=.058)
front_plate("Upper diagonal tape",.45,.345,.47,.165,.018,-.54,-1.385,.029,tape)
front_plate("Lower diagonal tape",-.295,-.318,.69,.178,.023,-.54,-1.386,.030,tape)

def tape_fold(center, edge, length, half_width, near_y):
    """Fold the loose end from the raised gel down onto the retainer."""
    verts=[]
    direction=math.copysign(1,edge)
    for along,depth in ((edge-direction*.026,near_y),(edge,near_y),
                        (edge+direction*(length-.035),-1.284),(edge+direction*length,-1.268)):
        for across in (-half_width,half_width):
            verts.append((center[0]+along*math.cos(-.54)-across*math.sin(-.54),
                          depth,center[1]+along*math.sin(-.54)+across*math.cos(-.54)))
    faces=[(0,2,3,1),(2,4,5,3),(4,6,7,5)]
    mesh("Tape folded onto bezel",verts,faces if direction>0 else [face[::-1] for face in faces],tape)

tape_fold((.45,.345),.235,.125,.081,-1.386)
tape_fold((-.295,-.318),-.345,.182,.087,-1.387)
for x,z in ((.46,.34),(-.295,-.318)):
    for j in range(3):
        front_plate("Frayed tape fibers",x-.068+j*.048,z,.008,.11,.002,-.54,-1.387,.002,lightmetal,False)

# Hook and supply bag stand out against space at the lower right of the hull.
box("Hook heel",(.88,.64,-.08),(.22,.26,.26),blue,True,.035)
hook_path=[(.96,.64,-.02),(1.13,.64,-.06),(1.23,.64,-.16),
           (1.24,.64,-.31),(1.17,.64,-.39),(1.08,.64,-.38),(1.05,.64,-.29)]
for a,b in zip(hook_path,hook_path[1:]):
    rod("Forged hook",a,b,.052,brass,True,10)
# Keep the hook on the buoy. Everything from the loop to the stitching
# travels together when the Pilot recovers the pouch.
pouch_start = len(parts)
for a,b in [((1.12,.55,-.52),(1.14,.56,-.32)),((1.14,.56,-.32),(1.14,.7,-.32)),
            ((1.14,.7,-.32),(1.12,.72,-.52))]:
    rod("Pouch carry loop",a,b,.033,web)
# Tapered gussets and a broad overhanging flap give the cloth a soft silhouette.
rings=[(-1.15,.125,.255),(-1.09,.165,.325),(-.57,.182,.34),(-.48,.135,.3)]
verts=[]
for z,xrad,yrad in rings:
    for dx,dy in ((-.75,-1),(.68,-1),(1,-.75),(1,.77),(.72,1),(-.72,1),(-1,.72),(-1,-.72)):
        verts.append((1.15+dx*xrad,.635+dy*yrad,z))
faces=[tuple(reversed(range(8))),tuple(range(24,32))]
faces += [(row*8+i,row*8+(i+1)%8,(row+1)*8+(i+1)%8,(row+1)*8+i) for row in range(3) for i in range(8)]
bag=mesh("Canvas pouch",verts,faces,pouch)
hem=bag.modifiers.new("Folded gussets","BEVEL")
hem.width,hem.segments=.038,3
bag.modifiers.new("Cloth normals","WEIGHTED_NORMAL")
box("Waxed flap",(1.31,.63,-.605),(.087,.68,.235),flap,True,.064,(.07,.06,0))
for y in (.341,.918):
    rod("Piped gusset hem",(1.273,y,-1.07),(1.310,y,-.70),.014,flap,False,7)
for y in (.47,.80):
    box("Pouch securing strap",(1.337,y,-.815),(.028,.083,.39),web,True,.010)
    box("Slider buckle",(1.36,y,-.714),(.033,.124,.086),brass,True,.010)
    box("Buckle cutout",(1.378,y,-.711),(.004,.057,.028),rubber,False,.002)
for y in (.338,.93):
    for j in range(6):
        box("Gusset saddle stitch",(1.285,y,-.77-j*.042),(.016,.013,.022),stitch,False,.003)
pouch_end = len(parts)
# A capped radio spar and triangular support make an asymmetric outline.
rod("Antenna boot",(.04,.87,.65),(.07,.94,.88),.112,blue)
rod("Antenna",(.07,.94,.86),(.21,1.31,1.273),.033,lightmetal)
rod("Resonant tip",(.21,1.31,1.273),(.22,1.44,1.318),.049,yellow)
rod("Antenna stay",(.015,1.045,.54),(.163,1.19,1.15),.024,brass,False)

# Pose is shared by the desk and lens. VR points use X right, Y up, Z toward
# the viewer. Bind those axes to this actual camera, including its slight tilt.
pose = Matrix.Rotation(math.radians(-48),4,"Z") @ Matrix.Rotation(math.radians(-11),4,"X")
bpy.context.view_layer.update()
for obj,_ in parts:
    obj.matrix_world = pose @ obj.matrix_world
look = Vector((0,0,0))
eye = Vector((0,-10,1.05))
basis = (look-eye).to_track_quat("-Z","Y").to_matrix()
right, up, forward = [basis @ Vector(axis) for axis in ((1,0,0),(0,1,0),(0,0,1))]
bpy.context.view_layer.update()


def projected(p):
    return Vector((p.dot(right),p.dot(up),p.dot(forward)))


def clip_halfplane(points, normal, threshold):
    """Clip a convex XZ polygon, keeping the side normal · point >= threshold."""
    if not points:
        return []
    output=[]
    previous=points[-1]
    before=normal.dot(previous)-threshold
    for current in points:
        after=normal.dot(current)-threshold
        if (before>=0) != (after>=0):
            output.append(previous.lerp(current,before/(before-after)))
        if after>=0:
            output.append(current)
        previous,before=current,after
    return output


def optic_bands(directions,bands):
    """Build broad facets between the lens center and its outer rim."""
    inner=0
    for outer,accent in bands:
        for i,start in enumerate(directions):
            end=directions[(i+1)%len(directions)]
            corners=[start*inner,start*outer,end*outer]
            if inner:
                corners.append(end*inner)
            yield corners,(start+end).normalized(),accent
        inner=outer


def green_optic():
    # Reuse the exact circumference of the original cylinder. The stamped
    # rings are wide enough to span several pixels on the uncovered crescent.
    rest=pose.inverted() @ lamp_disc.matrix_world
    outline=[rest @ v.co for v in lamp_disc.data.vertices]
    dirs=[Vector((v.x,v.z)).normalized() for v in outline if v.y < -1.31]
    dirs.sort(key=lambda v: math.atan2(v.y,v.x))
    polished=(135,222,163)
    bands=[(.415,(98,171,124)),(.505,(82,148,105)),(.567,(112,197,143)),
           (.622,polished),(.666,(87,174,122))]
    for corners,radial,pigment in optic_bands(dirs,bands):
        skyward=max(0,-.72*radial.x+.69*radial.y)
        light=.84+.16*skyward
        catch=skyward**8 if pigment==polished else 0
        rgb=tuple(round(c*light+boost*catch) for c,boost in zip(pigment,(24,15,23)))
        surface=[]
        for v in corners:
            # One low molded step catches the sky before the glass rounds
            # back to the outer seal. This surface replaces the flat cap.
            crown=max(0,1-abs(v.length-.588)/.09)
            surface.append(Vector((v.x,-1.314-.016*crown,v.y)))
        yield surface,rgb


def gel_optic():
    # The loose corner has a genuine fold. Clip each refracted band to the
    # original front triangles and use their planes to preserve the lift.
    data=gel_plate.data
    data.calc_loop_triangles()
    facets=[]
    for triangle in data.loop_triangles:
        if triangle.polygon_index==0:
            verts=[data.vertices[i].co.copy() for i in triangle.vertices]
            uv=[Vector((v.x,v.z)) for v in verts]
            edges=[]
            for a,b in zip(uv,uv[1:]+uv[:1]):
                n=Vector((a.y-b.y,b.x-a.x))
                edges.append((n,n.dot(a)))
            facets.append((edges,verts[0],triangle.normal.copy()))
    count=18
    dirs=[Vector((math.cos(a*TAU/count),math.sin(a*TAU/count))) for a in range(count)]
    # Two broad partial returns show the lamp through the film. A diagonal
    # reflection crosses them, breaking up the symmetry of the molded glass.
    bands=[(.17,0),(.256,1),(.382,0),(.471,1),(.57,0),(.82,.15)]
    diagonal=Vector((.56,1))
    for corners,radial,accent in optic_bands(dirs,bands):
        light=.5+.5*(-.68*radial.x+.73*radial.y)
        arc=accent*light
        base=(139+31*light+42*arc,27+12*light+19*arc,27+7*light+10*arc)
        for edges,origin,normal in facets:
            poly=corners
            for edge,offset in edges:
                poly=clip_halfplane(poly,edge,offset)
            if len(poly)<3:
                continue
            lower=clip_halfplane(poly,-diagonal,.21)
            upper=clip_halfplane(poly,diagonal,-.21)
            sheen=clip_halfplane(upper,-diagonal,.095)
            upper=clip_halfplane(upper,diagonal,-.095)
            for piece,tint in ((lower,(-13,-3,-2)),(sheen,(28,17,11)),(upper,(0,0,0))):
                if len(piece)<3:
                    continue
                lifted=[]
                for point in piece:
                    depth=origin.y-(normal.x*(point.x-origin.x)+normal.z*(point.y-origin.z))/normal.y
                    lifted.append(Vector((point.x,depth,point.y)))
                yield lifted,tuple(round(value+shift) for value,shift in zip(base,tint))


def encode_mesh():
    points, ids, records = [], {}, bytearray()
    key = Vector((-3,-5,6)).normalized()

    def add_face(vertices,rgb):
        corners=[]
        for v in vertices:
            packed=tuple(round(n*.89*4096) for n in projected(v))
            if packed not in ids:
                ids[packed]=len(points)
                points.append(packed)
            corners.append(ids[packed])
        for i in range(1,len(corners)-1):
            indices=(corners[0],corners[i],corners[i+1])
            a,b,c=(Vector(points[idx]) for idx in indices)
            if (b-a).cross(c-a).length_squared:
                records.extend(struct.pack("<HHHBBB",*indices,*rgb))

    # Record offsets in emitted triangles, including zero-width entries for
    # offline-only details. The merged mesh remains usable by older builds.
    offsets = []
    for obj,lod in parts:
        offsets.append(len(records)//9)
        if not lod:
            continue
        data=obj.data
        data.calc_loop_triangles()
        mat=data.materials[0]
        base, glow=palette[mat.name]
        if mat==rededge:
            base,glow=(156,49,37),False
        elif mat==red:
            base,glow=(129,42,36),False
        elif mat==glass:
            base,glow=(84,136,106),False
        first=len(records)//9
        for tri in data.loop_triangles:
            if (obj==gel_plate and tri.polygon_index==0) or (obj==lamp_disc and tri.normal.z < -.99):
                continue
            normal=(obj.matrix_world.to_3x3() @ tri.normal).normalized()
            shade = 1 if glow else .64+.35*max(0,normal.dot(key))
            rgb=[min(255,round(value*shade)) for value in base]
            add_face((obj.matrix_world @ data.vertices[i].co for i in tri.vertices),rgb)
        if obj==gel_plate or obj==lamp_disc:
            for facet,color in (gel_optic() if obj==gel_plate else green_optic()):
                add_face((pose @ v for v in facet),color)
        if mat in (red,rededge,glass,tape):
            print(f"{obj.name}: triangles [{first},{len(records)//9})")
    offsets.append(len(records)//9)
    pouch_first = offsets[pouch_start]
    pouch_count = offsets[pouch_end] - pouch_first
    if not pouch_count:
        raise ValueError("No pouch triangles exported.")
    def encode(data):
        return base64.b64encode(data).decode("ascii")
    vertices=encode(b"".join(struct.pack("<hhh",*point) for point in points))
    print("Buoy proxy:",len(points),"vertices,",len(records)//9,"triangles; bounds",
          [(round(min(p[i] for p in points)/4096,3),round(max(p[i] for p in points)/4096,3)) for i in range(3)])
    for tag, landmark in [("Lamp",(0,-1.32,0)),("Filter",(.12,-1.36,-.035)),("Pouch",(1.15,.635,-.81)),("Mast",(.22,1.44,1.318))]:
        print(tag, tuple(round(v*.89,3) for v in projected(pose @ Vector(landmark))))
    return ('// Generated by tools/art/buoy.py. XYZ int16 / 4096; triangles: 3 uint16 indices + RGB8.\n'
            f'window.BuoyMesh = Object.freeze({{vertices:"{vertices}",triangles:"{encode(records)}",'
            f'pouch:Object.freeze({{first:{pouch_first},count:{pouch_count}}})}});\n')


proxy = encode_mesh()
if MESH_ONLY:
    with tempfile.TemporaryDirectory(prefix=".buoy-build-",dir=ASSETS) as work:
        pack=Path(work)/"buoy-mesh.js"
        pack.write_text(proxy,encoding="ascii",newline="\n")
        pack.replace(ASSETS/pack.name)
    sys.exit(0)
bpy.ops.object.camera_add(location=eye)
cam=bpy.context.object
cam.rotation_euler=basis.to_euler()
cam.data.type="ORTHO"
scene.camera=cam


def area(name, pos, tint, watts, size):
    data=bpy.data.lights.new(name,"AREA")
    data.energy, data.color, data.shape, data.size=watts,tint,"DISK",size
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location=pos
    obj.rotation_euler=(-Vector(pos)).to_track_quat("-Z","Y").to_euler()


area("Cold primary",(-4,-4,5),(1,.87,.68),790,2.4)
area("Sky wash",(4,-5,2),(.58,.8,.92),365,4.0)
area("Warm salt glint",(3,3,4),(1,.66,.39),1200,2.5)
scene.world.use_nodes=True
world=scene.world.node_tree.nodes["Background"]
world.inputs["Color"].default_value=(.12,.17,.19,1)
world.inputs["Strength"].default_value=.26

# Receding salt grains and dusty wisps suggest motion without covering the optic.
def background_point(x,z,depth):
    return right*x+up*z-forward*depth


sky=mesh("Mineral haze",[background_point(x,y,10) for x,y in [(-16,-4),(16,-4),(16,4),(-16,4)]],[(0,1,2,3)],rubber,False)
haze=bpy.data.materials.new("Interplanetary salt light")
sky.data.materials[0]=haze
haze.use_nodes=True
nodes,links=haze.node_tree.nodes,haze.node_tree.links
nodes.clear()
geo=nodes.new("ShaderNodeNewGeometry")
stretch=nodes.new("ShaderNodeVectorMath")
stretch.operation="MULTIPLY"
stretch.inputs[1].default_value=(.26,.16,1.25)
links.new(geo.outputs["Position"],stretch.inputs[0])
tex=nodes.new("ShaderNodeTexNoise")
tex.inputs["Scale"].default_value=1.17
tex.inputs["Detail"].default_value=5.6
tex.inputs["Distortion"].default_value=.44
links.new(stretch.outputs[0],tex.inputs["Vector"])
ramp=nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position=.22
ramp.color_ramp.elements[0].color=(.002,.007,.009,1)
ramp.color_ramp.elements[1].position=.80
ramp.color_ramp.elements[1].color=(.13,.151,.125,1)
for pos,rgb in ((.44,(.008,.019,.024)),(.55,(.021,.041,.046)),(.67,(.062,.084,.078))):
    ramp.color_ramp.elements.new(pos).color=(*rgb,1)
links.new(tex.outputs["Fac"],ramp.inputs[0])
em=nodes.new("ShaderNodeEmission")
links.new(ramp.outputs[0],em.inputs[0])
links.new(em.outputs[0],nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
stars=material("Distant stars",(173,204,205),0,1,emission=1.7)
verts, faces=[],[]
for _ in range(490):
    c=background_point(rng.uniform(-13,13),rng.uniform(-3.0,3.0),9)
    size=rng.uniform(.0021,.0085)
    verts.extend([c+right*size,c+up*size,c-right*size,c-up*size])
    faces.append(tuple(range(len(verts)-4,len(verts))))
mesh("Distant points",verts,faces,stars,False)
for i in range(55):
    # Cold mineral outcrops trail diagonally behind the canister.
    x=rng.uniform(-8.5,8.5)
    y=.11*x+.18+rng.gauss(0,.45)
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1,radius=rng.uniform(.015,.125))
    obj=bpy.context.object
    obj.name="Drifting salt"
    obj.location=background_point(x,y,4+rng.random()*3)
    obj.scale=(rng.uniform(.65,1.3),.81,rng.uniform(.45,1.3))
    obj.rotation_euler=tuple(rng.random()*TAU for _ in range(3))
    obj.data.materials.append(steel if i%5 else ceramic)

scene.render.engine="CYCLES"
prefs=bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type="OPTIX"
    prefs.refresh_devices()
    if any(device.type=="OPTIX" for device in prefs.devices):
        for device in prefs.devices:
            device.use=device.type=="OPTIX"
        scene.cycles.device="GPU"
except (RuntimeError,TypeError):
    pass
scene.cycles.samples=10 if PREVIEW else 40
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.resolution_percentage=65 if PREVIEW else 100
scene.view_settings.view_transform="AgX"
scene.render.image_settings.file_format="PNG" if PREVIEW else "WEBP"
scene.render.image_settings.color_mode="RGB"
scene.render.image_settings.quality=90
extension=".png" if PREVIEW else ".webp"


def render_plate(directory, name, width, height, span, target, camera_offset):
    cam.location=target+camera_offset
    cam.rotation_euler=(-camera_offset).to_track_quat("-Z","Y").to_euler()
    cam.data.ortho_scale=span
    scene.render.resolution_x,scene.render.resolution_y=width,height
    dst=directory/(name+extension)
    scene.render.filepath=str(dst)
    if "FINISHED" not in bpy.ops.render.render(write_still=True) or not dst.stat().st_size:
        raise RuntimeError("Could not bake "+name)
    return dst


def build(directory):
    # Open the desktop frame around the whole tumble. The shallow phone strip
    # faces the lamp directly and sacrifices the rear hull to keep the tape legible.
    lens=pose @ Vector((.16,-1.12,.0))
    return [render_plate(directory,"silent-buoy",1440,600,7.55,-.32*right,eye),
            render_plate(directory,"silent-buoy-phone",1200,150,12.4,lens,Vector((-4.1,-10,1.07)))]


if PREVIEW:
    previews=ROOT/"kibitz-runs/art-preview"
    previews.mkdir(parents=True,exist_ok=True)
    build(previews)
else:
    with tempfile.TemporaryDirectory(prefix=".buoy-build-",dir=ASSETS) as work:
        stage=Path(work)
        products=build(stage)
        pack=stage/"buoy-mesh.js"
        pack.write_text(proxy,encoding="ascii",newline="\n")
        products.append(pack)
        backups={}
        installed=[]
        for source in products:
            dest=ASSETS/source.name
            if dest.exists():
                backups[dest]=stage/(source.name+".previous")
                shutil.copy2(dest,backups[dest])
        try:
            for source in products:
                dest=ASSETS/source.name
                source.replace(dest)
                installed.append(dest)
        except OSError:
            for dest in reversed(installed):
                if dest in backups:
                    backups[dest].replace(dest)
                else:
                    dest.unlink()
            raise
