"""Render six original encounter illustrations in Blender 5.2 with Node 18+.

blender -b --factory-startup --python-exit-code 1 -P tools/art/encounter_plates.py
Add -- --preview to render a quick pass in kibitz-runs/art-preview/plates,
or -- --only iris ledger to build just those two scenes.
"""
import argparse
import base64
import json
from math import cos, pi, sin
from pathlib import Path
import subprocess
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[2]
MESHES = json.loads(subprocess.check_output(["node", str(Path(__file__).with_name("encounter_meshes.cjs"))]))
# Each lens is specified by a target in the original Y-up headset space and
# the width of the field at that distance. The phone sees a different strip.
FRAMES = {
    "threads": (((1.64,2.42,-8.3),9.05), ((2.48,3.06,-8.32),15.8)),
    "bowls": (((.99,3.00,-7.4),6.62), ((1.37,3.05,-7.35),15.4)),
    "tender": (((1.87,2.95,-8.08),6.05), ((2.24,2.99,-7.94),10.35)),
    "iris": (((.63,3.51,-9.30),13.1), ((1.14,3.31,-9.34),19.7)),
    "ledger": (((.06,2.93,-9.30),11.15), ((.72,2.86,-9.30),23.2)),
    "broadcast": (((-.60,4.01,-9.44),11.00), ((.43,4.09,-9.74),21.4)),
}
parser = argparse.ArgumentParser()
parser.add_argument("--preview",action="store_true")
parser.add_argument("--only",nargs="+",choices=FRAMES,default=list(FRAMES))
args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])


def clouds(x,y,seed):
    """Two-dimensional, seeded dust. Values are linear radiance."""
    rng = np.random.default_rng(seed)
    field = 0
    for j in range(7):
        table = rng.uniform(-1,1,(256,256)).astype(np.float32)
        i,k = np.floor(x).astype(np.int32), np.floor(y).astype(np.int32)
        u,v = x-i,y-k
        u,v = u*u*(3-2*u),v*v*(3-2*v)
        a = table[k%256,i%256]*(1-u)+table[k%256,(i+1)%256]*u
        b = table[(k+1)%256,i%256]*(1-u)+table[(k+1)%256,(i+1)%256]*u
        field += (.55**j)*((1-v)*a+v*b)
        x,y = 1.78*x+.96*y,1.78*y-.96*x
    return field


def sky(id,w,h):
    seed = 441+list(FRAMES).index(id)
    rng = np.random.default_rng(seed)
    x,y = np.meshgrid((np.arange(w)+.5)/w,(np.arange(h)+.5)/h)
    y = .5+(y-.5)*2.4*h/w
    warm = id=="threads"
    storm = id in ("iris","ledger","broadcast")
    tint = np.array([.89,.55,.30] if warm else [1,.36,.14] if storm else [.29,.65,.83])
    a = clouds(4*x,2.8*y,seed)
    b = clouds(6*x+a*.61,4*y+.29*a,seed+13)
    dust = clouds(14*x-.14*a,12*y+b,seed+22)
    line = y-.49+(.21 if warm else -.32)*(x-.4)+.09*a+.063*b+.025*dust
    bank = np.exp(-(line/.22)**2)*(.22+.17*b)**2+.015*np.exp(-np.abs(dust)*2)
    bank += .07*np.exp(-np.abs(line+.053*b)/.02)
    if storm:
        bank += .66*np.exp(-np.abs(line)/.005)*np.maximum(0,b+.33)
    rgb = np.array([.002,.005,.010]) + bank[...,None]*tint
    for _ in range(int(w*h/2350)):
        i,j = rng.integers(2,w-2), rng.integers(2,h-2)
        hot = rng.uniform(.12,1.5)**1.6
        rgb[j-1:j+2,i-1:i+2] += hot*np.array([[.015,.08,.015],[.08,.78,.08],[.015,.08,.015]])[...,None]

    # A curved limb catches the last daylight below the storm. The cluster
    # lights in the final view follow the same arc as the inhabited ground.
    if id in ("threads","bowls","broadcast"):
        level = {"threads":.17,"bowls":.10,"broadcast":.53}[id]
        d = y-level+.62*(x-.33)**2+.14*(x-.33)
        limb = np.exp(-np.abs(d)/.046)
        surface = np.array([.009,.016,.021]) + (.16*limb*(.6+np.maximum(0,dust)))[...,None]*tint
        rgb = np.where((d<0)[...,None],surface,rgb)
        rgb += (limb*.19+np.exp(-np.abs(d)/.003)*1.35)[...,None]*tint
        if id=="broadcast":
            for x0 in [.16,.25,.32,.39,.47]:
                for _ in range(45):
                    u = rng.normal(x0,.012)
                    v = level-.62*(u-.33)**2-.14*(u-.33)-.042-abs(rng.normal(0,.018))
                    i,j = int(u*w),int(h*.5+(v-.5)*w/2.4)
                    if 2<=j<h-3:
                        power=rng.uniform(.12,1.4)*np.array([1,.46,.19])
                        rgb[j-1:j+2,i-1:i+2] += power*.25
                        rgb[j,i] += power*3.8
    return rgb.astype(np.float32)


def material(name,color=None,emission=0):
    m = bpy.data.materials.new(name)
    m.use_nodes=True
    tree = m.node_tree
    node = tree.nodes["Principled BSDF"]
    node.inputs["Roughness"].default_value=.42
    node.inputs["Metallic"].default_value=.43
    if color:
        node.inputs["Base Color"].default_value=(*color,1)
        node.inputs["Emission Color"].default_value=(*color,1)
    else:
        paint = tree.nodes.new("ShaderNodeVertexColor")
        paint.layer_name="Enamel"
        noise = tree.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value=64
        noise.inputs["Detail"].default_value=5
        wear = tree.nodes.new("ShaderNodeMixRGB")
        wear.blend_type="MULTIPLY"
        wear.inputs[0].default_value=.55
        tree.links.new(paint.outputs["Color"],wear.inputs[1])
        tree.links.new(noise.outputs["Fac"],wear.inputs[2])
        tree.links.new(wear.outputs[0],node.inputs["Base Color"])
        tree.links.new(paint.outputs["Color"],node.inputs["Emission Color"])
        bump = tree.nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value=.005
        bump.inputs["Strength"].default_value=.19
        tree.links.new(noise.outputs["Fac"],bump.inputs["Height"])
        tree.links.new(bump.outputs[0],node.inputs["Normal"])
    node.inputs["Emission Strength"].default_value=emission
    return m


def mesh(name,vertices,faces,mat):
    data=bpy.data.meshes.new(name)
    data.from_pydata(vertices,[],faces)
    data.update()
    data.materials.append(mat)
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj


def landmark(id):
    raw=np.frombuffer(base64.b64decode(MESHES[id]),dtype="<f4").reshape(-1,3,6)
    # For the final orbit, put lights on the painted horizon farther away.
    raw=raw[raw[:,0,2]>-24]
    vertices=raw[:,:,:3].reshape(-1,3)
    colors=np.clip(raw[:,:,3:].reshape(-1,3),0,1)**2.2
    data=mesh(id,vertices.tolist(),np.arange(len(vertices)).reshape(-1,3).tolist(),
              material("Sun-worn panels",emission=.14)).data
    layer=data.color_attributes.new(name="Enamel",type="FLOAT_COLOR",domain="CORNER")
    layer.data.foreach_set("color",np.column_stack([colors,np.ones(len(colors))]).astype(np.float32).ravel())
    data.materials.append(material("Lamp glass",emission=4.5))
    for face,col in zip(data.polygons,colors[::3]):
        if col[0]>.88 and col[1]>.31 and col[2]<.31:
            face.material_index=1


def tube(a,b,r,mat):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=r,depth=(b-a).length,location=(a+b)*.5)
    obj=bpy.context.object
    obj.rotation_euler=(b-a).to_track_quat("Z","Y").to_euler()
    obj.data.materials.append(mat)
    return obj


def cable(points,r,mat):
    curve=bpy.data.curves.new("Twisted tow cable","CURVE")
    curve.dimensions="3D"
    curve.bevel_depth=r
    curve.bevel_resolution=2
    line=curve.splines.new("POLY")
    line.points.add(len(points)-1)
    for point,position in zip(line.points,points):
        point.co=(*position,1)
    obj=bpy.data.objects.new("Slack lane",curve)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)


def crate(point,dims,mat):
    bpy.ops.mesh.primitive_cube_add(size=1,location=point)
    obj=bpy.context.object
    for v in obj.data.vertices:
        for i in range(3):
            v.co[i]*=dims[i]
    obj.rotation_euler=(0,-.235,-.13)
    obj.data.materials.append(mat)
    mod=obj.modifiers.new("Rounded sheet metal","BEVEL")
    mod.width=min(.018,min(dims)/3)
    mod.segments=2


def light(name,position,target,color,power,size):
    data = bpy.data.lights.new(name,"AREA")
    data.energy,data.color,data.size=power,color,size
    light=bpy.data.objects.new(name,data)
    light.location=position
    light.rotation_euler=(Vector(target)-Vector(position)).to_track_quat("-Z","Y").to_euler()
    scene.collection.objects.link(light)


def details(id):
    brass=material("Tow brass",(.62,.28,.071))
    steel=material("Exposed rib",(.18,.29,.27))
    dark=material("Boot",(.026,.047,.043))
    amber=material("Cabin lights",(1,.43,.135),6)
    worn=material("Oxide",(.36,.085,.045))
    if id=="threads":
        # The tow reel is bolted to the loose bracket between taut cables.
        center=Vector((2.75,3.09,-8.24))
        axis=Vector((-.66,.04,.78)).normalized()
        def reel(z): return center+axis*z
        tube(reel(-.44),reel(.47),.36,dark)
        for z in [-.37,.37]:
            tube(reel(z-.045),reel(z+.045),.61,steel)
            tube(reel(z-.052),reel(z+.052),.54,dark)
            tube(reel(z+.051),reel(z+.054),.47,worn)
        for j in range(12):
            bpy.ops.mesh.primitive_torus_add(major_radius=.43,minor_radius=.030,location=reel(-.293+.053*j))
            obj=bpy.context.object
            obj.rotation_euler=axis.to_track_quat("Z","Y").to_euler()
            obj.data.materials.append(brass)
        u=axis.cross(Vector((0,1,0))).normalized()
        v=axis.cross(u)
        for j in range(6):
            a=j*pi/3
            end=reel(.432)+(u*cos(a)+v*sin(a))*.537
            tube(reel(.454),end+.022*axis,.031,steel)
            tube(end,end+.028*axis,.037,brass)
        tube(reel(.43),reel(.55),.197,brass)
        tube(reel(.55),reel(.59),.113,dark)
        tube(reel(.59),reel(.60),.066,amber)
        # A dark loop hangs through the bright lane. The ridged braid
        # catches the sun in little twists along the outside of the loop.
        t=np.linspace(0,1,600)
        loop=np.stack((2.54-6.55*t,2.75-1.62*np.sin(t*pi)+1.66*t,-8.55+.70*t),axis=1)
        cable(loop,.05,dark)
        braid=np.stack((.024*np.cos(t*190),.041*np.cos(t*190),.041*np.sin(t*190)),axis=1)
        cable(loop+braid,.014,steel)
        cable(loop-braid,.014,brass)
        for j in (95,214,354):
            tube(loop[j],loop[j+14],.078,worn)
            tube(loop[j+7],loop[j+10],.080,brass)
        cable([(-6,3.61,-10.3),(2.74,3.42,-8.49),(7.10,3.02,-8.47),(12.4,2.73,-7.31)],.019,brass)
        cable([(7,2.9,-8),(12,2.45,-6.75)],.024,brass)
        cable([(-4,3.3,-9),(-5.2,4.6,-9.24)],.027,steel)
        for j in range(4):
            cable([(5,1.95,-7.2),(5.13,2.04,-7.13),
                   (5.28+.04*j,2.02+.10*j,-7.10+.063*j)],.009,brass)
    elif id=="bowls":
        light("Knock",(1.57,3.09,-6.81),(1.82,3.02,-7.4),(1,.41,.12),6,.18)
        tube((1.63,3.06,-6.724),(1.58,3.06,-6.56),.063,amber)
        def dish(a,r,z):
            x,y=r*cos(a),.88*r*sin(a)
            return (1.82+1.06*(x*cos(.22)-z*sin(.22)),3.02+1.06*(y+.08*x),
                    -7.4+1.06*(z*cos(.22)+x*sin(.22)))
        for i in range(22):
            a=i*2*pi/22
            cable([dish(a,.075,-.067),dish(a,.56,.034),dish(a,1,.28)],.006,steel if i%2 else dark)
        for r,z in ((.16,-.051),(.558,.036),(.90,.219)):
            cable([dish(i*2*pi/22,r,z) for i in range(23)],.012,steel)
        tube(dish(0,0,-.108),dish(0,0,-.025),.117,dark)
        for i in range(8):
            a=i*pi/4
            tube(dish(a,.983,.28),dish(a,.983,.306),.021,brass)
        tube((1.67,3.09,-6.86),(1.61,3.08,-6.71),.082,dark)
    elif id=="tender":
        def p(x,y,z):
            return (2.24+x,2.96+y-.13*x,-8.1+z+.24*x)
        light("Workshop bulb",(1.0,3.49,-8.03),(1,2.51,-8.27),(1,.51,.18),28,.32)
        tube((.49,3.694,-8.31),(1.43,3.626,-8.04),.039,amber)
        for x in [-2.11,-1.51,-.81,1.02,1.77]:
            for y in [-.61,-.48,.40,.52]:
                tube(p(x,y,.636),p(x,y,.691),.026,brass)
        for a,b in [(-2.26,-.87),(.94,1.88)]:
            for y in [-.68,.616]:
                tube(p(a,y,.57),p(b,y,.57),.04,steel)
            for j in range(4):
                x=a+.10+j*.20
                crate(p(x,-.714,.756),(.069,.088,.03),worn)
        # Stored cells, racks and the tool drawers under the work light.
        crate(p(-1.42,.15,-.54),(1.20,.66,.15),dark)
        for j in range(7):
            x=-1.95+j*.154
            tube(p(x,-.4,.03),p(x,-.25+.04*(j%3),.03),.052,brass if j%2 else steel)
            tube(p(x,.08,-.4),p(x,.35,-.4),.029,brass if j%2 else steel)
            tube(p(x,.07,-.4),p(x,.21,-.4),.049,worn)
        crate(p(1.11,-.012,-.408),(1.14,1.02,.31),steel)
        for j in range(4):
            y=.305-j*.212
            crate(p(1.13,y,-.23),(1.02,.195,.106),dark)
            crate(p(.83,y,-.16),(.21,.035,.067),brass)
            crate(p(1.4,y,-.16),(.24,.031,.067),steel)
        for k,x in enumerate((-.42,-.24,.37,.56)):
            tube(p(x,.62,-.56),p(x+.05*(-1)**k,.91+.11*(k%2),-.42),.037,steel)
        cable([p(-.67,.57,.07),p(-.43,.24,.15),p(-.34,.34,.21),p(-.18,.63,-.12)],.021,worn)
        cable([p(.73,.62,-.03),p(.63,.39,.016),p(.47,.30,.064),p(.42,.37,.16)],.03,dark)
        # Clear shoulders around the four loose fasteners already in the mesh.
        glass=material("Cold glass",(.51,.71,.77))
        node=glass.node_tree.nodes["Principled BSDF"]
        node.inputs["Transmission Weight"].default_value=.95
        node.inputs["Metallic"].default_value=0
        node.inputs["Roughness"].default_value=.08
        node.inputs["IOR"].default_value=1.10
        tube((2.07,3.02,-7.71),(2.30,2.93,-7.437),.154,glass)
        tube((2.02,3.04,-7.77),(2.09,3.01,-7.69),.165,brass)
        tube((2.051,3.027,-7.736),(2.066,3.020,-7.716),.170,dark)
        tube((2.15,3.041,-7.723),(2.357,2.965,-7.486),.007,steel)
        for x,y in ((-.041,.02),(.115,-.077),(.035,.06),(.13,.02)):
            tube(p(x-.018,y-.015,.67),p(x-.018,y-.015,.71),.016,brass)


def background(camera,span,distance,w,h,id):
    m=bpy.data.materials.new("Distant weather")
    m.use_nodes=True
    t=m.node_tree
    t.nodes.clear()
    image=bpy.data.images.new("Sector dust",w,h,alpha=False,float_buffer=True)
    pixels=np.ones((h,w,4),dtype=np.float32)
    pixels[:,:,:3]=sky(id,w,h)
    image.pixels.foreach_set(pixels.ravel())
    image.update()
    texture=t.nodes.new("ShaderNodeTexImage")
    texture.image=image
    texture.extension="EXTEND"
    emit=t.nodes.new("ShaderNodeEmission")
    t.links.new(texture.outputs[0],emit.inputs[0])
    t.links.new(emit.outputs[0],t.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
    x=span*15.1/distance
    y=x*h/w
    obj=mesh("Star field",[(-x,-y,-30),(x,-y,-30),(x,y,-30),(-x,y,-30)],[(0,1,2,3)],m)
    obj.parent=camera
    uv=obj.data.uv_layers.new()
    for loop,pos in zip(obj.data.loops,[(0,0),(1,0),(1,1),(0,1)]):
        uv.data[loop.index].uv=pos
    obj.visible_diffuse=obj.visible_glossy=obj.visible_shadow=False
    return obj


def render(id,output):
    global scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine="CYCLES"
    prefs=bpy.context.preferences.addons["cycles"].preferences
    try:
        prefs.compute_device_type="OPTIX"
        prefs.refresh_devices()
        if any(d.type=="OPTIX" for d in prefs.devices):
            for device in prefs.devices:
                device.use=device.type=="OPTIX"
            scene.cycles.device="GPU"
    except (RuntimeError,TypeError):
        pass
    scene.cycles.samples=5 if args.preview else 22
    scene.cycles.seed=277
    scene.cycles.max_bounces=3
    scene.cycles.use_denoising=True
    scene.render.image_settings.file_format="WEBP"
    scene.render.image_settings.color_mode="RGB"
    scene.render.image_settings.quality=88
    scene.render.resolution_percentage=100
    scene.view_settings.view_transform="AgX"
    scene.view_settings.look="AgX - Medium High Contrast"
    landmark(id)
    details(id)
    subject=FRAMES[id][0][0]
    light("Warm rim",(4,7,-12),subject,(1,.54,.24),1180,3.2)
    light("Key",(-2,7,-4),subject,(1,.86,.65),805,5)
    light("Sky",(5,1,-3),subject,(.48,.79,1),488,5)
    bpy.ops.object.camera_add(location=(0,0,0))
    cam=scene.camera=bpy.context.object
    for phone,(target,span) in enumerate(FRAMES[id]):
        w,h=(1350,150) if phone else (1440,600)
        if args.preview and not phone:
            w,h=864,360
        scene.render.resolution_x,scene.render.resolution_y=w,h
        direction=Vector(target)
        cam.data.lens=cam.data.sensor_width*direction.length/span
        f=direction.normalized()
        right=f.cross(Vector((0,1,0))).normalized()
        cam.rotation_euler=Matrix((right,right.cross(f),-f)).transposed().to_euler()
        back=background(cam,span,direction.length,w,h,id)
        target=output/(id+("-phone" if phone else "")+".webp")
        scene.render.filepath=str(target)
        if "FINISHED" not in bpy.ops.render.render(write_still=True) or not target.stat().st_size:
            raise RuntimeError("Render failed for "+target.name)
        bpy.data.objects.remove(back,do_unlink=True)


if __name__=="__main__":
    if not bpy.app.background:
        raise RuntimeError("Run Blender in background mode.")
    dest=ROOT/("kibitz-runs/art-preview/plates" if args.preview else "assets")
    dest.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=dest) as tmp:
        for id in args.only:
            render(id,Path(tmp))
            for path in Path(tmp).glob("*.webp"):
                path.replace(dest/path.name)
