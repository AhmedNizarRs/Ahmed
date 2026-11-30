# University of Sharjah, College of Fine Arts and Design: Ground Floor (internal test)

**Internal testing only.** The University of Sharjah is not a DALIL client or pilot.

**Source (30 Nov 2026):** the founder's photo of the building's posted evacuation plan ("CFAD - Evacuation Plan",
Existing Building Ground Floor 8,500 sqm). It replaces the walls traced earlier from a ground-floor layout picture
(`make_dxf.py`, kept for the record; its picture is not stored). The photo is not stored in the repository: put it at
`.pictures/evac.jpg` to rebuild (needs Pillow, numpy, scipy).

```
python data/test-uos-fine-arts/make_dxf_evac.py   # from dalil-nav/ -> fine_arts_ground.dxf + floors.json
node data/test-uos-fine-arts/build-maps.cjs       # runs the Mapper headless -> dalil-map_*.json, project, tag CSV, preview
```

## How the photo became the map
- **Straightened:** the photo was taken at an angle (the building is 1550 px wide at the top, 1403 px at the bottom).
  Its four outer corners are matched to the same corners of the earlier map (0 / 108.85 m across, 8.78 / 80.46 m up),
  so the new walls land in the same metres and on the same spot on Earth. Checked by eye: the earlier walls lie on the
  photo's lines across the whole building.
- **Walls:** pixels darker than the paper around them (the photo has glare and shading), not red (the evacuation
  arrows and frames are not walls), traced as straight runs of 0.9 m or more, up to 0.8 m thick, in 3 m pieces (long
  walls drift a few pixels across the photo) and joined back into whole walls.
- **Outer walls on the four main sides** come from the earlier map (`outline_from_layout.json`): the south-east room's
  outer walls are thin lines on this photo that the trace cannot see, and the outside leaked in.
- **Places and position:** the 28 places and the world position are the earlier ones. The build moves them with the
  drawing when the Mapper shifts it to 0,0 (`build-maps.cjs`).

## What is certain
- All 28 places can be reached from the Main Entrance, on foot and step-free (the earlier map had no step-free route to
  the Multipurpose Hall, the Lift and the Wood Workshop).
- Routes checked by eye on the photo: they follow corridors and doors, go round the porch hall's centre island, and
  stay inside the building.

## What is estimated or changed (check on site)
- **Places moved** to where you can arrive (`PLACE_FIX`): Entrance Hall, Fine Arts College, Graphic Design College and
  Interior Design College (north) were inside the closed islands in the middle of their halls; Faculty Offices was in
  the office block's closed middle room (now the corridor round the offices); Lecture Theatre is the corridor at its
  doors (the seating and side rooms are closed off by the trace); Lift is the lobby in front of the lift (was inside
  the shaft); Library is its open middle (was between reading tables).
- **Doorways opened** (`OPENINGS`) where the trace closed a door the drawing shows: the stair hall's three doors from
  the north hall and its door to the west corridor; the north hall's double door to the small lobby; the library's
  passage to the west corridor (both where their evacuation arrows go).
- **Estimated:** the way to the lift lobby, from the north hall's right-hand door down the strip beside the stairs (as in
  the earlier map; the drawing is unclear there).
- Door widths are traced from a photo: a step-free route here means the trace leaves 0.8 m or more, not that the door
  is accessible. Check on site.
- Arabic names are drafts and need a native-speaker check. Only the ground floor; lifts and stairs have no floor links yet.
- Evacuation routes on the plan are **not** used for navigation (DALIL does not do emergency routing).
