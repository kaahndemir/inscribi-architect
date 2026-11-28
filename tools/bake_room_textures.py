#!/usr/bin/env python3
"""
Bake occlusion-aware multi-view ARKit photo-projected wall and floor textures
plus dominant room palette & floor-zone metadata from a RoomPlan LiDAR scan.

Usage:
  python3 bake_room_textures.py --scan ./data/scans/scan_20261128T133901Z
"""

import argparse
import json
import math
import os
import time
from pathlib import Path

import cv2
import numpy as np


def to_mat4(t):
    arr = np.array(t, dtype=np.float64)
    if arr.ndim == 2:
        arr = arr.reshape(-1)
    # ARKit / simd_float4x4 is column-major
    return arr.reshape(4, 4).T


def to_mat3(t):
    arr = np.array(t, dtype=np.float64).reshape(3, 3).T
    return arr


def enum_key(v):
    if isinstance(v, dict):
        return next(iter(v.keys()), "")
    return "" if v is None else str(v)


def rgb_to_hex(rgb):
    r, g, b = [int(np.clip(round(x), 0, 255)) for x in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def ray_obb_hit_mask(origins, dirs, max_t, inv_M, half_extents, margin=0.0):
    """
    Vectorized slab test: checks whether segment origin -> origin + max_t * dir
    intersects an oriented bounding box (inv_M transforms world -> OBB local).
    origins: (N, 3) or (1, 3)
    dirs: (N, 3) unit vectors
    max_t: (N,) distance to target surface
    Returns boolean mask (N,) where True means OCCLUDED before reaching target.
    """
    R = inv_M[:3, :3]
    t = inv_M[:3, 3]
    ro = origins @ R.T + t  # (N, 3) or (1, 3)
    rd = dirs @ R.T         # (N, 3)
    he = np.asarray(half_extents, dtype=np.float64) + margin

    eps = 1e-8
    inv_rd = np.where(np.abs(rd) > eps, 1.0 / np.where(np.abs(rd) > eps, rd, 1.0), np.inf)

    t0 = (-he - ro) * inv_rd
    t1 = (he - ro) * inv_rd

    # Handle rays parallel to slabs
    parallel = np.abs(rd) <= eps
    outside_parallel = parallel & ((ro < -he) | (ro > he))
    tmin_axis = np.where(parallel, -np.inf, np.minimum(t0, t1))
    tmax_axis = np.where(parallel, np.inf, np.maximum(t0, t1))

    t_enter = np.max(tmin_axis, axis=1)
    t_exit = np.min(tmax_axis, axis=1)

    # Occluded if intersection interval overlaps (0.08, max_t - 0.06)
    hit = (~np.any(outside_parallel, axis=1)) & (t_exit >= np.maximum(t_enter, 0.08)) & (t_enter < (max_t - 0.06))
    return hit


def build_occluders(room):
    """Build OBB descriptors for all walls and furniture objects."""
    wall_obbs = []
    for i, w in enumerate(room.get("walls", [])):
        M = to_mat4(w["transform"])
        W, H = float(w["dimensions"][0]), float(w["dimensions"][1])
        wall_obbs.append({
            "index": i,
            "M": M,
            "inv_M": np.linalg.inv(M),
            "half": np.array([W * 0.5, H * 0.5, 0.06]),
            "width": W,
            "height": H,
        })

    obj_obbs = []
    for i, o in enumerate(room.get("objects", [])):
        M = to_mat4(o["transform"])
        dims = [float(x) for x in o["dimensions"]]
        cat = enum_key(o.get("category"))
        obj_obbs.append({
            "index": i,
            "category": cat,
            "M": M,
            "inv_M": np.linalg.inv(M),
            "half": np.array(dims) * 0.5,
            "dims": dims,
            "pos": M[:3, 3].copy(),
        })
    return wall_obbs, obj_obbs


def load_frames(scan_dir, meta):
    frames = []
    for i, f in enumerate(meta.get("frames", [])):
        img_path = scan_dir / f["file"]
        bgr = cv2.imread(str(img_path), cv2.IMREAD_COLOR)
        if bgr is None:
            continue
        rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)
        M = to_mat4(f["transform"])
        K = to_mat3(f["intrinsics"])
        frames.append({
            "index": i,
            "file": f["file"],
            "rgb": rgb,
            "h": rgb.shape[0],
            "w": rgb.shape[1],
            "M": M,
            "inv_M": np.linalg.inv(M),
            "pos": M[:3, 3].copy(),
            "K": K,
        })
    return frames


def project_surface(pts_world, face_normal, frames, occluder_obbs, skip_wall_idx=None, wall_obbs=None,
                    min_cos=0.22, max_dist=11.5, margin_px=10):
    """
    Project 3D surface points (H_tex, W_tex, 3) into all frames.
    Returns:
      rgb_out: (H_tex, W_tex, 3) float32 [0..255]
      obs_mask: (H_tex, W_tex) bool
      view_count: (H_tex, W_tex) int32
    Uses robust trimmed weighted median across unoccluded views.
    """
    H_tex, W_tex, _ = pts_world.shape
    N = H_tex * W_tex
    P = pts_world.reshape(N, 3)

    # Collect per-frame sampled colors and weights in lists (only for frames that hit >0 pixels)
    # To keep memory bounded, store sparse arrays for valid pixels per frame, then fuse per-chunk!
    per_frame_hits = []

    for fr in frames:
        cam_pos = fr["pos"]
        vec = cam_pos[None, :] - P  # surface -> camera
        dist = np.linalg.norm(vec, axis=1)
        valid = (dist > 0.35) & (dist < max_dist)
        if not np.any(valid):
            continue

        idx = np.flatnonzero(valid)
        d_sub = dist[idx]
        dirs_to_cam = vec[idx] / d_sub[:, None]
        cos_theta = dirs_to_cam @ face_normal
        keep = cos_theta > min_cos
        if not np.any(keep):
            continue
        idx = idx[keep]
        d_sub = d_sub[keep]
        cos_sub = cos_theta[keep]

        # Transform to camera frame
        P_sub = P[idx]
        R_inv = fr["inv_M"][:3, :3]
        t_inv = fr["inv_M"][:3, 3]
        pc = P_sub @ R_inv.T + t_inv
        z_cam = -pc[:, 2]
        in_front = z_cam > 0.30
        if not np.any(in_front):
            continue
        idx = idx[in_front]
        d_sub = d_sub[in_front]
        cos_sub = cos_sub[in_front]
        pc = pc[in_front]
        z_cam = z_cam[in_front]

        K = fr["K"]
        u = K[0, 0] * (pc[:, 0] / z_cam) + K[0, 2]
        v = K[1, 1] * (-pc[:, 1] / z_cam) + K[1, 2]
        in_img = (u >= margin_px) & (u <= fr["w"] - 1 - margin_px) & (v >= margin_px) & (v <= fr["h"] - 1 - margin_px)
        if not np.any(in_img):
            continue

        idx = idx[in_img]
        d_sub = d_sub[in_img]
        cos_sub = cos_sub[in_img]
        u = u[in_img]
        v = v[in_img]

        # Ray-OBB occlusion checks: ray from cam_pos toward P_sub
        ray_dirs = (P[idx] - cam_pos[None, :]) / d_sub[:, None]
        cam_origin = np.broadcast_to(cam_pos[None, :], (len(idx), 3))
        occluded = np.zeros(len(idx), dtype=bool)

        if wall_obbs:
            for wob in wall_obbs:
                if skip_wall_idx is not None and wob["index"] == skip_wall_idx:
                    continue
                occluded |= ray_obb_hit_mask(cam_origin, ray_dirs, d_sub, wob["inv_M"], wob["half"])

        if occluder_obbs:
            for oob in occluder_obbs:
                occluded |= ray_obb_hit_mask(cam_origin, ray_dirs, d_sub, oob["inv_M"], oob["half"], margin=0.03)

        keep_unocc = ~occluded
        if not np.any(keep_unocc):
            continue

        idx = idx[keep_unocc]
        d_sub = d_sub[keep_unocc]
        cos_sub = cos_sub[keep_unocc]
        u = u[keep_unocc]
        v = v[keep_unocc]

        # Vectorized bilinear sample (no OpenCV SHRT_MAX row limit)
        img = fr["rgb"]
        x0 = np.floor(u).astype(np.int32)
        y0 = np.floor(v).astype(np.int32)
        x1 = np.minimum(x0 + 1, fr["w"] - 1)
        y1 = np.minimum(y0 + 1, fr["h"] - 1)
        wx = (u - x0).astype(np.float32)[:, None]
        wy = (v - y0).astype(np.float32)[:, None]
        c00 = img[y0, x0].astype(np.float32)
        c10 = img[y0, x1].astype(np.float32)
        c01 = img[y1, x0].astype(np.float32)
        c11 = img[y1, x1].astype(np.float32)
        colors = (c00 * (1.0 - wx) + c10 * wx) * (1.0 - wy) + (c01 * (1.0 - wx) + c11 * wx) * wy

        # Edge falloff weight (prefer center of frame over distorted borders)
        nx = (u - fr["w"] * 0.5) / (fr["w"] * 0.5)
        ny = (v - fr["h"] * 0.5) / (fr["h"] * 0.5)
        radial = np.clip(1.0 - 0.35 * (nx * nx + ny * ny), 0.2, 1.0)
        weight = (cos_sub ** 2.2) * radial / (d_sub ** 1.3 + 0.25)

        per_frame_hits.append((idx, colors, weight.astype(np.float32)))

    # Two-pass robust fusion:
    # Pass 1: weighted mean & view count
    w_sum = np.zeros(N, dtype=np.float32)
    c_sum = np.zeros((N, 3), dtype=np.float32)
    v_cnt = np.zeros(N, dtype=np.int32)
    for idx, colors, w in per_frame_hits:
        w_sum[idx] += w
        c_sum[idx] += colors * w[:, None]
        v_cnt[idx] += 1

    obs = w_sum > 1e-6
    mean_c = np.zeros((N, 3), dtype=np.float32)
    mean_c[obs] = c_sum[obs] / w_sum[obs, None]

    # Pass 2: Huber / Tukey-like outlier rejection around weighted mean (suppresses moving people & specular flashes)
    w_sum2 = np.zeros(N, dtype=np.float32)
    c_sum2 = np.zeros((N, 3), dtype=np.float32)
    for idx, colors, w in per_frame_hits:
        diff = np.linalg.norm(colors - mean_c[idx], axis=1)
        # Soft robust kernel: full weight within 28 RGB units, decays steeply beyond
        rob = 1.0 / (1.0 + (diff / 30.0) ** 2)
        w2 = w * rob
        w_sum2[idx] += w2
        c_sum2[idx] += colors * w2[:, None]

    out = np.zeros((N, 3), dtype=np.float32)
    obs2 = w_sum2 > 1e-6
    out[obs2] = c_sum2[obs2] / w_sum2[obs2, None]

    return out.reshape(H_tex, W_tex, 3), obs2.reshape(H_tex, W_tex), v_cnt.reshape(H_tex, W_tex)


def smooth_fill_unobserved(rgb, obs_mask, fallback_rgb, inpaint_radius=7, feather_px=18):
    """
    Fill small occluded holes (<= ~40px wide, e.g. under a chair or sofa) using OpenCV Telea inpaint,
    and smoothly blend large unobserved regions (far end of corridor never walked by phone) into fallback_rgb.
    """
    H, W, _ = rgb.shape
    u8 = np.clip(rgb, 0, 255).astype(np.uint8)
    obs_u8 = obs_mask.astype(np.uint8)

    if not np.any(obs_mask):
        return np.broadcast_to(np.array(fallback_rgb, dtype=np.uint8), (H, W, 3)).copy()

    # Distance from nearest observed pixel
    dist_to_obs = cv2.distanceTransform(1 - obs_u8, cv2.DIST_L2, 5)

    # Small holes within 38px of observed data get Telea inpainting from real pixels
    small_hole = (~obs_mask) & (dist_to_obs <= 38.0)
    if np.any(small_hole):
        # Seed outside small holes with fallback so Telea doesn't bleed black
        seeded = u8.copy()
        far_unobs = (~obs_mask) & (~small_hole)
        seeded[far_unobs] = np.array(fallback_rgb, dtype=np.uint8)
        inpainted = cv2.inpaint(seeded, (small_hole.astype(np.uint8) * 255), inpaint_radius, cv2.INPAINT_TELEA)
    else:
        inpainted = u8.copy()

    # For far unobserved regions, feather smoothly from observed/inpainted boundary into clean fallback_rgb
    alpha_far = np.clip((dist_to_obs - 24.0) / float(max(feather_px, 1)), 0.0, 1.0)
    alpha_far = cv2.GaussianBlur(alpha_far.astype(np.float32), (0, 0), sigmaX=6.0)
    alpha_far[obs_mask] = 0.0

    fb = np.broadcast_to(np.array(fallback_rgb, dtype=np.float32), (H, W, 3))
    blended = inpainted.astype(np.float32) * (1.0 - alpha_far[:, :, None]) + fb * alpha_far[:, :, None]
    return np.clip(blended, 0, 255).astype(np.uint8)


def extract_palette(wall_results, floor_rgb, floor_obs, floor_local_x):
    """Extract honest real-room colors from observed wall and floor pixels."""
    # Wall plaster: bright low-saturation pixels across observed walls
    plaster_samples = []
    teal_samples = []
    wood_wall_samples = []
    for wr in wall_results:
        obs = wr["obs"]
        if not np.any(obs):
            continue
        px = wr["raw_rgb"][obs]
        hsv = cv2.cvtColor(px.reshape(-1, 1, 3).astype(np.uint8), cv2.COLOR_RGB2HSV).reshape(-1, 3)
        # Matte light off-white wall plaster: low saturation, high value
        m_plaster = (hsv[:, 1] < 32) & (hsv[:, 2] > 165) & (hsv[:, 2] < 248)
        if np.any(m_plaster):
            plaster_samples.append(px[m_plaster])
        # Sage-teal accent wall (hue ~ 75..105 in OpenCV 0..179 scale, sat > 35)
        m_teal = (hsv[:, 0] >= 72) & (hsv[:, 0] <= 108) & (hsv[:, 1] >= 35) & (hsv[:, 2] >= 70) & (hsv[:, 2] <= 210)
        if np.any(m_teal):
            teal_samples.append(px[m_teal])
        # Light oak cabinetry/lockers (hue ~ 12..28, sat 25..110, val 140..235)
        m_wood = (hsv[:, 0] >= 10) & (hsv[:, 0] <= 28) & (hsv[:, 1] >= 25) & (hsv[:, 1] <= 115) & (hsv[:, 2] >= 135) & (hsv[:, 2] <= 235)
        if np.any(m_wood):
            wood_wall_samples.append(px[m_wood])

    wall_plaster = np.median(np.vstack(plaster_samples), axis=0) if plaster_samples else np.array([235, 232, 226])
    wall_accent = np.median(np.vstack(teal_samples), axis=0) if teal_samples else np.array([103, 140, 133])
    cabinet_oak = np.median(np.vstack(wood_wall_samples), axis=0) if wood_wall_samples else np.array([212, 192, 163])

    # Floor: split into stone-tile zone (left, cooler/lower saturation) vs light-oak wood zone (right, warmer)
    stone_rgb = np.array([196, 195, 190], dtype=np.float32)
    oak_rgb = np.array([218, 200, 174], dtype=np.float32)
    split_x_local = 0.0  # default center

    if np.any(floor_obs):
        fpx = floor_rgb[floor_obs]
        fhsv = cv2.cvtColor(fpx.reshape(-1, 1, 3).astype(np.uint8), cv2.COLOR_RGB2HSV).reshape(-1, 3)
        fx = floor_local_x[floor_obs]
        # Warm oak planks have higher saturation (25..100) and warm hue (10..28)
        is_oak = (fhsv[:, 0] >= 10) & (fhsv[:, 0] <= 28) & (fhsv[:, 1] >= 26) & (fhsv[:, 1] <= 115) & (fhsv[:, 2] >= 130)
        is_stone = (fhsv[:, 1] < 24) & (fhsv[:, 2] >= 120) & (fhsv[:, 2] <= 235)
        if np.sum(is_stone) > 200:
            stone_rgb = np.median(fpx[is_stone], axis=0)
        if np.sum(is_oak) > 200:
            oak_rgb = np.median(fpx[is_oak], axis=0)
        # Find dividing line along floor local X between stone and oak!
        if np.sum(is_oak) > 500 and np.sum(is_stone) > 500:
            oak_med_x = float(np.median(fx[is_oak]))
            stone_med_x = float(np.median(fx[is_stone]))
            # Sweep candidate thresholds to maximize purity
            lo, hi = min(oak_med_x, stone_med_x), max(oak_med_x, stone_med_x)
            best_score, best_x = -1, 0.5 * (lo + hi)
            oak_on_pos = oak_med_x > stone_med_x
            for cand in np.linspace(lo, hi, 41):
                if oak_on_pos:
                    score = np.mean(fx[is_oak] >= cand) + np.mean(fx[is_stone] < cand)
                else:
                    score = np.mean(fx[is_oak] <= cand) + np.mean(fx[is_stone] > cand)
                if score > best_score:
                    best_score = score
                    best_x = float(cand)
            split_x_local = round(best_x, 3)
            oak_side = "positive" if oak_on_pos else "negative"
        else:
            oak_side = "positive"
    else:
        oak_side = "positive"

    return {
        "wallPlaster": rgb_to_hex(wall_plaster),
        "wallPlasterRgb": [int(round(x)) for x in wall_plaster],
        "wallAccentTeal": rgb_to_hex(wall_accent),
        "cabinetOak": rgb_to_hex(cabinet_oak),
        "floorStoneTile": rgb_to_hex(stone_rgb),
        "floorStoneRgb": [int(round(x)) for x in stone_rgb],
        "floorLightOak": rgb_to_hex(oak_rgb),
        "floorOakRgb": [int(round(x)) for x in oak_rgb],
        "floorZoneSplitX": split_x_local,
        "floorOakSide": oak_side,
        "baseboard": "#f4f3ef",
        "ceiling": "#f5f4f0",
        "windowFrame": "#d8dce0",
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--scan", required=True, help="Path to scan directory containing room.json and meta.json")
    ap.add_argument("--ppm", type=int, default=140, help="Texels per meter for walls")
    ap.add_argument("--floor-ppm", type=int, default=110, help="Texels per meter for floor")
    args = ap.parse_args()

    t0 = time.time()
    scan_dir = Path(args.scan)
    out_dir = scan_dir / "room3d_assets"
    out_dir.mkdir(parents=True, exist_ok=True)

    room = json.loads((scan_dir / "room.json").read_text())
    meta = json.loads((scan_dir / "meta.json").read_text())
    frames = load_frames(scan_dir, meta)
    print(f"Loaded {len(frames)} frames from {scan_dir.name}")

    wall_obbs, obj_obbs = build_occluders(room)
    freestanding_obbs = [o for o in obj_obbs if o["category"] in ("sofa", "chair", "table")]

    cam_positions = np.array([fr["pos"] for fr in frames])
    cam_center = cam_positions.mean(axis=0)

    # ---- 1. Bake Walls (W0..W6)
    wall_results = []
    for wi, w in enumerate(room.get("walls", [])):
        M = to_mat4(w["transform"])
        W, H = float(w["dimensions"][0]), float(w["dimensions"][1])
        pos = M[:3, 3]
        normal = M[:3, 2]
        # Ensure face normal points toward camera cluster
        side_sign = 1.0 if np.dot(cam_center - pos, normal) >= 0 else -1.0
        face_normal = normal * side_sign

        W_px = int(np.clip(round(W * args.ppm), 256, 2048))
        H_px = int(np.clip(round(H * args.ppm), 256, 512))

        # UV grid: col 0 -> -W/2, col W_px-1 -> +W/2; row 0 -> +H/2 (ceiling), row H_px-1 -> -H/2 (floor)
        xs = np.linspace(-W * 0.5, W * 0.5, W_px)
        ys = np.linspace(H * 0.5, -H * 0.5, H_px)
        gx, gy = np.meshgrid(xs, ys)
        # Offset slightly toward interior face (+0.05m along face_normal) so points lie on visible box surface
        gz = np.full_like(gx, 0.05 * side_sign)
        local_pts = np.stack([gx, gy, gz], axis=-1)  # (H_px, W_px, 3)
        world_pts = local_pts @ M[:3, :3].T + pos[None, None, :]

        # Project with freestanding furniture occlusion suppression + other wall occlusion
        raw_rgb, obs, vcnt = project_surface(
            world_pts, face_normal, frames,
            occluder_obbs=freestanding_obbs,
            skip_wall_idx=wi,
            wall_obbs=wall_obbs,
        )
        cov = float(np.mean(obs) * 100.0)
        mean_views = float(np.mean(vcnt[obs])) if np.any(obs) else 0.0
        print(f"  Wall {wi} ({W:.2f}x{H:.2f}m -> {W_px}x{H_px}): coverage={cov:.1f}%, avg_views={mean_views:.1f}")
        wall_results.append({
            "index": wi,
            "width": round(W, 3),
            "height": round(H, 3),
            "sideSign": int(side_sign),
            "texW": W_px,
            "texH": H_px,
            "coveragePct": round(cov, 1),
            "avgViews": round(mean_views, 2),
            "raw_rgb": raw_rgb,
            "obs": obs,
        })

    # ---- 2. Bake Floor in exact floor-local coordinates (room.floors[0])
    fl = room["floors"][0]
    Mf = to_mat4(fl["transform"])
    poly_local = np.array(fl["polygonCorners"], dtype=np.float64)  # Nx3 (z=0)
    min_x, max_x = float(poly_local[:, 0].min()), float(poly_local[:, 0].max())
    min_y, max_y = float(poly_local[:, 1].min()), float(poly_local[:, 1].max())
    fW = max_x - min_x
    fH = max_y - min_y
    fW_px = int(np.clip(round(fW * args.floor_ppm), 512, 1024))
    fH_px = int(np.clip(round(fH * args.floor_ppm), 512, 2048))

    # Row 0 -> max_y (v=1 in Three.js), Row fH_px-1 -> min_y (v=0)
    fxs = np.linspace(min_x, max_x, fW_px)
    fys = np.linspace(max_y, min_y, fH_px)
    fgx, fgy = np.meshgrid(fxs, fys)
    fgz = np.full_like(fgx, 0.015)  # 1.5cm above floor plane
    fl_local = np.stack([fgx, fgy, fgz], axis=-1)
    fl_world = fl_local @ Mf[:3, :3].T + Mf[:3, 3][None, None, :]
    floor_normal = Mf[:3, 2]  # [0, 1, 0]
    if floor_normal[1] < 0:
        floor_normal = -floor_normal

    # Mask out rays blocked by ALL objects + also mark pixels directly inside any floor-touching object's footprint as unobserved so we inpaint clean floor underneath furniture!
    floor_raw, floor_obs, floor_vcnt = project_surface(
        fl_world, floor_normal, frames,
        occluder_obbs=obj_obbs,
        wall_obbs=wall_obbs,
        min_cos=0.18,
    )

    # Clear floor texels directly inside floor-touching furniture OBB footprints (so Sofa #8 orange base doesn't bake onto floor!)
    floor_y_world = float(Mf[1, 3])
    flat_world = fl_world.reshape(-1, 3)
    in_furniture = np.zeros(len(flat_world), dtype=bool)
    for oob in obj_obbs:
        bottom_y = oob["pos"][1] - oob["half"][1]
        if bottom_y > floor_y_world + 0.35:
            continue  # wall-mounted upper cabinet
        pl = flat_world @ oob["inv_M"][:3, :3].T + oob["inv_M"][:3, 3]
        inside_xz = (np.abs(pl[:, 0]) <= oob["half"][0] + 0.04) & (np.abs(pl[:, 2]) <= oob["half"][2] + 0.04)
        in_furniture |= inside_xz
    in_furniture = in_furniture.reshape(fH_px, fW_px)
    floor_obs_clean = floor_obs & (~in_furniture)

    # Extract dominant room palette & floor-zone dividing line from clean observed pixels!
    palette = extract_palette(wall_results, floor_raw, floor_obs_clean, fgx)
    print("Extracted palette:", json.dumps(palette, indent=2))

    # Fill & save wall textures
    wall_manifest = []
    wall_thumbs = []
    for wr in wall_results:
        wi = wr["index"]
        # Use wall-appropriate fallback (teal-tinted for W6 kitchenette? No, matte plaster is dominant on W6 too!)
        filled = smooth_fill_unobserved(wr["raw_rgb"], wr["obs"], palette["wallPlasterRgb"], inpaint_radius=9, feather_px=24)
        fname = f"wall_{wi}.jpg"
        cv2.imwrite(str(out_dir / fname), cv2.cvtColor(filled, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])

        # Also save a coverage thumbnail for contact sheet
        thumb_w, thumb_h = 480, 140
        t_img = cv2.resize(filled, (thumb_w, thumb_h))
        # Tint unobserved border lightly in debug thumb? No, show clean filled + label with coverage %
        cv2.putText(t_img, f"W{wi} ({wr['width']}x{wr['height']}m) obs={wr['coveragePct']}%",
                    (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (20, 20, 20), 3)
        cv2.putText(t_img, f"W{wi} ({wr['width']}x{wr['height']}m) obs={wr['coveragePct']}%",
                    (10, 24), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 240, 120), 1)
        wall_thumbs.append(t_img)

        wall_manifest.append({
            "index": wi,
            "file": fname,
            "width": wr["width"],
            "height": wr["height"],
            "sideSign": wr["sideSign"],
            "texW": wr["texW"],
            "texH": wr["texH"],
            "coveragePct": wr["coveragePct"],
            "avgViews": wr["avgViews"],
        })

    # Fill & save floor texture using dual-zone fallback (stone tile vs light oak)!
    oak_side_pos = palette["floorOakSide"] == "positive"
    split_x = palette["floorZoneSplitX"]
    is_oak_zone = (fgx >= split_x) if oak_side_pos else (fgx <= split_x)
    fb_floor = np.zeros((fH_px, fW_px, 3), dtype=np.uint8)
    fb_floor[~is_oak_zone] = np.array(palette["floorStoneRgb"], dtype=np.uint8)
    fb_floor[is_oak_zone] = np.array(palette["floorOakRgb"], dtype=np.uint8)

    # Inpaint small furniture-footprint holes cleanly from surrounding real floor pixels
    obs_u8 = floor_obs_clean.astype(np.uint8)
    dist_to_obs = cv2.distanceTransform(1 - obs_u8, cv2.DIST_L2, 5)
    # Larger inpaint radius for sofa footprints (~0.9m = ~100px wide -> half-width ~55px)
    hole_mask = (~floor_obs_clean) & (dist_to_obs <= 65.0)
    floor_seed = np.clip(floor_raw, 0, 255).astype(np.uint8)
    floor_seed[~floor_obs_clean] = fb_floor[~floor_obs_clean]
    if np.any(hole_mask):
        # Downsample 2x for fast clean Telea inpainting of sofa footprints, then composite
        sh, sw = fH_px // 2, fW_px // 2
        small_seed = cv2.resize(floor_seed, (sw, sh), interpolation=cv2.INTER_AREA)
        small_mask = cv2.resize((hole_mask.astype(np.uint8) * 255), (sw, sh), interpolation=cv2.INTER_NEAREST)
        small_inp = cv2.inpaint(small_seed, small_mask, 11, cv2.INPAINT_TELEA)
        inpainted_floor = cv2.resize(small_inp, (fW_px, fH_px), interpolation=cv2.INTER_LINEAR)
        floor_filled = np.where(floor_obs_clean[:, :, None], floor_seed, inpainted_floor)
    else:
        floor_filled = floor_seed

    alpha_far = np.clip((dist_to_obs - 45.0) / 35.0, 0.0, 1.0)
    alpha_far = cv2.GaussianBlur(alpha_far.astype(np.float32), (0, 0), sigmaX=9.0)
    alpha_far[floor_obs_clean] = 0.0
    floor_final = np.clip(
        floor_filled.astype(np.float32) * (1.0 - alpha_far[:, :, None]) + fb_floor.astype(np.float32) * alpha_far[:, :, None],
        0, 255
    ).astype(np.uint8)

    cv2.imwrite(str(out_dir / "floor_photo.jpg"), cv2.cvtColor(floor_final, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 90])

    # Also save raw-floor-obs coverage diagnostic
    floor_cov_raw = round(float(np.mean(floor_obs) * 100.0), 1)
    floor_cov_clean = round(float(np.mean(floor_obs_clean) * 100.0), 1)
    print(f"  Floor ({fW:.2f}x{fH:.2f}m -> {fW_px}x{fH_px}): raw_cov={floor_cov_raw}%, clean_cov={floor_cov_clean}%")

    # Build bake_contact_sheet.jpg (left column: 7 walls stacked; right column: floor texture)
    wall_col = np.vstack(wall_thumbs)  # 980 x 480
    fl_thumb_h = wall_col.shape[0]
    fl_thumb_w = int(round(fl_thumb_h * (fW_px / fH_px)))
    fl_thumb = cv2.resize(floor_final, (fl_thumb_w, fl_thumb_h))
    cv2.putText(fl_thumb, f"Floor ({fW:.1f}x{fH:.1f}m) obs={floor_cov_clean}%", (10, 26),
                cv2.FONT_HERSHEY_SIMPLEX, 0.65, (20, 20, 20), 3)
    cv2.putText(fl_thumb, f"Floor ({fW:.1f}x{fH:.1f}m) obs={floor_cov_clean}%", (10, 26),
                cv2.FONT_HERSHEY_SIMPLEX, 0.65, (255, 240, 120), 1)
    contact = np.hstack([wall_col, fl_thumb])
    cv2.imwrite(str(out_dir / "bake_contact_sheet.jpg"), cv2.cvtColor(contact, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])

    manifest = {
        "scanId": scan_dir.name,
        "framesUsed": len(frames),
        "elapsedSec": round(time.time() - t0, 2),
        "palette": palette,
        "walls": wall_manifest,
        "floor": {
            "file": "floor_photo.jpg",
            "boundsLocal": [round(min_x, 4), round(max_x, 4), round(min_y, 4), round(max_y, 4)],
            "width": round(fW, 3),
            "height": round(fH, 3),
            "texW": fW_px,
            "texH": fH_px,
            "rawCoveragePct": floor_cov_raw,
            "cleanCoveragePct": floor_cov_clean,
        },
    }
    (out_dir / "bake_manifest.json").write_text(json.dumps(manifest, indent=2))
    print(f"Done in {manifest['elapsedSec']}s -> {out_dir}")


if __name__ == "__main__":
    main()
