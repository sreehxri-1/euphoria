"""Procedural 3D geometry primitives and mesh utilities for glTF 2.0 & USDZ export."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from ttf_mesh import MeshData, Vec2, Vec3


def _v_sub(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _v_cross(a: Vec3, b: Vec3) -> Vec3:
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def _v_norm(v: Vec3) -> Vec3:
    l = math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])
    if l < 1e-12:
        return (0.0, 1.0, 0.0)
    return (v[0] / l, v[1] / l, v[2] / l)


def merge_meshes(meshes: List[MeshData]) -> MeshData:
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []
    for m in meshes:
        base = len(pos)
        pos.extend(m.positions)
        nrm.extend(m.normals)
        uv.extend(m.uvs)
        idx.extend([i + base for i in m.indices])
    return MeshData(pos, nrm, uv, idx)


def transform_mesh(
    m: MeshData,
    translate: Vec3 = (0.0, 0.0, 0.0),
    rotate_xyz: Vec3 = (0.0, 0.0, 0.0),
    scale: Vec3 = (1.0, 1.0, 1.0),
) -> MeshData:
    rx, ry, rz = rotate_xyz
    cx, sx = math.cos(rx), math.sin(rx)
    cy, sy = math.cos(ry), math.sin(ry)
    cz, sz = math.cos(rz), math.sin(rz)

    def _xform_dir(v: Vec3) -> Vec3:
        x, y, z = v
        # Rx
        y1 = y * cx - z * sx
        z1 = y * sx + z * cx
        # Ry
        x2 = x * cy + z1 * sy
        z2 = -x * sy + z1 * cy
        # Rz
        x3 = x2 * cz - y1 * sz
        y3 = x2 * sz + y1 * cz
        return (x3, y3, z2)

    tx, ty, tz = translate
    kx, ky, kz = scale
    new_pos: List[Vec3] = []
    for p in m.positions:
        rp = _xform_dir((p[0] * kx, p[1] * ky, p[2] * kz))
        new_pos.append((rp[0] + tx, rp[1] + ty, rp[2] + tz))

    inv_kx = 1.0 / kx if abs(kx) > 1e-9 else 1.0
    inv_ky = 1.0 / ky if abs(ky) > 1e-9 else 1.0
    inv_kz = 1.0 / kz if abs(kz) > 1e-9 else 1.0
    new_nrm = [_v_norm(_xform_dir((n[0] * inv_kx, n[1] * inv_ky, n[2] * inv_kz))) for n in m.normals]
    return MeshData(new_pos, new_nrm, list(m.uvs), list(m.indices))


def make_box(sx: float, sy: float, sz: float) -> MeshData:
    hx, hy, hz = 0.5 * sx, 0.5 * sy, 0.5 * sz
    faces = [
        ((0, 0, 1), [(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)]),
        ((0, 0, -1), [(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)]),
        ((1, 0, 0), [(hx, -hy, hz), (hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz)]),
        ((-1, 0, 0), [(-hx, -hy, -hz), (-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz)]),
        ((0, 1, 0), [(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)]),
        ((0, -1, 0), [(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)]),
    ]
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []
    for n, quad in faces:
        base = len(pos)
        pos.extend(quad)
        nrm.extend([n] * 4)
        uv.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return MeshData(pos, nrm, uv, idx)


def make_quad_plate(width: float, height: float) -> MeshData:
    """Front-facing (+Z) textured quad with standard UVs (0..1)."""
    hw, hh = 0.5 * width, 0.5 * height
    pos = [(-hw, -hh, 0.0), (hw, -hh, 0.0), (hw, hh, 0.0), (-hw, hh, 0.0)]
    nrm = [(0.0, 0.0, 1.0)] * 4
    uv = [(0.0, 1.0), (1.0, 1.0), (1.0, 0.0), (0.0, 0.0)]  # glTF image origin is top-left
    idx = [0, 1, 2, 0, 2, 3]
    return MeshData(pos, nrm, uv, idx)


def make_frustum(
    r_bottom: float,
    r_top: float,
    height: float,
    segments: int = 8,
    phase: float = 0.0,
    flat_shaded: bool = True,
) -> MeshData:
    """Create a prism/frustum centered in X/Z from y=0 to y=height."""
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []

    pts_b: List[Vec3] = []
    pts_t: List[Vec3] = []
    for i in range(segments):
        a = phase + 2.0 * math.pi * i / segments
        ca, sa = math.cos(a), math.sin(a)
        pts_b.append((r_bottom * ca, 0.0, r_bottom * sa))
        pts_t.append((r_top * ca, height, r_top * sa))

    # Side walls (note: CCW in XZ looking from +Y -> angle increases clockwise around +Y if x=cos, z=sin!
    # Wait: x = cos(a), z = sin(a): a=0 is +X, a=pi/2 is +Z. Outward face goes i -> i+1?
    # Let's check: a=0 (1,0,0), a=pi/2 (0,0,1). Edge (1,0,0)->(0,0,1) is (-1,0,1). Up is (0,1,0).
    # (b0 -> t0) x (b1 -> b0): Wait: (t0 - b0) = (0,1,0), (b1 - b0) = (-1,0,1).
    # (b1 - b0) x (t0 - b0) = (-1,0,1) x (0,1,0) = (-1, 0, -1) -> INWARD!
    # So outward winding is (b0, t0, t1) and (b0, t1, b1)! Let's verify: (t0 - b0) x (t1 - b0) = (0,1,0) x (-1,0,1) = (1, 0, 1) -> OUTWARD!)
    for i in range(segments):
        j = (i + 1) % segments
        b0, b1 = pts_b[i], pts_b[j]
        t0, t1 = pts_t[i], pts_t[j]
        if flat_shaded:
            fn = _v_norm(_v_cross(_v_sub(t0, b0), _v_sub(t1, b0)))
            base = len(pos)
            pos.extend([b0, t0, t1, b1])
            nrm.extend([fn] * 4)
            u0, u1 = i / segments, (i + 1) / segments
            uv.extend([(u0, 0.0), (u0, 1.0), (u1, 1.0), (u1, 0.0)])
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
        else:
            a0 = phase + 2.0 * math.pi * i / segments
            a1 = phase + 2.0 * math.pi * j / segments
            slope_y = (r_bottom - r_top) / max(height, 1e-6)
            n0 = _v_norm((math.cos(a0), slope_y, math.sin(a0)))
            n1 = _v_norm((math.cos(a1), slope_y, math.sin(a1)))
            base = len(pos)
            pos.extend([b0, t0, t1, b1])
            nrm.extend([n0, n0, n1, n1])
            u0, u1 = i / segments, (i + 1) / segments
            uv.extend([(u0, 0.0), (u0, 1.0), (u1, 1.0), (u1, 0.0)])
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])

    # Top cap (+Y): normal (0, 1, 0) -> (center, t1, t0) since (t1-c) x (t0-c) = (0, +, 0)
    if r_top > 1e-5:
        c_idx = len(pos)
        pos.append((0.0, height, 0.0))
        nrm.append((0.0, 1.0, 0.0))
        uv.append((0.5, 0.5))
        for i in range(segments):
            pos.append(pts_t[i])
            nrm.append((0.0, 1.0, 0.0))
            a = phase + 2.0 * math.pi * i / segments
            uv.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
        for i in range(segments):
            j = (i + 1) % segments
            idx.extend([c_idx, c_idx + 1 + j, c_idx + 1 + i])

    # Bottom cap (-Y): normal (0, -1, 0) -> (center, b0, b1)
    if r_bottom > 1e-5:
        c_idx = len(pos)
        pos.append((0.0, 0.0, 0.0))
        nrm.append((0.0, -1.0, 0.0))
        uv.append((0.5, 0.5))
        for i in range(segments):
            pos.append(pts_b[i])
            nrm.append((0.0, -1.0, 0.0))
            a = phase + 2.0 * math.pi * i / segments
            uv.append((0.5 + 0.5 * math.cos(a), 0.5 + 0.5 * math.sin(a)))
        for i in range(segments):
            j = (i + 1) % segments
            idx.extend([c_idx, c_idx + 1 + i, c_idx + 1 + j])

    return MeshData(pos, nrm, uv, idx)


def make_beveled_ring(
    r_inner: float,
    r_outer: float,
    thickness: float,
    segments: int = 48,
    bevel: float = 0.008,
) -> MeshData:
    """Create a sculpted metallic ring in the XY plane centered at (0,0,0) with chamfered edges."""
    hz = 0.5 * thickness
    b = min(bevel, 0.4 * thickness, 0.35 * (r_outer - r_inner))
    # Cross-section profile (r, z) CCW in (r, z) plane:
    profile = [
        (r_inner + b, hz),
        (r_outer - b, hz),
        (r_outer, hz - b),
        (r_outer, -hz + b),
        (r_outer - b, -hz),
        (r_inner + b, -hz),
        (r_inner, -hz + b),
        (r_inner, hz - b),
    ]
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []

    p_len = len(profile)
    for k in range(p_len):
        r0, z0 = profile[k]
        r1, z1 = profile[(k + 1) % p_len]
        dr = r1 - r0
        dz = z1 - z0
        # Profile is CW or CCW? (r_in -> r_out at +hz): dr>0, dz=0. Outward normal should be (0, +1) in (r,z)!
        # Right-hand perpendicular of (dr, dz) is (-dz, dr) -> (0, +dr) -> (0, +1)! YES!
        nr_2d, nz_2d = _v_norm((-dz, dr, 0.0))[:2]
        for i in range(segments):
            j = (i + 1) % segments
            a0 = 2.0 * math.pi * i / segments
            a1 = 2.0 * math.pi * j / segments
            c0, s0 = math.cos(a0), math.sin(a0)
            c1, s1 = math.cos(a1), math.sin(a1)

            v00 = (r0 * c0, r0 * s0, z0)
            v01 = (r1 * c0, r1 * s0, z1)
            v11 = (r1 * c1, r1 * s1, z1)
            v10 = (r0 * c1, r0 * s1, z0)

            n0 = _v_norm((nr_2d * c0, nr_2d * s0, nz_2d))
            n1 = _v_norm((nr_2d * c1, nr_2d * s1, nz_2d))

            # Check winding: (v01 - v00) x (v10 - v00):
            # At a0=0, r0->r1 along +X, a0->a1 along +Y: (v01-v00)=(dr,0,dz), (v10-v00)=(0,+r0*da,0).
            # (dr,0,dz) x (0,+,0) = (-dz, 0, dr) -> matches (-dz, dr) wait: if k=0, dz=0, dr>0 -> (0, 0, +1)!
            # So (v00, v01, v11) has normal (v01-v00) x (v11-v00) = (0,0,+1)!
            base = len(pos)
            pos.extend([v00, v01, v11, v10])
            nrm.extend([n0, n0, n1, n1])
            u0, u1 = i / segments, (i + 1) / segments
            v0_uv, v1_uv = k / p_len, (k + 1) / p_len
            uv.extend([(u0, v0_uv), (u0, v1_uv), (u1, v1_uv), (u1, v0_uv)])
            idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return MeshData(pos, nrm, uv, idx)


def make_octahedron_crystal(rx: float, ry: float, rz: float) -> MeshData:
    """Faceted crystal (elongated octahedron centered at origin)."""
    top = (0.0, ry, 0.0)
    bot = (0.0, -ry, 0.0)
    ring = [(rx, 0.0, 0.0), (0.0, 0.0, rz), (-rx, 0.0, 0.0), (0.0, 0.0, -rz)]
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []
    for i in range(4):
        j = (i + 1) % 4
        # Top face: ring[j] -> ring[i] -> top gives outward normal!
        # Let's check i=0: ring[1]=(0,0,1), ring[0]=(1,0,0), top=(0,1,0).
        # (ring[0]-ring[1])=(1,0,-1), (top-ring[1])=(0,1,-1). Cross = (1,1,1) -> outward!
        for tri in ((ring[j], ring[i], top), (ring[i], ring[j], bot)):
            fn = _v_norm(_v_cross(_v_sub(tri[1], tri[0]), _v_sub(tri[2], tri[0])))
            base = len(pos)
            pos.extend(tri)
            nrm.extend([fn] * 3)
            uv.extend([(0.0, 0.0), (1.0, 0.0), (0.5, 1.0)])
            idx.extend([base, base + 1, base + 2])
    return MeshData(pos, nrm, uv, idx)


def make_curved_banner(
    width: float,
    height: float,
    thickness: float,
    curve_radius: float,
    segments: int = 24,
) -> MeshData:
    """Create a curved armored banner ribbon centered at X=0, Y=0, curving back along -Z."""
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []

    hh = 0.5 * height
    ht = 0.5 * thickness
    total_ang = width / curve_radius

    def _pt(ang: float, y: float, r_off: float) -> Vec3:
        r = curve_radius + r_off
        return (r * math.sin(ang), y, r * math.cos(ang) - curve_radius)

    for i in range(segments):
        u0 = i / segments
        u1 = (i + 1) / segments
        a0 = (u0 - 0.5) * total_ang
        a1 = (u1 - 0.5) * total_ang

        # Front (+r_off)
        f00, f10 = _pt(a0, -hh, ht), _pt(a1, -hh, ht)
        f11, f01 = _pt(a1, hh, ht), _pt(a0, hh, ht)
        nf0 = (math.sin(a0), 0.0, math.cos(a0))
        nf1 = (math.sin(a1), 0.0, math.cos(a1))
        b = len(pos)
        pos.extend([f00, f10, f11, f01])
        nrm.extend([nf0, nf1, nf1, nf0])
        uv.extend([(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)])
        idx.extend([b, b + 1, b + 2, b, b + 2, b + 3])

        # Back (-r_off)
        k00, k10 = _pt(a0, -hh, -ht), _pt(a1, -hh, -ht)
        k11, k01 = _pt(a1, hh, -ht), _pt(a0, hh, -ht)
        nb0 = (-math.sin(a0), 0.0, -math.cos(a0))
        nb1 = (-math.sin(a1), 0.0, -math.cos(a1))
        b = len(pos)
        pos.extend([k10, k00, k01, k11])
        nrm.extend([nb1, nb0, nb0, nb1])
        uv.extend([(u1, 0.0), (u0, 0.0), (u0, 1.0), (u1, 1.0)])
        idx.extend([b, b + 1, b + 2, b, b + 2, b + 3])

        # Top (+Y)
        b = len(pos)
        pos.extend([f01, f11, k11, k01])
        nrm.extend([(0.0, 1.0, 0.0)] * 4)
        uv.extend([(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)])
        idx.extend([b, b + 1, b + 2, b, b + 2, b + 3])

        # Bottom (-Y)
        b = len(pos)
        pos.extend([k00, k10, f10, f00])
        nrm.extend([(0.0, -1.0, 0.0)] * 4)
        uv.extend([(u0, 0.0), (u1, 0.0), (u1, 1.0), (u0, 1.0)])
        idx.extend([b, b + 1, b + 2, b, b + 2, b + 3])

    # End caps
    a_l, a_r = -0.5 * total_ang, 0.5 * total_ang
    nl = (-math.cos(a_l), 0.0, math.sin(a_l))
    nr = (math.cos(a_r), 0.0, -math.sin(a_r))
    for ang, n, rev in [(a_l, nl, False), (a_r, nr, True)]:
        pts = [_pt(ang, -hh, -ht), _pt(ang, -hh, ht), _pt(ang, hh, ht), _pt(ang, hh, -ht)]
        b = len(pos)
        pos.extend(pts)
        nrm.extend([n] * 4)
        uv.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
        if rev:
            idx.extend([b, b + 2, b + 1, b, b + 3, b + 2])
        else:
            idx.extend([b, b + 1, b + 2, b, b + 2, b + 3])

    return MeshData(pos, nrm, uv, idx)


def make_torus_arc(
    r_major: float,
    r_minor: float,
    seg_major: int = 48,
    seg_minor: int = 12,
    arc_angle: float = 2.0 * math.pi,
    start_angle: float = 0.0,
) -> MeshData:
    """Create a circular torus (or partial arc) in XY plane."""
    pos: List[Vec3] = []
    nrm: List[Vec3] = []
    uv: List[Vec2] = []
    idx: List[int] = []

    for i in range(seg_major + 1):
        u = i / seg_major
        a = start_angle + u * arc_angle
        ca, sa = math.cos(a), math.sin(a)
        for j in range(seg_minor + 1):
            v = j / seg_minor
            b = v * 2.0 * math.pi
            cb, sb = math.cos(b), math.sin(b)
            r = r_major + r_minor * cb
            pos.append((r * ca, r * sa, r_minor * sb))
            nrm.append((cb * ca, cb * sa, sb))
            uv.append((u, v))

    stride = seg_minor + 1
    for i in range(seg_major):
        for j in range(seg_minor):
            p00 = i * stride + j
            p10 = (i + 1) * stride + j
            p11 = (i + 1) * stride + (j + 1)
            p01 = i * stride + (j + 1)
            idx.extend([p00, p10, p11, p00, p11, p01])
    return MeshData(pos, nrm, uv, idx)
