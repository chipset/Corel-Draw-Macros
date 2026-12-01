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

For the name batch and contour presets, place a plain vector background directly
behind the text on the same layer. The trim targets the first object behind
the text whose bounds overlap the contour. The presets and jig or patch edits
use one named Undo step.

Read the preflight findings before engraving. Open paths can be intentional.
The duplicate check covers matching full segments, including reversed segments.
Partial overlaps and paths split into different segments require visual review.
