/* CorelDRAW for Mac. Select one top-level closed vector boundary at the
 * finished sticker size. An opaque uniform fill can supply matching bleed.
 * Use cutter-specific spot names only with authentic spot swatches from an
 * open CorelDRAW palette. The default RGB colors identify the paths visually.
 */
(function () {
    "use strict";

    var BLEED_MM = 1.5; // Set to zero to make only the cut paths.
    var THROUGH_OFFSET_MM = null; // Set to a positive outside offset to add a through-cut.
    var STROKE_MM = 0.1;
    var KISS_LAYER = "Sticker Kiss Cut";
    var THROUGH_LAYER = "Sticker Through Cut";
    var KISS_SPOT_NAME = ""; // For example: "CutContour" when your RIP requires it.
    var THROUGH_SPOT_NAME = ""; // For example: "PerfCutContour" when your RIP requires it.
    var KISS_RGB = [255, 0, 255];
    var THROUGH_RGB = [0, 180, 255];

    var COMMAND = "Sticker Bleed and Cut Setup";
    var MILLIMETERS = 3;
    var CURVE = 3;
    var BITMAP = 5;
    var GROUP = 7;

    function fail(message) { throw new Error(message); }

    function numericID(shape) {
        var id = Number(shape && shape.StaticID);
        if (!isFinite(id) || id <= 0) fail("CorelDRAW could not identify an object.");
        return id;
    }

    function snapshot(layer) {
        var shapes = layer.Shapes;
        var entries = [];
        var ids = Object.create(null);
        for (var i = 1; i <= shapes.Count; i++) {
            var shape = shapes.Item(i);
            entries.push(shape);
            ids[numericID(shape)] = true;
        }
        return { entries: entries, ids: ids };
    }

    function addedShapes(layer, before) {
        return snapshot(layer).entries.filter(function (shape) {
            return !before.ids[numericID(shape)];
        });
    }

    function deleteAdded(layer, before) {
        addedShapes(layer, before).forEach(function (shape) { shape.Delete(); });
    }

    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!box.every(isFinite) || box[2] <= box[0] || box[3] <= box[1]) {
            fail("The sticker boundary needs a finite, positive width and height.");
        }
        return box;
    }

    function sameBounds(a, b, tolerance) {
        return a.every(function (value, i) { return Math.abs(value - b[i]) <= tolerance; });
    }

    function isClosed(curve) {
        var paths = curve && curve.SubPaths;
        return paths && Number(paths.Count) === 1 && Number(paths.Item(1).Closed) === 1;
    }

    function closedCurve(shape) {
        var curve = shape && shape.Curve;
        if (!isClosed(curve)) fail("Use one closed vector boundary without holes or disconnected parts.");
        return curve;
    }

    function spotNamed(color, name) {
        return color && Number(color.IsSpot) === 1 && String(color.Name) === name;
    }

    function cutColor(name, rgb) {
        if (!name) return host.CreateRGBColor(rgb[0], rgb[1], rgb[2]);
        var palettes = host.Palettes;
        for (var p = 1; palettes && p <= palettes.Count; p++) {
            var colors = palettes.Item(p).Colors;
            for (var c = 1; colors && c <= colors.Count; c++) {
                var color = colors.Item(c);
                if (spotNamed(color, name)) return color;
            }
        }
        fail("Open a CorelDRAW palette containing the exact spot swatch " + name + ".");
    }

    function cutDestination(page, name, spotName, rgb) {
        var layers = page.Layers;
        var layer = null;
        for (var i = 1; i <= layers.Count; i++) {
            var candidate = layers.Item(i);
            if (String(candidate.Name).toLowerCase() !== name.toLowerCase()) continue;
            if (layer) fail("Give duplicate layers named " + name + " distinct names.");
            layer = candidate;
        }
        if (layer && (layer.Editable === false || layer.Visible === false)) {
            fail("Show and unlock " + name + " before creating cut lines.");
        }
        return {
            name: name, spotName: spotName, color: cutColor(spotName, rgb),
            layer: layer, before: layer ? snapshot(layer) : null, created: false
        };
    }

    function copyClosed(layer, path, box, tolerance) {
        var result = layer.CreateCurve(path);
        closedCurve(result);
        if (!sameBounds(bounds(result), box, tolerance)) {
            fail("A generated curve changed size or position while being copied.");
        }
        return result;
    }

    function addCut(page, destination, path, box, tolerance, stroke, solid) {
        if (!destination.layer) {
            destination.layer = page.CreateLayer(destination.name);
            if (!destination.layer) fail("CorelDRAW could not create layer " + destination.name + ".");
            destination.created = true;
        }
        var line = copyClosed(destination.layer, path, box, tolerance);
        line.Fill.ApplyNoFill();
        line.Outline.Color.CopyAssign(destination.color);
        line.Outline.Style = solid;
        line.Outline.Width = stroke;
        if (destination.spotName && !spotNamed(line.Outline.Color, destination.spotName)) {
            fail("CorelDRAW did not apply the requested spot swatch " + destination.spotName + ".");
        }
        var styledBox = bounds(line);
        if (destination.before && destination.before.entries.some(function (item) {
            return Number(item.Type) === CURVE && isClosed(item.Curve) &&
                sameBounds(styledBox, bounds(item), tolerance);
        })) {
            fail("A closed cut of the same size and position already exists on " + destination.name + ".");
        }
    }

    function withOutsidePath(layer, control, offset, color, usePath) {
        var before = snapshot(layer);
        var controlBox = bounds(control);
        var effect = control.CreateContour(1, offset, 1, 0, color, color, color, 0, 0, 0, 2, 0);
        if (!effect || !effect.Contour || !effect.Contour.ContourGroup) {
            fail("CorelDRAW did not create an outside contour.");
        }
        var detached = effect.Separate();
        if (!detached || !Number(detached.Count)) fail("CorelDRAW did not separate the outside contour.");
        var additions = addedShapes(layer, before);
        if (additions.length !== 1) fail("The outside contour must produce one closed shape.");
        var output = additions[0];
        while (Number(output.Type) === GROUP) {
            if (Number(output.Shapes.Count) !== 1) fail("The outside contour produced multiple shapes.");
            output = output.Shapes.Item(1);
        }
        if (Number(output.Type) !== CURVE) fail("The outside contour did not produce a vector curve.");
        var path = closedCurve(output);
        var box = bounds(output);
        if (!(box[0] < controlBox[0] && box[1] < controlBox[1] &&
              box[2] > controlBox[2] && box[3] > controlBox[3])) {
            fail("The generated outside path did not surround the finished boundary.");
        }
        usePath(path, box);
        additions[0].Delete();
    }

    function clipping(shape) {
        try { return shape.PowerClip; }
        catch (_) { return null; }
    }

    function backgroundColor(shape) {
        var fill = shape.Fill;
        var transparency = shape.Transparency;
        if (fill && Number(fill.Type) === 1 && transparency && Number(transparency.Type) === 0 &&
            !clipping(shape)) {
            return fill.UniformColor;
        }
        return null;
    }

    function rasterReport(shapes, box) {
        var count = 0;
        var visited = 0;
        var limited = false;
        var seen = Object.create(null);
        function walk(items, depth) {
            if (!items) return;
            if (depth > 40) { limited = true; return; }
            for (var i = 1; i <= items.Count; i++) {
                if (++visited > 4000) { limited = true; return; }
                var shape = items.Item(i);
                var id = Number(shape.StaticID);
                if (isFinite(id) && id > 0) {
                    if (seen[id]) continue;
                    seen[id] = true;
                }
                if (Number(shape.Type) === BITMAP && shape.LeftX < box[2] && shape.RightX > box[0] &&
                    shape.BottomY < box[3] && shape.TopY > box[1]) count++;
                if (Number(shape.Type) === GROUP) walk(shape.Shapes, depth + 1);
                var clip = clipping(shape);
                if (clip) walk(clip.Shapes, depth + 1);
            }
        }
        walk(shapes, 0);
        return { count: count, limited: limited };
    }

    function positiveOffset(value, unit) {
        var result = Number(host.ConvertUnits(value, MILLIMETERS, unit));
        if (!isFinite(result) || result <= 0) fail("CorelDRAW could not convert the configured millimeters.");
        return result;
    }

    var recovery = "";
    try {
        if (!host.Documents.Count) fail("Open a drawing first.");
        if (typeof BLEED_MM !== "number" || !isFinite(BLEED_MM) || BLEED_MM < 0 ||
            (THROUGH_OFFSET_MM !== null && (typeof THROUGH_OFFSET_MM !== "number" ||
                !isFinite(THROUGH_OFFSET_MM) || THROUGH_OFFSET_MM <= 0)) ||
            typeof STROKE_MM !== "number" || !isFinite(STROKE_MM) || STROKE_MM <= 0) {
            fail("Set BLEED_MM to zero or more and STROKE_MM above zero. Set THROUGH_OFFSET_MM to null or above zero.");
        }
        if (!KISS_LAYER.trim() || !THROUGH_LAYER.trim() || KISS_LAYER.toLowerCase() === THROUGH_LAYER.toLowerCase()) {
            fail("Use different, nonempty names for the kiss-cut and through-cut layers.");
        }

        var selected = host.ActiveSelectionRange;
        if (Number(selected.Count) !== 1) fail("Select one closed vector at the finished sticker size.");
        var source = selected.Item(1);
        var type = Number(source.Type);
        if (type === BITMAP) fail("Draw or trace one closed vector for the finished edge. Extend bitmap bleed manually.");
        if ([1, 2, CURVE, 4].indexOf(type) === -1) {
            fail("Use a rectangle, ellipse, polygon, or one closed curve for the finished edge.");
        }
        if (source.Locked || source.Layer.Editable === false) fail("Unlock the boundary and its layer.");
        if (Number(source.Effects.Count) !== 0) fail("Choose a finished boundary without live effects.");
        if (type === CURVE) closedCurve(source);
        var sourceLayer = source.Layer;
        var sourceBefore = snapshot(sourceLayer);
        if (!sourceBefore.ids[numericID(source)]) fail("Select a top-level boundary outside groups and PowerClips.");
        var sourceLayerName = String(sourceLayer.Name).toLowerCase();
        if (sourceLayerName === KISS_LAYER.toLowerCase() || sourceLayerName === THROUGH_LAYER.toLowerCase()) {
            fail("Select the finished boundary on an artwork layer.");
        }

        var document = host.ActiveDocument;
        var page = host.ActivePage;
        var paint = BLEED_MM ? backgroundColor(source) : null;
        var finishedBox = bounds(source);
        var raster = rasterReport(page.Shapes, finishedBox);
        var kiss = cutDestination(page, KISS_LAYER, KISS_SPOT_NAME, KISS_RGB);
        var through = THROUGH_OFFSET_MM !== null ? cutDestination(page, THROUGH_LAYER, THROUGH_SPOT_NAME, THROUGH_RGB) : null;
        if (through && KISS_SPOT_NAME && KISS_SPOT_NAME === THROUGH_SPOT_NAME) {
            fail("Use different spot swatches for kiss-cut and through-cut operations.");
        }

        var stroke = positiveOffset(STROKE_MM, document.Unit);
        var bleed = paint ? positiveOffset(BLEED_MM, document.Unit) : 0;
        var offset = through ? positiveOffset(THROUGH_OFFSET_MM, document.Unit) : 0;
        var tolerance = positiveOffset(0.001, document.Unit);
        var solid = host.OutlineStyles.Item(0);
        var note = ["Closed kiss-cut added on " + KISS_LAYER + "."];
        document.BeginCommandGroup(COMMAND);
        try {
            var control = source.Duplicate(0, 0);
            if (!control || sourceBefore.ids[numericID(control)]) fail("CorelDRAW did not isolate the finished boundary.");
            if (type !== CURVE) control.ConvertToCurves();
            if (sourceBefore.ids[numericID(control)]) fail("CorelDRAW did not retain separate cut geometry.");
            if (!sameBounds(finishedBox, bounds(control), tolerance)) {
                fail("The copied vector moved or changed size. No cut was made.");
            }
            addCut(page, kiss, closedCurve(control), finishedBox, tolerance, stroke, solid);

            if (through) {
                // A neutral RGB contour color avoids altering the requested spot assignment.
                withOutsidePath(sourceLayer, control, offset, host.CreateRGBColor(0, 0, 0), function (path, box) {
                    addCut(page, through, path, box, tolerance, stroke, solid);
                });
                note.push(THROUGH_OFFSET_MM + " mm outside through-cut added on " + THROUGH_LAYER + ".");
            }
            if (bleed) {
                withOutsidePath(sourceLayer, control, bleed, paint, function (path, box) {
                    var extension = copyClosed(sourceLayer, path, box, tolerance);
                    extension.Fill.ApplyUniformFill(paint);
                    extension.Outline.SetNoOutline();
                    extension.OrderBackOf(sourceBefore.entries[sourceBefore.entries.length - 1]);
                });
                note.push(BLEED_MM + " mm bleed added behind the artwork.");
            } else if (BLEED_MM) {
                note.push("Manual bleed needed. Select an opaque uniform-fill background to generate matching vector bleed.");
            }
            control.Delete();
            source.CreateSelection();
        } catch (error) {
            [kiss, through].forEach(function (destination) {
                if (!destination || !destination.layer) return;
                try {
                    if (destination.created) destination.layer.Delete();
                    else deleteAdded(destination.layer, destination.before);
                } catch (_) { recovery = "\n\nReview the artwork and check the Undo action before retrying."; }
            });
            try { deleteAdded(sourceLayer, sourceBefore); }
            catch (_) { recovery = "\n\nReview the artwork and check the Undo action before retrying."; }
            throw error;
        } finally {
            document.EndCommandGroup();
        }

        if (raster.count) note.push(raster.count + " overlapping bitmap(s). Review the finished edge and extend image bleed manually.");
        if (raster.limited) note.push("Raster scan was incomplete. Inspect the finished edge before output.");
        if (!KISS_SPOT_NAME || (through && !THROUGH_SPOT_NAME)) {
            note.push("RGB path colors are visual markers. Map each cut operation in your cutter software.");
        }
        alert(COMMAND + "\n\n" + note.join("\n"));
    } catch (error) {
        alert(COMMAND + " stopped.\n\n" + String(error.message || error) + recovery);
    }
}());
