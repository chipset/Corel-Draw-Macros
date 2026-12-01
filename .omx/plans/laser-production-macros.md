# CorelDRAW Laser Production Macros Implementation Plan

**Goal** Deliver the six agreed CorelDRAW workflows as one loadable Mac Scripts module.

**Architecture** Eight standalone JavaScript entries in Laser Production Macros. Run validation with the Corel host object and report through native alerts. Use the tested contour-and-trim script for the three presets and preserve the existing script. Use named anchors or editable configuration when the Mac scripting host has no dependable input UI.

- [ ] Verify preflight detects open paths, straight duplicate segments, bitmaps and physical dimensions. Export the selected artwork as SVG while keeping source text editable.
- [ ] Verify batch name fitting, trim behavior and one independent CDR per input while preserving the master and reporting partial success.
- [ ] Verify jig placement from the JIG FRAME template rectangle. Fit a selection proportionally and preserve spacing.
- [ ] Verify patch cut line creates one closed contour in the cut layer, with the artwork preserved.
- [ ] Verify 1, 2 and 3 pt presets match requested offsets and preserve the trim, editable text and Undo behavior.
- [ ] Run Node fixture tests, inspect the delivery module, and smoke-test standalone entry behavior in native CorelDRAW using scratch artwork.
