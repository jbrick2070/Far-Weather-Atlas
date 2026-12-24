"""Bake a seated WebGL audition from a local Meshy GLB and Tatami base color.

blender -b --factory-startup --python-exit-code 1 -P tools/art/recorder_asset.py -- \
    --low-poly recorder.glb --basecolor enamel.png --output recorder-surface.js

The seat looks down -Z. After yaw correction, recorder-local +X is right,
+Y is up and +Z faces the pilot. --base is the centre of the mounting foot.
The source is scaled uniformly. Pass --regions FILE.json to replace the sample
paint layout with an ordered array of normalized local bounding boxes, e.g.
[{"material":"brass","min":[0.80,0.2,0.3],"max":[1,0.66,0.78]}].
Later boxes win. An empty list paints the entire object in enamel.
"""
import argparse
import base64
import hashlib
import json
import math
from pathlib import Path
import sys
import tempfile

import bpy
import numpy as np
from mathutils import Matrix


def options():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--low-poly", required=True, type=Path)
    parser.add_argument("--basecolor", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--regions", type=Path)
    parser.add_argument("--report", type=Path)
    parser.add_argument("--size", choices=(512, 1024), type=int, default=1024)
    parser.add_argument("--quality", type=int, default=86)
    parser.add_argument("--triangles", type=int, default=4500)
    parser.add_argument("--uv", choices=("auto", "keep", "unwrap"), default="auto")
    parser.add_argument("--width", type=float, default=.303, help="Overall width in metres")
    parser.add_argument("--base", type=float, nargs=3, default=(-1.07, -.532, -1.49))
    parser.add_argument("--seat-yaw", type=float, default=math.degrees(.49))
    parser.add_argument("--yaw", type=float, default=0, help="GLB correction around +Y in degrees")
    parser.add_argument("--pitch", type=float, default=0)
    parser.add_argument("--roll", type=float, default=0)
    parser.add_argument("--tile", type=float, default=1.7, help="Enamel repeats per model width")
    args = parser.parse_args(sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else [])
    if not (1 <= args.triangles <= 6000 and 1 <= args.quality <= 100):
        parser.error("Choose 1–6000 triangles and quality 1–100.")
    if not (0 < args.width < 2 and 0 < args.tile < 100 and np.isfinite(
            [*args.base, args.seat_yaw, args.yaw, args.roll, args.pitch]).all()):
        parser.error("Invalid dimensions, orientation or placement.")
    if args.output.suffix != ".js" or (args.report and args.report.suffix != ".json"):
        parser.error("Use .js for the output and .json for the optional report.")
    if args.report and args.regions and args.report.resolve() == args.regions.resolve():
        parser.error("Use a separate report path.")
    return args


def read_glb(args):
    if not bpy.app.background:
        raise RuntimeError("Run in Blender background mode.")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    with args.low_poly.open("rb") as f:
        if f.read(4) != b"glTF":
            raise ValueError("Expected a binary glTF file.")
    bpy.ops.import_scene.gltf(filepath=str(args.low_poly.resolve()), merge_vertices=True)
    meshes = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.data.polygons]
    if not meshes:
        raise ValueError("No surface in the GLB.")
    bpy.ops.object.select_all(action="DESELECT")
    for obj in meshes:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    obj = bpy.context.object
    matrix = obj.matrix_world.copy()
    obj.parent = None
    obj.matrix_world = Matrix.Identity(4)
    obj.data.transform(matrix)
    obj.data.update()
    before = len(obj.data.loop_triangles)
    if before > args.triangles:
        reduce = obj.modifiers.new("Recorder silhouette", "DECIMATE")
        reduce.use_collapse_triangulate = True
        reduce.ratio = max(.00001, (args.triangles - 1) / before)
        bpy.ops.object.modifier_apply(modifier=reduce.name)
    mesh = obj.data
    mesh.calc_loop_triangles()
    if not 0 < len(mesh.loop_triangles) <= args.triangles:
        raise ValueError("Decimation missed the triangle budget. Inspect disconnected parts.")
    return mesh, before


def rotation(degrees, axis):
    return np.array(Matrix.Rotation(math.radians(degrees), 3, axis), dtype=np.float64)


def coordinates(mesh, args):
    positions = np.array([v.co[:] for v in mesh.vertices], dtype=np.float64)
    ids = np.array([t.vertices[:] for t in mesh.loop_triangles])
    # Blender Z-up to the game's Y-up, followed by the artist's basis correction.
    basis = rotation(args.yaw, "Y") @ rotation(args.pitch, "X") @ rotation(args.roll, "Z") @ rotation(-90, "X")
    local = positions @ basis.T
    lo, hi = local.min(axis=0), local.max(axis=0)
    if not np.isfinite(local).all() or (hi-lo).min() < 1e-7:
        raise ValueError("Expected a finite, three-dimensional recorder.")
    normalized = (local-lo) / (hi-lo)
    local -= ((lo[0]+hi[0])/2, lo[1], (lo[2]+hi[2])/2)
    local *= args.width / (hi[0]-lo[0])
    world = (local @ rotation(args.seat_yaw, "Y").T + args.base).astype("<f4")
    # Keep these in sync with texturedRecorder() in vr.js. Fail here so a
    # misplaced build doesn't silently fall back when loaded in the headset.
    if not np.all((world >= [-1.6,-.87,-2.0]) & (world <= [-.87,.05,-1.1])):
        raise ValueError("Recorder misses the left sill. Adjust --width or --base.")
    a,b,c = world[ids].transpose(1,0,2)
    area = np.linalg.norm(np.cross(b-a, c-a), axis=1)
    if not np.all(area > 1e-12):
        raise ValueError("Degenerate triangles or non-finite positions after packing.")

    # Smooth small facets, keeping harder breaks at the glass and housing.
    a,b,c = local[ids].transpose(1,0,2)
    normals = np.cross(b-a, c-a)
    average = np.zeros_like(local)
    for corners in ids.T:
        np.add.at(average, corners, normals)
    average /= np.maximum(1e-15, np.linalg.norm(average, axis=1, keepdims=True))
    normals /= np.linalg.norm(normals, axis=1, keepdims=True)
    smooth = np.where((average[ids]*normals[:,None]).sum(axis=2, keepdims=True) > .72,
                      average[ids], normals[:,None])
    return world[ids], normalized[ids], smooth, np.ptp(local, axis=0)


def rasterize(uv, size):
    """Return covered texel centres and their barycentric coordinates."""
    face = np.full((size,size), -1, dtype=np.int32)
    weight = np.zeros((size,size,3), dtype=np.float32)
    overlap = 0
    pixels = uv*size-.5
    low = np.maximum(np.ceil(pixels.min(axis=1)).astype(int), 0)
    high = np.minimum(np.floor(pixels.max(axis=1)).astype(int)+1, size)
    for index, (a,b,c) in enumerate(pixels):
        x0,y0 = low[index]
        x1,y1 = high[index]
        if x0 >= x1 or y0 >= y1:
            continue
        ux,uy = b-a
        vx,vy = c-a
        det = ux*vy-uy*vx
        dx = np.arange(x0,x1)-a[0]
        dy = np.arange(y0,y1)[:,None]-a[1]
        s = (dx*vy-dy*vx)/det
        t = (dy*ux-dx*uy)/det
        inside = (s>=0) & (t>=0) & (s+t<=1)
        block = face[y0:y1,x0:x1]
        overlap += np.sum((block>=0) & (s>.0001) & (t>.0001) & (s+t<.9999))
        block[inside] = index
        weights = weight[y0:y1,x0:x1]
        weights[inside] = np.stack((1-s[inside]-t[inside],s[inside],t[inside]), axis=1)
    mask = face>=0
    count = int(mask.sum())
    if not count or overlap > count*.005:
        raise ValueError(f"UV overlap at {overlap} of {count} texels.")
    return face[mask], weight[mask], mask, int(overlap)


def layout(mesh, args):
    def check():
        layer = mesh.uv_layers.active
        if layer is None:
            raise ValueError("Missing UV layer.")
        data = np.array([loop.uv[:] for loop in layer.data])
        uv = data[np.array([tri.loops[:] for tri in mesh.loop_triangles])]
        if not np.isfinite(uv).all() or uv.min() < -.0001 or uv.max() > 1.0001:
            raise ValueError("UVs outside the unit square.")
        uv = uv.clip(0,1).astype("<f4")
        u,v = (uv[:,1:]-uv[:,:1]).transpose(1,0,2)
        if np.any(np.abs(u[:,0]*v[:,1]-u[:,1]*v[:,0]) < 1e-12):
            raise ValueError("Collapsed UV triangle.")
        return uv, *rasterize(uv,args.size)

    if args.uv != "unwrap":
        try:
            return "source", *check()
        except ValueError as error:
            if args.uv == "keep":
                raise
            print(f"{error} Repacking the recorder UVs.")
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(55), margin_method="ADD",
                             island_margin=3/args.size, correct_aspect=False)
    bpy.ops.object.mode_set(mode="OBJECT")
    mesh.calc_loop_triangles()
    return "smart-project", *check()


def texture_pixels(path):
    image = bpy.data.images.load(str(path.resolve()), check_existing=False)
    image.colorspace_settings.name = "Non-Color"  # Work directly with display RGB.
    w,h = image.size
    if not w or not h:
        raise ValueError("Empty base color.")
    data = np.empty(w*h*4,dtype=np.float32)
    image.pixels.foreach_get(data)
    return data.reshape(h,w,4)[:,:,:3]


PALETTE = {"brass": (.73,.47,.24), "paper": (.92,.82,.65), "rubber": (.09,.11,.12),
           "ink": (.10,.075,.063), "ivory": (.98,.87,.64), "steel": (.43,.48,.49)}

# Regions measured against the approved low-poly recorder. These simple
# box masks leave the moving stylus and pressure traces for the game.
REGIONS = [
    {"material":"rubber","min":[0,0,0],"max":[1,.075,1]},
    {"material":"brass","min":[.164,.27,.355],"max":[.832,.697,.735]},
    {"material":"brass","min":[.90,.28,.23],"max":[1,.66,.72]},
    {"material":"brass","min":[.036,.458,.185],"max":[.16,.87,.65]},
    {"material":"paper","min":[.276,.185,.344],"max":[.726,.676,1]},
    {"material":"rubber","min":[.356,.793,.18],"max":[.694,1,.366]},
]


def instruments(rgb, p, extent):
    x,y,z = ((p-[.5,0,.5])*extent*1000).T
    # The face of the dial is recessed behind a raised brass lip.
    r = np.hypot(x-8,y-202)
    face = (y>=201)&(z>-59)&(z<-38)
    rgb[face & (r<40)] = PALETTE["brass"]
    rgb[face & (r<36)] = PALETTE["ivory"]
    a = np.arctan2(x-8,y-202)
    major = np.abs(np.cos(6*a))>.943
    ticks = (np.abs(np.sin(12*a))<.43)&(r>np.where(major,25,30))
    rgb[face & (r<35) & ticks] = PALETTE["ink"]
    rgb[face & (r<9)] = PALETTE["brass"]

    # Print the ruling over the curve of the paper. Its unmarked central
    # band accepts the live pen geometry in both success and rescue states.
    chart = (np.abs(x)<66)&(y>51)&(y<166)&(z>-44)
    travel = y*.88 - z*.48
    rgb[chart & (travel%12<1.7)] *= .85
    holes = chart & (np.abs(np.abs(x)-61)<2.35) & (travel%12<4)
    rgb[holes] = PALETTE["ink"]


def paint(p, n, tile, extent, args):
    # Project enamel in local space. UV seams then have the same scale and
    # orientation on both sides, even after re-packing a decimated mesh.
    h,w = tile.shape[:2]
    coords = p*extent/args.width*args.tile
    weights = np.abs(n)**4
    rgb = np.zeros_like(p)
    for axis, (u,v) in enumerate(((2,1),(0,2),(0,1))):
        px = np.floor(coords[:,u]*w).astype(int)%w
        py = np.floor(coords[:,v]*h).astype(int)%h
        rgb += weights[:,axis,None]*tile[py,px]
    rgb /= weights.sum(axis=1,keepdims=True)
    # The green shell absorbs much of the light in the cabin. A mild warm
    # lift retains its surface variation at the scale of a headset display.
    rgb = rgb*.86 + .14*rgb.mean(axis=1,keepdims=True) + [.088,.082,.080]
    enamel = rgb.copy()
    metal = np.zeros(len(p), dtype=bool)
    regions = json.loads(args.regions.read_text(encoding="utf-8-sig")) if args.regions else REGIONS
    for region in regions:
        lo,hi = np.asarray(region["min"]),np.asarray(region["max"])
        if lo.shape != (3,) or hi.shape != (3,) or not np.all((lo>=0)&(lo<hi)&(hi<=1)):
            raise ValueError("Paint regions must be normalized XYZ boxes.")
        material = region["material"]
        selected = np.all((p>=lo)&(p<=hi),axis=1)
        rgb[selected] = enamel[selected] if material=="enamel" else PALETTE[material]
        metal[selected] = material in ("brass","steel")
    if not args.regions:
        instruments(rgb,p,extent)

    light = np.clip(n @ [-.49,.68,.54],0,1)
    fill = np.clip(n @ [.80,.20,.45],0,1)
    spec = np.clip(n @ [-.23,.39,.89],0,1)**24
    rgb *= .53+.47*light[:,None]+.16*fill[:,None]
    rgb += ((.07+.34*metal)*spec)[:,None]*np.array([1,.87,.65])
    return np.clip(rgb,0,1)


def encode_image(rgb,mask,args):
    # Dilate the edge colors before compression so mipmaps don't have black seams.
    size = args.size
    atlas = np.empty((size,size,4),dtype=np.float32)
    atlas[:] = [.13,.22,.22,1]
    atlas[mask,:3] = rgb
    for _ in range(6):
        before = mask.copy()
        for axis in (0,1):
            for delta in (-1,1):
                new = ~mask & np.roll(before,delta,axis)
                atlas[new] = np.roll(atlas,delta,axis)[new]
                mask |= new
    display = atlas[:,:,:3]
    display[:] = np.where(display<=.04045, display/12.92, ((display+.055)/1.055)**2.4)
    image = bpy.data.images.new("Recorder surface",size,size,alpha=False,float_buffer=True)
    image.pixels.foreach_set(atlas.ravel())
    image.update()
    scene = bpy.context.scene
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.render.dither_intensity = 0
    settings = scene.render.image_settings
    settings.file_format, settings.color_mode, settings.quality = "WEBP", "RGB", args.quality
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp)/"atlas.webp"
        image.save_render(str(path),scene=scene)
        return path.read_bytes()


def export(args):
    mesh,before = read_glb(args)
    source,uv,faces,weights,mask,overlap = layout(mesh,args)
    world,local,normals,extent = coordinates(mesh,args)
    point = np.einsum("ij,ijk->ik",weights,local[faces])
    normal = np.einsum("ij,ijk->ik",weights,normals[faces])
    normal /= np.linalg.norm(normal,axis=1,keepdims=True)
    rgb = paint(point,normal,texture_pixels(args.basecolor),extent,args)
    if not np.isfinite(rgb).all():
        raise ValueError("Non-finite texels in the shaded atlas.")
    atlas = encode_image(rgb,mask.copy(),args)
    if atlas[:4] != b"RIFF" or atlas[8:12] != b"WEBP":
        raise ValueError("Failed to encode a WebP atlas.")
    # Blender images start at the bottom. Browser image uploads start at the top.
    uv[:,:,1] = 1-uv[:,:,1]
    vertices = np.concatenate((world,uv),axis=2).astype("<f4")
    bounds = {"min":world.min(axis=(0,1)).tolist(),"max":world.max(axis=(0,1)).tolist()}
    package = {"version":1, "stride":5, "triangles":len(vertices), "bounds":bounds,
               "vertices":base64.b64encode(vertices.tobytes()).decode("ascii"),
               "texture":"data:image/webp;base64,"+base64.b64encode(atlas).decode("ascii")}
    script = ("// Built with tools/art/recorder_asset.py. Float32 LE XYZUV, top-left UV origin.\n"
              "window.RecorderSurface = Object.freeze("+json.dumps(package,separators=(",",":"))+");\n")
    report = {
        "version":1, "blender":bpy.app.version_string, "originalTriangles":before,
        "triangles":len(vertices), "worldBounds":bounds, "localMetres":extent.tolist(),
        "base":args.base, "seatYaw":args.seat_yaw, "correctionDegrees":[args.yaw,args.pitch,args.roll],
        "uvSource":source, "uvMin":uv.min(axis=(0,1)).tolist(), "uvMax":uv.max(axis=(0,1)).tolist(),
        "coverage":float(mask.mean()), "overlapTexels":overlap, "atlasSize":args.size,
        "textureBytes":len(atlas), "scriptBytes":len(script), "quality":args.quality, "tile":args.tile,
        "inputSHA256":{key:hashlib.sha256(path.read_bytes()).hexdigest()
                       for key,path in (("lowPoly",args.low_poly),("basecolor",args.basecolor),("regions",args.regions)) if path},
    }
    print(json.dumps(report,indent=2))
    if len(script)>512*1024:
        raise ValueError("Package exceeds 512 KiB. Lower --triangles, --size or --quality.")
    args.output.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.TemporaryDirectory(dir=args.output.parent) as folder:
        stage = Path(folder)/"recorder.js"
        stage.write_text(script,encoding="ascii",newline="\n")
        stage.replace(args.output)
    if args.report:
        args.report.parent.mkdir(parents=True,exist_ok=True)
        args.report.write_text(json.dumps(report,indent=2)+"\n",encoding="utf-8")


if __name__ == "__main__":
    export(options())
