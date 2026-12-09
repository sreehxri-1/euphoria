"""Export lightweight TrueType glyph contour JSON for runtime Three.js 3D typography."""

from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from ttf_mesh import TrueTypeFont


def export_font_json(ttf_path: str, out_json: str) -> None:
    font = TrueTypeFont(ttf_path, curve_steps=4)
    chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 .:-'!"
    scale = 1.0 / float(font.units_per_em)

    glyphs = {}
    for ch in chars:
        gid = font.char_map.get(ord(ch), 0)
        adv = (font.advances[gid] if gid < len(font.advances) else font.units_per_em * 0.45) * scale
        contours = font.get_glyph_contours(gid) if ch != " " else []
        scaled_contours = [
            [[round(x * scale, 5), round(y * scale, 5)] for x, y in c]
            for c in contours
            if len(c) >= 3
        ]
        glyphs[ch] = {
            "adv": round(adv, 5),
            "c": scaled_contours,
        }

    os.makedirs(os.path.dirname(out_json), exist_ok=True)
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump({"glyphs": glyphs}, f, separators=(",", ":"))
    print(f"Exported {len(glyphs)} glyphs to {out_json} ({os.path.getsize(out_json):,} bytes)")


if __name__ == "__main__":
    export_font_json("C:/Windows/Fonts/georgiab.ttf", "e:/3d/assets/fonts/latveria_serif.json")
    export_font_json("C:/Windows/Fonts/seguibl.ttf", "e:/3d/assets/fonts/latveria_display.json")
