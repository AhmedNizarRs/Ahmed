#!/usr/bin/env python3
"""Instagram Reels safe-zone checker.

Draws where Instagram's own UI covers a 9:16 Reel, so a frame can be checked
before rendering the whole video.

  # guide over a rendered frame (any 9:16 size; it is scaled to 1080x1920)
  python3 reels_safe_zone.py frame.png -o frame_zones.png

  # blank guide (use as a design underlay)
  python3 reels_safe_zone.py --template -o reels_guide.png

  # check text/card boxes (x,y,w,h in 1080x1920 px); exits 1 on a problem
  python3 reels_safe_zone.py --boxes '[["stat cards",60,1100,960,300]]'

Numbers: see ../references/instagram-reels.md.
"""
import argparse, json, sys
from PIL import Image, ImageDraw, ImageFont

W, H = 1080, 1920
# Areas Instagram's UI covers (x0, y0, x1, y1).
UI = {
    "top bar (Reels title, back, camera)": (0, 0, W, 250),
    "caption, username, audio, buttons": (0, 1340, W, H),
    "action rail (like, comment, share, save, more)": (930, 960, W, H),
}
SAFE = (70, 250, 910, 1340)        # text and cards must sit fully inside this
BEST = (70, 285, 910, 1250)        # also survives the 4:5 feed crop and 3:4 grid crop
MAX_CARD_H = 260                   # one row of stat cards, total height
MAX_ROW_W = 780                    # one row of cards, total width


def font(size):
    for p in ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",):
        try:
            return ImageFont.truetype(p, size)
        except OSError:
            pass
    return ImageFont.load_default()


def draw_guide(base):
    img = base.convert("RGBA").resize((W, H))
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(ov)
    for name, box in UI.items():
        d.rectangle(box, fill=(255, 40, 40, 90))
    d.rectangle(SAFE, outline=(60, 220, 120, 255), width=6)
    d.rectangle(BEST, outline=(255, 210, 0, 255), width=3)
    # 4:5 feed crop and 3:4 profile-grid crop
    d.rectangle((0, 285, W - 1, 1635), outline=(80, 160, 255, 255), width=2)
    d.rectangle((0, 240, W - 1, 1680), outline=(170, 120, 255, 255), width=2)
    f = font(28)
    d.text((20, 200), "TOP UI", font=f, fill="white")
    d.text((20, 1350), "CAPTION / USERNAME / AUDIO", font=f, fill="white")
    d.text((938, 970), "RAIL", font=f, fill="white")
    d.text((80, 260), "SAFE: text + cards", font=f, fill=(60, 220, 120, 255))
    d.text((80, 1210), "BEST (survives 4:5 / 3:4 crops)", font=f, fill=(255, 210, 0, 255))
    return Image.alpha_composite(img, ov).convert("RGB")


def check(boxes):
    bad = 0
    for name, x, y, w, h in boxes:
        x1, y1 = x + w, y + h
        msgs = []
        if x < SAFE[0] or y < SAFE[1] or x1 > SAFE[2] or y1 > SAFE[3]:
            msgs.append(f"leaves the safe area {SAFE}")
        for uname, (a, b, c, e) in UI.items():
            if x < c and x1 > a and y < e and y1 > b:
                msgs.append(f"under the {uname}")
        if h > MAX_CARD_H and "card" in name.lower():
            msgs.append(f"{h}px tall; cards max {MAX_CARD_H}px")
        if w > MAX_ROW_W and "card" in name.lower():
            msgs.append(f"{w}px wide; a card row max {MAX_ROW_W}px")
        if not (BEST[1] <= y and y1 <= BEST[3]):
            msgs.append("cut off in the 4:5 feed / 3:4 grid preview (warning)")
        status = "OK " if not msgs else "FIX"
        print(f"[{status}] {name}: " + ("; ".join(msgs) or "inside the safe area"))
        bad += any("warning" not in m for m in msgs)
    return bad


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("image", nargs="?")
    ap.add_argument("-o", "--out")
    ap.add_argument("--template", action="store_true")
    ap.add_argument("--boxes", help='JSON list of [name, x, y, w, h]')
    a = ap.parse_args()
    if a.boxes:
        sys.exit(1 if check(json.loads(a.boxes)) else 0)
    base = Image.new("RGB", (W, H), (40, 44, 52)) if a.template else Image.open(a.image)
    out = a.out or ("reels_guide.png" if a.template else a.image.rsplit(".", 1)[0] + "_zones.png")
    draw_guide(base).save(out)
    print(out)
