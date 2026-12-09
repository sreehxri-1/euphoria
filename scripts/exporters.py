"""Pure-Python glTF 2.0 (.glb) and Apple AR Quick Look (.usdz) exporters."""

from __future__ import annotations

import json
import math
import struct
import zlib
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Tuple

from ttf_mesh import MeshData, Vec2, Vec3


@dataclass
class MaterialSpec:
    name: str
    base_color: Tuple[float, float, float, float] = (1.0, 1.0, 1.0, 1.0)
    metallic: float = 0.0
    roughness: float = 0.5
    emissive: Tuple[float, float, float] = (0.0, 0.0, 0.0)
    alpha_mode: str = "OPAQUE"  # OPAQUE | BLEND | MASK
    double_sided: bool = False
    texture_key: Optional[str] = None
    emissive_texture_key: Optional[str] = None


@dataclass
class ScenePart:
    name: str
    mesh: Optional[MeshData] = None
    material_index: int = 0
    translation: Vec3 = (0.0, 0.0, 0.0)
    rotation_quat: Tuple[float, float, float, float] = (0.0, 0.0, 0.0, 1.0)
    rotation_euler_deg: Vec3 = (0.0, 0.0, 0.0)
    scale: Vec3 = (1.0, 1.0, 1.0)
    parent: Optional[str] = None
    # Keyframe lists aligned with shared time_samples (in seconds)
    anim_translations: Optional[List[Vec3]] = None
    anim_rotations_quat: Optional[List[Tuple[float, float, float, float]]] = None
    anim_rotations_euler_deg: Optional[List[Vec3]] = None
    anim_scales: Optional[List[Vec3]] = None


def euler_to_quat(rx: float, ry: float, rz: float) -> Tuple[float, float, float, float]:
    """Intrinsic XYZ (or extrinsic ZYX) radians -> unit quaternion (x, y, z, w)."""
    hx, hy, hz = 0.5 * rx, 0.5 * ry, 0.5 * rz
    cx, sx = math.cos(hx), math.sin(hx)
    cy, sy = math.cos(hy), math.sin(hy)
    cz, sz = math.cos(hz), math.sin(hz)
    # q = qz * qy * qx -> wait: let's match Rx then Ry then Rz: q = qz * qy * qx
    w = cx * cy * cz + sx * sy * sz
    x = sx * cy * cz - cx * sy * sz
    y = cx * sy * cz + sx * cy * sz
    z = cx * cy * sz - sx * sy * cz
    n = math.sqrt(x * x + y * y + z * z + w * w)
    if n < 1e-12:
        return (0.0, 0.0, 0.0, 1.0)
    return (x / n, y / n, z / n, w / n)


def axis_angle_quat(axis: Vec3, angle_rad: float) -> Tuple[float, float, float, float]:
    ax, ay, az = axis
    l = math.sqrt(ax * ax + ay * ay + az * az)
    if l < 1e-12:
        return (0.0, 0.0, 0.0, 1.0)
    ax, ay, az = ax / l, ay / l, az / l
    ha = 0.5 * angle_rad
    s = math.sin(ha)
    return (ax * s, ay * s, az * s, math.cos(ha))


def quat_mul(q1: Tuple[float, float, float, float], q2: Tuple[float, float, float, float]) -> Tuple[float, float, float, float]:
    x1, y1, z1, w1 = q1
    x2, y2, z2, w2 = q2
    return (
        w1 * x2 + x1 * w2 + y1 * z2 - z1 * y2,
        w1 * y2 - x1 * z2 + y1 * w2 + z1 * x2,
        w1 * z2 + x1 * y2 - y1 * x2 + z1 * w2,
        w1 * w2 - x1 * x2 - y1 * y2 - z1 * z2,
    )


def align_quat_sequence(quats: List[Tuple[float, float, float, float]]) -> List[Tuple[float, float, float, float]]:
    """Ensure shortest-path dot >= 0 between consecutive quaternions for glTF LINEAR slerp."""
    if not quats:
        return []
    out = [quats[0]]
    for q in quats[1:]:
        px, py, pz, pw = out[-1]
        qx, qy, qz, qw = q
        if px * qx + py * qy + pz * qz + pw * qw < 0.0:
            out.append((-qx, -qy, -qz, -qw))
        else:
            out.append(q)
    return out


def export_glb(
    out_path: str,
    materials: List[MaterialSpec],
    textures: Dict[str, bytes],
    parts: List[ScenePart],
    time_samples: List[float],
    animation_name: str = "Euphoria_Latveria_AR_Loop",
) -> None:
    bin_buf = bytearray()

    def _align4() -> None:
        rem = len(bin_buf) % 4
        if rem:
            bin_buf.extend(b"\x00" * (4 - rem))

    def _add_buffer_view(data: bytes, target: Optional[int] = None) -> int:
        _align4()
        offset = len(bin_buf)
        bin_buf.extend(data)
        bv = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        return len(buffer_views) - 1

    buffer_views: List[dict] = []
    accessors: List[dict] = []
    images: List[dict] = []
    gltf_textures: List[dict] = []
    samplers: List[dict] = [
        {
            "magFilter": 9729,
            "minFilter": 9987,
            "wrapS": 33071,
            "wrapT": 33071,
        }
    ]

    tex_key_to_idx: Dict[str, int] = {}
    for key, png_bytes in textures.items():
        bv_idx = _add_buffer_view(png_bytes)
        img_idx = len(images)
        images.append({"bufferView": bv_idx, "mimeType": "image/png", "name": key})
        tex_idx = len(gltf_textures)
        gltf_textures.append({"sampler": 0, "source": img_idx, "name": key})
        tex_key_to_idx[key] = tex_idx

    gltf_materials: List[dict] = []
    for mat in materials:
        pbr: dict = {
            "baseColorFactor": list(mat.base_color),
            "metallicFactor": mat.metallic,
            "roughnessFactor": mat.roughness,
        }
        if mat.texture_key and mat.texture_key in tex_key_to_idx:
            pbr["baseColorTexture"] = {"index": tex_key_to_idx[mat.texture_key]}
        m_dict: dict = {
            "name": mat.name,
            "pbrMetallicRoughness": pbr,
            "emissiveFactor": list(mat.emissive),
            "doubleSided": mat.double_sided,
        }
        if mat.alpha_mode != "OPAQUE":
            m_dict["alphaMode"] = mat.alpha_mode
        if mat.emissive_texture_key and mat.emissive_texture_key in tex_key_to_idx:
            m_dict["emissiveTexture"] = {"index": tex_key_to_idx[mat.emissive_texture_key]}
        gltf_materials.append(m_dict)

    def _add_vec3_accessor(vecs: List[Vec3], compute_minmax: bool = False) -> int:
        raw = bytearray()
        min_v = [float("inf"), float("inf"), float("inf")]
        max_v = [float("-inf"), float("-inf"), float("-inf")]
        for x, y, z in vecs:
            raw.extend(struct.pack("<fff", x, y, z))
            if compute_minmax:
                if x < min_v[0]: min_v[0] = x
                if y < min_v[1]: min_v[1] = y
                if z < min_v[2]: min_v[2] = z
                if x > max_v[0]: max_v[0] = x
                if y > max_v[1]: max_v[1] = y
                if z > max_v[2]: max_v[2] = z
        bv = _add_buffer_view(bytes(raw), target=34962)
        acc = {
            "bufferView": bv,
            "componentType": 5126,
            "count": len(vecs),
            "type": "VEC3",
        }
        if compute_minmax and vecs:
            acc["min"] = min_v
            acc["max"] = max_v
        accessors.append(acc)
        return len(accessors) - 1

    def _add_vec2_accessor(vecs: List[Vec2]) -> int:
        raw = bytearray()
        for u, v in vecs:
            raw.extend(struct.pack("<ff", u, v))
        bv = _add_buffer_view(bytes(raw), target=34962)
        accessors.append({
            "bufferView": bv,
            "componentType": 5126,
            "count": len(vecs),
            "type": "VEC2",
        })
        return len(accessors) - 1

    def _add_scalar_indices_accessor(indices: List[int]) -> int:
        max_idx = max(indices) if indices else 0
        if max_idx < 65535:
            raw = struct.pack(f"<{len(indices)}H", *indices)
            comp_type = 5123
        else:
            raw = struct.pack(f"<{len(indices)}I", *indices)
            comp_type = 5125
        bv = _add_buffer_view(raw, target=34963)
        accessors.append({
            "bufferView": bv,
            "componentType": comp_type,
            "count": len(indices),
            "type": "SCALAR",
        })
        return len(accessors) - 1

    meshes: List[dict] = []
    nodes: List[dict] = []
    name_to_node: Dict[str, int] = {}

    for part in parts:
        node: dict = {
            "name": part.name,
            "translation": list(part.translation),
            "rotation": list(part.rotation_quat),
            "scale": list(part.scale),
        }
        if part.mesh is not None and len(part.mesh.indices) > 0:
            pos_acc = _add_vec3_accessor(part.mesh.positions, compute_minmax=True)
            nrm_acc = _add_vec3_accessor(part.mesh.normals, compute_minmax=False)
            uv_acc = _add_vec2_accessor(part.mesh.uvs)
            idx_acc = _add_scalar_indices_accessor(part.mesh.indices)
            mesh_idx = len(meshes)
            meshes.append({
                "name": f"{part.name}_mesh",
                "primitives": [{
                    "attributes": {
                        "POSITION": pos_acc,
                        "NORMAL": nrm_acc,
                        "TEXCOORD_0": uv_acc,
                    },
                    "indices": idx_acc,
                    "material": part.material_index,
                }],
            })
            node["mesh"] = mesh_idx
        node_idx = len(nodes)
        nodes.append(node)
        name_to_node[part.name] = node_idx

    root_children: List[int] = []
    for idx, part in enumerate(parts):
        if part.parent and part.parent in name_to_node:
            p_node = nodes[name_to_node[part.parent]]
            p_node.setdefault("children", []).append(idx)
        else:
            root_children.append(idx)

    # Animation samplers & channels
    animations: List[dict] = []
    if time_samples and any(
        p.anim_translations or p.anim_rotations_quat or p.anim_scales for p in parts
    ):
        t_raw = struct.pack(f"<{len(time_samples)}f", *time_samples)
        t_bv = _add_buffer_view(t_raw)
        time_acc = len(accessors)
        accessors.append({
            "bufferView": t_bv,
            "componentType": 5126,
            "count": len(time_samples),
            "type": "SCALAR",
            "min": [float(time_samples[0])],
            "max": [float(time_samples[-1])],
        })

        anim_samplers: List[dict] = []
        anim_channels: List[dict] = []

        for idx, part in enumerate(parts):
            if part.anim_translations:
                raw = b"".join(struct.pack("<fff", *v) for v in part.anim_translations)
                bv = _add_buffer_view(raw)
                out_acc = len(accessors)
                accessors.append({
                    "bufferView": bv, "componentType": 5126,
                    "count": len(part.anim_translations), "type": "VEC3",
                })
                s_idx = len(anim_samplers)
                anim_samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                anim_channels.append({"sampler": s_idx, "target": {"node": idx, "path": "translation"}})

            if part.anim_rotations_quat:
                aligned = align_quat_sequence(part.anim_rotations_quat)
                raw = b"".join(struct.pack("<ffff", *q) for q in aligned)
                bv = _add_buffer_view(raw)
                out_acc = len(accessors)
                accessors.append({
                    "bufferView": bv, "componentType": 5126,
                    "count": len(aligned), "type": "VEC4",
                })
                s_idx = len(anim_samplers)
                anim_samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                anim_channels.append({"sampler": s_idx, "target": {"node": idx, "path": "rotation"}})

            if part.anim_scales:
                raw = b"".join(struct.pack("<fff", *v) for v in part.anim_scales)
                bv = _add_buffer_view(raw)
                out_acc = len(accessors)
                accessors.append({
                    "bufferView": bv, "componentType": 5126,
                    "count": len(part.anim_scales), "type": "VEC3",
                })
                s_idx = len(anim_samplers)
                anim_samplers.append({"input": time_acc, "interpolation": "LINEAR", "output": out_acc})
                anim_channels.append({"sampler": s_idx, "target": {"node": idx, "path": "scale"}})

        animations.append({
            "name": animation_name,
            "samplers": anim_samplers,
            "channels": anim_channels,
        })

    _align4()
    gltf_doc: dict = {
        "asset": {
            "version": "2.0",
            "generator": "Euphoria2k26-Latveria-AR-Builder",
            "copyright": "Computer Science Department, Rajagiri College of Social Sciences",
        },
        "scene": 0,
        "scenes": [{"name": "Euphoria_2K26_Way_To_Latveria", "nodes": root_children}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": gltf_materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if images:
        gltf_doc["images"] = images
    if gltf_textures:
        gltf_doc["textures"] = gltf_textures
        gltf_doc["samplers"] = samplers
    if animations:
        gltf_doc["animations"] = animations

    json_bytes = json.dumps(gltf_doc, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    with open(out_path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)


def _write_usdz_archive(out_path: str, entries: List[Tuple[str, bytes]]) -> None:
    """Write a 64-byte-aligned, uncompressed (ZIP_STORED) USDZ package for Apple AR Quick Look."""
    local_chunks = bytearray()
    central_chunks = bytearray()
    offsets: List[int] = []

    for name, data in entries:
        name_b = name.encode("utf-8")
        crc = zlib.crc32(data) & 0xFFFFFFFF
        size = len(data)
        offset = len(local_chunks)
        offsets.append(offset)

        # Base local header size is 30 + len(name_b)
        base_end = offset + 30 + len(name_b)
        # Pad with an extra field (tag 0x1986) so data starts on a 64-byte boundary
        rem = base_end % 64
        if rem == 0:
            extra = b""
        else:
            pad_needed = 64 - rem
            if pad_needed < 4:
                pad_needed += 64
            extra = struct.pack("<HH", 0x1986, pad_needed - 4) + b"\x00" * (pad_needed - 4)

        local_hdr = struct.pack(
            "<IHHHHHIIIHH",
            0x04034B50, 20, 0, 0, 0, 0, crc, size, size, len(name_b), len(extra)
        )
        local_chunks.extend(local_hdr)
        local_chunks.extend(name_b)
        local_chunks.extend(extra)
        assert (len(local_chunks) % 64) == 0, f"Unaligned USDZ entry {name}: {len(local_chunks)}"
        local_chunks.extend(data)

        cd_hdr = struct.pack(
            "<IHHHHHHIIIHHHHHII",
            0x02014B50, 20, 20, 0, 0, 0, 0, crc, size, size,
            len(name_b), 0, 0, 0, 0, 0, offset,
        )
        central_chunks.extend(cd_hdr)
        central_chunks.extend(name_b)

    cd_offset = len(local_chunks)
    cd_size = len(central_chunks)
    eocd = struct.pack(
        "<IHHHHIIH",
        0x06054B50, 0, 0, len(entries), len(entries), cd_size, cd_offset, 0
    )
    with open(out_path, "wb") as f:
        f.write(local_chunks)
        f.write(central_chunks)
        f.write(eocd)


def _usd_name(name: str) -> str:
    clean = "".join(c if (c.isalnum() or c == "_") else "_" for c in name)
    if clean and clean[0].isdigit():
        clean = "N_" + clean
    return clean or "Node"


def export_usdz(
    out_path: str,
    materials: List[MaterialSpec],
    textures: Dict[str, bytes],
    parts: List[ScenePart],
    time_samples: List[float],
) -> None:
    """Export the animated scene to Apple AR Quick Look (.usdz) with UsdPreviewSurface & timeSamples."""
    fps = 24.0
    duration = time_samples[-1] if time_samples else 12.0
    end_tc = duration * fps

    lines: List[str] = [
        '#usda 1.0',
        '(',
        '    defaultPrim = "Euphoria2k26Monument"',
        '    metersPerUnit = 1.0',
        '    upAxis = "Y"',
        '    startTimeCode = 0',
        f'    endTimeCode = {end_tc:.4f}',
        f'    timeCodesPerSecond = {fps:.1f}',
        ')',
        '',
        'def Xform "Euphoria2k26Monument"',
        '{',
        '    def Scope "Materials"',
        '    {',
    ]

    for i, mat in enumerate(materials):
        mname = _usd_name(mat.name)
        r, g, b, a = mat.base_color
        er, eg, eb = mat.emissive
        lines.append(f'        def Material "{mname}"')
        lines.append('        {')
        lines.append(f'            token outputs:surface.connect = </Euphoria2k26Monument/Materials/{mname}/PBRShader.outputs:surface>')
        if mat.texture_key:
            lines.extend([
                '            def PrimvarReader "stReader"',
                '            {',
                '                uniform token info:id = "UsdPrimvarReader_float2"',
                '                string inputs:varname = "st"',
                '                float2 outputs:result',
                '            }',
                '            def Shader "TexSampler"',
                '            {',
                '                uniform token info:id = "UsdUVTexture"',
                f'                asset inputs:file = @textures/{mat.texture_key}@',
                f'                float2 inputs:st.connect = </Euphoria2k26Monument/Materials/{mname}/stReader.outputs:result>',
                '                token inputs:wrapS = "clamp"',
                '                token inputs:wrapT = "clamp"',
                '                float3 outputs:rgb',
                '                float outputs:a',
                '            }',
            ])
        lines.append('            def Shader "PBRShader"')
        lines.append('            {')
        lines.append('                uniform token info:id = "UsdPreviewSurface"')
        if mat.texture_key:
            lines.append(f'                color3f inputs:diffuseColor.connect = </Euphoria2k26Monument/Materials/{mname}/TexSampler.outputs:rgb>')
            if mat.alpha_mode == "BLEND":
                lines.append(f'                float inputs:opacity.connect = </Euphoria2k26Monument/Materials/{mname}/TexSampler.outputs:a>')
            if mat.emissive_texture_key:
                lines.append(f'                color3f inputs:emissiveColor.connect = </Euphoria2k26Monument/Materials/{mname}/TexSampler.outputs:rgb>')
        else:
            lines.append(f'                color3f inputs:diffuseColor = ({r:.4f}, {g:.4f}, {b:.4f})')
            lines.append(f'                color3f inputs:emissiveColor = ({er:.4f}, {eg:.4f}, {eb:.4f})')
            if mat.alpha_mode == "BLEND":
                lines.append(f'                float inputs:opacity = {a:.4f}')
        lines.append(f'                float inputs:metallic = {mat.metallic:.4f}')
        lines.append(f'                float inputs:roughness = {mat.roughness:.4f}')
        lines.append('                token outputs:surface')
        lines.append('            }')
        lines.append('        }')

    lines.append('    }')
    lines.append('')

    # Build parent -> children map
    children_map: Dict[Optional[str], List[ScenePart]] = {}
    for p in parts:
        children_map.setdefault(p.parent, []).append(p)

    def _emit_part(part: ScenePart, indent: str) -> None:
        uname = _usd_name(part.name)
        lines.append(f'{indent}def Xform "{uname}"')
        lines.append(f'{indent}{{')

        # Transform ops (static or timeSampled)
        if part.anim_translations:
            ts_str = ", ".join(
                f'{t * fps:.3f}: ({v[0]:.5f}, {v[1]:.5f}, {v[2]:.5f})'
                for t, v in zip(time_samples, part.anim_translations)
            )
            lines.append(f'{indent}    float3 xformOp:translate.timeSamples = {{ {ts_str} }}')
        else:
            tx, ty, tz = part.translation
            lines.append(f'{indent}    float3 xformOp:translate = ({tx:.5f}, {ty:.5f}, {tz:.5f})')

        if part.anim_rotations_euler_deg:
            rs_str = ", ".join(
                f'{t * fps:.3f}: ({r[0]:.3f}, {r[1]:.3f}, {r[2]:.3f})'
                for t, r in zip(time_samples, part.anim_rotations_euler_deg)
            )
            lines.append(f'{indent}    float3 xformOp:rotateXYZ.timeSamples = {{ {rs_str} }}')
        else:
            rx, ry, rz = part.rotation_euler_deg
            lines.append(f'{indent}    float3 xformOp:rotateXYZ = ({rx:.3f}, {ry:.3f}, {rz:.3f})')

        if part.anim_scales:
            ss_str = ", ".join(
                f'{t * fps:.3f}: ({s[0]:.5f}, {s[1]:.5f}, {s[2]:.5f})'
                for t, s in zip(time_samples, part.anim_scales)
            )
            lines.append(f'{indent}    float3 xformOp:scale.timeSamples = {{ {ss_str} }}')
        else:
            sx, sy, sz = part.scale
            lines.append(f'{indent}    float3 xformOp:scale = ({sx:.5f}, {sy:.5f}, {sz:.5f})')

        lines.append(f'{indent}    uniform token[] xformOpOrder = ["xformOp:translate", "xformOp:rotateXYZ", "xformOp:scale"]')

        if part.mesh is not None and len(part.mesh.indices) > 0:
            m = part.mesh
            mat_name = _usd_name(materials[part.material_index].name)
            pts_str = ", ".join(f"({p[0]:.5f}, {p[1]:.5f}, {p[2]:.5f})" for p in m.positions)
            nrm_str = ", ".join(f"({n[0]:.5f}, {n[1]:.5f}, {n[2]:.5f})" for n in m.normals)
            # Note: USD UV v=0 is bottom-left whereas glTF v=0 is top-left, so flip v -> 1.0 - v!
            uv_str = ", ".join(f"({u[0]:.5f}, {1.0 - u[1]:.5f})" for u in m.uvs)
            tri_cnt = len(m.indices) // 3
            cnt_str = ", ".join(["3"] * tri_cnt)
            idx_str = ", ".join(str(i) for i in m.indices)
            ds = "1" if materials[part.material_index].double_sided else "0"

            lines.extend([
                f'{indent}    def Mesh "Geo"',
                f'{indent}    {{',
                f'{indent}        uniform bool doubleSided = {"true" if ds == "1" else "false"}',
                f'{indent}        int[] faceVertexCounts = [{cnt_str}]',
                f'{indent}        int[] faceVertexIndices = [{idx_str}]',
                f'{indent}        point3f[] points = [{pts_str}]',
                f'{indent}        normal3f[] normals = [{nrm_str}] (interpolation = "vertex")',
                f'{indent}        texCoord2f[] primvars:st = [{uv_str}] (interpolation = "vertex")',
                f'{indent}        rel material:binding = </Euphoria2k26Monument/Materials/{mat_name}>',
                f'{indent}    }}',
            ])

        for child in children_map.get(part.name, []):
            _emit_part(child, indent + "    ")

        lines.append(f'{indent}}}')

    for root_part in children_map.get(None, []):
        _emit_part(root_part, "    ")

    lines.append('}')
    usda_bytes = ("\n".join(lines) + "\n").encode("utf-8")

    archive_entries: List[Tuple[str, bytes]] = [("scene.usda", usda_bytes)]
    for key, png_bytes in textures.items():
        archive_entries.append((f"textures/{key}", png_bytes))
    _write_usdz_archive(out_path, archive_entries)
