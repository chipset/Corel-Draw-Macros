/* CorelDRAW 2021 for Mac. Run on the active sticker sheet; no selection needed.
 * Reviews visible, printable artwork and cut paths without changing the drawing.
 * Bounds-based clearance and bleed checks are estimates, not artwork clipping tests.
 */
(function () {
    "use strict";

    var KISS_LAYER = "Sticker Kiss Cut";
    var THROUGH_LAYER = "Sticker Through Cut";
    var BLEED_LAYER = "Sticker Bleed"; // Optional layer for checking bleed extent.
    var MIN_ARTWORK_CLEARANCE_MM = 0.5;
    var MIN_BLEED_MM = 1;
    var MAX_SHAPES = 3000;
    var MAX_FINDINGS = 18;
    var NAME = "Sticker Sheet Preflight";

    function fail(message) { throw new Error(message); }

    function count(collection, label) {
        var value = Number(collection && collection.Count);
        if (!isFinite(value) || value < 0 || Math.floor(value) !== value) {
            fail("CorelDRAW could not read the " + label + " collection.");
        }
        return value;
    }

    function box(shape, label) {
        var result = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!result.every(isFinite) || result[2] <= result[0] || result[3] <= result[1]) {
            fail("CorelDRAW could not measure " + label + ".");
        }
        return result;
    }

    function contains(outer, inner, inset, tolerance) {
        return outer[0] + inset <= inner[0] + tolerance &&
            outer[1] + inset <= inner[1] + tolerance &&
            outer[2] - inset >= inner[2] - tolerance &&
            outer[3] - inset >= inner[3] - tolerance;
    }

    function same(a, b, tolerance) {
        return a.every(function (value, i) { return Math.abs(value - b[i]) <= tolerance; });
    }

    function overlap(a, b, tolerance) {
        return Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > tolerance &&
            Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > tolerance;
    }

    function mm(value, unit) {
        var result = Number(host.ConvertUnits(value, 3, unit));
        if (!isFinite(result) || (value > 0 && result <= 0)) fail("CorelDRAW could not convert millimeters.");
        return result;
    }

    function inspect() {
        if (!Number(host.Documents.Count)) fail("Open a drawing first.");
        if (![MIN_ARTWORK_CLEARANCE_MM, MIN_BLEED_MM].every(function (value) {
            return typeof value === "number" && isFinite(value) && value >= 0;
        }) || typeof MAX_SHAPES !== "number" || !isFinite(MAX_SHAPES) ||
            Math.floor(MAX_SHAPES) !== MAX_SHAPES || MAX_SHAPES < 1) {
            fail("Set nonnegative clearance and bleed values and a positive shape limit.");
        }

        var document = host.ActiveDocument;
        var page = document.ActivePage || host.ActivePage;
        var layers = page && page.Layers;
        var layerCount = count(layers, "page layers");
        var clearance = mm(MIN_ARTWORK_CLEARANCE_MM, document.Unit);
        var bleedMargin = mm(MIN_BLEED_MM, document.Unit);
        var tolerance = mm(0.01, document.Unit);
        var artwork = [], cuts = [], bleed = [], findings = [], findingCount = 0;
        var hasBleedLayer = false, scanned = 0;

        function flag(message) {
            findingCount++;
            if (findings.length < MAX_FINDINGS) findings.push("• " + message);
        }

        var seenLayers = Object.create(null);
        for (var li = 1; li <= layerCount; li++) {
            var layer = layers.Item(li);
            var name = String(layer.Name);
            var lower = name.toLowerCase();
            if (lower === KISS_LAYER.toLowerCase() || lower === THROUGH_LAYER.toLowerCase() ||
                lower === BLEED_LAYER.toLowerCase()) {
                if (seenLayers[lower]) fail("Give duplicate " + name + " layers distinct names.");
                seenLayers[lower] = true;
            }
            if (layer.Visible === false || layer.Printable === false) continue;
            var shapes = layer.Shapes;
            var shapeCount = count(shapes, name + " shapes");
            if (scanned + shapeCount > MAX_SHAPES) fail("The sheet exceeds MAX_SHAPES; inspect smaller pages.");
            scanned += shapeCount;
            var isCut = lower === KISS_LAYER.toLowerCase() || lower === THROUGH_LAYER.toLowerCase();
            var isBleed = lower === BLEED_LAYER.toLowerCase();
            if (isBleed) hasBleedLayer = true;
            for (var si = 1; si <= shapeCount; si++) {
                var shape = shapes.Item(si);
                var label = name + " object " + si;
                var entry = { shape: shape, box: box(shape, label), label: label };
                if (isCut) {
                    cuts.push(entry);
                    var paths = Number(shape.Type) === 3 && shape.Curve && shape.Curve.SubPaths;
                    if (!paths || count(paths, label + " subpaths") !== 1 ||
                        Number(paths.Item(1).Closed) !== 1) {
                        flag(label + " is not one closed vector cut path (open or compound cut).");
                    }
                    var color = shape.Outline && shape.Outline.Color;
                    if (!color || Number(color.IsSpot) !== 1) {
                        flag(label + " has an RGB/non-spot outline. Apply the Roland cut swatch manually.");
                    } else if (String(color.Name) !== "CutContour" && String(color.Name) !== "PerfCutContour") {
                        flag(label + " has an unrelated spot color " + String(color.Name) +
                            ". Use CutContour or PerfCutContour for a Roland cut.");
                    }
                } else if (isBleed) {
                    bleed.push(entry);
                } else {
                    artwork.push(entry);
                }
            }
        }

        if (!artwork.length) flag("No visible, printable artwork found on the active page.");
        if (!cuts.length) flag("Missing cut paths: no visible, printable cut paths found.");

        for (var i = 0; i < cuts.length; i++) {
            for (var j = i + 1; j < cuts.length; j++) {
                if (same(cuts[i].box, cuts[j].box, tolerance)) {
                    flag("Possible duplicate cut paths: " + cuts[i].label + " and " + cuts[j].label + ".");
                } else if (overlap(cuts[i].box, cuts[j].box, tolerance)) {
                    flag("Possible overlap between " + cuts[i].label + " and " + cuts[j].label + ".");
                }
            }
        }

        for (var ai = 0; ai < artwork.length; ai++) {
            var item = artwork[ai];
            var containing = cuts.filter(function (cut) { return contains(cut.box, item.box, 0, tolerance); });
            if (!containing.length) flag("Missing cut around " + item.label + " (bounds check).");
            else if (!containing.some(function (cut) { return contains(cut.box, item.box, clearance, tolerance); })) {
                flag(item.label + " has less than " + MIN_ARTWORK_CLEARANCE_MM + " mm artwork-to-cut clearance.");
            }
        }

        if (hasBleedLayer) {
            for (var ci = 0; ci < cuts.length; ci++) {
                if (!bleed.some(function (item) { return contains(item.box, cuts[ci].box, bleedMargin, tolerance); })) {
                    flag(cuts[ci].label + " lacks " + MIN_BLEED_MM + " mm of measurable bleed extent.");
                }
            }
        }

        if (findingCount > findings.length) findings.push("• " + (findingCount - findings.length) + " additional finding(s).");
        return NAME + "\n\n" + artwork.length + " artwork object(s), " + cuts.length +
            " cut path(s) checked.\n" + (findingCount ?
                "\nFindings (" + findingCount + ")\n" + findings.join("\n") : "\nNo findings.") +
            (hasBleedLayer ? "" : "\nBleed not verified: no visible Sticker Bleed layer.") +
            "\n\nClearance, overlap, and bleed checks use object bounds. Review the actual contours and print in CorelDRAW before production.";
    }

    try { alert(inspect()); }
    catch (error) { alert(NAME + " stopped.\n\n" + String(error.message || error)); }
}());
