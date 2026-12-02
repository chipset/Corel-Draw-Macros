# Sticker and Cup Macros

In CorelDRAW for Mac, open **File → Scripts → Scripts**, click **Load**, and
select the `~/Documents/Corel/Macros` folder. Expand **Macros** under
**JavaScript**, select a script, and click **Run**. The editable settings are
near the top of each `.js` file.

## Stickers and patches

### Make an outside cut from artwork

- **Sticker Cut Contour - Vector** works on one or more selected vector objects,
  including groups and editable text. Select the artwork with the Pick tool.
- **Sticker Cut Contour - Raster** works on one selected imported bitmap. It
  traces a copy with PowerTRACE. Use a transparent image or artwork with a
  solid, contrasting background. A textured background becomes part of the
  trace. Set `TRACE_REMOVE_BACKGROUND = false` to keep an intentional background.

The original scripts use a **2 mm outside margin**. Ready-to-run **1, 2, and
3 mm** versions of each are listed in [README.md](README.md). Edit `OFFSET_MM`
at the top of a script and save it to use another width. Enter `0` to cut at the silhouette.
Each run uses one width. Overlapping outlines merge, separated pieces receive
their own paths, and enclosed holes and islands are dropped. The macro selects
the finished closed curves on **Sticker Kiss Cut**. To change an existing cut's
width, remove that cut before rerunning.

The paths use a 0.1 mm solid stroke. Open the Roland palette in CorelDRAW
first. When its colors are available to scripts, the macro assigns the
`PerfCutContour` spot swatch for perforated cutting. In CorelDRAW 2021 for
Mac, the macro instead creates and selects magenta cut paths and alerts you
to apply `PerfCutContour` to their outlines manually before output. Set
`CUT_SPOT_NAME` to `CutContour` for a regular contour cut. Review the
selected cut paths against the printed artwork before sending the job.

### Separate artwork from a white bitmap

**Trim White and Separate Raster** works on one selected imported bitmap with
a plain white or transparent background. It uses PowerTRACE only to find each
disconnected outer silhouette, then clips a copy of the original bitmap into
each silhouette. The results are separate, movable PowerClip objects on
`Separated Raster Objects` with transparent surroundings; the original image
is hidden, not deleted. Edit `MIN_OBJECT_MM` near the top to ignore tiny specks.
Touching artwork stays together, and textured or uneven white backgrounds can
produce extra islands or rough edges. Inspect the result before production.

### Bleed, layout, and proofs

1. **Sticker Bleed and Cut Setup** — With the Pick tool, select one closed
   vector boundary at the finished size. An opaque, solid vector fill gets
   1.5 mm of matching bleed by default. The script flags intersecting bitmaps
   and unsupported fills for manual review. The finished path goes on
   `Sticker Kiss Cut`. Set `THROUGH_OFFSET_MM` to a positive value to add
   a separate outside through-cut. To use exact RIP spot colors, open the
   correct palette and enter the required names in `KISS_SPOT_NAME` and
   `THROUGH_SPOT_NAME`. The default RGB colors identify the cuts visually.
2. **Sheet Layout and Yield** — Select all top-level parts of **one** finished
   piece, including the cut paths and bleed you want to repeat. Choose
   `PRESET` and set `QUANTITY`. Presets include 18 × 24 in patch stock,
   Letter, and A4. Edge margins and spacing are independent. The script
   appends a stock-sized layout page, keeps the print and cut layers aligned,
   and reports pieces per sheet and sheets required. Set
   `CREATE_ALL_SHEETS = true` to lay out the entire quantity. The layout
   uses the selection's existing orientation.
3. **Customer Proof Export** — Save the CDR, then select the print artwork and
   the finished outline on `Sticker Kiss Cut`. The default sticker mode
   writes a PDF beside the CDR that displays the finished size and trim edge.
   Select through-cut and bleed artwork only if you want it visible on the proof.
4. **Sticker Sheet Preflight** — Run on the active page without selecting
   anything. It reports missing, open, duplicate, overlapping, or non-spot
   cut paths and checks artwork-to-cut clearance. Put bleed geometry on a
   visible `Sticker Bleed` layer to include the optional bleed-extent check.
   Clearance, overlap, and bleed findings use bounding boxes; inspect actual
   contours before production. The preflight does not change the drawing.

## Cups and UV prints

1. **Cup Wrap Template Builder** — Edit `CUP_PRESETS`, then choose the preset
   with `CUP_PRESET`. Use your measured circumference for a straight cup,
   or both diameters for a tapered cup. Enter wrap height, total seam keepout,
   and top and bottom clearances in millimeters. The script opens a new drawing
   with front and back centerlines, nonprinting guides, and a `JIG FRAME`
   compatible with **Place Artwork in a Jig**. The included presets are
   examples. Tapered templates use the wider circumference as a flat reference.
   Apply taper correction in the production software.
2. **Customer Proof Export** — Set `MODE = "cup"` and select two top-level
   objects or groups laid out left to right for front and back. The PDF shows
   both flat views at a common scale with their dimensions.
3. **UV Print Artwork Prep** — Save the CDR and select only the print artwork.
   The macro exports a transparent PNG beside the CDR and checks for
   likely backgrounds and readable low-resolution bitmaps. The default is
   300 DPI at the selection's size. Set `TARGET_WIDTH_MM` or
   `TARGET_HEIGHT_MM` for a different scale. Set `WHITE_INK_PREVIEW = true`
   for a separate aligned coverage image of eligible solid artwork. Set the
   production ink layers in your printer software.
4. **E1 Print Packet** — Save the CDR and select top-level artwork. The script
   exports an aligned transparent PNG and a placement PDF with artwork size and
   position in millimeters beside the CDR. Set `WHITE_PREVIEW` or
   `GLOSS_PREVIEW` to `true` for optional silhouette previews of plain solid
   vectors and text. These are visual references, not production ink masks.
   Set bed, material, white ink, and gloss in the eufyMake editor.

## Roland BN-20A and Graphtec CE8000

Run **BN-20A and CE8000 Sheet Fit** with the print artwork, bleed, and cut paths
for one complete panel selected. The macro appends a page, centers those items
at their original size, keeps the layers aligned, and displays the reserved
border as a locked, nonprinting rectangle. Set `CHECK_ONLY = true` to check fit
without appending a page.

1. Load the media on the BN-20A and use **Get Media Width** in VersaWorks Media
   Settings. Set `VERSAWORKS_WIDTH_MM` to the reported printable width. Roland
   specifies 480 mm as the maximum, and pinch roller positions determine the
   available width. Set `CE8000_WORKING_WIDTH_MM` to a smaller value when the
   cutter setup limits the panel. The physical media must also fit the cutter.
   [Roland print area](https://downloadcenter.rolanddg.com/contents/manuals/BN-20A_USE-H_EN/nbq1625633491908.html) · [VersaWorks media settings](https://downloadcenter.rolanddg.com/contents/manuals/VW6_English_R14/jnx1590393018426.html)
2. The starter panel is **18 × 24 in** (457.2 × 609.6 mm) with **45 mm** reserved
   on the left, right, and top and **65 mm** on the bottom. This leaves
   **367.2 × 499.6 mm** for artwork and bleed. These are editable layout
   allowances. Set `PANEL_LENGTH_MM` and `RESERVE_MM` for the panel, feed
   direction, roller positions, and registration style you use.
3. Import the artwork and cut paths together at actual size into **Graphtec
   Studio 2**. Set its page dimensions to match. In **Panels → Registration
   Marks**, select the appropriate **4-point Type 1 or Type 2** style. Use
   **Relative to Page** to set positions and check that the marks sit in the
   reserved area inside the outer rollers, with clear space around them.
   The CorelDRAW guide is for positioning. Graphtec Studio generates and saves
   the production marks with the cutting job.
   [Graphtec Studio 2 manual, §5.1](https://www.graphtecamerica.com/s/GS2_Manual_ENG-r89h.pdf)
4. Use the print output from that marked job on the Roland at **100% scale**.
   Keep the orientation and mark-to-art spacing. Cut using the matching
   Graphtec job. Keep cut paths out of the print and artwork out of the mark
   scan zones. Use black marks on a light background, with single lines
   **0.3–1.0 mm** thick and mark lengths **5–20 mm** per the cutter manual.
   [CE8000 manual, §5.1](https://www.graphtecamerica.com/s/CE8000-UsersManual.pdf)

For long runs, Graphtec recommends segmented marks for jobs over 40 in.
[Graphtec Print and Cut guidance](https://graphtecamerica.com/print-and-cut-issues/)
