/* CorelDRAW 2021 for Mac. Select one imported bitmap with a plain white or
 * transparent background. PowerTRACE finds exterior islands; each island
 * becomes a separate PowerClip containing a copy of the original bitmap.
 * The original is hidden, not deleted. Undo restores the prior drawing.
 */
(function () {
    "use strict";

    var NAME = "Trim White and Separate Raster";
    var OUTPUT_LAYER = "Separated Raster Objects";
    var MIN_OBJECT_MM = 0; // Set above zero only to ignore tiny trace specks.
    var TRACE_REMOVE_BACKGROUND = true;
    var BITMAP = 5, CURVE = 3, GROUP = 7, MILLIMETERS = 3;

    function fail(message) { throw new Error(message); }
    function items(collection, label) {
        var result = [], count = Number(collection && collection.Count);
        if (!isFinite(count) || count < 0 || Math.floor(count) !== count) {
            fail("CorelDRAW returned an unreadable " + label + " collection.");
        }
        for (var i = 1; i <= count; i++) result.push(collection.Item(i));
        return result;
    }
    function id(shape) {
        var value = Number(shape && shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("CorelDRAW could not identify an object.");
        return value;
    }
    function box(shape) {
        var result = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!result.every(isFinite) || result[2] <= result[0] || result[3] <= result[1]) {
            fail("CorelDRAW could not measure a raster object or trace path.");
        }
        return result;
    }
    function same(a, b, tolerance) {
        return a.every(function (value, index) { return Math.abs(value - b[index]) <= tolerance; });
    }
    function meets(a, b) {
        return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
    }
    function subpaths(shape) {
        if (!shape || Number(shape.Type) !== CURVE || !shape.Curve) fail("PowerTRACE did not produce vector boundaries.");
        var paths = items(shape.Curve.SubPaths, "trace paths");
        if (!paths.length) fail("PowerTRACE returned an empty boundary.");
        return paths;
    }
    function loop(shape) {
        var paths = subpaths(shape), bounds = box(shape);
        if (paths.length !== 1 || Number(paths[0].Closed) !== 1 ||
                Number(paths[0].Segments.Count) < 1) fail("PowerTRACE returned an open or compound boundary.");
        var node = paths[0].Nodes.Item(1);
        var x = Number(node.PositionX), y = Number(node.PositionY);
        if (!isFinite(x) || !isFinite(y)) fail("PowerTRACE returned an unreadable boundary node.");
        return { shape: shape, curve: shape.Curve, path: paths[0], box: bounds, x: x, y: y };
    }
    function exterior(shape, work) {
        var loops = subpaths(shape).map(function (path) {
            if (Number(path.Closed) !== 1) fail("PowerTRACE returned an open outline. Clean the image and retry.");
            var copy = work.CreateCurve(path.GetCopy());
            if (!copy) fail("CorelDRAW could not isolate an object outline.");
            copy.Outline.SetNoOutline();
            return loop(copy);
        });
        return loops.filter(function (candidate) {
            return !loops.some(function (other) {
                if (other === candidate || !meets(candidate.box, other.box)) return false;
                var intersects = candidate.curve.IntersectsWith(other.curve);
                if (intersects !== false && intersects !== 0 && intersects !== true && intersects !== 1) {
                    fail("CorelDRAW could not compare traced outlines.");
                }
                if (Number(intersects) === 1) fail("Traced outlines cross. Separate the objects in the image and retry.");
                var inside = other.path.IsPointInside(candidate.x, candidate.y);
                if (inside !== false && inside !== 0 && inside !== true && inside !== 1) {
                    fail("CorelDRAW could not distinguish outer outlines from holes.");
                }
                return Number(inside) === 1;
            });
        });
    }
    function flatten(shapes, depth, result) {
        if (depth > 40) fail("PowerTRACE returned too many nested groups.");
        shapes.forEach(function (shape) {
            if (Number(shape.Type) === GROUP) {
                flatten(items(shape.Shapes, "trace group"), depth + 1, result);
            } else {
                subpaths(shape);
                result.push(shape);
            }
        });
    }

    var source, work, output, restore, started = false, wasVisible = true;
    try {
        if (!Number(host.Documents.Count)) fail("Open a drawing first.");
        if (typeof MIN_OBJECT_MM !== "number" || !isFinite(MIN_OBJECT_MM) || MIN_OBJECT_MM < 0) {
            fail("Set MIN_OBJECT_MM to a nonnegative number.");
        }
        var selected = items(host.ActiveSelectionRange, "selection");
        if (selected.length !== 1 || Number(selected[0].Type) !== BITMAP) {
            fail("Select one bitmap with the Pick tool.");
        }
        source = selected[0];
        var document = host.ActiveDocument, page = document.ActivePage || host.ActivePage;
        if (source.Locked || source.Visible === false || source.Layer.Editable === false || source.Layer.Visible === false) {
            fail("Show and unlock the bitmap and its layer first.");
        }
        var sourceBox = box(source), sourceID = id(source);
        wasVisible = source.Visible !== false;
        var layers = items(page.Layers, "page layers");
        if (layers.some(function (layer) { return String(layer.Name) === OUTPUT_LAYER; })) {
            fail("Remove or rename the existing " + OUTPUT_LAYER + " layer before rerunning.");
        }
        var minimum = Number(host.ConvertUnits(MIN_OBJECT_MM, MILLIMETERS, document.Unit));
        var margin = Number(host.ConvertUnits(1, MILLIMETERS, document.Unit));
        if (!isFinite(minimum) || minimum < 0 || !isFinite(margin) || margin <= 0) {
            fail("CorelDRAW could not convert the millimeter settings.");
        }
        var tolerance = margin / 200;
        restore = host.CreateShapeRange();
        restore.Add(source);

        document.BeginCommandGroup(NAME);
        try {
            started = true;
            work = page.CreateLayer("__Raster separation " + new Date().getTime());
            if (!work) fail("CorelDRAW could not create a temporary trace layer.");
            var traceCopy = source.CopyToLayer(work);
            if (!traceCopy || id(traceCopy) === sourceID || !same(box(traceCopy), sourceBox, tolerance)) {
                fail("CorelDRAW could not isolate the source bitmap for tracing.");
            }
            var settings = traceCopy.Bitmap.Trace(2, -1, 85, 99, 0, 0, false,
                TRACE_REMOVE_BACKGROUND, false);
            if (!settings) fail("PowerTRACE could not start on the selected bitmap.");
            var traced = [];
            flatten(items(settings.Finish(), "PowerTRACE result"), 0, traced);
            if (!traced.length) fail("PowerTRACE found no foreground objects.");
            var range = host.CreateShapeRange(), left = Infinity, bottom = Infinity;
            traced.forEach(function (shape) {
                var b = box(shape);
                left = Math.min(left, b[0]);
                bottom = Math.min(bottom, b[1]);
                range.Add(shape);
            });
            var boundary = range.CreateBoundary(left - margin, bottom - margin, true, false);
            if (!boundary) fail("CorelDRAW could not create object silhouettes.");
            var outlines = exterior(boundary, work).filter(function (entry) {
                return entry.box[2] - entry.box[0] >= minimum && entry.box[3] - entry.box[1] >= minimum;
            });
            if (!outlines.length) fail("No separate objects remain after filtering tiny trace specks.");
            if (outlines.length === 1 && same(outlines[0].box, sourceBox, tolerance)) {
                fail("PowerTRACE kept the full image background. Use a plain white or transparent margin and retry.");
            }

            output = page.CreateLayer(OUTPUT_LAYER);
            if (!output || String(output.Name) !== OUTPUT_LAYER) fail("CorelDRAW could not create the output layer.");
            var cutouts = host.CreateShapeRange();
            outlines.forEach(function (entry) {
                var frame = output.CreateCurve(entry.curve);
                if (!frame || !same(box(frame), entry.box, tolerance)) {
                    fail("CorelDRAW changed an object silhouette while copying it.");
                }
                frame.Fill.ApplyNoFill();
                frame.Outline.SetNoOutline();
                var raster = source.CopyToLayer(output);
                if (!raster || id(raster) === sourceID || !same(box(raster), sourceBox, tolerance)) {
                    fail("CorelDRAW could not make an independent bitmap copy.");
                }
                raster.AddToPowerClip(frame, 0); // cdrFalse keeps the original image position.
                var clipped = frame.PowerClip && frame.PowerClip.Shapes;
                if (!clipped || Number(clipped.Count) !== 1 || Number(clipped.Item(1).Type) !== BITMAP ||
                        !same(box(clipped.Item(1)), sourceBox, tolerance) ||
                        !same(box(frame), entry.box, tolerance)) {
                    fail("CorelDRAW could not verify the transparent raster clipping.");
                }
                cutouts.Add(frame);
            });
            if (Number(output.Shapes.Count) !== outlines.length) fail("CorelDRAW did not retain every cutout.");
            work.Delete();
            work = null;
            source.Visible = false;
            if (source.Visible !== false) fail("CorelDRAW could not hide the original white-backed bitmap.");
            cutouts.CreateSelection();
        } catch (error) {
            var recovery = false;
            try { source.Visible = wasVisible; } catch (_) { recovery = true; }
            try { if (output) output.Delete(); } catch (_) { recovery = true; }
            try { if (work) work.Delete(); } catch (_) { recovery = true; }
            try { if (restore) restore.CreateSelection(); } catch (_) { recovery = true; }
            if (recovery) fail(String(error.message || error) + " Use Undo to remove partial changes.");
            throw error;
        } finally {
            document.EndCommandGroup();
        }
        alert(outlines.length + " separate raster " + (outlines.length === 1 ? "object" : "objects") +
            " created on " + OUTPUT_LAYER + ". The original bitmap is hidden, not deleted.\n" +
            "Move each cutout separately. Touching objects remain one silhouette; inspect white edges before production.");
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (started ? "\n\nIf the drawing changed, use Undo " + NAME + "." : ""));
    }
}());
