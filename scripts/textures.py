"""Pure-Python RGBA PNG generator for the Euphoria 2k27 Latverian AR monument."""

from __future__ import annotations

import math
import os
import struct
import zlib
from typing import Dict, List, Tuple

from ttf_mesh import TrueTypeFont, Vec2


def encode_png(width: int, height: int, rgba_bytes: bytes) -> bytes:
    """Encode raw RGBA bytes (top-to-bottom) as a compressed PNG."""
    def _chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

    raw_rows = bytearray()
    stride = width * 4
    for y in range(height):
        raw_rows.append(0)  # Filter type 0 (None)
        raw_rows.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    idat = zlib.compress(bytes(raw_rows), level=6)
    return (
        b"\x89PNG\r\n\x1a\n"
        + _chunk(b"IHDR", ihdr)
        + _chunk(b"IDAT", idat)
        + _chunk(b"IEND", b"")
    )


def _rasterize_glyph(font: TrueTypeFont, gid: int, px_height: int) -> Tuple[int, int, int, int, bytearray]:
    """Rasterize a glyph to an alpha mask (0..255) with 2x2 supersampling."""
    contours = font.get_glyph_contours(gid)
    if not contours:
        return 0, 0, 0, 0, bytearray()

    scale = px_height / float(font.units_per_em)
    scaled = [[(x * scale, y * scale) for x, y in c] for c in contours]

    xs = [p[0] for c in scaled for p in c]
    ys = [p[1] for c in scaled for p in c]
    min_x = int(math.floor(min(xs))) - 1
    max_x = int(math.ceil(max(xs))) + 1
    min_y = int(math.floor(min(ys))) - 1
    max_y = int(math.ceil(max(ys))) + 1
    w = max(1, max_x - min_x + 1)
    h = max(1, max_y - min_y + 1)

    # Prebuild edge list per contour
    edges: List[Tuple[float, float, float, float]] = []
    for c in scaled:
        n = len(c)
        for i in range(n):
            x0, y0 = c[i]
            x1, y1 = c[(i + 1) % n]
            if y0 != y1:
                edges.append((x0, y0, x1, y1))

    # 2x2 supersampled scanline fill (y flips so bitmap row 0 is max_y)
    sub_w = w * 2
    sub_h = h * 2
    accum = bytearray(w * h)

    for sy in range(sub_h):
        # TrueType y is upward
        wy = max_y - (sy + 0.5) * 0.5
        crossings: List[float] = []
        for x0, y0, x1, y1 in edges:
            if (y0 <= wy < y1) or (y1 <= wy < y0):
                ix = x0 + (wy - y0) * (x1 - x0) / (y1 - y0)
                crossings.append(ix)
        if not crossings:
            continue
        crossings.sort()
        py = sy >> 1
        row_off = py * w
        for k in range(0, len(crossings) - 1, 2):
            sx0 = max(0, int(math.ceil((crossings[k] - min_x) * 2.0 - 0.5)))
            sx1 = min(sub_w - 1, int(math.floor((crossings[k + 1] - min_x) * 2.0 - 0.5)))
            for sx in range(sx0, sx1 + 1):
                accum[row_off + (sx >> 1)] += 63

    # Clamp 252 -> 255
    for i in range(len(accum)):
        if accum[i] >= 250:
            accum[i] = 255

    return min_x, max_y, w, h, accum


def draw_text_rgba(
    buf: bytearray,
    img_w: int,
    img_h: int,
    font: TrueTypeFont,
    text: str,
    center_x: int,
    baseline_y: int,
    px_height: int,
    color: Tuple[int, int, int],
    letter_spacing_px: int = 2,
    glyph_cache: Dict[Tuple[int, int], Tuple[int, int, int, int, bytearray]] | None = None,
) -> None:
    if glyph_cache is None:
        glyph_cache = {}
    scale = px_height / float(font.units_per_em)

    # Measure total width
    glyphs: List[Tuple[int, int]] = []
    total_w = 0
    for ch in text:
        gid = font.char_map.get(ord(ch), 0)
        adv = int(round((font.advances[gid] if gid < len(font.advances) else font.units_per_em * 0.45) * scale))
        glyphs.append((gid, adv))
        total_w += adv + (letter_spacing_px if ch != " " else 0)
    total_w = max(0, total_w - letter_spacing_px)

    cx = center_x - total_w // 2
    r_c, g_c, b_c = color

    for ch, (gid, adv) in zip(text, glyphs):
        if ch != " ":
            key = (gid, px_height)
            if key not in glyph_cache:
                glyph_cache[key] = _rasterize_glyph(font, gid, px_height)
            gx0, gy_top, gw, gh, mask = glyph_cache[key]
            if gw > 0 and gh > 0:
                start_x = cx + gx0
                start_y = baseline_y - gy_top
                for row in range(gh):
                    dy = start_y + row
                    if dy < 0 or dy >= img_h:
                        continue
                    row_off = row * gw
                    dst_row = dy * img_w * 4
                    for col in range(gw):
                        a = mask[row_off + col]
                        if a == 0:
                            continue
                        dx = start_x + col
                        if dx < 0 or dx >= img_w:
                            continue
                        idx = dst_row + dx * 4
                        alpha = a / 255.0
                        inv = 1.0 - alpha
                        buf[idx] = int(buf[idx] * inv + r_c * alpha)
                        buf[idx + 1] = int(buf[idx + 1] * inv + g_c * alpha)
                        buf[idx + 2] = int(buf[idx + 2] * inv + b_c * alpha)
                        buf[idx + 3] = max(buf[idx + 3], a)
        cx += adv + (letter_spacing_px if ch != " " else 0)


def generate_portal_vortex_png(size: int = 512) -> bytes:
    """Swirling Latverian emerald-cyan-gold dimensional portal vortex RGBA."""
    buf = bytearray(size * size * 4)
    half = size * 0.5
    for y in range(size):
        ny = (y - half) / half
        for x in range(size):
            nx = (x - half) / half
            r = math.hypot(nx, ny)
            idx = (y * size + x) * 4
            if r >= 0.98:
                continue
            ang = math.atan2(ny, nx)
            # Deep cosmic Latverian emerald-obsidian core backdrop + bright spiral arms
            spiral1 = 0.5 + 0.5 * math.sin(6.0 * ang - 16.0 * r + 1.0 * math.cos(3.0 * ang))
            spiral2 = 0.5 + 0.5 * math.cos(9.0 * ang + 20.0 * r)
            spiral_sharp = (spiral1 ** 1.6)
            ring = math.exp(-((r - 0.76) ** 2) / 0.003) + 0.85 * math.exp(-((r - 0.48) ** 2) / 0.004)
            core = math.exp(-(r * r) / 0.048)
            edge_fade = max(0.0, min(1.0, (0.98 - r) / 0.14))

            intensity = min(1.0, (0.52 * spiral_sharp + 0.22 * spiral2 + 0.6 * ring + 1.2 * core) * edge_fade)
            backdrop = 0.55 * max(0.0, 1.0 - (r / 0.94) ** 2)
            alpha = min(255, int(255.0 * min(1.0, max(backdrop, 0.85 * intensity + 0.3 * core) * edge_fade)))

            # Deep jade backdrop + vibrant emerald/cyan/gold energy
            red = int(min(255, 8 + 200 * core + 95 * ring * spiral2))
            green = int(min(255, 36 * backdrop + 215 * intensity + 55 * core))
            blue = int(min(255, 28 * backdrop + 135 * spiral_sharp * (1.0 - 0.35 * core) + 175 * core))

            buf[idx] = red
            buf[idx + 1] = green
            buf[idx + 2] = blue
            buf[idx + 3] = alpha
    return encode_png(size, size, bytes(buf))


def generate_floor_sigil_png(size: int = 512) -> bytes:
    """Arcane-tech Latverian surface contact aura & floor sigil RGBA."""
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

            # Soft contact shadow under plinth (r < 0.75) + glowing outer arcane-tech rings
            shadow = 0.55 * max(0.0, 1.0 - (r / 0.76) ** 2)
            ring_outer = math.exp(-((r - 0.92) ** 2) / 0.00025)
            ring_mid = math.exp(-((r - 0.84) ** 2) / 0.00022)
            ring_inner = math.exp(-((r - 0.76) ** 2) / 0.00030)

            # Octagonal tick marks between 0.84 and 0.92
            ticks = 0.0
            if 0.845 < r < 0.915:
                spoke = abs(math.cos(8.0 * ang))
                if spoke > 0.97:
                    ticks = 0.9
            # Subtle 32 micro-runes band
            if 0.77 < r < 0.83:
                rune_wave = math.sin(24.0 * ang) * math.cos(8.0 * ang)
                if rune_wave > 0.45:
                    ticks = max(ticks, 0.75)

            glow = min(1.0, ring_outer + 0.85 * ring_mid + 0.9 * ring_inner + ticks)
            # Gold highlights on outer ticks, emerald on rings
            gold_mix = 0.65 if (0.845 < r < 0.915 and ticks > 0.1) else 0.15

            red = int(min(255, glow * (40 + 190 * gold_mix)))
            green = int(min(255, glow * (245 - 35 * gold_mix)))
            blue = int(min(255, glow * (140 - 60 * gold_mix)))
            alpha = int(min(255, max(shadow * 170.0, glow * 235.0)))

            buf[idx] = red
            buf[idx + 1] = green
            buf[idx + 2] = blue
            buf[idx + 3] = alpha
    return encode_png(size, size, bytes(buf))


def generate_plaque_png(font_bold: TrueTypeFont, font_reg: TrueTypeFont, w: int = 1024, h: int = 320) -> bytes:
    """High-res metallic engraved plaque for Computer Science Department, Rajagiri College of Social Sciences."""
    buf = bytearray(w * h * 4)
    # Brushed obsidian-slate metallic background + gold/emerald perimeter frame
    for y in range(h):
        grain = int(6 * math.sin(y * 0.7) + 4 * math.cos(y * 1.9))
        for x in range(w):
            idx = (y * w + x) * 4
            # Subtle horizontal brushed sheen
            sheen = int(8 * math.sin(x * 0.012 + y * 0.02))
            border_dist = min(x, w - 1 - x, y, h - 1 - y)
            if border_dist < 8 or (16 <= border_dist <= 20):
                # Gold border
                buf[idx] = 218
                buf[idx + 1] = 172
                buf[idx + 2] = 68
                buf[idx + 3] = 255
            elif 10 <= border_dist <= 13:
                # Glowing emerald inlay stripe
                buf[idx] = 20
                buf[idx + 1] = 245
                buf[idx + 2] = 145
                buf[idx + 3] = 255
            else:
                # Corner tech brackets
                in_corner = (x < 95 or x > w - 95) and (y < 60 or y > h - 60) and border_dist < 28
                if in_corner:
                    buf[idx] = 22
                    buf[idx + 1] = 160
                    buf[idx + 2] = 100
                    buf[idx + 3] = 255
                else:
                    base = max(10, min(40, 20 + grain + sheen))
                    buf[idx] = base
                    buf[idx + 1] = base + 5
                    buf[idx + 2] = base + 8
                    buf[idx + 3] = 255

    # Horizontal divider line
    for x in range(110, w - 110):
        fade = 1.0 - abs(x - w * 0.5) / (w * 0.5 - 110)
        for dy in (-1, 0, 1):
            idx = ((154 + dy) * w + x) * 4
            buf[idx] = int(30 + 180 * fade)
            buf[idx + 1] = int(200 + 55 * fade)
            buf[idx + 2] = int(110 + 40 * fade)

    cache: Dict[Tuple[int, int], Tuple[int, int, int, int, bytearray]] = {}
    draw_text_rgba(
        buf, w, h, font_bold,
        "COMPUTER SCIENCE DEPARTMENT",
        center_x=w // 2, baseline_y=110, px_height=45,
        color=(70, 255, 165), letter_spacing_px=2, glyph_cache=cache,
    )
    draw_text_rgba(
        buf, w, h, font_bold,
        "RAJAGIRI COLLEGE OF SOCIAL SCIENCES",
        center_x=w // 2, baseline_y=214, px_height=35,
        color=(242, 212, 130), letter_spacing_px=2, glyph_cache=cache,
    )
    draw_text_rgba(
        buf, w, h, font_reg,
        "EUPHORIA 2K26  •  WAY TO LATVERIA",
        center_x=w // 2, baseline_y=276, px_height=26,
        color=(150, 235, 210), letter_spacing_px=3, glyph_cache=cache,
    )
    return encode_png(w, h, bytes(buf))


def generate_earth_crater_png(size: int = 512) -> bytes:
    """Jagged fractured earth/basalt crater with glowing Latverian emerald fissures."""
    buf = bytearray(size * size * 4)
    half = size * 0.5
    for y in range(size):
        ny = (y - half) / half
        for x in range(size):
            nx = (x - half) / half
            r = math.hypot(nx, ny)
            idx = (y * size + x) * 4
            if r >= 0.98:
                continue
            ang = math.atan2(ny, nx)
            # 9 jagged radial fracture lines using angular harmonics
            crack_wave = abs(math.sin(4.5 * ang + 0.55 * math.sin(9.0 * r) + 0.35 * math.cos(7.0 * ang)))
            crack2 = abs(math.cos(7.5 * ang - 0.7 * math.sin(6.0 * r)))
            crack = max(math.exp(-(crack_wave ** 2) / 0.008), 0.75 * math.exp(-(crack2 ** 2) / 0.005))
            core_glow = math.exp(-(r * r) / 0.09)
            edge_fade = max(0.0, min(1.0, (0.98 - r) / 0.16))

            # Dark scorched earth ring around cracks
            earth_mask = max(0.0, 1.0 - (r / 0.92) ** 3) * (0.45 + 0.55 * abs(math.sin(11.0 * nx) * math.cos(11.0 * ny)))
            glow = min(1.0, (crack * 1.15 * (1.0 - 0.4 * r) + core_glow) * edge_fade)
            alpha = min(255, int(255.0 * min(1.0, max(earth_mask * 0.85, glow) * edge_fade)))

            red = int(min(255, 26 * earth_mask + 145 * core_glow + 35 * glow))
            green = int(min(255, 22 * earth_mask + 245 * glow))
            blue = int(min(255, 20 * earth_mask + 145 * glow + 75 * core_glow))

            buf[idx] = red
            buf[idx + 1] = green
            buf[idx + 2] = blue
            buf[idx + 3] = alpha
    return encode_png(size, size, bytes(buf))


def build_all_textures(out_dir: str) -> Dict[str, bytes]:
    os.makedirs(out_dir, exist_ok=True)
    f_bold = TrueTypeFont("C:/Windows/Fonts/seguibl.ttf", curve_steps=4)
    f_reg = TrueTypeFont("C:/Windows/Fonts/bahnschrift.ttf", curve_steps=4)

    textures = {
        "portal_vortex.png": generate_portal_vortex_png(512),
        "floor_sigil.png": generate_floor_sigil_png(512),
        "dept_plaque.png": generate_plaque_png(f_bold, f_reg, 1024, 320),
        "earth_crater.png": generate_earth_crater_png(512),
    }
    for name, data in textures.items():
        with open(os.path.join(out_dir, name), "wb") as f:
            f.write(data)
    return textures


if __name__ == "__main__":
    tex = build_all_textures("e:/3d/assets/textures")
    for k, v in tex.items():
        print(f"Generated {k}: {len(v)} bytes")
