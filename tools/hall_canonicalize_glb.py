#!/usr/bin/env python3
"""
Pure-Python GLB 2.0 Canonicalizer & 4-Angle Orthographic Orientation Verifier (ZERO Blender).

Normalizes any raw speridlabs/idol/max GLB into Three.js / RoomPlan canonical convention:
  - +Y up, grounded flush at floor Y = 0.0000
  - Centered in X and Z (centerX = 0, centerZ = 0)
  - Front facing +Z via CanonicalRoot Y-rotation (idol/max outputs +X front -> yaw_deg = -90)
  - Scaled cleanly to real-world target dimensions (uniform scale, with optional aspect guard
    so rawWideX === wantWideX and room3d.js never applies a spurious 90-degree rotation!)
  - Preserves 100% of embedded PBR textures, materials, normals, UVs, and indices bit-for-bit.
  - Also renders a fast 4-view (Front +Z, 3/4 Front-Left, Right +X, Back -Z) wireframe/shaded
    verification PNG using pure numpy + cv2 so orientation can be visually audited in <0.5s!
"""
import argparse
import json
import math
import struct
from pathlib import Path

import cv2
import numpy as np

COMP_DTYPE = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
TYPE_NCOMP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}


def read_glb(path: Path):
    data = path.read_bytes()
    magic, ver, length = struct.unpack_from("<4sII", data, 0)
    if magic != b"glTF" or ver != 2:
        raise ValueError(f"Not a valid GLB 2.0 file: {path} (magic={magic}, ver={ver})")
    off = 12
    jchunk = None
    bchunk = b""
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        off += 8
        chunk = data[off : off + clen]
        off += clen
        if ctype == 0x4E4F534A:  # JSON
            jchunk = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:  # BIN
            bchunk = chunk
    if jchunk is None:
        raise ValueError(f"GLB missing JSON chunk: {path}")
    return jchunk, bchunk


def write_glb(path: Path, jchunk: dict, bchunk: bytes):
    jb = json.dumps(jchunk, separators=(",", ":")).encode("utf-8")
    jpad = (4 - (len(jb) % 4)) % 4
    jb += b" " * jpad
    bpad = (4 - (len(bchunk) % 4)) % 4
    bb = bchunk + (b"\x00" * bpad)
    total = 12 + 8 + len(jb) + (8 + len(bb) if bb else 0)
    header = struct.pack("<4sII", b"glTF", 2, total)
    out = bytearray(header)
    out += struct.pack("<II", len(jb), 0x4E4F534A)
    out += jb
    if bb:
        out += struct.pack("<II", len(bb), 0x004E4942)
        out += bb
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(bytes(out))


def quat_to_mat4(q):
    x, y, z, w = q
    return np.array([
        [1 - 2*(y*y + z*z), 2*(x*y - z*w),     2*(x*z + y*w),     0.0],
        [2*(x*y + z*w),     1 - 2*(x*x + z*z), 2*(y*z - x*w),     0.0],
        [2*(x*z - y*w),     2*(y*z + x*w),     1 - 2*(x*x + y*y), 0.0],
        [0.0,               0.0,               0.0,               1.0],
    ], dtype=np.float64)


def node_local_mat(node):
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape(4, 4).T
    M = np.eye(4, dtype=np.float64)
    if "translation" in node:
        M[:3, 3] = node["translation"]
    if "rotation" in node:
        M = M @ quat_to_mat4(node["rotation"])
    if "scale" in node:
        S = np.diag([*node["scale"], 1.0])
        M = M @ S
    return M


def read_accessor(jchunk, bchunk, acc_idx):
    acc = jchunk["accessors"][acc_idx]
    bv = jchunk["bufferViews"][acc["bufferView"]]
    dt = np.dtype(COMP_DTYPE[acc["componentType"]])
    ncomp = TYPE_NCOMP[acc["type"]]
    count = acc["count"]
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", 0)
    item_bytes = dt.itemsize * ncomp
    if stride and stride != item_bytes:
        arr = np.empty((count, ncomp), dtype=dt)
        for i in range(count):
            off = base + i * stride
            arr[i] = np.frombuffer(bchunk, dtype=dt, count=ncomp, offset=off)
        return arr if ncomp > 1 else arr.reshape(-1)
    arr = np.frombuffer(bchunk, dtype=dt, count=count * ncomp, offset=base)
    return arr.reshape((count, ncomp)) if ncomp > 1 else arr


def collect_world_geometry(jchunk, bchunk):
    """Return list of (verts_world [N,3], tris [M,3] or None) across default scene."""
    scenes = jchunk.get("scenes", [])
    sidx = jchunk.get("scene", 0)
    roots = scenes[sidx].get("nodes", []) if scenes else []
    nodes = jchunk.get("nodes", [])
    meshes = jchunk.get("meshes", [])
    out = []

    def walk(ni, parent_M):
        nd = nodes[ni]
        M = parent_M @ node_local_mat(nd)
        if "mesh" in nd:
            mesh = meshes[nd["mesh"]]
            for pr in mesh.get("primitives", []):
                pos = read_accessor(jchunk, bchunk, pr["attributes"]["POSITION"]).astype(np.float64)
                pos_w = pos @ M[:3, :3].T + M[:3, 3]
                tris = None
                if "indices" in pr:
                    idx = read_accessor(jchunk, bchunk, pr["indices"]).astype(np.int32)
                    if len(idx) >= 3:
                        tris = idx[: (len(idx) // 3) * 3].reshape(-1, 3)
                out.append((pos_w, tris))
        for ch in nd.get("children", []):
            walk(ch, M)

    for r in roots:
        walk(r, np.eye(4, dtype=np.float64))
    return out


def rot_y_mat(deg):
    rad = math.radians(deg)
    c, s = math.cos(rad), math.sin(rad)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def render_4view_preview(verts, tris, out_png: Path, title: str):
    """Fast shaded 4-view orthographic preview (Front +Z, 3/4 Front-Left, Right +X, Back -Z) via cv2."""
    # Subsample triangles for super-fast painter's algorithm rendering (~8000 tris max)
    if tris is None or len(tris) == 0:
        return
    step = max(1, len(tris) // 8000)
    t = tris[::step]
    v0, v1, v2 = verts[t[:, 0]], verts[t[:, 1]], verts[t[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    fn_len = np.linalg.norm(fn, axis=1, keepdims=True)
    fn = fn / np.maximum(fn_len, 1e-9)
    centroids = (v0 + v1 + v2) / 3.0

    mn, mx = verts.min(axis=0), verts.max(axis=0)
    center = (mn + mx) * 0.5
    span = float(np.max(mx - mn)) * 1.18

    # Camera views: (label, az_deg looking FROM direction, elev_deg)
    # Front (+Z) means camera sits at +Z looking toward origin -> az=0
    views = [
        ("Front (+Z)", 0.0, 14.0),
        ("3/4 Front-Left", -35.0, 22.0),
        ("Side (+X)", 90.0, 14.0),
        ("Back (-Z)", 180.0, 14.0),
    ]
    W, H = 360, 360
    panels = []
    light_dir = np.array([0.45, 0.78, 0.52], dtype=np.float64)
    light_dir /= np.linalg.norm(light_dir)

    for label, az_deg, el_deg in views:
        img = np.full((H, W, 3), 246, dtype=np.uint8)
        az = math.radians(az_deg)
        el = math.radians(el_deg)
        # Camera basis: cam forward (from origin to cam)
        cam_dir = np.array([math.sin(az) * math.cos(el), math.sin(el), math.cos(az) * math.cos(el)])
        right = np.cross(np.array([0.0, 1.0, 0.0]), cam_dir)
        right /= max(np.linalg.norm(right), 1e-9)
        up = np.cross(cam_dir, right)

        rel = verts - center
        px = rel @ right
        py = rel @ up
        pz = (centroids - center) @ cam_dir  # larger = closer to camera

        # Draw ground plane Y=0 grid indicator
        scale = (W * 0.80) / max(span, 1e-5)
        sx = (px * scale + W * 0.5).astype(np.int32)
        sy = (-py * scale + H * 0.54).astype(np.int32)

        # Draw canonical +Z arrow in red on floor (from 0,0,0 to 0,0,span*0.42)
        def proj_pt(pt3):
            r = pt3 - center
            return (int(r @ right * scale + W * 0.5), int(-(r @ up) * scale + H * 0.54))

        # Back-to-front painter's sort
        order = np.argsort(pz)
        # Simple lambert shading in world space
        lambert = np.clip(0.32 + 0.68 * np.abs(fn @ light_dir), 0.25, 0.98)

        # Draw back-to-front
        for idx in order:
            tri = t[idx]
            pts = np.array([[sx[tri[0]], sy[tri[0]]], [sx[tri[1]], sy[tri[1]]], [sx[tri[2]], sy[tri[2]]]], dtype=np.int32)
            # Quick backface/tiny cull
            v = int(lambert[idx] * 215)
            col = (int(v * 0.88), int(v * 0.92), int(v))  # warm stone gray BGR
            cv2.fillConvexPoly(img, pts, col)

        # Draw +Z front indicator arrow on floor y=0
        p0 = proj_pt(np.array([0.0, 0.0, 0.0]))
        pz_tip = proj_pt(np.array([0.0, 0.0, max(0.3, (mx[2] - mn[2]) * 0.65)]))
        cv2.arrowedLine(img, p0, pz_tip, (30, 50, 235), 3, tipLength=0.28)
        cv2.putText(img, "+Z", (pz_tip[0] + 4, pz_tip[1] - 4), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (20, 30, 220), 2, cv2.LINE_AA)

        cv2.rectangle(img, (0, 0), (W, 30), (28, 32, 38), -1)
        cv2.putText(img, label, (10, 21), cv2.FONT_HERSHEY_SIMPLEX, 0.56, (255, 255, 255), 1, cv2.LINE_AA)
        panels.append(img)

    strip = np.hstack(panels)
    banner = np.full((36, strip.shape[1], 3), 20, dtype=np.uint8)
    dims = mx - mn
    txt = f"{title} | dims (W x H x D): {dims[0]:.2f} x {dims[1]:.2f} x {dims[2]:.2f} m | minY={mn[1]:.4f}"
    cv2.putText(banner, txt, (12, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (240, 240, 240), 1, cv2.LINE_AA)
    out = np.vstack([banner, strip])
    out_png.parent.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(out_png), out)


def canonicalize_glb(inp: Path, out: Path, yaw_deg: float, target_w: float, target_d: float, target_h: float, preview_png: Path | None = None, title: str = "", fit_exact: bool = False):
    jchunk, bchunk = read_glb(inp)
    geom = collect_world_geometry(jchunk, bchunk)
    if not geom:
        raise RuntimeError(f"No mesh geometry in {inp}")

    all_verts = np.vstack([v for v, _ in geom])
    all_tris = []
    v_off = 0
    for v, tr in geom:
        if tr is not None:
            all_tris.append(tr + v_off)
        v_off += len(v)
    tris = np.vstack(all_tris) if all_tris else None

    R = rot_y_mat(yaw_deg)
    v_rot = all_verts @ R.T
    mn = v_rot.min(axis=0)
    mx = v_rot.max(axis=0)
    dims = mx - mn  # [dimX, dimY, dimZ] after yaw

    if fit_exact and target_w > 0 and target_d > 0 and target_h > 0:
        sx = target_w / max(float(dims[0]), 1e-5)
        sy = target_h / max(float(dims[1]), 1e-5)
        sz = target_d / max(float(dims[2]), 1e-5)
    else:
        # Uniform scale to target width along X (or target_h if target_w == 0)
        if target_w > 0:
            s = target_w / max(float(dims[0]), 1e-5)
        elif target_h > 0:
            s = target_h / max(float(dims[1]), 1e-5)
        else:
            s = 1.0
        sx, sy, sz = s, s, s

        # Aspect guard for room3d.js normalizeAndScaleModel():
        # room3d.js checks (wantWideX = itemW >= itemD) vs (rawWideX = size.x >= size.z)
        # and adds +90 deg rotation if they disagree! Keep them guaranteed in agreement
        # with minimal aspect nudge (<12% if needed, or exact fit if target_d provided).
        if target_w > 0 and target_d > 0:
            want_wide_x = target_w >= target_d
            cur_w = float(dims[0]) * sx
            cur_d = float(dims[2]) * sz
            raw_wide_x = cur_w >= cur_d
            if want_wide_x != raw_wide_x:
                # Gently fit depth sz to target_d so aspect matches the real scanned slot!
                sz = target_d / max(float(dims[2]), 1e-5)

    # Apply scale & translation: v_final = S * (R * v) + t
    # Note: in glTF TRS order is T * R * S, where R*S(v) = R * diag(sx_pre, sy_pre, sz_pre) * v!
    # Wait! When sx != sz and R = R_y(yaw), R * S != S * R unless we use two nodes OR
    # apply S AFTER R! Using two nested nodes (CanonicalScaleTranslate -> CanonicalYaw -> origRoots)
    # is 100% exact for ANY yaw and ANY (sx, sy, sz)!
    v_scaled = v_rot * np.array([sx, sy, sz])
    mn2 = v_scaled.min(axis=0)
    mx2 = v_scaled.max(axis=0)
    cx = float((mn2[0] + mx2[0]) * 0.5)
    cz = float((mn2[2] + mx2[2]) * 0.5)
    tx, ty, tz = -cx, float(-mn2[1]), -cz
    v_final = v_scaled + np.array([tx, ty, tz])
    mnf, mxf = v_final.min(axis=0), v_final.max(axis=0)

    # Build clean glTF wrapper nodes: CanonicalRoot (T * S) -> CanonicalYaw (R_y) -> old scene roots
    scenes = jchunk.get("scenes", [])
    sidx = jchunk.get("scene", 0)
    old_roots = list(scenes[sidx].get("nodes", []))
    nodes = jchunk.setdefault("nodes", [])

    half_rad = math.radians(yaw_deg) * 0.5
    yaw_node_idx = len(nodes)
    nodes.append({
        "name": "CanonicalYaw",
        "rotation": [0.0, round(math.sin(half_rad), 7), 0.0, round(math.cos(half_rad), 7)],
        "children": old_roots,
    })
    root_node_idx = len(nodes)
    nodes.append({
        "name": "CanonicalRoot",
        "translation": [round(tx, 6), round(ty, 6), round(tz, 6)],
        "scale": [round(sx, 6), round(sy, 6), round(sz, 6)],
        "children": [yaw_node_idx],
    })
    scenes[sidx]["nodes"] = [root_node_idx]

    write_glb(out, jchunk, bchunk)

    # Verify by re-reading the written GLB!
    j2, b2 = read_glb(out)
    g2 = collect_world_geometry(j2, b2)
    v2 = np.vstack([v for v, _ in g2])
    mn_chk, mx_chk = v2.min(axis=0), v2.max(axis=0)
    d_chk = mx_chk - mn_chk

    if preview_png is not None:
        render_4view_preview(v2, tris, preview_png, title or out.stem)

    meta = {
        "in": str(inp),
        "out": str(out),
        "bytes": out.stat().st_size,
        "yawDeg": yaw_deg,
        "vertices": int(len(v2)),
        "triangles": int(len(tris)) if tris is not None else 0,
        "scale": [round(sx, 5), round(sy, 5), round(sz, 5)],
        "dims_m": {"w": round(float(d_chk[0]), 4), "h": round(float(d_chk[1]), 4), "d": round(float(d_chk[2]), 4)},
        "minY": round(float(mn_chk[1]), 5),
        "centerXZ": [round(float((mn_chk[0] + mx_chk[0]) * 0.5), 5), round(float((mn_chk[2] + mx_chk[2]) * 0.5), 5)],
        "valid": bool(len(v2) > 100 and d_chk[0] > 0.05 and abs(mn_chk[1]) < 0.002),
    }
    return meta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in", dest="inp", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--yaw-deg", type=float, default=-90.0)
    ap.add_argument("--target-w", type=float, default=0.0)
    ap.add_argument("--target-d", type=float, default=0.0)
    ap.add_argument("--target-h", type=float, default=0.0)
    ap.add_argument("--preview", default="")
    ap.add_argument("--title", default="")
    ap.add_argument("--fit-exact", action="store_true", help="Match exact factory W x H x D meters per axis")
    args = ap.parse_args()

    meta = canonicalize_glb(
        Path(args.inp),
        Path(args.out),
        args.yaw_deg,
        args.target_w,
        args.target_d,
        args.target_h,
        Path(args.preview) if args.preview else None,
        args.title,
        fit_exact=args.fit_exact,
    )
    print("CANONICAL_GLB", json.dumps(meta))


if __name__ == "__main__":
    main()
