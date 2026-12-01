# Ender 3 + Orca Slicer: fix weak layer lines

**Problem:** layers barely stick and parts snap along the layer lines.
**Main cause:** the part-cooling fan is chilling each layer before the next one can fuse to it. The print speed is also faster than a stock Ender 3 hotend can melt, so the plastic comes out too cool.

## Option A: import the presets (2 minutes)
1. In Orca: **File → Import → Import Configs…** and pick the three `.json` files (or the `.zip`).
2. Top-left, select your Ender 3 printer as usual.
3. Filament: choose **Ender3 PLA - Strong Layers** (or the PETG one).
4. Process: choose **Ender3 0.20mm - Strong**.
5. Slice and print the test below.

If the import complains, use Option B. It's the same values typed in by hand.

## Option B: change it by hand in your current profiles

### Filament → Cooling (the main fix)
| Setting | PLA | PETG |
|---|---|---|
| No cooling for the first | 2 layers | 3 layers |
| Full fan speed at layer | 4 | 5 |
| Fan speed min | **40%** | **20%** |
| Fan speed max | **70%** | **40%** |
| Layer time (fan threshold) | 30 s | 20 s |
| Slow printing down for better layer cooling | 6 s | 8 s |
| Overhang / bridge fan | 100% | 70% |
| Keep fan always on / reduce fan stop-start | On | On |

### Filament → Filament
| Setting | PLA | PETG |
|---|---|---|
| Nozzle temp (all layers) | **215 °C** | **240 °C** |
| Bed temp | 60 °C (65 first layer) | 75 °C (80 first layer) |
| Flow ratio | 1.00 | 0.97 |
| Max volumetric speed | **10 mm³/s** | **8 mm³/s** |

The max volumetric speed cap matters. It makes Orca slow down automatically so the stock hotend can fully melt the plastic.

### Process (strength)
| Setting | Value |
|---|---|
| Wall loops | **4** |
| Top / bottom shell layers | 5 / 4 |
| Sparse infill | 30%, gyroid |
| Outer wall / inner wall speed | 40 / 60 mm/s |
| Sparse infill speed | 70 mm/s |
| First layer speed | 25 mm/s |
| Accelerations | outer wall 500, others 1000 mm/s² |

## Check after the change
- **Test:** print a 20 × 20 mm cube or a small bar standing upright, then try to snap it by hand. It should bend or fight back, not split cleanly along a layer.
- **Still weak?** Raise the nozzle temp by 5 °C (220 °C PLA, 245 °C PETG) and lower fan max by 10%.
- **Wet filament** also causes brittle, weak layers. Signs: popping or crackling at the nozzle, steam, a rough surface, or PLA that snaps straight off the spool. Dry it (PLA 50 °C, PETG 65 °C, 4–6 hours) or try a fresh roll.
- **Thermistor check:** if 215 °C still looks like a cold print (dull, rough, gaps between lines), the hotend may read hot. Run Orca's **Calibration → Temperature tower** to find the best temperature for your printer.
- Once layers are strong, run **Calibration → Flow rate** once to tune the flow ratio exactly.
