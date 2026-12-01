/* CorelDRAW for Mac. Select the print artwork, bleed and cut paths together.
 * Edit the settings in millimeters. Run to add a panel at actual size, or set
 * CHECK_ONLY to measure the selection before making a new page.
 */
(function () {
    "use strict";

    var VERSAWORKS_WIDTH_MM = 457.2; // Replace with the loaded media's printable width.
    var CE8000_WORKING_WIDTH_MM = null; // Set if your cutter setup needs a narrower panel.
    var PANEL_LENGTH_MM = 609.6;
    var RESERVE_MM = { left: 45, right: 45, top: 45, bottom: 65 };
    var CHECK_ONLY = false;

    var NAME = "BN-20A and CE8000 Sheet Fit";
    var GUIDE_LAYER = "CE8000 Mark Clearance";
    var MM = 3;
    var edited = false;

    function fail(message) { throw new Error(message); }

    function number(value, label, allowZero) {
        if (typeof value !== "number" || !isFinite(value) || value < 0 || (!allowZero && value === 0)) {
            fail(label + " must be " + (allowZero ? "zero or " : "") + "a positive number in mm.");
        }
        return value;
    }

    function panelSize() {
        var width = number(VERSAWORKS_WIDTH_MM, "VERSAWORKS_WIDTH_MM", false);
        var length = number(PANEL_LENGTH_MM, "PANEL_LENGTH_MM", false);
        if (width > 480 || length > 24998) fail("The configured panel exceeds the BN-20A's published print area.");
        if (CE8000_WORKING_WIDTH_MM !== null) {
            width = Math.min(width, number(CE8000_WORKING_WIDTH_MM, "CE8000_WORKING_WIDTH_MM", false));
        }
        var left = number(RESERVE_MM.left, "Left reserve", true);
        var bottom = number(RESERVE_MM.bottom, "Bottom reserve", true);
        var usableWidth = width - left - number(RESERVE_MM.right, "Right reserve", true);
        var usableHeight = length - bottom - number(RESERVE_MM.top, "Top reserve", true);
        if (usableWidth <= 0 || usableHeight <= 0) fail("The registration reserves leave no room for artwork.");
        return {width: width, height: length, left: left, bottom: bottom,
            usableWidth: usableWidth, usableHeight: usableHeight};
    }

    function bounds(shape) {
        var left = Number(shape.LeftX), bottom = Number(shape.BottomY);
        var width = Number(shape.RightX) - left, height = Number(shape.TopY) - bottom;
        if (![left, bottom, width, height].every(isFinite) || width < 0 || height < 0) {
            fail("CorelDRAW could not measure a selected object.");
        }
        return {left: left, bottom: bottom, width: width, height: height};
    }

    function readArtwork(page, selection) {
        var selected = Object.create(null);
        for (var i = 1; i <= selection.Count; i++) {
            var id = Number(selection.Item(i).StaticID);
            if (!isFinite(id) || id <= 0 || selected[id]) fail("Cannot identify the selection safely.");
            selected[id] = true;
        }
        var layers = [], count = 0;
        var left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
        // Native layer and object collections are front-to-back. Copy in reverse.
        for (var l = page.Layers.Count; l >= 1; l--) {
            var layer = page.Layers.Item(l), shapes = layer.Shapes, parts = [];
            for (var s = shapes.Count; s >= 1; s--) {
                var shape = shapes.Item(s);
                if (!selected[Number(shape.StaticID)]) continue;
                if (String(layer.Name) === GUIDE_LAYER) fail("Leave the registration clearance guide out of the selection.");
                var box = bounds(shape);
                left = Math.min(left, box.left);
                bottom = Math.min(bottom, box.bottom);
                right = Math.max(right, box.left + box.width);
                top = Math.max(top, box.bottom + box.height);
                parts.push({shape: shape, box: box});
                count++;
            }
            if (parts.length) layers.push({name: String(layer.Name), printable: layer.Printable, parts: parts});
        }
        if (count !== selection.Count) fail("Select top-level objects on the active page, including the cut paths.");
        if (!(right > left && top > bottom)) fail("The selection must have a measurable width and height.");
        return {left: left, bottom: bottom, width: right - left, height: top - bottom, layers: layers};
    }

    function makeLayout(page, panel, artwork, unit, tolerance) {
        page.Activate();
        var left = Number(page.LeftX) + panel.left * unit;
        var bottom = Number(page.BottomY) + panel.bottom * unit;
        if (![left, bottom, Number(page.SizeWidth), Number(page.SizeHeight)].every(isFinite) ||
                Math.abs(Number(page.SizeWidth) - panel.width * unit) > tolerance ||
                Math.abs(Number(page.SizeHeight) - panel.height * unit) > tolerance) {
            fail("CorelDRAW could not verify the new page size.");
        }

        var dx = left + (panel.usableWidth * unit - artwork.width) / 2 - artwork.left;
        var dy = bottom + (panel.usableHeight * unit - artwork.height) / 2 - artwork.bottom;
        for (var i = 0; i < artwork.layers.length; i++) {
            var source = artwork.layers[i];
            var target = page.CreateLayer(source.name);
            if (!target || String(target.Name) !== source.name) fail("Cannot reproduce layer " + source.name + ".");
            if (typeof source.printable === "boolean" && target.Printable !== source.printable) {
                target.Printable = source.printable;
                if (target.Printable !== source.printable) fail("Cannot preserve print settings for " + source.name + ".");
            }
            for (var j = 0; j < source.parts.length; j++) {
                var part = source.parts[j];
                var copy = part.shape.CopyToLayer(target);
                var id = copy && Number(copy.StaticID);
                if (!isFinite(id) || id <= 0 || id === Number(part.shape.StaticID)) fail("Cannot verify a separate artwork copy.");
                var before = bounds(copy), x = part.box.left + dx, y = part.box.bottom + dy;
                copy.Move(x - before.left, y - before.bottom);
                var after = bounds(copy);
                if (Math.abs(after.left - x) > tolerance || Math.abs(after.bottom - y) > tolerance ||
                        Math.abs(after.width - part.box.width) > tolerance || Math.abs(after.height - part.box.height) > tolerance) {
                    fail("CorelDRAW could not preserve the size or alignment of an object.");
                }
            }
        }

        var guideLayer = page.CreateLayer(GUIDE_LAYER);
        guideLayer.Printable = false;
        if (guideLayer.Printable !== false) fail("Cannot verify that the clearance guide will stay off the print.");
        var guide = guideLayer.CreateRectangle2(left, bottom, panel.usableWidth * unit, panel.usableHeight * unit);
        guide.Fill.ApplyNoFill();
        guide.Outline.Width = 0.2 * unit;
        guideLayer.Editable = false;
    }

    function dimensions(width, height) {
        return width.toFixed(2) + " × " + height.toFixed(2) + " mm";
    }

    try {
        if (!host.Documents.Count) fail("Open a drawing first.");
        var document = host.ActiveDocument, selection = host.ActiveSelectionRange;
        if (!selection.Count) fail("Select the print artwork, bleed and cut paths together with the Pick tool.");
        var panel = panelSize();
        var unit = Number(host.ConvertUnits(1, MM, document.Unit));
        if (!isFinite(unit) || unit <= 0) fail("Cannot convert millimeters to this document's units.");
        var artwork = readArtwork(document.ActivePage, selection);
        var tolerance = unit * 0.01;
        var message = "Panel " + dimensions(panel.width, panel.height) +
            "\nArtwork area " + dimensions(panel.usableWidth, panel.usableHeight) +
            "\nSelection " + dimensions(artwork.width / unit, artwork.height / unit);
        if (artwork.width > panel.usableWidth * unit + tolerance || artwork.height > panel.usableHeight * unit + tolerance) {
            fail("The selection is too large for the artwork area.\n\n" + message);
        }

        if (!CHECK_ONLY) {
            var before = Number(document.Pages.Count);
            document.BeginCommandGroup(NAME);
            try {
                edited = true;
                document.AddPagesEx(1, panel.width * unit, panel.height * unit);
                if (Number(document.Pages.Count) !== before + 1) fail("CorelDRAW did not append the panel.");
                makeLayout(document.Pages.Item(before + 1), panel, artwork, unit, tolerance);
            } finally {
                document.EndCommandGroup();
            }
        }
        alert((CHECK_ONLY ? "The selection fits." : "Added a panel at actual size.") + "\n\n" + message +
            "\n\nConfirm loaded width in VersaWorks. Generate the CE8000 marks in Graphtec Studio 2 " +
            "or your Graphtec cutting software from the same job." +
            (panel.height >= 1016 ? "\nUse segmented marks when required for longer panels." : ""));
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (edited ? "\n\nIf a page was added, use Undo " + NAME + " before retrying." : ""));
    }
}());
