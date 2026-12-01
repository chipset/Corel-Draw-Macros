# Sticker and cup macros implementation plan

Deliver five standalone JavaScript entries in one CorelDRAW Mac Scripts module.
Reuse the local host API patterns that passed in CorelDRAW 2021. Keep stock and
device settings at the top of each applicable macro.

- Verify sheet layout keeps cut-to-print registration, stock margins, spacing,
  requested quantity and sheet-count math.
- Verify sticker setup creates a closed cut outline, handles eligible vector
  bleed and reports edges that still need manual work.
- Verify cup templates reproduce measured dimensions, keepouts, seams and
  centerlines in a separate guide drawing.
- Verify proof output uses the actual selected artwork and dimensions without
  changing the working drawing.
- Verify UV PNG output keeps alpha, selected artwork and requested scale, and
  exposes a separate coverage preview when enabled.
- Run fixture tests and native checks on disposable drawings, inspect exported
  files, and load the module when the application is available.
