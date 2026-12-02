# Laser Production Macros for CorelDRAW 2021 on Mac

Open **File → Scripts → Scripts** in CorelDRAW, click **Load**, and choose the
`~/Documents/Corel/Macros` folder. Expand **Macros** under
**JavaScript**, select an entry, and click **Run**. Use the Pick tool to
make your artwork selection before running a macro.

| Script | What to select and what you get |
| --- | --- |
| **Export Selection for LightBurn** | Select the production artwork in a saved CDR. The macro checks it, writes a uniquely named SVG beside the CDR, and reports the path and any findings. The exported text is outlined and the source text stays editable. |
| **Check Artwork Before Engraving** | Select the artwork to check. The report shows its size in millimeters and flags open paths, exact coincident straight or Bézier segments, and bitmaps. Set `EXPECTED_WIDTH_MM`, `EXPECTED_HEIGHT_MM` and `TOLERANCE_MM` near the top of this script or the exporter to compare against a target size. |
| **Make a Batch of Names** | Edit `NAMES` near the top of the script, for example `var NAMES = ["Ada", "Morgan"];`. Save the template CDR and select its artistic-text placeholder. The macro fits and centers each name and writes separate CDRs beside the template with the name and a unique run suffix. Set `CONTOUR_POINTS` to change the default 2 pt gap. A compatible existing live contour supplies its own size. |
| **Place Artwork in a Jig** | Put one unrotated rectangle on a layer named `JIG FRAME`. Size and position the rectangle for the usable engraving area and save it in your template. Select the artwork only. The macro scales and centers it as a unit, preserving proportions and spacing. |
| **Make a Patch Cut Line** | Select one plain, closed boundary around the patch. The macro adds an unfilled red path 2 mm outside it, on the `Patch Cut Lines` layer. Edit `OFFSET_MM`, `STROKE_MM`, `STROKE_RGB`, or `CUT_LAYER` in the script for a different setup. Select the cut path and artwork together when exporting both to LightBurn. |
| **Contour and Trim – 1, 2, or 3 pt** | Select one editable text object without effects and run the entry for the desired gap. The macro trims behind the text and keeps the text editable. |
| **Fill Jig Slots** | Put one unrotated rectangle per position on a `JIG SLOTS` layer. Select the artwork to repeat, not the slot frames. The macro fits copies with the editable `INSET_MM` clearance on a new `JIG SLOT ARTWORK` layer and reports numbered slot centers. |
| **Map Laser Layers** | Put top-level plain vector objects on layers named `Engrave`, `Score`, or `Cut`, then select them. The macro makes selected copies on `LightBurn 00 Engrave`, `LightBurn 01 Score`, and `LightBurn 02 Cut` with LightBurn's exact black, blue, and red RGB values. Export only the selected copies and check machine settings in LightBurn. It deliberately rejects bitmaps, gradients, and live effects. |
| **Make a Variable Job Batch** | Save a CDR template, select one artistic-text placeholder, and edit `ROWS` plus `TEXT_TEMPLATE` in the script. Each `{name}`, `{date}`, `{number}` record fills that one placeholder in a separate CDR copy beside the master. For optional logos, put variants on layers named `LOGO <key>` and set `logo: "key"` in a row. Set `OUTPUT_FORMAT` to `svg` for a full-page LightBurn file or `png` for a transparent full-page UV image; `cdr` saves copies only. Exports use the active template page and its visible, printable layers. The master stays unchanged. |

For the name batch and contour presets, place a plain vector background directly
behind the text on the same layer. The trim targets the first object behind
the text whose bounds overlap the contour. The presets and jig or patch edits
use one named Undo step.

Read the preflight findings before engraving. Open paths can be intentional.
The duplicate check covers matching full segments, including reversed segments.
Partial overlaps and paths split into different segments require visual review.

LightBurn uses imported colors to assign layers, but laser power, speed, and
material settings still need review in LightBurn. Its [color palette reference](https://docs.lightburnsoftware.com/latest/Reference/UI/ColorPalette/)
lists layer 00 as black, 01 as blue, and 02 as red.

For round blanks, front/back flip checks, and numbered coin trays, see the
[coin engraving macros](coins/README.md) in the `coins` subfolder.
