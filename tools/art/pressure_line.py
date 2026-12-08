"""Render two registered states of the Pressure Line from the desk and phone cameras.

blender -b --factory-startup -t 6 --python-exit-code 1 -P tools/art/pressure_line.py
Add -- --preview for smaller plates under kibitz-runs/art-preview.
"""

import math
import random
import shutil
import sys
import tempfile
from pathlib import Path

import bpy
import numpy as np
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
ASSETS = ROOT / "assets"
PREVIEW = "--preview" in sys.argv
TAU = math.tau
rng = random.Random(1304)

bpy.ops.object.select_all(action="SELECT")
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene


def lattice(x, z, seed):
    """Stable value at an integer lattice corner, independent of render order."""
    with np.errstate(over="ignore"):
        n = x.astype(np.uint32)*np.uint32(2654435761) + z.astype(np.uint32)*np.uint32(2246822519) + np.uint32(seed)
        n = (n ^ (n >> 16))*np.uint32(2246822519)
        n = (n ^ (n >> 13))*np.uint32(3266489917)
        return ((n ^ (n >> 16)) >> 8).astype(np.float32) / 16777216


def noise(x, z, seed):
    ix, iz = np.floor(x).astype(np.int32), np.floor(z).astype(np.int32)
    u, v = x-ix, z-iz
    u, v = u*u*(3-2*u), v*v*(3-2*v)
    a, b = lattice(ix,iz,seed), lattice(ix+1,iz,seed)
    c, d = lattice(ix,iz+1,seed), lattice(ix+1,iz+1,seed)
    return ((1-v)*(a+(b-a)*u) + v*(c+(d-c)*u)).astype(np.float32)


def field(x,z,seed,octaves=5):
    result = 0
    amp = .54
    for i in range(octaves):
        result += (noise(x,z,seed+i*371)*2-1)*amp
        x,z = 1.97*x+.32*z+15.73, 1.97*z-.32*x+8.64
        amp *= .51
    return result


def smooth(a,b,x):
    v=np.clip((x-a)/(b-a),0,1)
    return v*v*(3-2*v)


# An emissive backdrop paints a dust ribbon in linear radiance. Both images
# use the same density fields, grain and stars. Only the near front's extent
# changes. Work in vertical strips to keep the authoring memory footprint low.
SKY_W, SKY_H = (1792, 640) if PREVIEW else (3456, 1120)
SKY_EXTENT = (12.8, 4.2)


def sample_atmosphere(x,z):
    folds=field(x*.52,z*.58,230)
    flow=field(x*.71+folds*1.6,z*.97+.64*folds,119)
    grit=field(1.83*x+.78*flow,1.53*z+folds,490)
    # The mineral sheet is an illuminated, almost edge-on arc. Thin filaments
    # break apart where they pass through turbulent pockets of the broader wake.
    mid=.11*x+.12*np.sin(x*.80-.25)-.11+.13*folds+.085*flow
    d=z-mid
    bank=np.exp(-(np.abs(d)/(.49+.12*flow))**1.45)
    dust=field(1.04*x+1.65*flow,3.1*z+1.82*folds,66)
    veins=np.clip(.55+1.08*dust+.15*grit,0,1)
    distant=np.exp(-((d+.47+.15*folds)/.59)**2)
    wake=bank*(.062+veins**2*1.13)+distant*(.016+.12*(.54+grit)**2)
    narrow=np.zeros_like(d)
    for j,(offset,width,weight) in enumerate(((-.095,.026,.41),(-.032,.042,.86),(.055,.026,.55),(.109,.019,.26))):
        ripple=field(1.3*x+j,2.3*z-j,181+j,3)
        path=offset+.038*ripple+.027*grit
        narrow+=weight*np.exp(-((d-path)/(width*(1+.30*flow)))**2) * (.40+veins*.70)
    filament=narrow*(.87+.30*flow)
    # Fine cell boundaries and folds catch light along the dust wake; the sky
    # remains transparent enough above and below it to see the distant stars.
    strands=np.exp(-np.abs(d-.23-.16*flow-.12*grit)/.042)*(.045+.16*veins)
    mist=field(.28*x+.77*folds,.43*z+.98*folds,871)
    sky=np.stack([.009+.013*(.5+mist)**2, .018+.032*(.5+mist)**2, .028+.052*(.5+mist)**2],axis=-1)
    cloud=sky+wake[...,None]*np.array((.58,.74,.80))+filament[...,None]*np.array((1.60,1.55,1.28))
    cloud+=strands[...,None]*np.array((.75,.90,.92))
    # The wall has a large silent overhang, wind-shredded curls, and sparse
    # reflective facets just behind its lip. Its opaque interior absorbs the seam.
    scallops=-.52*np.exp(-((z-.75)/.83)**2)-.31*np.exp(-((z+1.07)/.40)**2)
    contour=.43*z+scallops+.49*flow+.26*grit
    clots=field(.91*x+2.7*flow,1.02*z+1.4*folds,915)
    wisps=field(2.1*x+.89*clots,2.5*z+1.49*flow,396)
    return cloud.astype(np.float32), contour, clots, wisps, bank, d


def with_front(clear,x,contour,clots,wisps,offset):
    deep=x-(offset+contour)
    body=smooth(-.10,.09,deep)
    billow=np.clip(.45+.86*clots+.38*wisps,0,1)
    ribs=np.exp(-((clots+.26*wisps-.08)/.16)**2)
    edge=np.exp(-(np.maximum(0,deep)/.49)**1.3)
    dim=np.exp(-np.maximum(0,deep)/2.4)
    # Keep genuine ink-black shadow in the storm, with a cold silver boundary
    # only on exposed curls. Further inside, barely visible billows give it depth.
    interior=np.array((.002,.0035,.007))+billow[...,None]**2*np.array((.023,.035,.046))*dim[...,None]
    contour_light=(.035+.125*billow+.12*ribs)*edge
    interior+=contour_light[...,None]*np.array((.41,.58,.67))
    veil=np.exp(-((deep+.22)/.23)**2)*(.11+.22*billow)
    return (clear*(1-veil[...,None])*(1-body[...,None]) + interior*body[...,None]).astype(np.float32)


def set_pixels(image,rgb):
    values=np.empty((SKY_H,SKY_W,4),dtype=np.float32)
    values[:,:,:3]=rgb
    values[:,:,3]=1
    image.pixels.foreach_set(values.ravel())
    image.update()


def backdrop_images():
    x_axis=np.linspace(-SKY_EXTENT[0],SKY_EXTENT[0],SKY_W,dtype=np.float32)[None,:]
    z_axis=np.linspace(-SKY_EXTENT[1],SKY_EXTENT[1],SKY_H,dtype=np.float32)[:,None]
    skies=[np.empty((SKY_H,SKY_W,3),dtype=np.float32) for _ in range(2)]
    # Star cores and a few glinting mineral grains sit behind the advancing bank.
    radiance=np.zeros((SKY_H,SKY_W),dtype=np.float32)
    sparkles=random.Random(4107)
    for i in range(2800):
        wx,wz=sparkles.uniform(-12.8,12.8),sparkles.uniform(-4.2,4.2)
        if i<1000:
            wz=.11*wx+.12*math.sin(wx*.80-.25)-.11+sparkles.gauss(0,.31)
        px=round((wx/25.6+.5)*(SKY_W-1)); py=round((wz/8.4+.5)*(SKY_H-1))
        if 2<=px<SKY_W-2 and 2<=py<SKY_H-2:
            intensity=sparkles.uniform(.035,1.13)**3*(.45 if i>=1000 else .79)
            radiance[py,px]+=intensity
            radiance[py-1:py+2,px-1:px+2]+=intensity*.085
    for start in range(0,SKY_H,48):
        stop=min(SKY_H,start+48)
        x,z=np.broadcast_arrays(x_axis,z_axis[start:stop])
        clear,contour,clots,wisps,bank,d=sample_atmosphere(x,z)
        clear+=radiance[start:stop,:,None]*(1-.57*bank[...,None])*np.array((.84,.91,1.))
        for pixels,depth in zip(skies,(8.5,.83)):
            pixels[start:stop]=with_front(clear,x,contour,clots,wisps,depth)
    images=[]
    for state,rgb in zip(("Approach","Overtaken"),skies):
        im=bpy.data.images.new("Pressure field "+state,width=SKY_W,height=SKY_H,float_buffer=True)
        im.colorspace_settings.name="Non-Color"
        set_pixels(im,rgb)
        images.append(im)
    return images


def new_mesh(name,verts,faces,mat=None):
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.update()
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj


def rgb8(values):
    return tuple(((c/255+.055)/1.055)**2.4 if c>10 else c/3294.6 for c in values)


def metal(name,color,metallic=.56,rough=.46,worn=False,emission=0):
    material=bpy.data.materials.new(name)
    material.diffuse_color=(*rgb8(color),1)
    material.use_nodes=True
    graph=material.node_tree
    bsdf=graph.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value=material.diffuse_color
    bsdf.inputs["Metallic"].default_value=metallic
    bsdf.inputs["Roughness"].default_value=rough
    if worn:
        tex=graph.nodes.new("ShaderNodeTexNoise")
        tex.inputs["Scale"].default_value=18
        tex.inputs["Detail"].default_value=3.5
        ramp=graph.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position=.25
        ramp.color_ramp.elements[0].color=(*rgb8((72,64,47)),1)
        ramp.color_ramp.elements[1].position=.38
        ramp.color_ramp.elements[1].color=material.diffuse_color
        graph.links.new(tex.outputs["Fac"],ramp.inputs["Fac"])
        graph.links.new(ramp.outputs[0],bsdf.inputs["Base Color"])
        grit=graph.nodes.new("ShaderNodeBump")
        grit.inputs["Strength"].default_value=.16
        grit.inputs["Distance"].default_value=.0026
        graph.links.new(tex.outputs["Fac"],grit.inputs["Height"])
        graph.links.new(grit.outputs[0],bsdf.inputs["Normal"])
    if emission:
        bsdf.inputs["Emission Color"].default_value=material.diffuse_color
        bsdf.inputs["Emission Strength"].default_value=emission
    return material


air=bpy.data.materials.new("Two stages of the pressure front")
air.use_nodes=True
graph=air.node_tree
graph.nodes.clear()
tex=graph.nodes.new("ShaderNodeTexImage")
views=backdrop_images()
tex.image=views[0]
tex.extension="EXTEND"
em=graph.nodes.new("ShaderNodeEmission")
graph.links.new(tex.outputs["Color"],em.inputs["Color"])
graph.links.new(em.outputs[0],graph.nodes.new("ShaderNodeOutputMaterial").inputs["Surface"])
sx,sz=SKY_EXTENT
back=new_mesh("Obscured mineral sheet",[(-sx,8,-sz),(sx,8,-sz),(sx,8,sz),(-sx,8,sz)],[(0,1,2,3)],air)
uv=back.data.uv_layers.new()
for loop,coord in zip(back.data.loops,((0,0),(1,0),(1,1),(0,1))):
    uv.data[loop.index].uv=coord
back.visible_diffuse=False
back.visible_glossy=False
back.visible_shadow=False

shadow=metal("Carbon backing",(24,34,39),.48,.67,True)
petrol=metal("Milled blue-grey ribs",(51,68,71),.6,.54,True)
flange=metal("Bare rim alloy",(122,122,107),.79,.39,True)
rim=metal("Sensor lip",(156,135,92),.77,.3,True)
oxide=metal("Aged amber paint",(133,91,44),.37,.62,True)
baffle=metal("Receiver ceramic",(143,143,122),.26,.54,True)
mirror=[metal("Collector sector "+str(i),rgb,.71,.46,True) for i,rgb in enumerate(((45,58,63),(40,52,62),(56,65,67)))]
glow=metal("Warm rim return",(255,149,48),.14,.22,emission=3.8)
hot=metal("Last reflected star",(255,174,68),.08,.15,emission=13)
flag=metal("Bearing indicator",(160,103,45),.20,.4,emission=.46)


def tube(name,a,b,r,mat,n=10):
    a,b=Vector(a),Vector(b)
    bpy.ops.mesh.primitive_cylinder_add(vertices=n,radius=r,depth=(b-a).length,location=(a+b)*.5)
    obj=bpy.context.object
    obj.name=name
    obj.rotation_euler=(b-a).to_track_quat("Z","Y").to_euler()
    obj.data.materials.append(mat)
    return obj


def box(name,center,size,mat,rot=(0,0,0),bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=center)
    obj=bpy.context.object
    obj.name=name
    for v in obj.data.vertices:
        for i in range(3):
            v.co[i]*=size[i]
    obj.rotation_euler=rot
    obj.data.materials.append(mat)
    if bevel:
        mod=obj.modifiers.new("Battered edge radius","BEVEL")
        mod.width,mod.segments=bevel,2
        obj.modifiers.new("Panel normals","WEIGHTED_NORMAL")
    return obj


# Concave collector with separate sheet-metal petals. The camera sees its
# aperture obliquely, catching thin bright arcs above the dark curved cradle.
center=Vector((-1.32,0,.06))
normal=Vector((-.48,-.48,.74)).normalized()
major=Vector((normal.z,0,-normal.x)).normalized()
minor=normal.cross(major).normalized()
RADIUS=1.13
DEPTH=.36


def dish(r,a,extra=0):
    return center+major*(r*math.cos(a))+minor*(r*math.sin(a))+normal*((r/RADIUS)**2*DEPTH+extra)


def arc(name,r,a0,a1,extra,width,mat,steps):
    coords=[dish(r,a0+(a1-a0)*j/steps,extra) for j in range(steps+1)]
    data=bpy.data.curves.new(name,"CURVE")
    data.dimensions="3D"
    data.resolution_u=1
    data.bevel_depth=width
    data.bevel_resolution=2
    line=data.splines.new("POLY")
    line.points.add(len(coords)-1)
    for point,co in zip(line.points,coords):
        point.co=(*co,1)
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.data.materials.append(mat)


for petal in range(18):
    angle=petal*TAU/18
    grid,faces=[],[]
    for j in range(8):
        r=.061+j*(RADIUS-.061)/7
        for k in range(5):
            a=angle+.003+k*(TAU/18-.006)/4
            grid.append(dish(r,a))
    for j in range(7):
        for k in range(4):
            i=j*5+k
            faces.append((i,i+5,i+6,i+1))
    pane=new_mesh("Pressed reflector panel",grid,faces,mirror[petal%3])
    for face in pane.data.polygons:
        face.use_smooth=True
    if petal%3==0:
        for start,end in ((.39,.72),(.72,1.09)):
            tube("Aperture seam",dish(start,angle,.004),dish(end,angle,.004),.004,flange,6)
    for start,end in ((.10,.54),(.54,.88),(.88,1.13)):
        tube("Back bracing",dish(start,angle,-.068),dish(end,angle,-.055),.018,petrol,7)
        if petal%2==0:
            tube("Radial web",dish(start,angle,-.11),dish(end,angle+TAU/18,-.046),.010,shadow,6)
    tube("Folded lip",dish(RADIUS,angle,-.053),dish(RADIUS,angle,.011),.019,flange,8)
for r,depth,width,mat in ((.39,-.052,.027,shadow),(.81,-.051,.020,petrol),(1.076,-.052,.022,petrol),
                         (RADIUS,-.046,.033,shadow),(RADIUS,.0,.020,flange),(.73,.004,.006,petrol)):
    arc("Circular stiffener",r,0,TAU,depth,width,mat,100)
# Top edge carries a single small warm glint in both states. A broader soft
# strip supplies context so the highlight still reads at one or two phone pixels.
arc("Polished lip",RADIUS,-.10,.91,.015,.023,rim,24)
arc("Warm reflection",RADIUS,.14,.62,.022,.023,glow,17)
arc("Glint",RADIUS,.306,.399,.030,.031,hot,7)
focus=center+normal*1.18
for a in (.07,2.20,4.22):
    tube("Receiver leg",dish(1.052,a,.007),focus,.020,flange)
    tube("Receiver foot",dish(1.044,a),dish(1.044,a,.045),.041,shadow)
tube("Corrugated feed horn",focus-normal*.078,focus+normal*.045,.107,petrol,20)
for j in range(4):
    tube("Horn lip",focus+normal*(.050-j*.034),focus+normal*(.060-j*.034),.112-j*.009,flange,24)
tube("Receiver pin",focus+normal*.053,focus+normal*.19,.021,baffle)
# Heavy polar bearing mounts to the cropped diagonal truss rather than a
# terrestrial pedestal. Negative space between beams gives it scale.
hub=center-normal*.30
tube("Azimuth hub",hub,center+normal*.03,.18,petrol,32)
tube("Cast yoke",hub+Vector((-.22,-.03,.02)),hub+Vector((.22,-.03,.02)),.181,shadow,32)
for sign in (-1,1):
    pivot=hub+Vector((sign*.227,-.034,.02))
    tube("Trunnion cap",pivot,pivot+Vector((sign*.043,0,0)),.134,flange,20)
    tube("Bearing ring",pivot+Vector((sign*.044,0,0)),pivot+Vector((sign*.057,0,0)),.103,petrol,20)
    tube("Yoke arm",pivot+Vector((0,.06,0)),(-1.03+sign*.16,.42,-.67),.078,petrol,8)
box("Radial gearbox",(-1.05,.41,-.71),(.51,.41,.31),petrol,(.04,-.04,-.14),.038)
for j in range(6):
    box("Gearbox heatsink",(-1.27+j*.079,.16,-.70),(.034,.14,.27),shadow,(.04,-.04,-.14),.008)
chords=[]
for y,z in ((.13,-.83),(.55,-.84),(.28,-1.20)):
    start=Vector((-.83,y,z)); end=Vector((-4.52,y+.32,z-1.34))
    tube("Relay truss spar",start,end,.047,petrol,10)
    chords.append((start,end))
for j in range(9):
    for k in range(3):
        a,b=chords[k]; c,d=chords[(k+1)%3]
        tube("Truss lattice",a.lerp(b,j/9),c.lerp(d,(j+1)/9),.023,shadow,7)
        if j%2==0:
            tube("Truss cleat",a.lerp(b,j/9),c.lerp(d,j/9),.025,flange,7)
box("Cable junction",(-1.54,.34,-1.11),(.41,.31,.19),shadow,(0,-.34,0),.018)
box("Junction cover",(-1.54,.16,-1.11),(.37,.027,.14),petrol,(0,-.34,0),.012)
for side in (-1,1):
    tube("Flexible cable return",(-1.28,.23+side*.07,-.98),(-3.89,.42+side*.07,-1.94),.017,shadow)
for j in range(6):
    x=-2.74-j*.145
    z=-1.49-j*.054
    box("Thermal vane",(x,.33,z),(.062,.38,.20),petrol,(0,-.34,0),.009)
for j in range(3):
    box("Calibration key",(-1.26+j*.07,.126,-.70),(.028,.018,.061),flag)

# The dark dish is lit independently from the emissive far field. Keep shadow
# detail while preserving a single direction for the last warm reflection.
def area(name,position,target,color,energy,size):
    data=bpy.data.lights.new(name,"AREA")
    data.energy,data.color,data.size=energy,color,size
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    obj.location=position
    obj.rotation_euler=(Vector(target)-obj.location).to_track_quat("-Z","Y").to_euler()
    return data


sun=area("Distant low sun",(3.7,2.3,4.5),center,(1,.65,.31),750,1.9)
dust_fill=area("Dust return",(-3.1,-4,2),center,(.65,.81,1),218,4.4)
sky_fill=area("Cold backscatter",(1.5,2,1.8),center,(.58,.8,1),260,3.6)
scene.world.use_nodes=True
scene.world.node_tree.nodes["Background"].inputs["Color"].default_value=(.05,.08,.12,1)
scene.world.node_tree.nodes["Background"].inputs["Strength"].default_value=.20
bpy.ops.object.camera_add(location=(0,-12,0))
cam=bpy.context.object
cam.rotation_euler=Vector((0,1,0)).to_track_quat("-Z","Y").to_euler()
cam.data.type="ORTHO"
scene.camera=cam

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
scene.cycles.samples=8 if PREVIEW else 36
scene.cycles.seed=1304
scene.cycles.max_bounces=4
scene.cycles.use_denoising=True
scene.render.image_settings.color_mode="RGB"
scene.render.image_settings.file_format="PNG" if PREVIEW else "WEBP"
scene.render.image_settings.quality=88
scene.render.resolution_percentage=65 if PREVIEW else 100
scene.view_settings.view_transform="AgX"
comp=bpy.data.node_groups.new("Grazing rim light","CompositorNodeTree")
scene.compositing_node_group=comp
comp.interface.new_socket(name="Image",in_out="OUTPUT",socket_type="NodeSocketColor")
layers=comp.nodes.new("CompositorNodeRLayers")
bloom=comp.nodes.new("CompositorNodeGlare")
bloom.inputs["Type"].default_value="Fog Glow"
bloom.inputs["Threshold"].default_value=3.7
bloom.inputs["Size"].default_value=.14
bloom.inputs["Strength"].default_value=.25
comp.links.new(layers.outputs["Image"],bloom.inputs["Image"])
comp.links.new(bloom.outputs["Image"],comp.nodes.new("NodeGroupOutput").inputs["Image"])


def occlude_sun(settled):
    # The opaque front masks the direct reflection and part of the light that
    # the dust had scattered into the bowl. A cool metal edge remains visible.
    sun.energy=52 if settled else 750
    dust_fill.energy=74 if settled else 218
    sky_fill.energy=160 if settled else 260
    for mat,warm,cold,bright,dim in ((glow,(255,149,48),(95,110,115),3.8,.18),
                                    (hot,(255,174,68),(120,137,142),13,.26)):
        surface=mat.node_tree.nodes["Principled BSDF"]
        tint=(*rgb8(cold if settled else warm),1)
        surface.inputs["Base Color"].default_value=tint
        surface.inputs["Emission Color"].default_value=tint
        surface.inputs["Emission Strength"].default_value=dim if settled else bright


def render(directory):
    products=[]
    for phone in (False,True):
        width,height,span,x,z=(1350,150,15.3,-.08,.39) if phone else (1440,600,9.5,-.06,-.10)
        scene.render.resolution_x,scene.render.resolution_y=width,height
        cam.location=(x,-12,z)
        cam.data.ortho_scale=span
        for state,appearance in ((0,"-approach"),(1,"")):
            tex.image=views[state]
            occlude_sun(state==1)
            name="pressure-line"+appearance+("-phone" if phone else "")+(".png" if PREVIEW else ".webp")
            product=directory/name
            scene.render.filepath=str(product)
            if "FINISHED" not in bpy.ops.render.render(write_still=True) or not product.stat().st_size:
                raise RuntimeError("Render failed for "+product.name)
            products.append(product)
    return products


if PREVIEW:
    out=ROOT/"kibitz-runs/art-preview/pressure-line"
    out.mkdir(parents=True,exist_ok=True)
    render(out)
else:
    with tempfile.TemporaryDirectory(prefix=".pressure-build-",dir=ASSETS) as staging:
        stage=Path(staging)
        products=render(stage)
        previous={}
        installed=[]
        for src in products:
            dst=ASSETS/src.name
            if dst.exists():
                previous[dst]=stage/(dst.name+".previous")
                shutil.copy2(dst,previous[dst])
        try:
            for src in products:
                dst=ASSETS/src.name
                src.replace(dst)
                installed.append(dst)
        except OSError:
            for dst in reversed(installed):
                if dst in previous:
                    previous[dst].replace(dst)
                else:
                    dst.unlink()
            raise
