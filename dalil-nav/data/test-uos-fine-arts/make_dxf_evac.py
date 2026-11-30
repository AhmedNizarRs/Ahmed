#!/usr/bin/env python3
"""
University of Sharjah, College of Fine Arts and Design, Ground Floor, from the founder's photo of the building's
posted evacuation plan (30 Nov 2026: "here is a floor plan of the College of Fine Arts and Design ... try to implement
it"). Replaces the walls traced earlier from a layout picture (make_dxf.py); the places and the world position stay.

INTERNAL TEST ONLY. The university is not a DALIL client or pilot. The photo is kept out of the repository
(.pictures/ is git-ignored): put it at .pictures/evac.jpg.

    python data/test-uos-fine-arts/make_dxf_evac.py     (from dalil-nav/; needs Pillow, numpy, scipy)
    node data/test-uos-fine-arts/build-maps.cjs         (then builds the navigation map with the Mapper)

1. The photo was taken at an angle (the building is 1550 px wide at the top, 1403 px at the bottom). Its outer
   corners are matched to the same corners of the map traced before (0 / 108.85 m across, 8.78 / 80.46 m up: sizes
   from the drawing's room sizes, see README), so the photo lands in the same metres, on the same spot on Earth.
2. Walls: pixels darker than the paper around them (the photo has glare and shading), not red (the evacuation
   arrows and frames), in straight runs of 0.9 m or more, up to 0.45 m thick.
3. Places: the ones read before (floors.json), checked against this drawing.
"""
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

HERE = Path(__file__).resolve().parent
PIC = HERE / ".pictures" / "evac.jpg"
PPM = 20                                  # pixels per metre in the straightened picture
X0, X1, Y0, Y1 = -6.0, 115.0, -6.0, 92.0  # straightened area in plan metres (x right, y up)
# Outer corners: photo px (read off zoomed crops) -> plan metres (the map traced before)
CORNERS = [((254, 227), (0.0, 80.46)), ((1804, 235), (108.85, 80.46)), ((317, 1206), (0.0, 8.78)), ((1720, 1210), (108.85, 8.78))]


def homography(src, dst):
    A = []
    for (x, y), (u, v) in zip(src, dst):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y, -u], [0, 0, 0, x, y, 1, -v * x, -v * y, -v]]
    _, _, Vt = np.linalg.svd(np.array(A, float))
    return Vt[-1].reshape(3, 3) / Vt[-1][-1]


def straighten():
    """The photo resampled onto plan metres: returns RGB array, row 0 = Y1 (top), column 0 = X0."""
    im = np.asarray(Image.open(PIC).convert("RGB")).astype(np.float32)
    H = homography([m for _, m in CORNERS], [p for p, _ in CORNERS])     # metres -> photo px
    W, Hh = int((X1 - X0) * PPM), int((Y1 - Y0) * PPM)
    jj, ii = np.mgrid[0:Hh, 0:W]
    mx = X0 + (ii + 0.5) / PPM; my = Y1 - (jj + 0.5) / PPM
    den = H[2, 0] * mx + H[2, 1] * my + H[2, 2]
    px = (H[0, 0] * mx + H[0, 1] * my + H[0, 2]) / den; py = (H[1, 0] * mx + H[1, 1] * my + H[1, 2]) / den
    out = np.zeros((Hh, W, 3), np.float32)
    for c in range(3): out[..., c] = ndimage.map_coordinates(im[..., c], [py, px], order=1, cval=235)
    return out


MINLEN = int(0.9 * PPM)        # straight runs of 0.9 m or more
MAXTHICK = int(0.8 * PPM)      # up to 0.8 m thick (inner walls are drawn 0.3 m, outer walls up to 0.7 m)
TILE = int(3.0 * PPM)          # traced in 3 m pieces: long walls drift a few px across the photo (lens, angle)


def masks(img):
    r, g, b = img[..., 0], img[..., 1], img[..., 2]
    L = img.mean(2)
    paper = ndimage.percentile_filter(L, 85, size=41)            # the paper's brightness around each pixel (glare, shade)
    red = (r - (g + b) / 2 > 28) & (r > 90)
    dark = (L < paper - 45) & ~red & (img.max(2) - img.min(2) < 70)
    return dark, red


def runs(row, minlen):
    d = np.diff(np.concatenate(([0], row.astype(np.int8), [0])))
    s, e = np.where(d == 1)[0], np.where(d == -1)[0]
    return [(a, b - 1) for a, b in zip(s, e) if b - a >= minlen]


def bridged_rows(dark, red):
    """Rows of wall pixels: dark runs, joined across red stretches (an arrow drawn over the wall) of up to BRIDGE."""
    out = np.zeros_like(dark)
    for y in range(dark.shape[0]):
        m = dark[y] | red[y]
        for a, b in runs(m, 2):
            seg = dark[y, a:b + 1]
            if not seg.any(): continue
            # fill red gaps only when dark on both sides and the gap is short
            idx = np.where(seg)[0]; lo, hi = idx[0], idx[-1]
            row = seg.copy()
            gaps = np.diff(idx)
            for k in np.where(gaps > 1)[0]:
                if gaps[k] - 1 <= BRIDGE: row[idx[k]:idx[k + 1]] = True
            out[y, a + lo:a + hi + 1] |= row[lo:hi + 1]
    return out


def tiled_runs(row, minlen):
    out = []
    for a, b in runs(row, minlen):
        t = (a // TILE + 1) * TILE
        while t <= b:
            if t - a >= minlen // 2: out.append((a, t - 1))
            a = t; t += TILE
        if b - a + 1 >= minlen // 2: out.append((a, b))
    return out


def rects(mask, minlen, maxthick):
    open_, done = [], []
    for y in range(mask.shape[0]):
        nxt = []
        for x0, x1 in tiled_runs(mask[y], minlen):
            hit = next((r for r in open_ if min(x1, r[1]) - max(x0, r[0]) > 0.7 * min(x1 - x0, r[1] - r[0])), None)
            if hit: open_.remove(hit); nxt.append([min(x0, hit[0]), max(x1, hit[1]), hit[2], y])
            else: nxt.append([x0, x1, y, y])
        done += open_; open_ = nxt
    done += open_
    return [r for r in done if r[3] - r[2] + 1 <= maxthick]


def to_m(px, py):
    return round(X0 + px / PPM, 3), round(Y1 - py / PPM, 3)


def wall_segments(img):
    dark, red = masks(img)
    # (no bridging under the red arrows: they cross walls only at doorways, and bridging along a corridor invented walls)
    h = dark; v = dark
    segs = [(to_m(a, (c + d + 1) / 2), to_m(b + 1, (c + d + 1) / 2)) for a, b, c, d in rects(h, MINLEN, MAXTHICK)]
    segs += [(to_m((c + d + 1) / 2, a), to_m((c + d + 1) / 2, b + 1)) for a, b, c, d in rects(v.T, MINLEN, MAXTHICK)]
    return segs, dark, red


GEO_SOURCE = ("Google Maps place \"Arts College\" + the entrance porch and roof grid in Esri World Imagery; drawing north "
              "arrow agrees (124°); walls from the posted evacuation plan (photo, straightened on the same corners); "
              "about ±5 m and ±2°, not surveyed")
# Doorways the trace closed (a door drawn with a swing that left a line across): (x, y, half-size) in plan metres
OPENINGS = [
    (52.0, 69.6, 0.5), (59.4, 69.6, 0.5), (64.2, 69.6, 0.5),   # stair hall: three doors from the north hall (door swings on the drawing)
    (51.6, 61.6, 0.6),                                         # stair hall -> west corridor (the evacuation route leaves this way)
    (53.5, 78.9, 0.9),                                         # north hall -> small lobby: the double door its evacuation arrow points through
    (20.5, 15.6, 0.55), (18.15, 15.6, 0.6),                    # library block -> west corridor: the passage its evacuation arrow takes
    # ESTIMATED (as in the earlier map): from the north hall's right-hand door down the strip beside the stairs to the lift lobby
    (64.2, 68.8, 0.55), (64.2, 67.9, 0.55), (64.2, 67.0, 0.55), (64.2, 66.1, 0.55), (64.2, 65.4, 0.55),
]
# Places moved to match this drawing: name -> (x, y) in plan metres
PLACE_FIX = {
    "Interior Design College (north)": (27.9, 55.7),   # was inside the closed island in the middle of the hall
    "Entrance Hall": (59.3, 10.0),                    # was inside the island box in the middle of the porch hall
    "Fine Arts College": (72.65, 31.5),               # was inside the island in the middle of its hall
    "Graphic Design College": (72.65, 63.55),         # was inside the island in the middle of its hall
    "Faculty Offices": (13.4, 70.4),                  # the corridor round the offices (the middle room is closed on the drawing)
    "Lecture Theatre": (21.8, 40.6),                  # the corridor at its doors (the seating and side rooms are closed off by the trace)
    "Lift": (62.4, 64.6),                             # the lobby in front of the lift (was inside the shaft)
    "Library": (11.5, 18.0),                          # the open middle of the library (was between reading tables)
}


def carve(segs):
    out = []
    for a, b in segs:
        horiz = abs(a[1] - b[1]) < abs(a[0] - b[0])
        pieces = [(a, b)]
        for cx, cy, h in OPENINGS:
            nxt = []
            for p, q in pieces:
                if horiz and abs(p[1] - cy) < h:
                    lo, hi = sorted((p[0], q[0]))
                    if lo < cx + h and hi > cx - h:
                        if lo < cx - h: nxt.append(((lo, p[1]), (cx - h, p[1])))
                        if hi > cx + h: nxt.append(((cx + h, p[1]), (hi, p[1])))
                        continue
                if not horiz and abs(p[0] - cx) < h:
                    lo, hi = sorted((p[1], q[1]))
                    if lo < cy + h and hi > cy - h:
                        if lo < cy - h: nxt.append(((p[0], lo), (p[0], cy - h)))
                        if hi > cy + h: nxt.append(((p[0], cy + h), (p[0], hi)))
                        continue
                nxt.append((p, q))
            pieces = nxt
        out += pieces
    return out


def join(segs, gap=0.25, off=0.25):
    """Join the 3 m pieces back into whole walls (the Mapper takes lone 1.2-3.6 m lines for door frames across
    openings and ignores them). Pieces join end to end when they line up within `off` and meet within `gap`; the joined
    wall runs from the first piece's start to the last one's end, so it follows a slight drift across the photo."""
    out = []
    for horiz in (True, False):
        items = []
        for a, b in segs:
            h = abs(a[1] - b[1]) < abs(a[0] - b[0])
            if h != horiz: continue
            (s0, c0), (s1, c1) = ((a[0], a[1]), (b[0], b[1])) if horiz else ((a[1], a[0]), (b[1], b[0]))
            if s1 < s0: s0, s1, c0, c1 = s1, s0, c1, c0
            items.append([s0, c0, s1, c1])
        items.sort(key=lambda t: (round(t[1] / off), t[0]))
        used = [False] * len(items)
        by_start = sorted(range(len(items)), key=lambda i: items[i][0])
        for i in by_start:
            if used[i]: continue
            used[i] = True; s0, c0, s1, c1 = items[i]
            grown = True
            while grown:
                grown = False
                for j in by_start:
                    if used[j]: continue
                    t = items[j]
                    if t[0] > s1 + gap: break
                    if t[0] >= s1 - gap and abs(t[1] - c1) <= off:
                        used[j] = True; s1, c1 = max(s1, t[2]), t[3]; grown = True
            out.append(((s0, c0), (s1, c1)) if horiz else ((c0, s0), (c1, s1)))
    return out


def dxf(segs):
    out = ["0", "SECTION", "2", "HEADER", "9", "$INSUNITS", "70", "6", "0", "ENDSEC", "0", "SECTION", "2", "ENTITIES"]
    for (xa, ya), (xb, yb) in segs:
        if math.hypot(xb - xa, yb - ya) < 0.15: continue
        out += ["0", "LINE", "8", "A-WALL", "10", str(xa), "20", str(ya), "30", "0", "11", str(xb), "21", str(yb), "31", "0"]
    out += ["0", "ENDSEC", "0", "EOF"]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    img = straighten()
    Image.fromarray(img.clip(0, 255).astype(np.uint8)).save(HERE / ".pictures" / "evac_straight.png")
    segs, dark, red = wall_segments(img)
    Image.fromarray((np.stack([dark, red, np.zeros_like(dark)], 2) * 255).astype(np.uint8)).save(HERE / ".pictures" / "evac_masks.png")
    json.dump(segs, open(HERE / ".pictures" / "evac_segs.json", "w"))
    segs = carve(join(segs))
    # Outer walls on the four main sides from the map traced before (some are thin lines on this photo)
    segs += [tuple(map(tuple, w)) for w in json.loads((HERE / "outline_from_layout.json").read_text())["walls"]]
    (HERE / "fine_arts_ground.dxf").write_text(dxf(segs))
    # Places and the world position: kept from before (same metres), with the changes listed in PLACE_FIX
    cfg = json.loads((HERE / "floors.json").read_text(encoding="utf-8"))
    F = cfg["floors"][0]; F["dxf"] = "fine_arts_ground.dxf"
    for p in F["points"]:
        if p[0] in PLACE_FIX: p[3], p[4] = PLACE_FIX[p[0]]
    F["geo"]["source"] = GEO_SOURCE
    (HERE / "floors.json").write_text(json.dumps(cfg, ensure_ascii=False, indent=1), encoding="utf-8")
    print("straightened", img.shape, "wall segments", len(segs), "-> fine_arts_ground.dxf, floors.json")
