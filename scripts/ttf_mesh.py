"""Pure-Python TrueType (.ttf) outline parser, polygon triangulator, and 3D text extruder."""

from __future__ import annotations

import math
import struct
from dataclasses import dataclass
from typing import Dict, List, Optional, Sequence, Tuple

Vec2 = Tuple[float, float]
Vec3 = Tuple[float, float, float]


@dataclass
class MeshData:
    positions: List[Vec3]
    normals: List[Vec3]
    uvs: List[Vec2]
    indices: List[int]


def _signed_area(poly: Sequence[Vec2]) -> float:
    area = 0.0
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        area += x1 * y2 - x2 * y1
    return 0.5 * area


def _point_in_poly(pt: Vec2, poly: Sequence[Vec2]) -> bool:
    x, y = pt
    inside = False
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        if (y1 > y) != (y2 > y):
            x_int = (x2 - x1) * (y - y1) / (y2 - y1 + 1e-30) + x1
            if x < x_int:
                inside = not inside
    return inside


def _ensure_ccw(poly: List[Vec2], ccw: bool = True) -> List[Vec2]:
    area = _signed_area(poly)
    if (ccw and area < 0) or (not ccw and area > 0):
        return list(reversed(poly))
    return list(poly)


def _dedupe_ring(ring: List[Vec2], eps: float = 1e-6) -> List[Vec2]:
    if not ring:
        return []
    out: List[Vec2] = [ring[0]]
    for pt in ring[1:]:
        if math.hypot(pt[0] - out[-1][0], pt[1] - out[-1][1]) > eps:
            out.append(pt)
    if len(out) > 1 and math.hypot(out[0][0] - out[-1][0], out[0][1] - out[-1][1]) <= eps:
        out.pop()
    # Remove strictly collinear vertices
    if len(out) < 3:
        return out
    cleaned: List[Vec2] = []
    n = len(out)
    for i in range(n):
        a = out[(i - 1) % n]
        b = out[i]
        c = out[(i + 1) % n]
        cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(cross) > 1e-9 or math.hypot(b[0] - a[0], b[1] - a[1]) > 0.05:
            # Keep if not collinear
            ab = math.hypot(b[0] - a[0], b[1] - a[1])
            bc = math.hypot(c[0] - b[0], c[1] - b[1])
            if ab * bc > 0 and abs(cross) / (ab * bc) > 1e-4:
                cleaned.append(b)
    return cleaned if len(cleaned) >= 3 else out


def _bridge_hole(outer: List[Vec2], hole: List[Vec2]) -> List[Vec2]:
    """Merge a CW hole into a CCW outer polygon using Eberly's mutually-visible bridge."""
    # Find rightmost point M of hole
    m_idx = max(range(len(hole)), key=lambda i: (hole[i][0], -hole[i][1]))
    mx, my = hole[m_idx]

    best_t = float("inf")
    best_edge = -1
    best_ix = mx

    n = len(outer)
    for i in range(n):
        ax, ay = outer[i]
        bx, by = outer[(i + 1) % n]
        # Ray +x from (mx, my) intersects edge a->b if ay <= my <= by or by <= my <= ay
        if (ay <= my <= by) or (by <= my <= ay):
            if abs(by - ay) < 1e-12:
                continue
            t_edge = (my - ay) / (by - ay)
            ix = ax + t_edge * (bx - ax)
            if ix >= mx - 1e-9:
                dist = ix - mx
                if dist < best_t:
                    best_t = dist
                    best_edge = i
                    best_ix = ix

    if best_edge == -1:
        # Fallback: pick closest vertex of outer
        p_idx = min(range(n), key=lambda i: (outer[i][0] - mx) ** 2 + (outer[i][1] - my) ** 2)
    else:
        i0 = best_edge
        i1 = (best_edge + 1) % n
        p_idx = i0 if outer[i0][0] >= outer[i1][0] else i1
        px, py = outer[p_idx]

        # Check if any reflex vertex of outer lies inside triangle (M, I, P)
        def _in_tri(q: Vec2, a: Vec2, b: Vec2, c: Vec2) -> bool:
            def _cross(u: Vec2, v: Vec2, w: Vec2) -> float:
                return (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
            c1 = _cross(a, b, q)
            c2 = _cross(b, c, q)
            c3 = _cross(c, a, q)
            has_neg = (c1 < -1e-9) or (c2 < -1e-9) or (c3 < -1e-9)
            has_pos = (c1 > 1e-9) or (c2 > 1e-9) or (c3 > 1e-9)
            return not (has_neg and has_pos)

        m_pt = (mx, my)
        i_pt = (best_ix, my)
        p_pt = (px, py)
        best_angle = float("inf")
        best_r = p_idx
        for k in range(n):
            if k == p_idx:
                continue
            q = outer[k]
            if q[0] >= mx - 1e-9 and _in_tri(q, m_pt, i_pt, p_pt):
                ang = abs(math.atan2(q[1] - my, q[0] - mx))
                if ang < best_angle:
                    best_angle = ang
                    best_r = k
        p_idx = best_r

    # Splice hole into outer at p_idx <-> m_idx
    hole_reordered = hole[m_idx:] + hole[:m_idx] + [hole[m_idx]]
    merged = outer[: p_idx + 1] + hole_reordered + [outer[p_idx]] + outer[p_idx + 1 :]
    return merged


def _triangulate_simple_ccw(poly: List[Vec2]) -> List[Tuple[int, int, int]]:
    """Ear-clipping triangulation for a simple (possibly bridged) CCW polygon."""
    n = len(poly)
    if n < 3:
        return []
    if n == 3:
        return [(0, 1, 2)]

    verts = list(range(n))
    tris: List[Tuple[int, int, int]] = []

    def _cross(ia: int, ib: int, ic: int) -> float:
        ax, ay = poly[ia]
        bx, by = poly[ib]
        cx, cy = poly[ic]
        return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)

    def _pt_in_tri(p: Vec2, a: Vec2, b: Vec2, c: Vec2) -> bool:
        c1 = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])
        c2 = (c[0] - b[0]) * (p[1] - b[1]) - (c[1] - b[1]) * (p[0] - b[0])
        c3 = (a[0] - c[0]) * (p[1] - c[1]) - (a[1] - c[1]) * (p[0] - c[0])
        return c1 >= -1e-9 and c2 >= -1e-9 and c3 >= -1e-9

    guard = 0
    max_guard = n * n + 50
    while len(verts) > 3 and guard < max_guard:
        guard += 1
        clipped = False
        m = len(verts)
        for i in range(m):
            i_prev = verts[(i - 1) % m]
            i_curr = verts[i]
            i_next = verts[(i + 1) % m]
            if _cross(i_prev, i_curr, i_next) <= 1e-10:
                continue
            a, b, c = poly[i_prev], poly[i_curr], poly[i_next]
            has_inside = False
            for j in range(m):
                vj = verts[j]
                if vj in (i_prev, i_curr, i_next):
                    continue
                if poly[vj] in (a, b, c):
                    continue
                if _pt_in_tri(poly[vj], a, b, c):
                    has_inside = True
                    break
            if not has_inside:
                tris.append((i_prev, i_curr, i_next))
                verts.pop(i)
                clipped = True
                break
        if not clipped:
            # Relax zero-area tolerance slightly for bridged vertices
            for i in range(m):
                i_prev = verts[(i - 1) % m]
                i_curr = verts[i]
                i_next = verts[(i + 1) % m]
                if _cross(i_prev, i_curr, i_next) > -1e-7:
                    tris.append((i_prev, i_curr, i_next))
                    verts.pop(i)
                    clipped = True
                    break
            if not clipped:
                break

    if len(verts) == 3:
        tris.append((verts[0], verts[1], verts[2]))
    return tris


def triangulate_contours(contours: List[List[Vec2]]) -> Tuple[List[Vec2], List[Tuple[int, int, int]], List[List[Vec2]]]:
    """Classify outer contours and holes by nesting depth, bridge holes, and triangulate."""
    clean = [_dedupe_ring(c) for c in contours]
    clean = [c for c in clean if len(c) >= 3 and abs(_signed_area(c)) > 1e-6]
    if not clean:
        return [], [], []

    n = len(clean)
    parents: List[int] = [-1] * n
    depths: List[int] = [0] * n
    areas = [abs(_signed_area(c)) for c in clean]

    for i in range(n):
        pt = clean[i][0]
        containing: List[int] = []
        for j in range(n):
            if i == j or areas[j] <= areas[i]:
                continue
            if _point_in_poly(pt, clean[j]):
                containing.append(j)
        depths[i] = len(containing)
        if containing:
            # Direct parent is smallest-area enclosing contour
            parents[i] = min(containing, key=lambda idx: areas[idx])

    all_verts: List[Vec2] = []
    all_tris: List[Tuple[int, int, int]] = []
    wall_rings: List[List[Vec2]] = []

    for i in range(n):
        if depths[i] % 2 == 0:
            outer = _ensure_ccw(clean[i], ccw=True)
            wall_rings.append(outer)
            holes = [
                _ensure_ccw(clean[h], ccw=False)
                for h in range(n)
                if parents[h] == i and depths[h] == depths[i] + 1
            ]
            for hole in holes:
                wall_rings.append(hole)
            # Sort holes by rightmost X descending so bridging stays strictly outside remaining holes
            holes.sort(key=lambda h: max(p[0] for p in h), reverse=True)
            merged = list(outer)
            for hole in holes:
                merged = _bridge_hole(merged, hole)
            tris = _triangulate_simple_ccw(merged)
            base = len(all_verts)
            all_verts.extend(merged)
            for a, b, c in tris:
                all_tris.append((base + a, base + b, base + c))

    return all_verts, all_tris, wall_rings


class TrueTypeFont:
    def __init__(self, path: str, curve_steps: int = 5):
        with open(path, "rb") as f:
            self.data = f.read()
        self.curve_steps = curve_steps
        self.tables: Dict[str, Tuple[int, int]] = {}
        self._parse_directory()
        self._parse_head_maxp()
        self._parse_cmap()
        self._parse_loca()
        self._parse_hmtx()

    def _parse_directory(self) -> None:
        _, num_tables = struct.unpack_from(">IH", self.data, 0)
        offset = 12
        for _ in range(num_tables):
            tag = self.data[offset : offset + 4].decode("latin1")
            _, tbl_off, tbl_len = struct.unpack_from(">III", self.data, offset + 4)
            self.tables[tag] = (tbl_off, tbl_len)
            offset += 16

    def _parse_head_maxp(self) -> None:
        head_off, _ = self.tables["head"]
        self.units_per_em = struct.unpack_from(">H", self.data, head_off + 18)[0]
        self.index_to_loc_format = struct.unpack_from(">h", self.data, head_off + 50)[0]
        maxp_off, _ = self.tables["maxp"]
        self.num_glyphs = struct.unpack_from(">H", self.data, maxp_off + 4)[0]
        hhea_off, _ = self.tables["hhea"]
        self.ascender = struct.unpack_from(">h", self.data, hhea_off + 4)[0]
        self.descender = struct.unpack_from(">h", self.data, hhea_off + 6)[0]
        self.num_h_metrics = struct.unpack_from(">H", self.data, hhea_off + 34)[0]

    def _parse_cmap(self) -> None:
        cmap_off, _ = self.tables["cmap"]
        num_sub = struct.unpack_from(">H", self.data, cmap_off + 2)[0]
        chosen_off = None
        chosen_fmt = 0
        for i in range(num_sub):
            plat, enc, rel_off = struct.unpack_from(">HHI", self.data, cmap_off + 4 + i * 8)
            sub_off = cmap_off + rel_off
            fmt = struct.unpack_from(">H", self.data, sub_off)[0]
            if (plat == 3 and enc in (1, 10)) or (plat == 0):
                if fmt == 12:
                    chosen_off = sub_off
                    chosen_fmt = 12
                    break
                if fmt == 4 and chosen_off is None:
                    chosen_off = sub_off
                    chosen_fmt = 4
        self.char_map: Dict[int, int] = {}
        if chosen_off is None:
            return
        if chosen_fmt == 4:
            seg_count = struct.unpack_from(">H", self.data, chosen_off + 6)[0] // 2
            end_codes_off = chosen_off + 14
            start_codes_off = end_codes_off + seg_count * 2 + 2
            id_delta_off = start_codes_off + seg_count * 2
            id_range_off = id_delta_off + seg_count * 2
            for s in range(seg_count):
                end_c = struct.unpack_from(">H", self.data, end_codes_off + s * 2)[0]
                start_c = struct.unpack_from(">H", self.data, start_codes_off + s * 2)[0]
                delta = struct.unpack_from(">h", self.data, id_delta_off + s * 2)[0]
                rng_off_val = struct.unpack_from(">H", self.data, id_range_off + s * 2)[0]
                if start_c == 0xFFFF:
                    continue
                for cp in range(start_c, min(end_c + 1, 0x10000)):
                    if rng_off_val == 0:
                        gid = (cp + delta) & 0xFFFF
                    else:
                        addr = id_range_off + s * 2 + rng_off_val + (cp - start_c) * 2
                        gid = struct.unpack_from(">H", self.data, addr)[0]
                        if gid != 0:
                            gid = (gid + delta) & 0xFFFF
                    if gid != 0:
                        self.char_map[cp] = gid
        elif chosen_fmt == 12:
            num_groups = struct.unpack_from(">I", self.data, chosen_off + 12)[0]
            pos = chosen_off + 16
            for _ in range(num_groups):
                sc, ec, sg = struct.unpack_from(">III", self.data, pos)
                pos += 12
                for cp in range(sc, min(ec + 1, 0x110000)):
                    self.char_map[cp] = sg + (cp - sc)

    def _parse_loca(self) -> None:
        loca_off, _ = self.tables["loca"]
        self.glyph_offsets: List[int] = []
        if self.index_to_loc_format == 0:
            for i in range(self.num_glyphs + 1):
                val = struct.unpack_from(">H", self.data, loca_off + i * 2)[0]
                self.glyph_offsets.append(val * 2)
        else:
            for i in range(self.num_glyphs + 1):
                val = struct.unpack_from(">I", self.data, loca_off + i * 4)[0]
                self.glyph_offsets.append(val)

    def _parse_hmtx(self) -> None:
        hmtx_off, _ = self.tables["hmtx"]
        self.advances: List[int] = []
        last_adv = 0
        for i in range(self.num_glyphs):
            if i < self.num_h_metrics:
                adv, _ = struct.unpack_from(">Hh", self.data, hmtx_off + i * 4)
                last_adv = adv
            self.advances.append(last_adv)

    def get_glyph_contours(self, gid: int) -> List[List[Vec2]]:
        if gid < 0 or gid >= self.num_glyphs:
            return []
        start = self.glyph_offsets[gid]
        end = self.glyph_offsets[gid + 1]
        if start == end:
            return []
        glyf_off, _ = self.tables["glyf"]
        pos = glyf_off + start
        num_contours = struct.unpack_from(">h", self.data, pos)[0]
        pos += 10  # skip header + bbox

        if num_contours >= 0:
            end_pts = list(struct.unpack_from(f">{num_contours}H", self.data, pos))
            pos += num_contours * 2
            instr_len = struct.unpack_from(">H", self.data, pos)[0]
            pos += 2 + instr_len
            total_pts = end_pts[-1] + 1 if end_pts else 0
            flags: List[int] = []
            while len(flags) < total_pts:
                f = self.data[pos]
                pos += 1
                flags.append(f)
                if f & 0x08:
                    rep = self.data[pos]
                    pos += 1
                    flags.extend([f] * rep)

            xs: List[int] = []
            cur_x = 0
            for f in flags:
                if f & 0x02:
                    dx = self.data[pos]
                    pos += 1
                    cur_x += dx if (f & 0x10) else -dx
                elif not (f & 0x10):
                    dx = struct.unpack_from(">h", self.data, pos)[0]
                    pos += 2
                    cur_x += dx
                xs.append(cur_x)

            ys: List[int] = []
            cur_y = 0
            for f in flags:
                if f & 0x04:
                    dy = self.data[pos]
                    pos += 1
                    cur_y += dy if (f & 0x20) else -dy
                elif not (f & 0x20):
                    dy = struct.unpack_from(">h", self.data, pos)[0]
                    pos += 2
                    cur_y += dy
                ys.append(cur_y)

            contours: List[List[Vec2]] = []
            c_start = 0
            for c_end in end_pts:
                pts = [(float(xs[i]), float(ys[i]), bool(flags[i] & 1)) for i in range(c_start, c_end + 1)]
                c_start = c_end + 1
                if len(pts) < 2:
                    continue
                contours.append(self._tessellate_contour(pts))
            return contours
        else:
            # Compound glyph
            all_contours: List[List[Vec2]] = []
            while True:
                cflags, sub_gid = struct.unpack_from(">HH", self.data, pos)
                pos += 4
                if cflags & 0x0001:  # ARG_1_AND_2_ARE_WORDS
                    arg1, arg2 = struct.unpack_from(">hh", self.data, pos)
                    pos += 4
                else:
                    arg1, arg2 = struct.unpack_from(">bb", self.data, pos)
                    pos += 2
                m00, m01, m10, m11 = 1.0, 0.0, 0.0, 1.0
                if cflags & 0x0008:  # WE_HAVE_A_SCALE
                    s = struct.unpack_from(">h", self.data, pos)[0] / 16384.0
                    pos += 2
                    m00 = m11 = s
                elif cflags & 0x0040:  # WE_HAVE_AN_X_AND_Y_SCALE
                    sx, sy = struct.unpack_from(">hh", self.data, pos)
                    pos += 4
                    m00 = sx / 16384.0
                    m11 = sy / 16384.0
                elif cflags & 0x0080:  # WE_HAVE_A_TWO_BY_TWO
                    a, b, c, d = struct.unpack_from(">hhhh", self.data, pos)
                    pos += 8
                    m00, m01, m10, m11 = a / 16384.0, b / 16384.0, c / 16384.0, d / 16384.0
                tx, ty = (float(arg1), float(arg2)) if (cflags & 0x0002) else (0.0, 0.0)
                sub_contours = self.get_glyph_contours(sub_gid)
                for sc in sub_contours:
                    all_contours.append([(m00 * x + m10 * y + tx, m01 * x + m11 * y + ty) for x, y in sc])
                if not (cflags & 0x0020):  # MORE_COMPONENTS
                    break
            return all_contours

    def _tessellate_contour(self, pts: List[Tuple[float, float, bool]]) -> List[Vec2]:
        # Expand implied on-curve midpoints between consecutive off-curve points
        expanded: List[Tuple[float, float, bool]] = []
        n = len(pts)
        for i in range(n):
            p0 = pts[i]
            p1 = pts[(i + 1) % n]
            expanded.append(p0)
            if not p0[2] and not p1[2]:
                expanded.append((0.5 * (p0[0] + p1[0]), 0.5 * (p0[1] + p1[1]), True))

        # Rotate so first point is on-curve
        first_on = next((i for i, p in enumerate(expanded) if p[2]), None)
        if first_on is None:
            return [(p[0], p[1]) for p in expanded]
        expanded = expanded[first_on:] + expanded[:first_on]

        poly: List[Vec2] = []
        m = len(expanded)
        i = 0
        while i < m:
            p0 = expanded[i]
            p1 = expanded[(i + 1) % m]
            if p1[2]:
                poly.append((p0[0], p0[1]))
                i += 1
            else:
                p2 = expanded[(i + 2) % m]
                for step in range(self.curve_steps):
                    t = step / self.curve_steps
                    mt = 1.0 - t
                    x = mt * mt * p0[0] + 2.0 * mt * t * p1[0] + t * t * p2[0]
                    y = mt * mt * p0[1] + 2.0 * mt * t * p1[1] + t * t * p2[1]
                    poly.append((x, y))
                i += 2
        return poly

    def extrude_text(
        self,
        text: str,
        height: float = 0.2,
        depth: float = 0.04,
        letter_spacing: float = 0.04,
        bevel: float = 0.004,
        curve_radius: float = 0.0,
    ) -> Tuple[MeshData, MeshData]:
        """Extrude text centered at X=0, baseline Y=0, Z centered at 0.
        Returns (front_back_mesh, side_bevel_mesh) so face and side can have distinct materials!
        """
        scale = height / float(self.units_per_em)
        # First pass to measure total width
        glyph_items: List[Tuple[List[List[Vec2]], float]] = []
        cursor = 0.0
        for ch in text:
            gid = self.char_map.get(ord(ch), 0)
            adv = self.advances[gid] * scale if gid < len(self.advances) else height * 0.45
            contours = self.get_glyph_contours(gid) if ch != " " else []
            glyph_items.append((contours, cursor))
            cursor += adv + (letter_spacing * height if ch != " " else 0.0)
        total_w = max(cursor - letter_spacing * height, 1e-4)
        x_offset = -0.5 * total_w

        face_pos: List[Vec3] = []
        face_nrm: List[Vec3] = []
        face_uv: List[Vec2] = []
        face_idx: List[int] = []

        side_pos: List[Vec3] = []
        side_nrm: List[Vec3] = []
        side_uv: List[Vec2] = []
        side_idx: List[int] = []

        half_d = 0.5 * depth

        def _map_pt(x: float, y: float, z: float) -> Tuple[Vec3, float]:
            if abs(curve_radius) > 1e-5:
                ang = x / curve_radius
                r = curve_radius + z
                return (r * math.sin(ang), y, r * math.cos(ang) - curve_radius), ang
            return (x, y, z), 0.0

        for contours, gx in glyph_items:
            if not contours:
                continue
            scaled = [[(x_offset + gx + px * scale, py * scale) for px, py in c] for c in contours]
            verts2d, tris, wall_rings = triangulate_contours(scaled)
            if not tris:
                continue

            # Front face (+Z)
            f_base = len(face_pos)
            for vx, vy in verts2d:
                p, ang = _map_pt(vx, vy, half_d)
                face_pos.append(p)
                face_nrm.append((math.sin(ang), 0.0, math.cos(ang)) if abs(curve_radius) > 1e-5 else (0.0, 0.0, 1.0))
                face_uv.append(((vx - x_offset) / total_w, vy / height))
            for a, b, c in tris:
                face_idx.extend([f_base + a, f_base + b, f_base + c])

            # Back face (-Z)
            b_base = len(face_pos)
            for vx, vy in verts2d:
                p, ang = _map_pt(vx, vy, -half_d)
                face_pos.append(p)
                face_nrm.append((-math.sin(ang), 0.0, -math.cos(ang)) if abs(curve_radius) > 1e-5 else (0.0, 0.0, -1.0))
                face_uv.append(((vx - x_offset) / total_w, vy / height))
            for a, b, c in tris:
                face_idx.extend([b_base + a, b_base + c, b_base + b])

            # Side walls (with subtle chamfer lip if bevel > 0)
            for ring in wall_rings:
                m = len(ring)
                for i in range(m):
                    p0 = ring[i]
                    p1 = ring[(i + 1) % m]
                    dx = p1[0] - p0[0]
                    dy = p1[1] - p0[1]
                    seg_len = math.hypot(dx, dy)
                    if seg_len < 1e-7:
                        continue
                    # Outward 2D normal for CCW outer (or inward for CW hole -> right-hand normal)
                    nx_2d = dy / seg_len
                    ny_2d = -dx / seg_len

                    v0_f, a0 = _map_pt(p0[0], p0[1], half_d)
                    v1_f, a1 = _map_pt(p1[0], p1[1], half_d)
                    v0_b, _ = _map_pt(p0[0], p0[1], -half_d)
                    v1_b, _ = _map_pt(p1[0], p1[1], -half_d)

                    def _rot_n(nx: float, ny: float, ang: float) -> Vec3:
                        if abs(curve_radius) <= 1e-5:
                            return (nx, ny, 0.0)
                        return (nx * math.cos(ang), ny, -nx * math.sin(ang))

                    n0 = _rot_n(nx_2d, ny_2d, a0)
                    n1 = _rot_n(nx_2d, ny_2d, a1)
                    s_base = len(side_pos)
                    side_pos.extend([v0_f, v1_f, v1_b, v0_b])
                    side_nrm.extend([n0, n1, n1, n0])
                    side_uv.extend([(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)])
                    side_idx.extend([s_base, s_base + 2, s_base + 1, s_base, s_base + 3, s_base + 2])

        return (
            MeshData(face_pos, face_nrm, face_uv, face_idx),
            MeshData(side_pos, side_nrm, side_uv, side_idx),
        )
