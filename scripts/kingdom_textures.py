"""Generate original ancient stone, obsidian, gold rune, and earth fracture textures."""

from __future__ import annotations

import math
import os
import struct
import zlib
from typing import Dict


def encode_png(width: int, height: int, rgba_bytes: bytes) -> bytes:
    def _chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", idat)
        + _chunk(b"IEND", b"")
    )


def _hash_noise(x: float, y: float) -> float:
    v = math.sin(x * 12.9898 + y * 78.233) * 43758.5453
    return v - math.floor(v)


def _fbm(x: float, y: float) -> float:
    val = 0.0
    amp = 0.5
    freq = 1.0
    for _ in range(4):
        ix, iy = math.floor(x * freq), math.floor(y * freq)
        fx, fy = x * freq - ix, y * freq - iy
        ux = fx * fx * (3.0 - 2.0 * fx)
        uy = fy * fy * (3.0 - 2.0 * fy)
        a = _hash_noise(ix, iy)
        b = _hash_noise(ix + 1, iy)
        c = _hash_noise(ix, iy + 1)
        d = _hash_noise(ix + 1, iy + 1)
        val += amp * (a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy)
        freq *= 2.05
        amp *= 0.5
    return val


def generate_ancient_stone_platform(size: int = 512) -> tuple[bytes, bytes]:
    """Return (albedo_rgba_png, emissive_runes_rgba_png) for the enormous circular stone dais."""
    albedo = bytearray(size * size * 4)
    emissive = bytearray(size * size * 4)
    half = size * 0.5

    for y in range(size):
        ny = (y - half) / half
        for x in range(size):
            nx = (x - half) / half
            r = math.hypot(nx, ny)
            ang = math.atan2(ny, nx)
            idx = (y * size + x) * 4

            n = _fbm(nx * 6.5 + 3.1, ny * 6.5 + 7.4)
            fine = _fbm(nx * 18.0, ny * 18.0)

            # Radial stone block seams (16 sectors + 4 concentric masonry rings)
            sector = abs(math.sin(8.0 * ang))
            ring_seam = abs(math.sin(r * 14.0))
            seam = 1.0 if (sector < 0.04 or ring_seam < 0.045) else 0.0

            # Moss/patina hint in crevices + ancient basalt-limestone tone
            stone = 34 + 34 * n + 14 * fine - 18 * seam
            moss = max(0.0, (n - 0.56) * 2.2)
            ar = int(max(12, min(115, stone * (1.0 - 0.25 * moss) + 18 * seam * 0.1)))
            ag = int(max(14, min(120, stone * 1.02 + 24 * moss)))
            ab = int(max(14, min(112, stone * 0.96 + 8 * moss)))

            # Intricate engraved glowing emerald arcane channels
            ring1 = math.exp(-((r - 0.88) ** 2) / 0.00020)
            ring2 = math.exp(-((r - 0.72) ** 2) / 0.00018)
            ring3 = math.exp(-((r - 0.54) ** 2) / 0.00022)
            # Carved rune glyphs in ring band 0.74 .. 0.86
            rune_band = 0.0
            if 0.74 < r < 0.86:
                glyph_cell = math.sin(24.0 * ang) * math.cos(3.0 * (r - 0.74) * 35.0)
                if glyph_cell > 0.58:
                    rune_band = 0.95
            # 8 radial energy conduits connecting outer ring to inner pit
            spoke = math.exp(-((abs(math.sin(4.0 * ang))) ** 2) / 0.0008) if 0.36 < r < 0.88 else 0.0

            glow = min(1.0, ring1 + 0.9 * ring2 + 0.95 * ring3 + rune_band + 0.85 * spoke)
            if glow > 0.12:
                # Carve golden-emerald inlay into albedo too
                ar = int(ar * (1.0 - 0.4 * glow) + 28 * glow)
                ag = int(ag * (1.0 - 0.4 * glow) + 140 * glow)
                ab = int(ab * (1.0 - 0.4 * glow) + 75 * glow)

            albedo[idx] = ar
            albedo[idx + 1] = ag
            albedo[idx + 2] = ab
            albedo[idx + 3] = 255

            emissive[idx] = int(min(255, 25 * glow + 120 * (ring2 * rune_band)))
            emissive[idx + 1] = int(min(255, 255 * glow))
            emissive[idx + 2] = int(min(255, 135 * glow))
            emissive[idx + 3] = 255

    return encode_png(size, size, bytes(albedo)), encode_png(size, size, bytes(emissive))


def generate_mechanism_runes(size: int = 512) -> bytes:
    """Engraved ancient gold-and-emerald clockwork rune disc texture."""
    buf = bytearray(size * size * 4)
    half = size * 0.5
    for y in range(size):
        ny = (y - half) / half
        for x in range(size):
            nx = (x - half) / half
            r = math.hypot(nx, ny)
            ang = math.atan2(ny, nx)
            idx = (y * size + x) * 4

            n = _fbm(nx * 10.0, ny * 10.0)
            arc_ticks = 1.0 if (0.80 < r < 0.92 and abs(math.sin(36.0 * ang)) > 0.82) else 0.0
            glyphs = 1.0 if (0.55 < r < 0.74 and (math.sin(18.0 * ang) * math.sin(r * 42.0)) > 0.52) else 0.0
            ring = math.exp(-((r - 0.94) ** 2) / 0.0003) + math.exp(-((r - 0.77) ** 2) / 0.0003) + math.exp(-((r - 0.52) ** 2) / 0.0003)

            glow = min(1.0, arc_ticks * 0.75 + glyphs + ring)
            base = 22 + 24 * n
            buf[idx] = int(min(255, base + 170 * arc_ticks + 45 * glow))
            buf[idx + 1] = int(min(255, base + 145 * arc_ticks + 215 * glow))
            buf[idx + 2] = int(min(255, base + 40 * arc_ticks + 125 * glow))
            buf[idx + 3] = 255
    return encode_png(size, size, bytes(buf))


def generate_pillar_inscriptions(size: int = 512) -> bytes:
    """Vertical weathered obsidian-stone shaft with glowing emerald Latverian runes."""
    buf = bytearray(size * size * 4)
    for y in range(size):
        v = y / size
        for x in range(size):
            u = x / size
            idx = (y * size + x) * 4
            n = _fbm(u * 9.0, v * 16.0)
            # Central vertical emerald conduit + flanking ancient glyphs
            center_dist = abs((u * 4.0) % 1.0 - 0.5)
            conduit = math.exp(-(center_dist ** 2) / 0.0022)
            # Horizontal rune bands
            band = math.sin(v * 38.0) * math.cos(center_dist * 26.0)
            rune = 1.0 if (0.08 < center_dist < 0.24 and band > 0.52) else 0.0
            glow = min(1.0, conduit + 0.9 * rune)

            stone = 20 + 26 * n
            buf[idx] = int(min(255, stone + 28 * glow))
            buf[idx + 1] = int(min(255, stone + 235 * glow))
            buf[idx + 2] = int(min(255, stone + 135 * glow))
            buf[idx + 3] = 255
    return encode_png(size, size, bytes(buf))


def generate_ground_cracks(size: int = 512) -> bytes:
    """Realistic jagged subterranean ground fissures with pulsing emerald energy."""
    buf = bytearray(size * size * 4)
    half = size * 0.5
    for y in range(size):
        ny = (y - half) / half
        for x in range(size):
            nx = (x - half) / half
            r = math.hypot(nx, ny)
            idx = (y * size + x) * 4
            if r >= 0.99:
                continue
            ang = math.atan2(ny, nx)
            warp = _fbm(nx * 5.0 + 1.7, ny * 5.0 + 4.3)
            c1 = abs(math.sin(5.0 * ang + 1.8 * warp + 3.0 * r))
            c2 = abs(math.cos(8.0 * ang - 2.2 * warp))
            crack = max(math.exp(-(c1 * c1) / 0.0055), 0.72 * math.exp(-(c2 * c2) / 0.004))
            core = math.exp(-(r * r) / 0.11)
            edge_fade = max(0.0, min(1.0, (0.99 - r) / 0.16))

            char_earth = max(0.0, 1.0 - (r / 0.95) ** 2.4) * (0.35 + 0.65 * warp)
            glow = min(1.0, (crack * 1.25 * (1.0 - 0.32 * r) + core) * edge_fade)
            alpha = min(255, int(255.0 * min(1.0, max(char_earth * 0.88, glow) * edge_fade)))

            buf[idx] = int(min(255, 22 * char_earth + 165 * core + 30 * glow))
            buf[idx + 1] = int(min(255, 18 * char_earth + 250 * glow))
            buf[idx + 2] = int(min(255, 16 * char_earth + 145 * glow + 90 * core))
            buf[idx + 3] = alpha
    return encode_png(size, size, bytes(buf))


def build_kingdom_textures(out_dir: str) -> Dict[str, bytes]:
    os.makedirs(out_dir, exist_ok=True)
    stone_alb, stone_em = generate_ancient_stone_platform(512)
    textures = {
        "ancient_stone_platform.png": stone_alb,
        "ancient_stone_emissive.png": stone_em,
        "mechanism_runes.png": generate_mechanism_runes(512),
        "pillar_inscriptions.png": generate_pillar_inscriptions(512),
        "ground_cracks.png": generate_ground_cracks(512),
    }
    for name, data in textures.items():
        with open(os.path.join(out_dir, name), "wb") as f:
            f.write(data)
    return textures


if __name__ == "__main__":
    res = build_kingdom_textures("e:/3d/assets/textures_kingdom")
    for k, v in res.items():
        print(f"Generated {k}: {len(v):,} bytes")
