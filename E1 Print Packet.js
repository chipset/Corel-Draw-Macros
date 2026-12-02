/* CorelDRAW 2021 for Mac. Select top-level artwork in a saved CDR.
 * Exports transparent print art and a dimensioned placement reference.
 * Coverage previews show the silhouette of all selected solid vectors;
 * configure actual white and gloss operations in the eufyMake editor.
 */
(function () {
    "use strict";

    var EXPORT_DPI = 300;
    var WHITE_PREVIEW = false;
    var GLOSS_PREVIEW = false;
    var NAME = "E1 Print Packet";
    var MM = 3;

    function fail(message) { throw new Error(message); }
    function finite(value) { return typeof value === "number" && isFinite(value); }
    function positive(value) { return finite(value) && value > 0; }
    function box(shape) {
        var result = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.SizeWidth), Number(shape.SizeHeight)];
        if (!result.every(isFinite) || !(result[2] > 0) || !(result[3] > 0)) fail("CorelDRAW could not measure the selected artwork.");
        return result;
    }
    function sameBox(a, b) {
        return a.every(function (value, index) {
            return Math.abs(value - b[index]) <= 0.00001 * Math.max(1, Math.abs(value));
        });
    }
    function mm(value, unit) { return Number(host.ConvertUnits(value, unit, MM)); }
    function inDocument(value, unit) { return Number(host.ConvertUnits(value, MM, unit)); }
    function savedBase(document) {
        var source = String(document.FullFileName || "");
        if (source.indexOf("file://") === 0) source = decodeURI(source.slice(7));
        if (source.charAt(0) !== "/" || !/\.cdr$/i.test(source)) fail("Save the drawing as a CDR before exporting.");
        var slash = source.lastIndexOf("/");
        var stem = source.slice(slash + 1, -4).replace(/[\x00-\x1f:]/g, "_").slice(0, 48);
        var suffix = new Date().toISOString().replace(/[:.]/g, "-") + "-" + Math.random().toString(36).slice(2, 10);
        return source.slice(0, slash + 1) + stem + " - E1 Print Packet - " + suffix;
    }
    function selectionInfo(document, selection) {
        if (!selection || !Number(selection.Count)) fail("Select the artwork with the Pick tool.");
        var page = document.ActivePage, shapes = page.Shapes, positions = Object.create(null);
        for (var i = 1; i <= shapes.Count; i++) {
            var pageShape = shapes.Item(i);
            positions[Number(pageShape.StaticID)] = i;
        }
        var selected = [];
        for (var j = 1; j <= selection.Count; j++) {
            var shape = selection.Item(j), index = positions[Number(shape.StaticID)];
            if (!index) fail("Select only top-level artwork on the active page.");
            if (shape.Locked || shape.Layer.Editable === false || shape.Layer.Visible === false) {
                fail("Show and unlock the selected artwork and its layers.");
            }
            selected.push({index: index, type: Number(shape.Type), box: box(shape)});
        }
        return selected;
    }
    function outputSize(selection, unit) {
        var b = box(selection);
        var widthMM = mm(b[2], unit), heightMM = mm(b[3], unit);
        if (!positive(widthMM) || !positive(heightMM) || !positive(EXPORT_DPI) ||
                Math.floor(EXPORT_DPI) !== EXPORT_DPI || EXPORT_DPI < 36 || EXPORT_DPI > 2400) {
            fail("Use positive artwork dimensions and a whole-number EXPORT_DPI from 36 to 2400.");
        }
        var widthPixels = Math.round(widthMM * EXPORT_DPI / 25.4);
        var heightPixels = Math.round(heightMM * EXPORT_DPI / 25.4);
        if (widthPixels < 1 || heightPixels < 1 || widthPixels > 16384 || heightPixels > 16384 ||
                widthPixels * heightPixels > 100000000) fail("Lower the artwork dimensions or DPI before exporting.");
        return {box: b, widthMM: widthMM, heightMM: heightMM, widthPixels: widthPixels, heightPixels: heightPixels};
    }
    function exportPNG(document, filename, size) {
        var options = host.CreateStructExportOptions();
        options.Overwrite = false;
        options.ImageType = 4; // cdrRGBColorImage
        options.SizeX = size.widthPixels;
        options.SizeY = size.heightPixels;
        options.ResolutionX = EXPORT_DPI;
        options.ResolutionY = EXPORT_DPI;
        options.Transparent = true;
        var filter = document.ExportEx(filename, 802, 2, options, host.CreateStructPaletteOptions());
        if (!filter) fail("CorelDRAW did not return the PNG exporter.");
        filter.Finish();
    }
    function scratch(document, selected) {
        var count = Number(host.Documents.Count), path = String(document.FullFileName), pageIndex = Number(document.ActivePage.Index);
        var sourceCount = Number(document.ActivePage.Shapes.Count);
        var copy = document.Duplicate();
        if (!copy || copy === document || Number(host.Documents.Count) !== count + 1 ||
                String(copy.FullFileName || "") || String(document.FullFileName) !== path) {
            fail("CorelDRAW did not confirm an independent scratch document.");
        }
        if (Number(copy.ActivePage.Index) !== pageIndex || Number(copy.ActivePage.Shapes.Count) !== sourceCount) {
            try { copy.Dirty = false; copy.Close(); } finally { document.Activate(); }
            fail("The scratch page did not match the source page.");
        }
        var parts = selected.map(function (item) {
            var shape = copy.ActivePage.Shapes.Item(item.index);
            if (!shape || Number(shape.Type) !== item.type || !sameBox(box(shape), item.box)) {
                try { copy.Dirty = false; copy.Close(); } finally { document.Activate(); }
                fail("The selected artwork did not match the scratch copy.");
            }
            return shape;
        });
        return {document: copy, parts: parts};
    }
    function select(parts) {
        if (!parts.length) fail("The output selection is empty.");
        parts[0].CreateSelection();
        for (var i = 1; i < parts.length; i++) parts[i].AddToSelection();
    }
    function withScratch(document, selected, action) {
        var copy = scratch(document, selected);
        try { return action(copy.document, copy.parts); }
        finally {
            copy.document.Dirty = false;
            try { copy.document.Close(); } finally { document.Activate(); }
        }
    }
    function placementPDF(document, selected, size, filename) {
        withScratch(document, selected, function (copy, parts) {
            var layer = copy.ActivePage.CreateLayer("E1 Placement Reference");
            if (!layer) fail("CorelDRAW could not create a placement reference layer.");
            var b = size.box, unit = copy.Unit, pen = host.CreateRGBColor(40, 60, 80);
            var frame = layer.CreateRectangle2(b[0], b[1], b[2], b[3]);
            if (!frame) fail("CorelDRAW could not draw the placement boundary.");
            frame.Fill.ApplyNoFill();
            frame.Outline.Color.CopyAssign(pen);
            frame.Outline.Width = inDocument(0.2, unit);
            var label = layer.CreateArtisticText(b[0], b[1] + b[3] + inDocument(5, unit),
                "Artwork " + size.widthMM.toFixed(2) + " x " + size.heightMM.toFixed(2) + " mm", 0, 0, "Helvetica", 10, 0, 0, 0, 1);
            var position = layer.CreateArtisticText(b[0], b[1] - inDocument(5, unit),
                "Placement left " + mm(b[0], document.Unit).toFixed(2) +
                ", bottom " + mm(b[1], document.Unit).toFixed(2) + " mm", 0, 0, "Helvetica", 10, 0, 0, 0, 1);
            if (!label || !position) fail("CorelDRAW could not label the placement reference.");
            select(parts.concat([frame, label, position]));
            copy.PDFSettings.PublishRange = 2; // pdfSelection
            copy.PDFSettings.TextAsCurves = true;
            if (Number(copy.PDFSettings.PublishRange) !== 2 || copy.PDFSettings.TextAsCurves !== true) {
                fail("CorelDRAW did not accept the PDF reference settings.");
            }
            copy.PublishToPDF(filename);
        });
    }
    function coveragePreview(document, selected, size, filename, color) {
        selected.forEach(function (item) {
            if ([1, 2, 3, 4, 6].indexOf(item.type) < 0) {
                fail("Coverage previews require plain solid vector artwork or text; configure bitmap coverage in the E1 editor.");
            }
        });
        withScratch(document, selected, function (copy, parts) {
            var paint = host.CreateRGBColor(color[0], color[1], color[2]);
            parts.forEach(function (shape) {
                if (Number(shape.Effects.Count) !== 0 || Number(shape.Transparency.Type) !== 0 || shape.PowerClip ||
                        [0, 1].indexOf(Number(shape.Fill.Type)) < 0 || [0, 1].indexOf(Number(shape.Outline.Type)) < 0) {
                    fail("Coverage previews require solid artwork without effects, transparency, or clips.");
                }
                if (Number(shape.Fill.Type) === 1) shape.Fill.ApplyUniformFill(paint);
                if (Number(shape.Outline.Type) === 1) shape.Outline.Color.CopyAssign(paint);
            });
            select(parts);
            if (!sameBox(box(host.ActiveSelectionRange), size.box)) fail("Coverage preview alignment could not be verified.");
            exportPNG(copy, filename, size);
        });
    }

    var document, report = "";
    try {
        if (!Number(host.Documents.Count)) fail("Open a CorelDRAW drawing.");
        document = host.ActiveDocument;
        var selection = host.ActiveSelectionRange;
        var base = savedBase(document), selected = selectionInfo(document, selection);
        var size = outputSize(selection, document.Unit);
        var artwork = base + " - Artwork.png", reference = base + " - Placement.pdf";
        exportPNG(document, artwork, size);
        report = "E1 artwork exported.\n" + artwork + "\n" + size.widthMM.toFixed(2) + " x " +
            size.heightMM.toFixed(2) + " mm at " + EXPORT_DPI + " DPI";
        placementPDF(document, selected, size, reference);
        report += "\n\nPlacement reference exported.\n" + reference;
        if (WHITE_PREVIEW || GLOSS_PREVIEW) {
            var previews = [
                {enabled: WHITE_PREVIEW, name: "White", color: [255, 255, 255]},
                {enabled: GLOSS_PREVIEW, name: "Gloss", color: [0, 180, 255]}
            ];
            previews.forEach(function (preview) {
                if (!preview.enabled) return;
                try {
                    var path = base + " - " + preview.name + " Coverage Preview.png";
                    coveragePreview(document, selected, size, path, preview.color);
                    report += "\n\n" + preview.name + " silhouette preview only.\n" + path;
                } catch (error) {
                    report += "\n\n" + preview.name + " preview skipped: " + String(error.message || error);
                }
            });
        }
        report += "\n\nSet bed, material, white ink, and gloss in the eufyMake editor.";
        alert(report);
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) + (report ? "\n\n" + report : ""));
    }
}());
