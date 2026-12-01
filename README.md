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

The templates create one closed path per separate exterior piece. They merge overlapping outlines and omit enclosed holes and islands. Each cut path has a 0.1 mm solid magenta stroke by default. If your cutter requires a spot color, open its palette and set `CUT_SPOT_NAME` to the exact swatch name in the template you use. Inspect the result against the printed artwork before production.

Remove an existing cut before rerunning at another margin; overlapping cuts stop the script. The original [Vector](Sticker%20Cut%20Contour%20-%20Vector.js) and [Raster](Sticker%20Cut%20Contour%20-%20Raster.js) scripts remain editable 2 mm defaults. You can change `OFFSET_MM` in any script for another margin, including `0` for the silhouette edge.

For the other sticker and cup workflows in this folder, see [Sticker and Cup Macros - Quick Start](Sticker%20and%20Cup%20Macros%20-%20Quick%20Start.md).
