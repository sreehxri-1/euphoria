"""Validate glTF 2.0 (.glb) and Apple AR Quick Look (.usdz) binary outputs."""

from __future__ import annotations

import json
import math
import os
import struct
import zipfile


def validate_glb(path: str) -> None:
    with open(path, "rb") as f:
        data = f.read()
    magic, version, total_len = struct.unpack_from("<III", data, 0)
    assert magic == 0x46546C67, f"Bad GLB magic: {hex(magic)}"
    assert version == 2, f"Bad GLB version: {version}"
    assert total_len == len(data), f"Length mismatch: {total_len} != {len(data)}"

    json_len, json_type = struct.unpack_from("<II", data, 12)
    assert json_type == 0x4E4F534A
    doc = json.loads(data[20 : 20 + json_len].decode("utf-8"))

    bin_off = 20 + json_len
    bin_len, bin_type = struct.unpack_from("<II", data, bin_off)
    assert bin_type == 0x004E4942
    bin_data = data[bin_off + 8 : bin_off + 8 + bin_len]
    assert len(bin_data) == doc["buffers"][0]["byteLength"]

    for i, bv in enumerate(doc["bufferViews"]):
        assert bv["byteOffset"] % 4 == 0, f"bufferView {i} not 4-byte aligned"
        assert bv["byteOffset"] + bv["byteLength"] <= len(bin_data)

    for i, acc in enumerate(doc["accessors"]):
        if acc.get("type") == "VEC3" and "min" in acc:
            assert all(math.isfinite(v) for v in acc["min"] + acc["max"])

    # Check quaternion lengths & shortest-path continuity in animations
    for anim in doc.get("animations", []):
        for ch in anim["channels"]:
            if ch["target"]["path"] == "rotation":
                samp = anim["samplers"][ch["sampler"]]
                acc = doc["accessors"][samp["output"]]
                bv = doc["bufferViews"][acc["bufferView"]]
                prev = None
                for k in range(acc["count"]):
                    q = struct.unpack_from("<ffff", bin_data, bv["byteOffset"] + k * 16)
                    norm = math.sqrt(sum(c * c for c in q))
                    assert abs(norm - 1.0) < 1e-4, f"Non-unit quat {q}"
                    if prev is not None:
                        dot = sum(a * b for a, b in zip(prev, q))
                        assert dot >= -1e-4, f"Quaternion flip at key {k}: dot={dot}"
                    prev = q

    print(
        f"GLB OK: {len(doc['nodes'])} nodes, {len(doc['meshes'])} meshes, "
        f"{len(doc['materials'])} materials, {len(doc.get('images', []))} images, "
        f"{len(doc.get('animations', []))} animation(s)"
    )


def validate_usdz(path: str) -> None:
    with zipfile.ZipFile(path, "r") as zf:
        infos = zf.infolist()
        assert len(infos) >= 1 and infos[0].filename.endswith(".usda")
        for info in infos:
            assert info.compress_type == zipfile.ZIP_STORED, f"{info.filename} must be uncompressed"
        usda = zf.read(infos[0].filename).decode("utf-8")
        assert usda.startswith("#usda 1.0")

    # Verify 64-byte payload alignment directly from local file headers
    with open(path, "rb") as f:
        raw = f.read()
    pos = 0
    count = 0
    while pos + 4 <= len(raw) and raw[pos : pos + 4] == b"PK\x03\x04":
        _, _, _, _, _, _, _, comp_sz, _, nlen, elen = struct.unpack_from("<IHHHHHIIIHH", raw, pos)
        data_start = pos + 30 + nlen + elen
        assert data_start % 64 == 0, f"USDZ entry {count} payload at {data_start} not 64-byte aligned!"
        pos = data_start + comp_sz
        count += 1
    print(f"USDZ OK: {count} 64-byte-aligned entries, {len(raw):,} bytes")


if __name__ == "__main__":
    validate_glb("e:/3d/euphoria-2k26-latveria.glb")
    validate_usdz("e:/3d/euphoria-2k26-latveria.usdz")
