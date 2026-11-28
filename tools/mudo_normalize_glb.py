"""Normalize a GLB mesh to canonical glTF furniture orientation & real-world meters.

Canonical convention (matches Three.js / RoomPlan / room3d.js):
  - Front of furniture faces glTF +Z (Blender -Y)
  - Width along X, Depth along glTF Z (Blender Y), Height along glTF Y (Blender Z)
  - Centered in X and Z, resting cleanly on floor Y = 0
  - Uniformly scaled to exact real-world Mudo width (meters)

Usage:
  /opt/homebrew/bin/blender -b --python mudo_normalize_glb.py -- \
      --in raw.glb --out canonical.glb --yaw-deg -90 --target-width 2.15 --meta-out meta.json
"""
import sys
import os
import json
import math
import argparse
import bpy
from mathutils import Vector, Matrix

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
ap = argparse.ArgumentParser()
ap.add_argument("--in", dest="inp", required=True)
ap.add_argument("--out", required=True)
ap.add_argument("--yaw-deg", type=float, default=-90.0, help="Rotation around Blender Z axis in degrees (+X -> -Y is -90)")
ap.add_argument("--target-width", type=float, default=0.0, help="Target width along X in meters (0 = keep scale)")
ap.add_argument("--meta-out", default="")
args = ap.parse_args(argv)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=args.inp)

meshes = [o for o in scene.objects if o.type == "MESH"]
if not meshes:
    raise RuntimeError(f"No mesh in {args.inp}")

# Create root wrapper and apply yaw rotation
root = bpy.data.objects.new("CanonicalRoot", None)
scene.collection.objects.link(root)
for o in list(scene.objects):
    if o is not root and o.parent is None:
        o.parent = root
        o.matrix_parent_inverse = root.matrix_world.inverted()

root.rotation_euler = (0.0, 0.0, math.radians(args.yaw_deg))
bpy.context.view_layer.update()

def world_bbox():
    mn = Vector((1e9, 1e9, 1e9))
    mx = Vector((-1e9, -1e9, -1e9))
    for obj in meshes:
        for c in obj.bound_box:
            wc = obj.matrix_world @ Vector(c)
            mn.x = min(mn.x, wc.x); mn.y = min(mn.y, wc.y); mn.z = min(mn.z, wc.z)
            mx.x = max(mx.x, wc.x); mx.y = max(mx.y, wc.y); mx.z = max(mx.z, wc.z)
    return mn, mx

mn, mx = world_bbox()
dims = mx - mn
scale = (args.target_width / max(dims.x, 1e-5)) if args.target_width > 0 else 1.0
root.scale = (scale, scale, scale)
bpy.context.view_layer.update()

mn, mx = world_bbox()
center = (mn + mx) * 0.5
root.location = (-center.x, -center.y, -mn.z)
bpy.context.view_layer.update()

mn, mx = world_bbox()
final_dims = mx - mn

# Export clean GLB with original PBR textures intact
os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=args.out,
    export_format="GLB",
    export_apply=True,
    export_texcoords=True,
    export_normals=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
)

# Verify stats
total_verts = sum(len(o.data.vertices) for o in meshes)
total_tris = 0
for o in meshes:
    o.data.calc_loop_triangles()
    total_tris += len(o.data.loop_triangles)

meta = {
    "in": args.inp,
    "out": args.out,
    "bytes": os.path.getsize(args.out),
    "yawDeg": args.yaw_deg,
    "vertices": total_verts,
    "triangles": total_tris,
    # glTF coordinates: X=width, Y=height (Blender Z), Z=depth (Blender Y)
    "gltfDims_m": {
        "w": round(final_dims.x, 4),
        "h": round(final_dims.z, 4),
        "d": round(final_dims.y, 4),
    },
    "gltfMinY": round(mn.z, 5),
    "valid": total_verts > 10 and final_dims.x > 0.05,
}
if args.meta_out:
    with open(args.meta_out, "w") as f:
        json.dump(meta, f, indent=2)
print("NORMALIZED_GLB", json.dumps(meta))
