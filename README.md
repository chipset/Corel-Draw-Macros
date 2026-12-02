# Sticker cut contour templates

These CorelDRAW for Mac scripts create a closed cut path outside selected artwork. The number in each filename is the **outside margin from the artwork edge**, not the cut line's stroke width or the finished sticker size.

| Template | Select | Outside margin |
| --- | --- | --- |
| [Vector - 1 mm](Sticker%20Cut%20Contour%20-%20Vector%20-%201%20mm.js) | One or more vector objects, groups, or editable text | 1 mm |
| [Vector - 2 mm](Sticker%20Cut%20Contour%20-%20Vector%20-%202%20mm.js) | One or more vector objects, groups, or editable text | 2 mm |
| [Vector - 3 mm](Sticker%20Cut%20Contour%20-%20Vector%20-%203%20mm.js) | One or more vector objects, groups, or editable text | 3 mm |
| [Raster - 1 mm](Sticker%20Cut%20Contour%20-%20Raster%20-%201%20mm.js) | Exactly one imported bitmap | 1 mm |
| [Raster - 2 mm](Sticker%20Cut%20Contour%20-%20Raster%20-%202%20mm.js) | Exactly one imported bitmap | 2 mm |
| [Raster - 3 mm](Sticker%20Cut%20Contour%20-%20Raster%20-%203%20mm.js) | Exactly one imported bitmap | 3 mm |

## Run a template

1. In CorelDRAW, open **File → Scripts → Scripts**, click **Load**, and select this folder.
2. With the Pick tool, select the artwork described in the table.
3. Run the template for the desired margin. It creates and selects cut paths on the **Sticker Kiss Cut** layer.

Raster templates trace a copy of the bitmap with PowerTRACE. Transparent images or images with a solid, contrasting background work best; a textured background can become part of the trace. Set `TRACE_REMOVE_BACKGROUND = false` at the top of a raster script if its background belongs in the sticker shape.

The templates create one closed path per separate exterior piece. They merge overlapping outlines and omit enclosed holes and islands. Each cut path has a 0.1 mm solid stroke. Open the Roland palette in CorelDRAW before running a template. Where CorelDRAW exposes its palette colors to scripts, the macro assigns the `PerfCutContour` spot swatch automatically. CorelDRAW 2021 for Mac does not expose those colors: the macro creates and selects magenta cut paths and alerts you to apply `PerfCutContour` to their outlines manually before output. To use a regular contour cut instead, set `CUT_SPOT_NAME` to `CutContour`. Inspect the result against the printed artwork before production.

Remove an existing cut before rerunning at another margin; overlapping cuts stop the script. The original [Vector](Sticker%20Cut%20Contour%20-%20Vector.js) and [Raster](Sticker%20Cut%20Contour%20-%20Raster.js) scripts remain editable 2 mm defaults. You can change `OFFSET_MM` in any script for another margin, including `0` for the silhouette edge.

For the other sticker and cup workflows in this folder, see [Sticker and Cup Macros - Quick Start](Sticker%20and%20Cup%20Macros%20-%20Quick%20Start.md).
Run [Sticker Sheet Preflight](Sticker%20Sheet%20Preflight.js) on the active page before production to check cut paths and approximate clearance without editing the drawing.
For an imported bitmap with multiple separate objects on white, run [Trim White and Separate Raster](Trim%20White%20and%20Separate%20Raster.js) to make independent, movable cutouts.
