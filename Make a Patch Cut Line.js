/* CorelDRAW for Mac. Select one closed outline of the patch with the Pick tool.
 * The macro makes one solid, unfilled outside cut path on its own layer.
 */
(function () {
    "use strict";

    var OFFSET_MM = 2;
    var STROKE_MM = 0.1;
    var STROKE_RGB = [255, 0, 0];
    var CUT_LAYER = "Patch Cut Lines";

    var COMMAND = "Make a Patch Cut Line";
    var MILLIMETERS = 3;
    var CURVE = 3;
    var GROUP = 7;

    function fail(message) {
        throw new Error(message);
    }

    function id(shape) {
        var value = Number(shape && shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("CorelDRAW could not identify an object.");
        return value;
    }

    function indexShapes(layer) {
        var index = {};
        var shapes = layer.Shapes;
        for (var i = 1; i <= shapes.Count; i++) {
            var shape = shapes.Item(i);
            index[id(shape)] = shape;
        }
        return index;
    }

    function newShapes(layer, before) {
        var current = indexShapes(layer);
        return Object.keys(current).filter(function (key) { return !before[key]; })
            .map(function (key) { return current[key]; });
    }

    function findCutLayer(page, cutName) {
        var result = null;
        for (var i = 1; i <= page.Layers.Count; i++) {
            var layer = page.Layers.Item(i);
            if (String(layer.Name).toLowerCase() !== CUT_LAYER.toLowerCase()) continue;
            if (result) fail("More than one layer is named “" + CUT_LAYER + "”. Give them distinct names.");
            result = layer;
        }
        if (result) {
            if (result.Editable === false || result.Visible === false) {
                fail("Show and unlock the “" + CUT_LAYER + "” layer first.");
            }
            var shapes = result.Shapes;
            for (var j = 1; j <= shapes.Count; j++) {
                if (String(shapes.Item(j).Name) === cutName) {
                    fail("A cut line already exists for this boundary. Remove it before regenerating.");
                }
            }
        }
        return result;
    }

    function isSingleClosedPath(curve) {
        var paths = curve && curve.SubPaths;
        return paths && Number(paths.Count) === 1 && Number(paths.Item(1).Closed) === 1;
    }

    function closedCurve(shape, message) {
        var curve = shape && shape.Curve;
        if (!isSingleClosedPath(curve)) fail(message);
        return curve;
    }

    function onlyCurve(shape) {
        while (Number(shape.Type) === GROUP) {
            if (Number(shape.Shapes.Count) !== 1) fail("The offset produced more than one cut path.");
            shape = shape.Shapes.Item(1);
        }
        if (Number(shape.Type) !== CURVE) fail("The offset did not produce a cut curve.");
        return shape;
    }

    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!box.every(isFinite) || box[2] <= box[0] || box[3] <= box[1]) {
            fail("The patch boundary must enclose a nonempty area.");
        }
        return box;
    }

    function sameBounds(first, second, tolerance) {
        return first.every(function (value, index) { return Math.abs(value - second[index]) <= tolerance; });
    }

    function matchingExistingCut(shapes, newBox, tolerance) {
        return Object.keys(shapes).some(function (key) {
            var shape = shapes[key];
            return Number(shape.Type) === CURVE && isSingleClosedPath(shape.Curve) &&
                sameBounds(newBox, bounds(shape), tolerance);
        });
    }

    function deleteAdded(layer, before) {
        newShapes(layer, before).forEach(function (shape) { shape.Delete(); });
    }

    var recovery = "";
    try {
        if (!host.Documents.Count) fail("Open a drawing first.");
        if (!isFinite(OFFSET_MM) || OFFSET_MM <= 0 || !isFinite(STROKE_MM) || STROKE_MM <= 0) {
            fail("Set OFFSET_MM and STROKE_MM to positive numbers.");
        }
        var selection = host.ActiveSelectionRange;
        if (Number(selection.Count) !== 1) fail("Select one closed patch boundary with the Pick tool.");

        var source = selection.Item(1);
        var type = Number(source.Type);
        var sourceID = id(source);
        var sourceLayer = source.Layer;
        if ([1, 2, CURVE, 4].indexOf(type) === -1) {
            fail("Select a rectangle, ellipse, polygon, or a single closed curve for the patch boundary.");
        }
        if (source.Locked || sourceLayer.Editable === false) fail("Unlock the selected boundary and its layer.");
        if (Number(source.Effects.Count) !== 0) fail("Choose a plain boundary without live effects.");
        if (String(sourceLayer.Name).toLowerCase() === CUT_LAYER.toLowerCase()) {
            fail("Select the patch boundary on the artwork layer.");
        }
        var sourceBefore = indexShapes(sourceLayer);
        if (!sourceBefore[sourceID]) fail("Select a top-level boundary outside any group.");
        var closedMessage = "Use a single closed boundary without holes or disconnected pieces.";
        if (type === CURVE) closedCurve(source, closedMessage);

        var page = host.ActivePage;
        var document = host.ActiveDocument;
        var cutName = "Patch Cut Line for " + sourceID;
        var destination = findCutLayer(page, cutName);
        var destinationBefore = destination ? indexShapes(destination) : {};
        var offset = Number(host.ConvertUnits(OFFSET_MM, MILLIMETERS, document.Unit));
        var stroke = Number(host.ConvertUnits(STROKE_MM, MILLIMETERS, document.Unit));
        if (!isFinite(offset) || offset <= 0 || !isFinite(stroke) || stroke <= 0) {
            fail("CorelDRAW could not convert the configured offset or stroke width.");
        }
        var rgb = host.CreateRGBColor(STROKE_RGB[0], STROKE_RGB[1], STROKE_RGB[2]);
        var solid = host.OutlineStyles.Item(0); // CorelDRAW reserves style zero for a solid stroke.
        var createdLayer = false;

        document.BeginCommandGroup(COMMAND);
        try {
            var temporary = source.Duplicate(0, 0);
            var temporaryID = id(temporary);
            if (sourceBefore[temporaryID]) fail("CorelDRAW did not create a separate boundary copy.");
            if (type !== CURVE) temporary.ConvertToCurves();
            temporaryID = id(temporary);
            if (sourceBefore[temporaryID]) fail("CorelDRAW could not isolate the temporary boundary.");
            closedCurve(temporary, closedMessage);
            var originalBox = bounds(temporary);

            // Outside, one step, rounded exterior corners. Pass all arguments for the Mac bridge.
            var effect = temporary.CreateContour(1, offset, 1, 0, rgb, rgb, rgb, 0, 0, 0, 2, 0);
            if (!effect || !effect.Contour || !effect.Contour.ContourGroup) {
                fail("CorelDRAW could not create the outside contour.");
            }
            var detached = effect.Separate();
            if (!detached || !Number(detached.Count)) fail("CorelDRAW could not separate the outside contour.");
            var results = newShapes(sourceLayer, sourceBefore)
                .filter(function (shape) { return id(shape) !== temporaryID; });
            if (results.length !== 1) fail("The offset must produce exactly one cut path.");
            var candidate = onlyCurve(results[0]);
            var path = closedCurve(candidate, "The offset produced an open or compound cut path. Simplify the boundary.");
            var outsideBox = bounds(candidate);
            if (!(outsideBox[0] < originalBox[0] && outsideBox[1] < originalBox[1] &&
                  outsideBox[2] > originalBox[2] && outsideBox[3] > originalBox[3])) {
                fail("The resulting path does not surround the patch boundary.");
            }

            if (!destination) {
                destination = page.CreateLayer(CUT_LAYER);
                if (!destination) fail("CorelDRAW did not return the new cut layer.");
                createdLayer = true;
            }
            var cut = destination.CreateCurve(path);
            closedCurve(cut, "CorelDRAW did not copy the complete closed cut path.");
            var cutBox = bounds(cut);
            var tolerance = Math.max(offset / 1000, 1e-9);
            if (!sameBounds(outsideBox, cutBox, tolerance)) {
                fail("The cut curve changed size or position when copied.");
            }
            cut.Fill.ApplyNoFill();
            cut.Outline.Color.CopyAssign(rgb);
            cut.Outline.Style = solid;
            cut.Outline.Width = stroke;
            // Compare these after styling so identical runs use the same bounds even if the stroke affects them.
            if (matchingExistingCut(destinationBefore, bounds(cut), tolerance)) {
                fail("A closed curve of the same size and position already exists on “" + CUT_LAYER +
                    "”. Review the existing cut before trying again.");
            }
            try { cut.Name = cutName; } catch (_) { /* Some Mac builds cannot set shape names. */ }
            deleteAdded(sourceLayer, sourceBefore);
            cut.CreateSelection();
        } catch (error) {
            try {
                if (createdLayer) destination.Delete();
                else if (destination) deleteAdded(destination, destinationBefore);
            } catch (_) {
                recovery = "\n\nReview the artwork and check the Undo action before retrying.";
            }
            try {
                deleteAdded(sourceLayer, sourceBefore);
            } catch (_) {
                recovery = "\n\nReview the artwork and check the Undo action before retrying.";
            }
            throw error;
        } finally {
            document.EndCommandGroup();
        }
    } catch (error) {
        alert(COMMAND + " stopped.\n\n" + String(error.message || error) + recovery);
    }
}());
