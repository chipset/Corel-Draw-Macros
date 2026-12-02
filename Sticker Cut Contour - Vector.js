/* CorelDRAW for Mac. Select one or more vector objects with the Pick tool.
 * Run once for the desired finished sticker width.
 */
(function () {
    "use strict";

    var OFFSET_MM = 2; // Set the outside margin, e.g. 1, 2, 3, or 0 for the existing edge.
    var CUT_SPOT_NAME = "PerfCutContour"; // Roland VersaWorks perforated-cut spot swatch; open its palette first.
    var TRACE_REMOVE_BACKGROUND = true;
    var TRACE_BITMAP = false;

    var COMMAND = "Sticker Cut Contour - " + (TRACE_BITMAP ? "Raster" : "Vector");
    var CUT_LAYER = "Sticker Kiss Cut";
    var CURVE = 3;
    var BITMAP = 5;
    var GROUP = 7;
    var MILLIMETERS = 3;

    function fail(message) { throw new Error(message); }

    function items(collection) {
        var result = [];
        var count = Number(collection && collection.Count);
        if (!isFinite(count) || count < 0 || Math.floor(count) !== count) {
            fail("CorelDRAW returned an unreadable object collection.");
        }
        for (var i = 1; i <= count; i++) result.push(collection.Item(i));
        return result;
    }

    function shapeID(shape) {
        var id = Number(shape && shape.StaticID);
        if (!isFinite(id) || id <= 0) fail("CorelDRAW could not identify an object.");
        return id;
    }

    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!box.every(isFinite) || box[0] > box[2] || box[1] > box[3]) {
            fail("CorelDRAW could not measure the artwork or its cut path.");
        }
        return box;
    }

    function sameBounds(a, b, tolerance) {
        return a.every(function (value, i) { return Math.abs(value - b[i]) <= tolerance; });
    }

    function boxesMeet(a, b) {
        return a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];
    }

    function subpaths(shape) {
        if (!shape || Number(shape.Type) !== CURVE) fail("CorelDRAW did not create a vector curve.");
        var paths = items(shape.Curve.SubPaths);
        if (!paths.length) fail("CorelDRAW returned an empty curve.");
        return paths;
    }

    function closed(path) { return Number(path.Closed) === 1; }

    function readLoop(shape) {
        var paths = subpaths(shape);
        var box = bounds(shape);
        if (paths.length !== 1 || !closed(paths[0]) || Number(paths[0].Segments.Count) < 1 ||
            box[0] === box[2] || box[1] === box[3]) {
            fail("A cut must be one closed path enclosing a positive area.");
        }
        var node = paths[0].Nodes.Item(1);
        var x = Number(node.PositionX);
        var y = Number(node.PositionY);
        if (!isFinite(x) || !isFinite(y)) fail("The cut path has an unreadable node.");
        return { shape: shape, curve: shape.Curve, path: paths[0], box: box, x: x, y: y };
    }

    function onInside(container, loop) {
        var inside = container.path.IsPointInside(loop.x, loop.y);
        if (inside !== true && inside !== false && inside !== 1 && inside !== 0) {
            fail("CorelDRAW could not verify which paths are inside the cut.");
        }
        return Number(inside) === 1;
    }

    function crosses(a, b) {
        var intersects = a.curve.IntersectsWith(b.curve);
        if (intersects !== true && intersects !== false && intersects !== 1 && intersects !== 0) {
            fail("CorelDRAW could not verify that the cut paths are separate.");
        }
        return Number(intersects) === 1;
    }

    function exteriorLoops(shape, work) {
        var paths = subpaths(shape);
        var loops = paths.map(function (path) {
            if (!closed(path)) fail("CorelDRAW returned an open boundary. Simplify the artwork.");
            var copy = work.CreateCurve(path.GetCopy());
            copy.Outline.SetNoOutline();
            return readLoop(copy);
        });
        return loops.filter(function (loop) {
            return !loops.some(function (other) {
                if (other === loop || !boxesMeet(loop.box, other.box)) return false;
                if (crosses(loop, other)) fail("The boundary touches or crosses itself. Try a slightly different margin.");
                return onInside(other, loop);
            });
        });
    }

    function boundary(shapes, margin) {
        if (!shapes.length) fail("The selection has no traceable artwork.");
        var range = host.CreateShapeRange();
        var left = Infinity;
        var bottom = Infinity;
        shapes.forEach(function (shape) {
            var box = bounds(shape);
            left = Math.min(left, box[0]);
            bottom = Math.min(bottom, box[1]);
            range.Add(shape);
        });
        // The bias point must be outside the artwork to request the exterior boundary.
        var result = range.CreateBoundary(left - margin, bottom - margin, true, false);
        if (!result) fail("CorelDRAW could not create a common boundary.");
        return result;
    }

    function flatten(shapes, depth, visit) {
        if (depth > 50) fail("The artwork contains too many levels of nested groups.");
        shapes.forEach(function (shape) {
            if (Number(shape.Type) === GROUP) {
                if (Number(shape.Effects.Count) !== 0) fail("Convert group effects to ordinary artwork first.");
                flatten(items(shape.Shapes), depth + 1, visit);
            } else {
                visit(shape);
            }
        });
    }

    function verifiedCopy(source, work, tolerance) {
        var copy = source.CopyToLayer(work);
        if (!copy || shapeID(copy) === shapeID(source) || !sameBounds(bounds(source), bounds(copy), tolerance)) {
            fail("CorelDRAW could not copy the selected artwork at its original position.");
        }
        return copy;
    }

    function vectorShapes(sources, work, tolerance, paint) {
        var result = [];
        flatten(sources, 0, function (source) {
            if (Number(source.Type) === BITMAP) fail("Use Sticker Cut Contour - Raster for a bitmap.");
            if (Number(source.Effects.Count) !== 0) fail("Convert live effects to ordinary artwork first.");
            var copy = verifiedCopy(source, work, tolerance);
            if (Number(copy.Type) !== CURVE) copy.ConvertToCurves();
            var paths = subpaths(copy);
            var allClosed = paths.every(closed);
            // CorelDRAW's boundary follows centerlines. Include the actual visible stroke geometry.
            var hasStroke = Number(copy.Outline.Type) !== 0 && Number(copy.Outline.Width) > 0;
            if (!allClosed && (!hasStroke || Number(copy.Fill.Type) !== 0 || paths.some(closed))) {
                fail("Close filled or mixed open and closed curves before making their sticker outline.");
            }
            if (hasStroke) {
                var copyID = shapeID(copy);
                var stroke = copy.Outline.ConvertToObject();
                if (!stroke) fail("CorelDRAW could not convert a visible stroke.");
                flatten([stroke], 0, function (part) {
                    if (!subpaths(part).every(closed)) fail("CorelDRAW returned an open stroke outline.");
                    result.push(part);
                });
                // With no fill, CorelDRAW replaces the scratch object with the stroke geometry.
                if (shapeID(stroke) === copyID) return;
            }
            if (allClosed) {
                copy.Fill.ApplyUniformFill(paint);
                copy.Outline.SetNoOutline();
                result.push(copy);
            }
        });
        return result;
    }

    function rasterShapes(source, work, tolerance) {
        var copy = verifiedCopy(source, work, tolerance);
        // PowerTRACE logo mode. Keep the imported bitmap and remove only the detected background.
        var trace = copy.Bitmap.Trace(2, -1, 85, 99, 0, 0, false, TRACE_REMOVE_BACKGROUND, false);
        if (!trace) fail("PowerTRACE could not start on the selected bitmap.");
        var result = [];
        flatten(items(trace.Finish()), 0, function (shape) {
            if (Number(shape.Type) !== CURVE) fail("PowerTRACE did not return vector artwork.");
            result.push(shape);
        });
        if (!result.length) fail("PowerTRACE found no foreground. Use transparency or a contrasting background.");
        return result;
    }

    function expand(loop, offset, paint) {
        var control = loop.shape;
        control.Fill.ApplyUniformFill(paint);
        var effect = control.CreateContour(1, offset, 1, 0, paint, paint, paint, 0, 0, 0, 2, 0);
        if (!effect) fail("CorelDRAW could not make the outside offset.");
        var detached = items(effect.Separate()).filter(function (shape) { return shapeID(shape) !== shapeID(control); });
        var result = [];
        flatten(detached, 0, function (shape) {
            if (!subpaths(shape).every(closed)) fail("CorelDRAW returned an open outside offset.");
            shape.Outline.SetNoOutline();
            result.push(shape);
        });
        if (!result.length || !result.some(function (shape) {
            var b = bounds(shape);
            return b[0] < loop.box[0] && b[1] < loop.box[1] && b[2] > loop.box[2] && b[3] > loop.box[3];
        })) fail("The generated offset did not enclose the artwork.");
        return result;
    }

    function findCutLayer(page) {
        var layers = items(page.Layers).filter(function (layer) {
            return String(layer.Name).toLowerCase() === CUT_LAYER.toLowerCase();
        });
        if (layers.length > 1) fail("Give duplicate layers named " + CUT_LAYER + " different names.");
        if (layers.length && (!layers[0].Visible || !layers[0].Editable)) {
            fail("Show and unlock the " + CUT_LAYER + " layer.");
        }
        return layers[0];
    }

    function verifyNoExistingCut(loops, existing, tolerance) {
        existing.forEach(function (shape) {
            var oldBounds = bounds(shape);
            loops.forEach(function (loop) {
                if (!boxesMeet(loop.box, oldBounds)) return;
                var old = readLoop(shape);
                if (sameBounds(loop.box, old.box, tolerance) || crosses(loop, old) ||
                    onInside(loop, old) || onInside(old, loop)) {
                    fail("An existing cut overlaps this sticker. Remove it or move the artwork before rerunning.");
                }
            });
        });
    }

    function spotMatches(color) {
        return Number(color.IsSpot) === 1 && String(color.Name) === CUT_SPOT_NAME;
    }

    var manualSpot = false;

    function cutColor() {
        if (!CUT_SPOT_NAME) return host.CreateRGBColor(255, 0, 255);
        var palettes = items(host.Palettes);
        for (var i = 0; i < palettes.length; i++) {
            var colors = typeof palettes[i].Colors === "function" ? palettes[i].Colors() : palettes[i].Colors;
            if (!colors) {
                if (String(palettes[i].Name).toLowerCase().indexOf("roland") !== -1) manualSpot = true;
                continue;
            }
            var match = items(colors).filter(spotMatches)[0];
            if (match) {
                manualSpot = false;
                return match;
            }
        }
        if (manualSpot) return host.CreateRGBColor(255, 0, 255);
        fail("Open a palette containing the exact spot swatch " + CUT_SPOT_NAME + ".");
    }

    var restore, work, destination, originalIDs, createdDestination = false;
    try {
        if (!Number(host.Documents.Count)) fail("Open a drawing first.");
        if (typeof OFFSET_MM !== "number" || !isFinite(OFFSET_MM) || OFFSET_MM < 0) {
            fail("Set OFFSET_MM to a finite, nonnegative number.");
        }
        var sources = items(host.ActiveSelectionRange);
        if (TRACE_BITMAP ? sources.length !== 1 || Number(sources[0].Type) !== BITMAP : !sources.length) {
            fail(TRACE_BITMAP ? "Select exactly one imported bitmap." : "Select one or more vector objects.");
        }
        restore = host.CreateShapeRange();
        sources.forEach(function (shape) {
            if (String(shape.Layer.Name).toLowerCase() === CUT_LAYER.toLowerCase()) {
                fail("Select the artwork to outline. Deselect existing cut lines.");
            }
            restore.Add(shape);
        });

        var doc = host.ActiveDocument;
        var page = doc.ActivePage || host.ActivePage;
        var offset = Number(host.ConvertUnits(OFFSET_MM, MILLIMETERS, doc.Unit));
        var margin = Number(host.ConvertUnits(1, MILLIMETERS, doc.Unit));
        var stroke = margin / 10;
        var tolerance = margin / 200;
        if (!isFinite(offset) || offset < 0 || (OFFSET_MM > 0 && offset === 0) || !isFinite(margin) || margin <= 0) {
            fail("CorelDRAW could not convert the millimeter settings.");
        }
        var paint = host.CreateRGBColor(0, 0, 0);
        var cutPaint = cutColor();
        var solid = host.OutlineStyles.Item(0);
        destination = findCutLayer(page);
        var existing = destination ? items(destination.Shapes) : [];
        originalIDs = Object.create(null);
        existing.forEach(function (shape) { originalIDs[shapeID(shape)] = true; });

        doc.BeginCommandGroup(COMMAND);
        try {
            work = page.CreateLayer("__Sticker contour " + new Date().getTime());
            var artwork = TRACE_BITMAP ? rasterShapes(sources[0], work, tolerance) :
                vectorShapes(sources, work, tolerance, paint);
            var loops = exteriorLoops(boundary(artwork, margin), work);
            if (offset && loops.length) {
                var expanded = [];
                loops.forEach(function (loop) {
                    expanded = expanded.concat(expand(loop, offset, paint));
                });
                loops = exteriorLoops(boundary(expanded, margin), work);
            }
            if (!loops.length) fail("No closed outside cut paths were found.");
            verifyNoExistingCut(loops, existing, tolerance);

            if (!destination) {
                destination = page.CreateLayer(CUT_LAYER);
                createdDestination = true;
            }
            var cuts = host.CreateShapeRange();
            loops.forEach(function (loop) {
                var cut = destination.CreateCurve(loop.curve);
                if (!sameBounds(readLoop(cut).box, loop.box, tolerance)) {
                    fail("The cut path changed size or position when copied.");
                }
                cut.Fill.ApplyNoFill();
                cut.Outline.Color.CopyAssign(cutPaint);
                cut.Outline.Style = solid;
                cut.Outline.Width = stroke;
                if (Number(cut.Fill.Type) !== 0 || !(Number(cut.Outline.Width) > 0) ||
                    (CUT_SPOT_NAME && !manualSpot && !spotMatches(cut.Outline.Color))) {
                    fail("CorelDRAW could not apply the cut line style.");
                }
                cuts.Add(cut);
            });
            work.Delete();
            work = null;
            cuts.CreateSelection();
        } catch (error) {
            var cleanupFailed = false;
            try {
                if (createdDestination) destination.Delete();
                else if (destination) items(destination.Shapes).forEach(function (shape) {
                    if (!originalIDs[shapeID(shape)]) shape.Delete();
                });
            } catch (_) { cleanupFailed = true; }
            try { if (work) work.Delete(); } catch (_) { cleanupFailed = true; }
            try { restore.CreateSelection(); } catch (_) { cleanupFailed = true; }
            if (cleanupFailed) fail(String(error.message || error) + "\nUse Undo to remove any partial changes.");
            throw error;
        } finally {
            doc.EndCommandGroup();
        }
        alert(loops.length + " closed exterior cut " + (loops.length === 1 ? "path" : "paths") +
            " on " + CUT_LAYER + ".\nOutside margin " + OFFSET_MM + " mm." +
            (manualSpot ? "\nApply the Roland " + CUT_SPOT_NAME + " spot swatch to the selected cut paths manually before output." : ""));
    } catch (error) {
        alert(COMMAND + " stopped.\n\n" + String(error.message || error));
    }
}());
