"""Build the animated Euphoria 2k26 'Way to Latveria' AR 3D monument with Earth-Burst intro (.glb + .usdz)."""

from __future__ import annotations

import math
import os
import sys
from typing import Dict, List, Tuple

sys.path.insert(0, os.path.dirname(__file__))

from exporters import (
    MaterialSpec,
    ScenePart,
    axis_angle_quat,
    euler_to_quat,
    export_glb,
    export_usdz,
)
from geom import (
    make_beveled_ring,
    make_box,
    make_curved_banner,
    make_frustum,
    make_octahedron_crystal,
    make_quad_plate,
    make_torus_arc,
    merge_meshes,
    transform_mesh,
)
from textures import build_all_textures
from ttf_mesh import MeshData, TrueTypeFont, Vec3


def _clamp01(x: float) -> float:
    return 0.0 if x < 0.0 else (1.0 if x > 1.0 else x)


def _ease_out_cubic(x: float) -> float:
    u = 1.0 - _clamp01(x)
    return 1.0 - u * u * u


def _ease_out_back(x: float, s: float = 1.55) -> float:
    u = _clamp01(x) - 1.0
    return 1.0 + u * u * ((s + 1.0) * u + s)


def _ease_in_cubic(x: float) -> float:
    u = _clamp01(x)
    return u * u * u


def _envelope_scale(t: float, t_start: float, t_end: float, t_retract_start: float = 14.85, t_retract_end: float = 15.85) -> float:
    """Smooth emergence envelope: 0.001 before t_start, overshoot settle to 1.0 by t_end, retract at loop end."""
    if t <= t_start:
        return 0.001
    if t < t_end:
        u = (t - t_start) / (t_end - t_start)
        return max(0.001, _ease_out_back(u, 1.35))
    if t >= t_retract_end:
        return 0.001
    if t > t_retract_start:
        u = (t - t_retract_start) / (t_retract_end - t_retract_start)
        return max(0.001, 1.0 - _ease_in_cubic(u))
    return 1.0


def _build_time_grid() -> Tuple[List[float], float, float, float]:
    """Dense sampling during Earth Burst (0..2.8s), smooth showcase (2.8..14.8s), clean retract (14.8..16.0s)."""
    t_intro = 2.8
    t_show_end = 14.8
    t_total = 16.0
    samples: List[float] = []
    # 0.00 .. 2.80 (44 intervals)
    for i in range(44):
        samples.append(t_intro * i / 44.0)
    # 2.80 .. 14.80 (96 intervals -> exact 12.0s showcase)
    for i in range(96):
        samples.append(t_intro + (t_show_end - t_intro) * i / 96.0)
    # 14.80 .. 16.00 (16 intervals inclusive)
    for i in range(17):
        samples.append(t_show_end + (t_total - t_show_end) * i / 16.0)
    return samples, t_intro, t_show_end, t_total


def _build_scene() -> Tuple[List[MaterialSpec], Dict[str, bytes], List[ScenePart], List[float]]:
    out_tex_dir = os.path.join(os.path.dirname(__file__), "..", "assets", "textures")
    textures = build_all_textures(out_tex_dir)

    font_hero = TrueTypeFont("C:/Windows/Fonts/seguibl.ttf", curve_steps=5)
    font_sub = TrueTypeFont("C:/Windows/Fonts/impact.ttf", curve_steps=4)

    materials = [
        MaterialSpec(  # 0: Dark obsidian-titanium armor
            name="ObsidianTitanium",
            base_color=(0.075, 0.090, 0.105, 1.0),
            metallic=0.88,
            roughness=0.30,
        ),
        MaterialSpec(  # 1: Brushed Latverian sovereign gold-bronze
            name="LatverianGold",
            base_color=(0.86, 0.66, 0.23, 1.0),
            metallic=0.95,
            roughness=0.22,
            emissive=(0.06, 0.04, 0.01),
        ),
        MaterialSpec(  # 2: Radiant Latverian emerald energy
            name="EmeraldGlow",
            base_color=(0.06, 0.94, 0.48, 1.0),
            metallic=0.18,
            roughness=0.16,
            emissive=(0.08, 0.96, 0.46),
        ),
        MaterialSpec(  # 3: Electric cyan-emerald holo
            name="CyanHolo",
            base_color=(0.18, 0.96, 0.90, 1.0),
            metallic=0.20,
            roughness=0.15,
            emissive=(0.12, 0.92, 0.88),
        ),
        MaterialSpec(  # 4: High-contrast platinum chrome for hero typography
            name="PlatinumChrome",
            base_color=(0.94, 0.98, 0.95, 1.0),
            metallic=0.90,
            roughness=0.15,
            emissive=(0.08, 0.22, 0.14),
        ),
        MaterialSpec(  # 5: Swirling portal vortex disc
            name="VortexDisc",
            base_color=(1.0, 1.0, 1.0, 1.0),
            metallic=0.0,
            roughness=0.35,
            emissive=(0.95, 1.0, 0.98),
            alpha_mode="BLEND",
            double_sided=True,
            texture_key="portal_vortex.png",
            emissive_texture_key="portal_vortex.png",
        ),
        MaterialSpec(  # 6: AR ground contact shadow & sigil
            name="FloorSigil",
            base_color=(1.0, 1.0, 1.0, 1.0),
            metallic=0.0,
            roughness=0.80,
            emissive=(0.80, 1.0, 0.85),
            alpha_mode="BLEND",
            double_sided=True,
            texture_key="floor_sigil.png",
            emissive_texture_key="floor_sigil.png",
        ),
        MaterialSpec(  # 7: Engraved RCSS CS Department plaque
            name="DeptPlaque",
            base_color=(1.0, 1.0, 1.0, 1.0),
            metallic=0.65,
            roughness=0.28,
            emissive=(0.55, 0.65, 0.58),
            texture_key="dept_plaque.png",
            emissive_texture_key="dept_plaque.png",
        ),
        MaterialSpec(  # 8: Fractured Earth Basalt Rock
            name="EarthBasalt",
            base_color=(0.16, 0.14, 0.12, 1.0),
            metallic=0.12,
            roughness=0.86,
            emissive=(0.01, 0.03, 0.02),
        ),
        MaterialSpec(  # 9: Glowing Earth Crater Fissure Disc
            name="EarthCrater",
            base_color=(1.0, 1.0, 1.0, 1.0),
            metallic=0.0,
            roughness=0.85,
            emissive=(0.90, 1.0, 0.88),
            alpha_mode="BLEND",
            double_sided=True,
            texture_key="earth_crater.png",
            emissive_texture_key="earth_crater.png",
        ),
    ]

    (
        MAT_OBSIDIAN, MAT_GOLD, MAT_EMERALD, MAT_CYAN, MAT_PLATINUM,
        MAT_VORTEX, MAT_SIGIL, MAT_PLAQUE, MAT_BASALT, MAT_CRATER,
    ) = range(10)

    time_samples, t_intro, t_show_end, t_total = _build_time_grid()
    show_dur = t_show_end - t_intro  # 12.0s exact showcase cycle

    def _u_show(t: float) -> float:
        """Continuous harmonic phase over [t_intro, t_show_end], clamped smoothly at intro/retract."""
        return (t - t_intro) / show_dur

    parts: List[ScenePart] = []

    # ------------------------------------------------------------------
    # 0. EARTH-BURST CRATER, SHOCKWAVE, PLASMA GEYSER & DEBRIS (y >= 0.0)
    # ------------------------------------------------------------------
    crater_quad = transform_mesh(
        make_quad_plate(1.45, 1.45),
        translate=(0.0, 0.0035, 0.0),
        rotate_xyz=(-math.pi / 2.0, 0.0, 0.0),
    )
    crater_scales: List[Vec3] = []
    for t in time_samples:
        if t < 0.50:
            # Seismic crack pulsing open before burst
            u = t / 0.50
            s = 0.25 + 0.40 * u + 0.03 * math.sin(45.0 * t)
        elif t < 1.15:
            s = 0.65 + 0.45 * _ease_out_cubic((t - 0.50) / 0.65)
        elif t > 14.9:
            s = max(0.20, 1.10 - 0.85 * _ease_in_cubic((t - 14.9) / 1.1))
        else:
            s = 1.02 + 0.03 * math.sin(2.0 * math.pi * _u_show(t))
        crater_scales.append((s, 1.0, s))
    parts.append(
        ScenePart(
            name="Earth_Fissure_Crater",
            mesh=crater_quad,
            material_index=MAT_CRATER,
            anim_scales=crater_scales,
        )
    )

    # Expanding Earth-Burst Ground Shockwave Ring (blasts outward at t = 0.55..1.75s)
    shock_ring = transform_mesh(
        make_torus_arc(0.45, 0.018, seg_major=48, seg_minor=8),
        rotate_xyz=(math.pi / 2.0, 0.0, 0.0),
    )
    shock_scales: List[Vec3] = []
    for t in time_samples:
        if 0.55 <= t <= 1.75:
            u = (t - 0.55) / 1.20
            rad_s = 0.15 + 2.15 * _ease_out_cubic(u)
            thick_s = max(0.001, math.sin(math.pi * u) ** 0.55)
            shock_scales.append((rad_s, thick_s, rad_s))
        else:
            shock_scales.append((0.001, 0.001, 0.001))
    parts.append(
        ScenePart(
            name="Earth_Shockwave_Ring",
            mesh=shock_ring,
            material_index=MAT_CYAN,
            translation=(0.0, 0.025, 0.0),
            anim_scales=shock_scales,
        )
    )

    # Subterranean Eruption Plasma Geyser Beam (shoots upward at burst t = 0.52..1.45s)
    geyser_mesh = make_frustum(0.32, 0.08, 1.45, segments=12, flat_shaded=False)
    geyser_scales: List[Vec3] = []
    for t in time_samples:
        if 0.52 <= t <= 1.48:
            u = (t - 0.52) / 0.96
            sy = max(0.001, math.sin(math.pi * u) ** 0.45 * 1.18)
            sxz = max(0.001, (1.0 - 0.85 * u) * (0.45 + 0.65 * math.sin(math.pi * u)))
            geyser_scales.append((sxz, sy, sxz))
        else:
            geyser_scales.append((0.001, 0.001, 0.001))
    parts.append(
        ScenePart(
            name="Earth_Eruption_Geyser",
            mesh=geyser_mesh,
            material_index=MAT_EMERALD,
            anim_scales=geyser_scales,
        )
    )

    # 10 Fractured Earth Crust Slabs (seal the fissure at t=0, tremble, violently burst outward, settle as crater rim)
    slab_rock = merge_meshes([
        transform_mesh(make_frustum(0.145, 0.095, 0.065, segments=5, phase=0.2), translate=(0.0, 0.01, 0.0), scale=(1.15, 0.75, 0.9)),
        transform_mesh(make_octahedron_crystal(0.085, 0.035, 0.075), translate=(0.0, 0.04, 0.0)),
    ])
    slab_magma = transform_mesh(make_box(0.11, 0.016, 0.08), translate=(0.0, 0.008, 0.0))

    for k in range(10):
        ang = 2.0 * math.pi * k / 10.0
        ca, sa = math.cos(ang), math.sin(ang)
        # Carrier rotates around Y so local +Z points radially outward
        rot_y_deg = math.degrees(-ang + math.pi / 2.0)
        carrier_name = f"Earth_Slab_Carrier_{k}"
        parts.append(
            ScenePart(
                name=carrier_name,
                rotation_quat=axis_angle_quat((0, 1, 0), math.radians(rot_y_deg)),
                rotation_euler_deg=(0.0, rot_y_deg, 0.0),
            )
        )

        s_trans: List[Vec3] = []
        s_eulers: List[Vec3] = []
        s_quats: List[Tuple[float, float, float, float]] = []
        for t in time_samples:
            if t < 0.55:
                # Trembling closed crust plates right over center
                trem = 0.012 * math.sin(58.0 * t + k * 1.3)
                r = 0.16 + 0.06 * (t / 0.55)
                y = 0.004 + abs(trem)
                tilt = 6.0 * (t / 0.55) + 4.0 * math.sin(45.0 * t + k)
            elif t < 1.55:
                # Violent upward/outward blast
                u = (t - 0.55) / 1.00
                r = 0.22 + 0.34 * _ease_out_cubic(u)
                y = 0.01 + 0.24 * math.sin(math.pi * u) + 0.02 * _ease_out_cubic(u)
                tilt = 6.0 + 110.0 * math.sin(math.pi * u * 0.72) + 44.0 * u
            elif t < 14.85:
                # Upturned jagged crater rim framing the monument
                r = 0.56
                y = 0.022
                tilt = 48.0 + 6.0 * math.sin(k * 1.7)
            else:
                # Seal back over fissure at end of loop
                u = (t - 14.85) / 1.15
                r = 0.56 - 0.40 * _ease_in_cubic(u)
                y = 0.022 - 0.018 * u
                tilt = (48.0 + 6.0 * math.sin(k * 1.7)) * (1.0 - _ease_in_cubic(u))

            s_trans.append((0.0, y, r))
            eul = (-tilt, (k % 3 - 1) * 8.0, 0.0)
            s_eulers.append(eul)
            s_quats.append(euler_to_quat(math.radians(eul[0]), math.radians(eul[1]), 0.0))

        slab_name = f"Earth_Crust_Slab_{k}"
        parts.append(
            ScenePart(
                name=slab_name,
                mesh=slab_rock,
                material_index=MAT_BASALT,
                parent=carrier_name,
                anim_translations=s_trans,
                anim_rotations_quat=s_quats,
                anim_rotations_euler_deg=s_eulers,
            )
        )
        parts.append(
            ScenePart(
                name=f"Earth_Slab_Magma_{k}",
                mesh=slab_magma,
                material_index=MAT_EMERALD,
                parent=slab_name,
            )
        )

    # 14 Ejected Earth Debris & Magma-Rock Chunks flying in parabolic arcs at burst
    debris_geo = make_octahedron_crystal(0.026, 0.032, 0.022)
    for k in range(14):
        ang = 2.0 * math.pi * k / 14.0 + 0.22
        r0 = 0.14 + 0.10 * (k % 3)
        r1 = 0.68 + 0.28 * ((k * 3) % 5) / 4.0
        peak_h = 0.55 + 0.58 * ((k * 7) % 5) / 4.0
        t_launch = 0.54 + 0.03 * (k % 4)
        dur_flight = 1.35 + 0.12 * (k % 3)

        d_trans: List[Vec3] = []
        d_scales: List[Vec3] = []
        d_eulers: List[Vec3] = []
        d_quats: List[Tuple[float, float, float, float]] = []
        for t in time_samples:
            if t_launch <= t <= t_launch + dur_flight:
                u = (t - t_launch) / dur_flight
                rad = r0 + (r1 - r0) * u
                y = 0.02 + peak_h * 4.0 * u * (1.0 - u)
                sc = max(0.001, math.sin(math.pi * u) ** 0.35)
                d_trans.append((rad * math.cos(ang), y, rad * math.sin(ang)))
                d_scales.append((sc, sc, sc))
                eul = (720.0 * u + k * 25.0, 540.0 * u, 360.0 * u)
                d_eulers.append(eul)
                d_quats.append(euler_to_quat(math.radians(eul[0]), math.radians(eul[1]), math.radians(eul[2])))
            else:
                d_trans.append((0.0, 0.0, 0.0))
                d_scales.append((0.001, 0.001, 0.001))
                d_eulers.append((0.0, 0.0, 0.0))
                d_quats.append((0.0, 0.0, 0.0, 1.0))

        parts.append(
            ScenePart(
                name=f"Earth_Debris_{k}",
                mesh=debris_geo,
                material_index=MAT_BASALT if (k % 3 != 0) else MAT_EMERALD,
                anim_translations=d_trans,
                anim_scales=d_scales,
                anim_rotations_quat=d_quats,
                anim_rotations_euler_deg=d_eulers,
            )
        )

    # ------------------------------------------------------------------
    # 1. AR Surface Ground Sigil & Rotating Floor Halo (reveal with burst)
    # ------------------------------------------------------------------
    sigil_quad = transform_mesh(
        make_quad_plate(1.36, 1.36),
        translate=(0.0, 0.002, 0.0),
        rotate_xyz=(-math.pi / 2.0, 0.0, 0.0),
    )
    sigil_scales = [
        (
            _envelope_scale(t, 0.60, 1.50, 14.85, 15.85),
            1.0,
            _envelope_scale(t, 0.60, 1.50, 14.85, 15.85),
        )
        for t in time_samples
    ]
    parts.append(
        ScenePart(
            name="AR_Floor_Sigil",
            mesh=sigil_quad,
            material_index=MAT_SIGIL,
            anim_scales=sigil_scales,
        )
    )

    floor_halo = transform_mesh(
        make_beveled_ring(0.585, 0.608, 0.006, segments=48, bevel=0.002),
        rotate_xyz=(math.pi / 2.0, 0.0, 0.0),
    )
    halo_rots_q = [axis_angle_quat((0, 1, 0), 2.0 * math.pi * _u_show(t)) for t in time_samples]
    halo_rots_e = [(0.0, 360.0 * _u_show(t), 0.0) for t in time_samples]
    parts.append(
        ScenePart(
            name="AR_Floor_Halo_Ring",
            mesh=floor_halo,
            material_index=MAT_EMERALD,
            translation=(0.0, 0.006, 0.0),
            anim_rotations_quat=halo_rots_q,
            anim_rotations_euler_deg=halo_rots_e,
            anim_scales=sigil_scales,
        )
    )

    # ------------------------------------------------------------------
    # 2. Stepped Octagonal Latverian Fortress Plinth (bursts up 0.55..1.35s)
    # ------------------------------------------------------------------
    plinth_erupt_scales: List[Vec3] = []
    for t in time_samples:
        sy = _envelope_scale(t, 0.55, 1.32, 14.85, 15.75)
        sxz = 0.25 + 0.75 * sy if sy > 0.01 else 0.001
        plinth_erupt_scales.append((sxz, sy, sxz))
    parts.append(ScenePart(name="Plinth_Erupt_Root", anim_scales=plinth_erupt_scales))

    oct_phase = math.pi / 8.0
    plinth_dark_meshes = [
        make_frustum(0.47, 0.43, 0.08, segments=8, phase=oct_phase),
        transform_mesh(make_frustum(0.39, 0.35, 0.12, segments=8, phase=oct_phase), translate=(0.0, 0.10, 0.0)),
        transform_mesh(make_frustum(0.36, 0.32, 0.025, segments=8, phase=oct_phase), translate=(0.0, 0.215, 0.0)),
    ]
    parts.append(ScenePart(name="Plinth_Obsidian_Core", mesh=merge_meshes(plinth_dark_meshes), material_index=MAT_OBSIDIAN, parent="Plinth_Erupt_Root"))

    plinth_em_meshes = [
        transform_mesh(make_frustum(0.415, 0.415, 0.022, segments=8, phase=oct_phase), translate=(0.0, 0.08, 0.0)),
    ]
    plinth_gold_meshes: List[MeshData] = []
    for i in range(8):
        ang = oct_phase + i * (math.pi / 4.0)
        cx, cz = math.cos(ang), math.sin(ang)
        buttress = transform_mesh(
            make_box(0.042, 0.19, 0.068),
            translate=(cx * 0.405, 0.095, cz * 0.405),
            rotate_xyz=(0.0, -ang + math.pi / 2.0, 0.0),
        )
        plinth_gold_meshes.append(buttress)
        f_ang = i * (math.pi / 4.0)
        fx, fz = math.cos(f_ang), math.sin(f_ang)
        slit = transform_mesh(
            make_box(0.09, 0.075, 0.015),
            translate=(fx * 0.355, 0.16, fz * 0.355),
            rotate_xyz=(0.0, -f_ang + math.pi / 2.0, 0.0),
        )
        plinth_em_meshes.append(slit)

    parts.append(ScenePart(name="Plinth_Gold_Buttresses", mesh=merge_meshes(plinth_gold_meshes), material_index=MAT_GOLD, parent="Plinth_Erupt_Root"))
    parts.append(ScenePart(name="Plinth_Emerald_Conduits", mesh=merge_meshes(plinth_em_meshes), material_index=MAT_EMERALD, parent="Plinth_Erupt_Root"))

    # ------------------------------------------------------------------
    # 3. Front & Rear Angled Department Plaques (RCSS CS Dept)
    # ------------------------------------------------------------------
    plaque_w, plaque_h = 0.50, 0.156
    plaque_tilt = math.radians(-18.0)
    plaque_frames: List[MeshData] = []
    plaque_faces: List[MeshData] = []
    for sign_z, rot_y in [(1.0, 0.0), (-1.0, math.pi)]:
        frame = make_box(plaque_w + 0.028, plaque_h + 0.024, 0.022)
        face = transform_mesh(make_quad_plate(plaque_w, plaque_h), translate=(0.0, 0.0, 0.012))
        frame_t = transform_mesh(frame, rotate_xyz=(plaque_tilt, 0.0, 0.0))
        face_t = transform_mesh(face, rotate_xyz=(plaque_tilt, 0.0, 0.0))
        if rot_y != 0.0:
            frame_t = transform_mesh(frame_t, rotate_xyz=(0.0, rot_y, 0.0))
            face_t = transform_mesh(face_t, rotate_xyz=(0.0, rot_y, 0.0))
        pos_p = (0.0, 0.125, sign_z * 0.42)
        plaque_frames.append(transform_mesh(frame_t, translate=pos_p))
        plaque_faces.append(transform_mesh(face_t, translate=pos_p))

    parts.append(ScenePart(name="Dept_Plaque_Frames", mesh=merge_meshes(plaque_frames), material_index=MAT_GOLD, parent="Plinth_Erupt_Root"))
    parts.append(ScenePart(name="Dept_Plaque_Faces", mesh=merge_meshes(plaque_faces), material_index=MAT_PLAQUE, parent="Plinth_Erupt_Root"))

    # ------------------------------------------------------------------
    # 4. Twin Latverian Fortress Pylons & Sovereign Outer Arch (erupts 0.78..1.65s)
    # ------------------------------------------------------------------
    pylon_erupt_scales: List[Vec3] = []
    for t in time_samples:
        sy = _envelope_scale(t, 0.78, 1.65, 14.85, 15.65)
        sxz = 0.45 + 0.55 * sy if sy > 0.01 else 0.001
        pylon_erupt_scales.append((sxz, sy, sxz))
    parts.append(ScenePart(name="Pylons_Erupt_Root", translation=(0.0, 0.18, 0.0), anim_scales=pylon_erupt_scales))

    pylon_dark: List[MeshData] = []
    pylon_gold: List[MeshData] = []
    pylon_em: List[MeshData] = []
    # Geometries shifted by -0.18 in Y since parent Pylons_Erupt_Root is at y = 0.18
    for side in (-1.0, 1.0):
        px = side * 0.44
        pylon_dark.append(transform_mesh(make_box(0.095, 1.02, 0.14), translate=(px, 0.54, 0.0)))
        pylon_dark.append(transform_mesh(make_frustum(0.11, 0.085, 0.14, segments=4, phase=math.pi / 4.0), translate=(px, 0.0, 0.0)))
        pylon_gold.append(transform_mesh(make_frustum(0.082, 0.012, 0.16, segments=4, phase=math.pi / 4.0), translate=(px, 1.05, 0.0)))
        pylon_em.append(transform_mesh(make_box(0.022, 0.88, 0.148), translate=(px, 0.54, 0.0)))
        pylon_em.append(transform_mesh(make_box(0.102, 0.84, 0.022), translate=(px, 0.54, 0.0)))
        for fy in (0.30, 0.66, 0.94):
            pylon_gold.append(transform_mesh(make_box(0.06, 0.028, 0.09), translate=(side * 0.385, fy, 0.0)))

    arch_local_c = (0.0, 0.66, 0.0)
    pylon_dark.append(transform_mesh(make_beveled_ring(0.415, 0.460, 0.065, segments=48, bevel=0.010), translate=arch_local_c))
    pylon_gold.append(transform_mesh(make_beveled_ring(0.410, 0.422, 0.072, segments=48, bevel=0.004), translate=arch_local_c))

    pylon_gold.append(transform_mesh(make_box(0.24, 0.045, 0.075), translate=(0.0, 1.12, 0.0)))
    for sx, sy, rot_z in [(-0.095, 1.19, 0.22), (0.0, 1.22, 0.0), (0.095, 1.19, -0.22)]:
        prong = transform_mesh(make_frustum(0.032, 0.005, 0.13, segments=4, phase=math.pi / 4.0), translate=(sx, sy - 0.05, 0.0), rotate_xyz=(0.0, 0.0, rot_z))
        pylon_gold.append(prong)

    parts.append(ScenePart(name="Fortress_Pylons_Obsidian", mesh=merge_meshes(pylon_dark), material_index=MAT_OBSIDIAN, parent="Pylons_Erupt_Root"))
    parts.append(ScenePart(name="Fortress_Pylons_Gold", mesh=merge_meshes(pylon_gold), material_index=MAT_GOLD, parent="Pylons_Erupt_Root"))
    parts.append(ScenePart(name="Fortress_Pylons_Emerald", mesh=merge_meshes(pylon_em), material_index=MAT_EMERALD, parent="Pylons_Erupt_Root"))

    # ------------------------------------------------------------------
    # 5. Triple-Gyroscope Portal Rings, Iris & Vortex (snap-expand 1.00..1.90s)
    # ------------------------------------------------------------------
    portal_center = (0.0, 0.84, 0.0)
    portal_erupt_scales = [(_envelope_scale(t, 1.00, 1.88, 14.85, 15.60),) * 3 for t in time_samples]

    r1_obs = [make_beveled_ring(0.376, 0.402, 0.038, segments=48, bevel=0.006)]
    r1_gold: List[MeshData] = []
    for k in range(16):
        a = 2.0 * math.pi * k / 16.0
        rune = transform_mesh(
            make_box(0.022, 0.034, 0.044),
            translate=(0.389 * math.cos(a), 0.389 * math.sin(a), 0.0),
            rotate_xyz=(0.0, 0.0, a),
        )
        r1_gold.append(rune)

    r1_eulers = [
        (7.0 * math.sin(2.0 * math.pi * _u_show(t)), 4.0 * math.cos(2.0 * math.pi * _u_show(t)), 360.0 * _u_show(t))
        for t in time_samples
    ]
    r1_quats = [euler_to_quat(math.radians(rx), math.radians(ry), math.radians(rz)) for rx, ry, rz in r1_eulers]
    parts.append(
        ScenePart(
            name="Portal_Ring1_Obsidian",
            mesh=merge_meshes(r1_obs),
            material_index=MAT_OBSIDIAN,
            translation=portal_center,
            anim_rotations_quat=r1_quats,
            anim_rotations_euler_deg=r1_eulers,
            anim_scales=portal_erupt_scales,
        )
    )
    parts.append(ScenePart(name="Portal_Ring1_Runes", mesh=merge_meshes(r1_gold), material_index=MAT_GOLD, parent="Portal_Ring1_Obsidian"))

    r2_body = make_beveled_ring(0.312, 0.338, 0.030, segments=48, bevel=0.005)
    r2_nodes: List[MeshData] = []
    for k in range(12):
        a = 2.0 * math.pi * k / 12.0
        node = transform_mesh(
            make_octahedron_crystal(0.014, 0.018, 0.018),
            translate=(0.325 * math.cos(a), 0.325 * math.sin(a), 0.0),
            rotate_xyz=(0.0, 0.0, a),
        )
        r2_nodes.append(node)

    r2_eulers = [
        (11.0 * math.sin(2.0 * math.pi * _u_show(t)), 13.0 * math.cos(2.0 * math.pi * _u_show(t)), -720.0 * _u_show(t))
        for t in time_samples
    ]
    r2_quats = [euler_to_quat(math.radians(rx), math.radians(ry), math.radians(rz)) for rx, ry, rz in r2_eulers]
    parts.append(
        ScenePart(
            name="Portal_Ring2_Body",
            mesh=r2_body,
            material_index=MAT_GOLD,
            translation=portal_center,
            anim_rotations_quat=r2_quats,
            anim_rotations_euler_deg=r2_eulers,
            anim_scales=portal_erupt_scales,
        )
    )
    parts.append(ScenePart(name="Portal_Ring2_Nodes", mesh=merge_meshes(r2_nodes), material_index=MAT_EMERALD, parent="Portal_Ring2_Body"))

    r3_body = make_beveled_ring(0.256, 0.278, 0.022, segments=40, bevel=0.004)
    r3_eulers = [
        (-12.0 * math.cos(2.0 * math.pi * _u_show(t)), 14.0 * math.sin(2.0 * math.pi * _u_show(t)), 1080.0 * _u_show(t))
        for t in time_samples
    ]
    r3_quats = [euler_to_quat(math.radians(rx), math.radians(ry), math.radians(rz)) for rx, ry, rz in r3_eulers]
    parts.append(
        ScenePart(
            name="Portal_Ring3_Gyro",
            mesh=r3_body,
            material_index=MAT_CYAN,
            translation=portal_center,
            anim_rotations_quat=r3_quats,
            anim_rotations_euler_deg=r3_eulers,
            anim_scales=portal_erupt_scales,
        )
    )

    parts.append(ScenePart(name="Portal_Iris_Group", translation=(0.0, 0.84, -0.008), anim_scales=portal_erupt_scales))
    blade_geo = transform_mesh(make_box(0.085, 0.032, 0.012), translate=(-0.038, 0.0, 0.0))
    blade_tip = transform_mesh(make_box(0.018, 0.034, 0.014), translate=(-0.075, 0.0, 0.0))
    for k in range(8):
        ang = 2.0 * math.pi * k / 8.0
        piv_name = f"Iris_Pivot_{k}"
        parts.append(
            ScenePart(
                name=piv_name,
                parent="Portal_Iris_Group",
                translation=(0.245 * math.cos(ang), 0.245 * math.sin(ang), 0.0),
                rotation_quat=axis_angle_quat((0, 0, 1), ang),
                rotation_euler_deg=(0.0, 0.0, math.degrees(ang)),
            )
        )
        b_eulers = [
            (0.0, 0.0, 26.0 + 22.0 * math.sin(4.0 * math.pi * _u_show(t) + k * 0.25))
            for t in time_samples
        ]
        b_quats = [axis_angle_quat((0, 0, 1), math.radians(rz)) for _, _, rz in b_eulers]
        b_name = f"Iris_Blade_{k}"
        parts.append(
            ScenePart(
                name=b_name,
                mesh=blade_geo,
                material_index=MAT_OBSIDIAN,
                parent=piv_name,
                anim_rotations_quat=b_quats,
                anim_rotations_euler_deg=b_eulers,
            )
        )
        parts.append(ScenePart(name=f"Iris_Blade_Tip_{k}", mesh=blade_tip, material_index=MAT_EMERALD, parent=b_name))

    vortex_quad = make_quad_plate(0.51, 0.51)
    vortex_rots_q = [axis_angle_quat((0, 0, 1), 4.0 * math.pi * _u_show(t)) for t in time_samples]
    vortex_rots_e = [(0.0, 0.0, 720.0 * _u_show(t)) for t in time_samples]
    vortex_scales = []
    for t in time_samples:
        env = _envelope_scale(t, 0.90, 1.75, 14.85, 15.55)
        pulse = 0.96 + 0.06 * math.sin(4.0 * math.pi * _u_show(t))
        vortex_scales.append((env * pulse, env * pulse, 1.0))
    parts.append(
        ScenePart(
            name="Portal_Vortex_Disc",
            mesh=vortex_quad,
            material_index=MAT_VORTEX,
            translation=(0.0, 0.84, -0.025),
            anim_rotations_quat=vortex_rots_q,
            anim_rotations_euler_deg=vortex_rots_e,
            anim_scales=vortex_scales,
        )
    )

    # ------------------------------------------------------------------
    # 6. Hero Extruded 3D Typography: EUPHORIA / 2K26 / WAY TO LATVERIA
    # ------------------------------------------------------------------
    euph_face, euph_side = font_hero.extrude_text("EUPHORIA", height=0.145, depth=0.036, letter_spacing=0.06)
    euph_halo_f, euph_halo_s = font_hero.extrude_text("EUPHORIA", height=0.150, depth=0.018, letter_spacing=0.058)
    euph_halo = transform_mesh(merge_meshes([euph_halo_f, euph_halo_s]), translate=(0.0, -0.002, -0.015), scale=(1.01, 1.02, 1.0))

    euph_trans = []
    euph_scales = []
    for t in time_samples:
        env = _envelope_scale(t, 1.25, 2.15, 14.85, 15.50)
        z_burst = 0.165 * _ease_out_cubic((t - 1.25) / 0.70) if t < 1.95 else 0.165
        euph_trans.append((0.0, 0.845 + 0.018 * math.sin(4.0 * math.pi * _u_show(t)), z_burst))
        euph_scales.append((env, env, env))
    parts.append(
        ScenePart(
            name="Hero_Euphoria_Faces",
            mesh=euph_face,
            material_index=MAT_PLATINUM,
            anim_translations=euph_trans,
            anim_scales=euph_scales,
        )
    )
    parts.append(ScenePart(name="Hero_Euphoria_Sides", mesh=euph_side, material_index=MAT_GOLD, parent="Hero_Euphoria_Faces"))
    parts.append(ScenePart(name="Hero_Euphoria_Aura", mesh=euph_halo, material_index=MAT_EMERALD, parent="Hero_Euphoria_Faces"))

    # "2K26" inside faceted Hex Shield Badge
    y2k_face, y2k_side = font_hero.extrude_text("2K26", height=0.105, depth=0.032, letter_spacing=0.07)
    shield_back = transform_mesh(
        make_frustum(0.185, 0.185, 0.020, segments=6, phase=math.pi / 6.0),
        translate=(0.0, 0.044, -0.022),
        rotate_xyz=(math.pi / 2.0, 0.0, 0.0),
        scale=(1.22, 1.0, 0.56),
    )
    shield_rim = transform_mesh(
        make_beveled_ring(0.165, 0.192, 0.024, segments=6, bevel=0.004),
        translate=(0.0, 0.044, -0.018),
        scale=(1.22, 0.56, 1.0),
    )
    y2k_trans = []
    y2k_scales = []
    for t in time_samples:
        env = _envelope_scale(t, 1.40, 2.28, 14.85, 15.50)
        z_burst = 0.185 * _ease_out_cubic((t - 1.40) / 0.70) if t < 2.10 else 0.185
        y2k_trans.append((0.0, 0.640 + 0.015 * math.sin(4.0 * math.pi * _u_show(t) + 1.2), z_burst))
        y2k_scales.append((env, env, env))
    y2k_eulers = [(0.0, 5.0 * math.sin(2.0 * math.pi * _u_show(t)), 0.0) for t in time_samples]
    y2k_quats = [euler_to_quat(0.0, math.radians(ry), 0.0) for _, ry, _ in y2k_eulers]
    parts.append(
        ScenePart(
            name="Hero_2K26_Group",
            mesh=y2k_face,
            material_index=MAT_CYAN,
            anim_translations=y2k_trans,
            anim_rotations_quat=y2k_quats,
            anim_rotations_euler_deg=y2k_eulers,
            anim_scales=y2k_scales,
        )
    )
    parts.append(ScenePart(name="Hero_2K26_Sides", mesh=y2k_side, material_index=MAT_GOLD, parent="Hero_2K26_Group"))
    parts.append(ScenePart(name="Hero_2K26_Shield", mesh=shield_back, material_index=MAT_OBSIDIAN, parent="Hero_2K26_Group"))
    parts.append(ScenePart(name="Hero_2K26_Shield_Rim", mesh=shield_rim, material_index=MAT_GOLD, parent="Hero_2K26_Group"))

    # Tagline Banner: "WAY TO LATVERIA"
    banner_w, banner_h, curve_r = 0.78, 0.115, 0.92
    banner_plate = make_curved_banner(banner_w, banner_h, 0.024, curve_r, segments=24)
    banner_trim_top = transform_mesh(make_curved_banner(banner_w + 0.02, 0.014, 0.030, curve_r, segments=24), translate=(0.0, banner_h * 0.5, 0.0))
    banner_trim_bot = transform_mesh(make_curved_banner(banner_w + 0.02, 0.014, 0.030, curve_r, segments=24), translate=(0.0, -banner_h * 0.5, 0.0))

    wtl_face, wtl_side = font_sub.extrude_text(
        "WAY TO LATVERIA",
        height=0.068,
        depth=0.024,
        letter_spacing=0.08,
        curve_radius=curve_r + 0.014,
    )
    wtl_face = transform_mesh(wtl_face, translate=(0.0, -0.028, 0.018))
    wtl_side = transform_mesh(wtl_side, translate=(0.0, -0.028, 0.018))
    chev_l = transform_mesh(make_box(0.024, 0.055, 0.028), translate=(-0.345, 0.0, 0.068), rotate_xyz=(0.0, 0.35, 0.0))
    chev_r = transform_mesh(make_box(0.024, 0.055, 0.028), translate=(0.345, 0.0, 0.068), rotate_xyz=(0.0, -0.35, 0.0))

    wtl_trans = []
    wtl_scales = []
    for t in time_samples:
        env = _envelope_scale(t, 1.55, 2.40, 14.85, 15.50)
        z_burst = 0.215 * _ease_out_cubic((t - 1.55) / 0.70) if t < 2.25 else 0.215
        wtl_trans.append((0.0, 0.39 + 0.011 * math.sin(4.0 * math.pi * _u_show(t) + 2.3), z_burst))
        wtl_scales.append((env, env, env))
    parts.append(
        ScenePart(
            name="Banner_WayToLatveria",
            mesh=banner_plate,
            material_index=MAT_OBSIDIAN,
            anim_translations=wtl_trans,
            anim_scales=wtl_scales,
        )
    )
    parts.append(ScenePart(name="Banner_Trim", mesh=merge_meshes([banner_trim_top, banner_trim_bot]), material_index=MAT_GOLD, parent="Banner_WayToLatveria"))
    parts.append(ScenePart(name="Banner_Text_Faces", mesh=wtl_face, material_index=MAT_EMERALD, parent="Banner_WayToLatveria"))
    parts.append(ScenePart(name="Banner_Text_Sides", mesh=wtl_side, material_index=MAT_GOLD, parent="Banner_WayToLatveria"))
    parts.append(ScenePart(name="Banner_Chevrons", mesh=merge_meshes([chev_l, chev_r]), material_index=MAT_CYAN, parent="Banner_WayToLatveria"))

    # ------------------------------------------------------------------
    # 7. Apex Floating Sovereign Emerald Crystal & Spinning Halo
    # ------------------------------------------------------------------
    crystal_geo = make_octahedron_crystal(0.048, 0.095, 0.048)
    crys_scales = [(_envelope_scale(t, 1.65, 2.55, 14.85, 15.55),) * 3 for t in time_samples]
    crys_trans = [
        (0.0, 1.49 + 0.025 * math.sin(4.0 * math.pi * _u_show(t)), 0.0)
        for t in time_samples
    ]
    crys_rots_q = [axis_angle_quat((0, 1, 0), 4.0 * math.pi * _u_show(t)) for t in time_samples]
    crys_rots_e = [(0.0, 720.0 * _u_show(t), 0.0) for t in time_samples]
    parts.append(
        ScenePart(
            name="Apex_Emerald_Crystal",
            mesh=crystal_geo,
            material_index=MAT_EMERALD,
            anim_translations=crys_trans,
            anim_rotations_quat=crys_rots_q,
            anim_rotations_euler_deg=crys_rots_e,
            anim_scales=crys_scales,
        )
    )

    apex_halo = transform_mesh(make_torus_arc(0.11, 0.008, seg_major=36, seg_minor=8), rotate_xyz=(math.radians(72.0), 0.0, 0.0))
    apex_halo_q = [axis_angle_quat((0, 1, 0), -6.0 * math.pi * _u_show(t)) for t in time_samples]
    apex_halo_e = [(0.0, -1080.0 * _u_show(t), 0.0) for t in time_samples]
    parts.append(
        ScenePart(
            name="Apex_Crystal_Halo",
            mesh=apex_halo,
            material_index=MAT_GOLD,
            translation=(0.0, 1.49, 0.0),
            anim_rotations_quat=apex_halo_q,
            anim_rotations_euler_deg=apex_halo_e,
            anim_scales=crys_scales,
        )
    )

    # ------------------------------------------------------------------
    # 8. Rising Holographic Scanner Wave Ring (active during showcase)
    # ------------------------------------------------------------------
    scan_ring = transform_mesh(make_torus_arc(0.47, 0.006, seg_major=48, seg_minor=8), rotate_xyz=(math.pi / 2.0, 0.0, 0.0))
    scan_trans: List[Vec3] = []
    scan_scales: List[Vec3] = []
    for t in time_samples:
        if t_intro <= t <= t_show_end:
            u = (2.0 * _u_show(t)) % 1.0
            y = 0.05 + 1.25 * u
            env = math.sin(math.pi * u) ** 0.5
            s = (0.75 + 0.35 * (1.0 - u)) * env
            scan_trans.append((0.0, y, 0.0))
            scan_scales.append((s, max(0.001, env), s))
        else:
            scan_trans.append((0.0, 0.05, 0.0))
            scan_scales.append((0.001, 0.001, 0.001))
    parts.append(
        ScenePart(
            name="Holo_Scanner_Ring",
            mesh=scan_ring,
            material_index=MAT_CYAN,
            anim_translations=scan_trans,
            anim_scales=scan_scales,
        )
    )

    # ------------------------------------------------------------------
    # 9. 4 Orbiting Cyber-Obelisks (emerge 1.70..2.55s)
    # ------------------------------------------------------------------
    orbit_rots_q = [axis_angle_quat((0, 1, 0), 2.0 * math.pi * _u_show(t)) for t in time_samples]
    orbit_rots_e = [(0.0, 360.0 * _u_show(t), 0.0) for t in time_samples]
    ob_erupt_scales = [(_envelope_scale(t, 1.70, 2.55, 14.85, 15.55),) * 3 for t in time_samples]
    parts.append(
        ScenePart(
            name="Obelisk_Orbit_Carrier",
            anim_rotations_quat=orbit_rots_q,
            anim_rotations_euler_deg=orbit_rots_e,
            anim_scales=ob_erupt_scales,
        )
    )
    ob_body = merge_meshes([
        make_frustum(0.028, 0.004, 0.095, segments=4, phase=math.pi / 4.0),
        transform_mesh(make_frustum(0.028, 0.004, 0.055, segments=4, phase=math.pi / 4.0), rotate_xyz=(math.pi, 0.0, 0.0)),
    ])
    ob_core = make_octahedron_crystal(0.016, 0.022, 0.016)
    for k in range(4):
        ang = k * (math.pi / 2.0) + math.pi / 4.0
        ox, oz = 0.63 * math.cos(ang), 0.63 * math.sin(ang)
        ob_trans = [
            (ox, 0.44 + 0.08 * math.sin(4.0 * math.pi * _u_show(t) + k * (math.pi / 2.0)), oz)
            for t in time_samples
        ]
        ob_name = f"Orbit_Obelisk_{k}"
        parts.append(
            ScenePart(
                name=ob_name,
                mesh=ob_body,
                material_index=MAT_OBSIDIAN,
                parent="Obelisk_Orbit_Carrier",
                anim_translations=ob_trans,
            )
        )
        parts.append(ScenePart(name=f"Orbit_Obelisk_Core_{k}", mesh=ob_core, material_index=MAT_EMERALD, parent=ob_name, translation=(0.0, 0.03, 0.0)))

    # ------------------------------------------------------------------
    # 10. 16 Spiraling Arcane-Tech Energy Shards (fade smoothly in after burst)
    # ------------------------------------------------------------------
    shard_geo = make_octahedron_crystal(0.014, 0.022, 0.014)
    for k in range(16):
        phase0 = k / 16.0
        r_base = 0.50 + 0.16 * ((k % 4) / 3.0)
        ang0 = 2.0 * math.pi * k / 16.0
        s_trans: List[Vec3] = []
        s_scales: List[Vec3] = []
        s_quats: List[Tuple[float, float, float, float]] = []
        s_eulers: List[Vec3] = []
        for t in time_samples:
            gate = _envelope_scale(t, 1.85, 2.75, 14.85, 15.55)
            u = (_u_show(t) + phase0) % 1.0
            ang = ang0 + 2.0 * math.pi * u
            rad = r_base * (1.0 - 0.22 * u)
            y = 0.15 + 1.30 * u
            env = max(0.001, (math.sin(math.pi * u) ** 0.75) * min(1.0, gate))
            s_trans.append((rad * math.cos(ang), y, rad * math.sin(ang)))
            s_scales.append((env, env, env))
            ry_deg = 720.0 * _u_show(t) + k * 22.5
            rx_deg = 360.0 * _u_show(t)
            s_eulers.append((rx_deg, ry_deg, 0.0))
            s_quats.append(euler_to_quat(math.radians(rx_deg), math.radians(ry_deg), 0.0))

        parts.append(
            ScenePart(
                name=f"Energy_Shard_{k}",
                mesh=shard_geo,
                material_index=MAT_EMERALD if (k % 2 == 0) else MAT_GOLD,
                anim_translations=s_trans,
                anim_scales=s_scales,
                anim_rotations_quat=s_quats,
                anim_rotations_euler_deg=s_eulers,
            )
        )

    return materials, textures, parts, time_samples


def main() -> None:
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    glb_path = os.path.join(root_dir, "euphoria-2k26-latveria.glb")
    usdz_path = os.path.join(root_dir, "euphoria-2k26-latveria.usdz")

    materials, textures, parts, time_samples = _build_scene()
    total_tris = sum(len(p.mesh.indices) // 3 for p in parts if p.mesh is not None)
    print(f"Scene built: {len(parts)} nodes, {total_tris} triangles, {len(time_samples)} keyframes")

    export_glb(glb_path, materials, textures, parts, time_samples, animation_name="Euphoria_2k26_EarthBurst_Loop")
    print(f"Exported GLB: {glb_path} ({os.path.getsize(glb_path):,} bytes)")

    export_usdz(usdz_path, materials, textures, parts, time_samples)
    print(f"Exported USDZ: {usdz_path} ({os.path.getsize(usdz_path):,} bytes)")


if __name__ == "__main__":
    main()
