# Instagram Reels: format and safe zones

Read this before laying out any vertical video for Instagram (Reels, Stories, TikTok, Shorts are close enough).
Lesson from the maqta.ae reel (Dec 2026): three stat cards ("0 درهم / 0 سيارة / 0 دقيقة") ran almost edge to edge
and low in the frame. On the phone they ran under the like/comment/share rail, crowded the caption and username,
and covered the scene. They were about 40% too big. See `reels-safe-zone-before-after.png`.

## Export
- **1080 × 1920, 9:16**, H.264, 30 fps (or 25/60 if the whole project is), AAC 48 kHz, ~10–15 Mbps. Never letterbox.
- Every frame is fully designed edge to edge (background fills everything), but **all text and cards live in the safe area**.
- Cover frame: pick a frame whose title is inside y 285–1250, because the profile grid shows a **3:4 crop
  (y 240–1680)** and the feed can show a **4:5 crop (y 285–1635)**.
- Tall phones (19.5:9) can crop a little off the left and right edges, which is one more reason for side margins.

## Where Instagram's UI sits (1080 × 1920 px)
| Zone | Covers | Rule |
|---|---|---|
| Top 0–250 | "Reels" title, back arrow, camera / + | No text. Background only. |
| Bottom 1340–1920 | Username, follow, caption, audio, "Insights/Boost" bar | No text, no cards. Below 1500 is pure background. |
| Right rail x 930–1080, y 960–1920 | Like, comment, share, save, more, audio disc | Nothing important. |
| Left 0–70 | Edge crop on tall phones | Margin. |

**Safe area for text and cards: x 70–910, y 250–1340.** Best area (also survives the grid and feed crops):
**x 70–910, y 285–1250.** Note the safe area is off-centre: its centre is **x ≈ 490**, not 540, because the
rail is on the right. Centre text blocks on x 490 when they are wide; short titles can stay on 540.

## Sizing on-screen graphics
- A row of stat cards: **total ≤ 780 px wide, ≤ 260 px tall**, gap ~24 px, 2–3 cards max. Place it in the
  upper-middle (y ~600–950), not near the bottom.
- Overlays together cover **≤ 20% of the frame** and never the subject of the shot (car, person, product).
- The big number ≈ 45% of card height; label text ≥ 40 px (Arabic ≥ 44 px), so it reads on a phone.
- Headline titles: 70–110 px, one or two lines, inside the safe area. Burned-in subtitles sit at y ~1150–1300,
  max 2 lines, max ~840 px wide.
- Arabic + RTL: right-align inside the safe area (right edge x 910, never past it, since the rail is on that side).

## Check before rendering the full video
```bash
S=~/.claude/skills/video-director/scripts/reels_safe_zone.py   # or .claude/skills/... in this repo
python3 $S frame.png -o frame_zones.png        # overlay the UI zones on a rendered still and look at it
python3 $S --boxes '[["stat cards",100,700,780,240],["title",90,320,800,180]]'   # exits 1 if anything is wrong
python3 $S --template -o guide.png             # blank guide to design on
```
Look at the overlaid still of every key beat (hook, each stat, end card). On a real phone, if possible, before posting.
