"""Build brand-new modular GLB assets and Apple AR Quick Look USDZ for WAY TO LATVERIA."""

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
    make_frustum,
    make_octahedron_crystal,
    make_quad_plate,
    make_torus_arc,
    merge_meshes,
    transform_mesh,
)
from kingdom_textures import build_kingdom_textures
from ttf_mesh import MeshData, Vec2, Vec3


def _make_uv_disc(radius: float, segments: int = 64, y: float = 0.0) -> MeshData:
    """Create a horizontal (+Y) circular disc with planar (0..1) UVs matching radial textures."""
    pos: List[Vec3] = [(0.0, y, 0.0)]
    nrm: List[Vec3] = [(0.0, 1.0, 0.0)]
    uv: List[Vec2] = [(0.5, 0.5)]
    idx: List[int] = []
    for i in range(segments):
        a = 2.0 * math.pi * i / segments
        ca, sa = math.cos(a), math.sin(a)
        pos.append((radius * ca, y, radius * sa))
        nrm.append((0.0, 1.0, 0.0))
        uv.append((0.5 + 0.5 * ca, 0.5 + 0.5 * sa))
    for i in range(segments):
        j = (i + 1) % segments
        idx.extend([0, 1 + j, 1 + i])
    return MeshData(pos, nrm, uv, idx)


def _make_gear_ring(r_in: float, r_out: float, thickness: float, teeth: int = 24) -> MeshData:
    parts = [make_beveled_ring(r_in, r_out, thickness, segments=max(32, teeth * 2), bevel=thickness * 0.18)]
    tooth_w = (2.0 * math.pi * r_out) / (teeth * 2.3)
    tooth_h = (r_out - r_in) * 0.45
    for k in range(teeth):
        a = 2.0 * math.pi * k / teeth
        t_box = transform_mesh(
            make_box(tooth_h, tooth_w, thickness * 0.88),
            translate=((r_out + tooth_h * 0.42) * math.cos(a), (r_out + tooth_h * 0.42) * math.sin(a), 0.0),
            rotate_xyz=(0.0, 0.0, a),
        )
        parts.append(t_box)
    return merge_meshes(parts)


def main() -> None:
    root_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    tex_dir = os.path.join(root_dir, "assets", "textures_kingdom")
    models_dir = os.path.join(root_dir, "assets", "models")
    os.makedirs(models_dir, exist_ok=True)

    textures = build_kingdom_textures(tex_dir)

    # Shared PBR Materials for the Ancient Kingdom
    mat_stone = MaterialSpec(
        name="AncientStone",
        base_color=(0.30, 0.31, 0.29, 1.0),
        metallic=0.06,
        roughness=0.86,
    )
    mat_platform_top = MaterialSpec(
        name="PlatformRunes",
        base_color=(1.0, 1.0, 1.0, 1.0),
        metallic=0.15,
        roughness=0.72,
        emissive=(0.12, 0.85, 0.45),
        texture_key="ancient_stone_platform.png",
        emissive_texture_key="ancient_stone_emissive.png",
    )
    mat_obsidian = MaterialSpec(
        name="ObsidianRoyal",
        base_color=(0.055, 0.065, 0.075, 1.0),
        metallic=0.82,
        roughness=0.26,
    )
    mat_gold = MaterialSpec(
        name="AncientGold",
        base_color=(0.88, 0.68, 0.24, 1.0),
        metallic=0.95,
        roughness=0.22,
        emissive=(0.05, 0.03, 0.01),
    )
    mat_emerald = MaterialSpec(
        name="EmeraldEnergy",
        base_color=(0.05, 0.94, 0.48, 1.0),
        metallic=0.15,
        roughness=0.14,
        emissive=(0.12, 1.0, 0.52),
    )
    mat_mech_runes = MaterialSpec(
        name="MechanismRunes",
        base_color=(1.0, 1.0, 1.0, 1.0),
        metallic=0.78,
        roughness=0.28,
        emissive=(0.25, 0.95, 0.55),
        texture_key="mechanism_runes.png",
        emissive_texture_key="mechanism_runes.png",
    )
    mat_pillar_runes = MaterialSpec(
        name="PillarInscriptions",
        base_color=(1.0, 1.0, 1.0, 1.0),
        metallic=0.35,
        roughness=0.58,
        emissive=(0.20, 0.95, 0.52),
        texture_key="pillar_inscriptions.png",
        emissive_texture_key="pillar_inscriptions.png",
    )
    mat_cracks = MaterialSpec(
        name="GroundCracks",
        base_color=(1.0, 1.0, 1.0, 1.0),
        metallic=0.0,
        roughness=0.90,
        emissive=(0.45, 1.0, 0.65),
        alpha_mode="BLEND",
        double_sided=True,
        texture_key="ground_cracks.png",
        emissive_texture_key="ground_cracks.png",
    )

    # ==================================================================
    # MODULE 1: ancient-platform-mechanism.glb
    # ==================================================================
    m1_mats = [mat_stone, mat_platform_top, mat_obsidian, mat_gold, mat_emerald, mat_mech_runes, mat_cracks]
    m1_tex = {
        k: textures[k]
        for k in ("ancient_stone_platform.png", "ancient_stone_emissive.png", "mechanism_runes.png", "ground_cracks.png")
    }
    m1_parts: List[ScenePart] = []

    # Ground fracture disc (y = 0.004)
    crack_disc = transform_mesh(
        make_quad_plate(4.5, 4.5),
        translate=(0.0, 0.004, 0.0),
        rotate_xyz=(-math.pi / 2.0, 0.0, 0.0),
    )
    m1_parts.append(ScenePart(name="GroundCrackDisc", mesh=crack_disc, material_index=6))

    # 12 Jagged Stone/Earth Slabs for Scene 02 destruction
    slab_top = merge_meshes([
        make_frustum(0.32, 0.22, 0.09, segments=5, phase=0.3),
        transform_mesh(make_octahedron_crystal(0.18, 0.06, 0.15), translate=(0.02, 0.07, 0.0)),
    ])
    slab_glow = transform_mesh(make_box(0.22, 0.02, 0.18), translate=(0.0, 0.01, 0.0))
    for k in range(12):
        ang = 2.0 * math.pi * k / 12.0
        carrier = f"EarthSlabCarrier_{k}"
        m1_parts.append(
            ScenePart(
                name=carrier,
                rotation_quat=axis_angle_quat((0, 1, 0), -ang + math.pi / 2.0),
            )
        )
        slab_name = f"EarthSlab_{k}"
        m1_parts.append(
            ScenePart(
                name=slab_name,
                mesh=slab_top,
                material_index=0,
                parent=carrier,
                translation=(0.0, 0.0, 0.42 + 0.16 * (k % 3)),
            )
        )
        m1_parts.append(ScenePart(name=f"EarthSlabGlow_{k}", mesh=slab_glow, material_index=4, parent=slab_name))

    # Enormous Ancient Circular Stone Platform (outer R = 2.05m, inner pit R = 0.92m)
    plat_stone = merge_meshes([
        # Outer stepped basalt ring
        transform_mesh(make_beveled_ring(0.94, 2.08, 0.11, segments=64, bevel=0.025), translate=(0.0, 0.055, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
        # Upper carved masonry tier
        transform_mesh(make_beveled_ring(0.96, 1.88, 0.09, segments=64, bevel=0.020), translate=(0.0, 0.145, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
        # Inner pit wall
        transform_mesh(make_beveled_ring(0.88, 0.98, 0.18, segments=48, bevel=0.015), translate=(0.0, 0.10, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
    ])
    plat_gold = merge_meshes([
        transform_mesh(make_beveled_ring(1.86, 1.91, 0.03, segments=64, bevel=0.006), translate=(0.0, 0.19, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
        transform_mesh(make_beveled_ring(0.89, 0.94, 0.035, segments=48, bevel=0.006), translate=(0.0, 0.195, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
    ])
    plat_runes_disc = _make_uv_disc(1.86, segments=64, y=0.192)
    # Cut pit hole by placing a recessed obsidian pit floor below
    pit_floor = transform_mesh(make_frustum(0.90, 0.90, 0.04, segments=32), translate=(0.0, 0.01, 0.0))

    m1_parts.append(ScenePart(name="AncientStonePlatform"))
    m1_parts.append(ScenePart(name="PlatformStoneBody", mesh=plat_stone, material_index=0, parent="AncientStonePlatform"))
    m1_parts.append(ScenePart(name="PlatformGoldTrim", mesh=plat_gold, material_index=3, parent="AncientStonePlatform"))
    m1_parts.append(ScenePart(name="PlatformRunesSurface", mesh=plat_runes_disc, material_index=1, parent="AncientStonePlatform"))
    m1_parts.append(ScenePart(name="PlatformPitFloor", mesh=pit_floor, material_index=2, parent="AncientStonePlatform"))

    # Gigantic Underground Magical Mechanism (3 counter-rotating concentric rings + gear core)
    m1_parts.append(ScenePart(name="AncientMechanismRoot"))
    mech_outer = transform_mesh(_make_gear_ring(0.70, 0.84, 0.055, teeth=28), rotate_xyz=(math.pi / 2.0, 0.0, 0.0))
    mech_mid = merge_meshes([
        transform_mesh(_make_gear_ring(0.48, 0.64, 0.050, teeth=20), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
        _make_uv_disc(0.63, segments=48, y=0.026),
    ])
    mech_inner = transform_mesh(_make_gear_ring(0.28, 0.43, 0.045, teeth=16), rotate_xyz=(math.pi / 2.0, 0.0, 0.0))
    mech_spokes_list: List[MeshData] = []
    for k in range(8):
        a = 2.0 * math.pi * k / 8.0
        mech_spokes_list.append(
            transform_mesh(make_box(0.56, 0.03, 0.04), translate=(0.30 * math.cos(a), 0.0, 0.30 * math.sin(a)), rotate_xyz=(0.0, -a, 0.0))
        )

    m1_parts.append(ScenePart(name="MechRing_Outer", mesh=mech_outer, material_index=3, parent="AncientMechanismRoot", translation=(0.0, 0.14, 0.0)))
    m1_parts.append(ScenePart(name="MechRing_Mid", mesh=mech_mid, material_index=5, parent="AncientMechanismRoot", translation=(0.0, 0.16, 0.0)))
    m1_parts.append(ScenePart(name="MechRing_Inner", mesh=mech_inner, material_index=2, parent="AncientMechanismRoot", translation=(0.0, 0.18, 0.0)))
    m1_parts.append(ScenePart(name="MechGear_Spokes", mesh=merge_meshes(mech_spokes_list), material_index=3, parent="AncientMechanismRoot", translation=(0.0, 0.18, 0.0)))

    export_glb(
        os.path.join(models_dir, "ancient-platform-mechanism.glb"),
        m1_mats,
        m1_tex,
        m1_parts,
        [],
    )

    # ==================================================================
    # MODULE 2: four-monumental-pillars.glb
    # ==================================================================
    m2_mats = [mat_stone, mat_obsidian, mat_gold, mat_emerald, mat_pillar_runes]
    m2_tex = {"pillar_inscriptions.png": textures["pillar_inscriptions.png"]}
    m2_parts: List[ScenePart] = []

    pillar_coords = [
        (1.18, 0.0, 1.18),
        (-1.18, 0.0, 1.18),
        (-1.18, 0.0, -1.18),
        (1.18, 0.0, -1.18),
    ]
    for idx, (px, py, pz) in enumerate(pillar_coords):
        ang_to_center = math.atan2(-pz, -px)
        pname = f"Pillar_{idx}"
        m2_parts.append(
            ScenePart(
                name=pname,
                translation=(px, py, pz),
                rotation_quat=axis_angle_quat((0, 1, 0), -ang_to_center + math.pi / 2.0),
            )
        )
        # Stepped ancient stone base + obsidian ribs + glowing inscription shaft
        p_stone = merge_meshes([
            make_frustum(0.32, 0.27, 0.22, segments=8, phase=math.pi / 8.0),
            transform_mesh(make_frustum(0.24, 0.20, 1.48, segments=8, phase=math.pi / 8.0), translate=(0.0, 0.22, 0.0)),
        ])
        p_inscr = transform_mesh(make_frustum(0.215, 0.185, 1.38, segments=4, phase=math.pi / 4.0, flat_shaded=False), translate=(0.0, 0.26, 0.0))
        p_gold_ribs = merge_meshes([
            transform_mesh(make_box(0.05, 1.52, 0.42), translate=(0.0, 0.95, 0.0)),
            transform_mesh(make_box(0.42, 1.52, 0.05), translate=(0.0, 0.95, 0.0)),
            transform_mesh(make_frustum(0.28, 0.25, 0.08, segments=8, phase=math.pi / 8.0), translate=(0.0, 1.68, 0.0)),
        ])
        m2_parts.append(ScenePart(name=f"PillarStone_{idx}", mesh=p_stone, material_index=0, parent=pname))
        m2_parts.append(ScenePart(name=f"PillarRunes_{idx}", mesh=p_inscr, material_index=4, parent=pname))
        m2_parts.append(ScenePart(name=f"PillarGoldFrame_{idx}", mesh=p_gold_ribs, material_index=2, parent=pname))

        # Unique telescoping mechanical head per pillar
        head_geo = merge_meshes([
            make_frustum(0.24, 0.15, 0.24, segments=8, phase=math.pi / 8.0),
            transform_mesh(make_beveled_ring(0.22, 0.28, 0.05, segments=16, bevel=0.008), translate=(0.0, 0.12, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
        ])
        head_crystal = transform_mesh(make_octahedron_crystal(0.08, 0.16, 0.08), translate=(0.0, 0.34, 0.0))
        head_name = f"PillarHead_{idx}"
        m2_parts.append(ScenePart(name=head_name, mesh=head_geo, material_index=2, parent=pname, translation=(0.0, 1.74, 0.0)))
        m2_parts.append(ScenePart(name=f"PillarBeacon_{idx}", mesh=head_crystal, material_index=3, parent=head_name))

        # Floating golden architectural fragment orbiting each pillar
        frag_geo = merge_meshes([
            make_box(0.11, 0.22, 0.05),
            transform_mesh(make_octahedron_crystal(0.04, 0.09, 0.04), translate=(0.0, 0.14, 0.0)),
        ])
        m2_parts.append(
            ScenePart(
                name=f"PillarFrag_{idx}",
                mesh=frag_geo,
                material_index=2,
                parent=pname,
                translation=(0.36, 1.35, 0.0),
            )
        )

    export_glb(
        os.path.join(models_dir, "four-monumental-pillars.glb"),
        m2_mats,
        m2_tex,
        m2_parts,
        [],
    )

    # ==================================================================
    # MODULE 3: royal-monument-core.glb
    # ==================================================================
    m3_mats = [mat_obsidian, mat_gold, mat_emerald, mat_stone]
    m3_parts: List[ScenePart] = []

    # Ancient Royal Monument Dais + 4 Sovereign Obsidian/Gold Arches
    mon_obs: List[MeshData] = [
        make_frustum(0.56, 0.44, 0.18, segments=8, phase=math.pi / 8.0),
        transform_mesh(make_frustum(0.38, 0.30, 0.22, segments=8, phase=math.pi / 8.0), translate=(0.0, 0.18, 0.0)),
    ]
    mon_gold: List[MeshData] = [
        transform_mesh(make_beveled_ring(0.32, 0.42, 0.04, segments=16, bevel=0.008), translate=(0.0, 0.40, 0.0), rotate_xyz=(math.pi / 2.0, 0.0, 0.0)),
    ]
    for k in range(4):
        a = k * (math.pi / 2.0) + math.pi / 4.0
        ca, sa = math.cos(a), math.sin(a)
        buttress = transform_mesh(
            make_box(0.08, 0.72, 0.14),
            translate=(ca * 0.42, 0.62, sa * 0.42),
            rotate_xyz=(0.0, -a, -0.22),
        )
        mon_obs.append(buttress)
        fin = transform_mesh(
            make_box(0.04, 0.78, 0.07),
            translate=(ca * 0.45, 0.66, sa * 0.45),
            rotate_xyz=(0.0, -a, -0.22),
        )
        mon_gold.append(fin)

    m3_parts.append(ScenePart(name="RoyalMonument"))
    m3_parts.append(ScenePart(name="RoyalMonumentObsidian", mesh=merge_meshes(mon_obs), material_index=0, parent="RoyalMonument"))
    m3_parts.append(ScenePart(name="RoyalMonumentGold", mesh=merge_meshes(mon_gold), material_index=1, parent="RoyalMonument"))

    # Mysterious Emerald Energy Core + Containment Astrolabe
    core_crystal = merge_meshes([
        make_octahedron_crystal(0.16, 0.26, 0.16),
        transform_mesh(make_octahedron_crystal(0.19, 0.11, 0.19), rotate_xyz=(0.0, math.pi / 4.0, 0.0)),
    ])
    m3_parts.append(ScenePart(name="EmeraldEnergyCore", mesh=core_crystal, material_index=2, translation=(0.0, 0.92, 0.0)))
    m3_parts.append(
        ScenePart(
            name="CoreAstrolabe_A",
            mesh=make_beveled_ring(0.28, 0.32, 0.028, segments=40, bevel=0.006),
            material_index=1,
            translation=(0.0, 0.92, 0.0),
        )
    )
    m3_parts.append(
        ScenePart(
            name="CoreAstrolabe_B",
            mesh=transform_mesh(make_beveled_ring(0.22, 0.25, 0.024, segments=36, bevel=0.005), rotate_xyz=(math.pi / 3.0, 0.0, 0.0)),
            material_index=1,
            translation=(0.0, 0.92, 0.0),
        )
    )

    # 8 Floating Golden Architectural Fragments orbiting above
    frag_shard = merge_meshes([
        make_box(0.14, 0.24, 0.06),
        transform_mesh(make_frustum(0.08, 0.01, 0.12, segments=4, phase=math.pi / 4.0), translate=(0.0, 0.12, 0.0)),
    ])
    for k in range(8):
        a = 2.0 * math.pi * k / 8.0
        m3_parts.append(
            ScenePart(
                name=f"RoyalFrag_{k}",
                mesh=frag_shard,
                material_index=1,
                translation=(0.95 * math.cos(a), 1.45 + 0.18 * (k % 2), 0.95 * math.sin(a)),
                rotation_quat=axis_angle_quat((0, 1, 0), -a),
            )
        )

    export_glb(
        os.path.join(models_dir, "royal-monument-core.glb"),
        m3_mats,
        {},
        m3_parts,
        [],
    )

    # ==================================================================
    # COMBINED USDZ FOR APPLE AR QUICK LOOK FALLBACK
    # ==================================================================
    # Remap material indices cleanly into one unified USDZ package
    usdz_mats = [mat_stone, mat_platform_top, mat_obsidian, mat_gold, mat_emerald, mat_mech_runes, mat_cracks, mat_pillar_runes]
    usdz_parts: List[ScenePart] = []
    for p in m1_parts:
        usdz_parts.append(ScenePart(name=f"M1_{p.name}", mesh=p.mesh, material_index=p.material_index, translation=p.translation, rotation_quat=p.rotation_quat, scale=p.scale, parent=f"M1_{p.parent}" if p.parent else None))
    m2_map = {0: 0, 1: 2, 2: 3, 3: 4, 4: 7}
    for p in m2_parts:
        usdz_parts.append(ScenePart(name=f"M2_{p.name}", mesh=p.mesh, material_index=m2_map[p.material_index], translation=p.translation, rotation_quat=p.rotation_quat, scale=p.scale, parent=f"M2_{p.parent}" if p.parent else None))
    m3_map = {0: 2, 1: 3, 2: 4, 3: 0}
    for p in m3_parts:
        usdz_parts.append(ScenePart(name=f"M3_{p.name}", mesh=p.mesh, material_index=m3_map[p.material_index], translation=p.translation, rotation_quat=p.rotation_quat, scale=p.scale, parent=f"M3_{p.parent}" if p.parent else None))

    # Add smooth 12s idle rotation to mechanism & core inside standalone USDZ Quick Look
    t_usd = [12.0 * i / 48.0 for i in range(49)]
    for p in usdz_parts:
        if p.name == "M1_MechRing_Outer":
            p.anim_rotations_euler_deg = [(0.0, 360.0 * t / 12.0, 0.0) for t in t_usd]
        elif p.name == "M1_MechRing_Mid":
            p.anim_rotations_euler_deg = [(0.0, -720.0 * t / 12.0, 0.0) for t in t_usd]
        elif p.name == "M1_MechRing_Inner":
            p.anim_rotations_euler_deg = [(0.0, 1080.0 * t / 12.0, 0.0) for t in t_usd]
        elif p.name == "M3_EmeraldEnergyCore":
            p.anim_translations = [(0.0, 0.92 + 0.05 * math.sin(4.0 * math.pi * t / 12.0), 0.0) for t in t_usd]
            p.anim_rotations_euler_deg = [(0.0, 720.0 * t / 12.0, 0.0) for t in t_usd]
        elif p.name == "M3_CoreAstrolabe_A":
            p.anim_rotations_euler_deg = [(360.0 * t / 12.0, 720.0 * t / 12.0, 0.0) for t in t_usd]

    usdz_path = os.path.join(models_dir, "way-to-latveria-ar.usdz")
    export_usdz(usdz_path, usdz_mats, textures, usdz_parts, t_usd)

    for fname in ("ancient-platform-mechanism.glb", "four-monumental-pillars.glb", "royal-monument-core.glb", "way-to-latveria-ar.usdz"):
        fp = os.path.join(models_dir, fname)
        print(f"Built {fname}: {os.path.getsize(fp):,} bytes")


if __name__ == "__main__":
    main()
