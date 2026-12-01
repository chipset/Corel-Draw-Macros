/* CorelDRAW for Mac. Select the artwork and run to see engraving checks. */
(function () {
    "use strict";

    // Set either expected dimension in mm, or leave null to measure only.
    var EXPECTED_WIDTH_MM = null;
    var EXPECTED_HEIGHT_MM = null;
    var TOLERANCE_MM = 0.1;

    // These checks are shared by the standalone checker and SVG exporter.
    function inspectSelection(document, range) {
        var findings = [], findingCount = 0, shapeCount = 0, segmentsLeft = 20000;
        var seenShapes = Object.create(null), checkedSegments = Object.create(null);
        var scanLimited = false;

        function flag(message) {
            findingCount++;
            if (findings.length < 12) findings.push("• " + message);
        }

        function readable(value, property) {
            try { return value[property]; } catch (error) { return undefined; }
        }

        function finite(value) {
            return typeof value === "number" && isFinite(value);
        }

        function point(x, y) {
            if (!finite(x) || !finite(y)) throw new Error("Unreadable point");
            return x + "," + y;
        }

        function segmentSignature(segment) {
            try {
                var type = segment.Type;
                if (type !== 0 && type !== 1) return null;
                var first = segment.StartNode, last = segment.EndNode;
                var start = point(first.PositionX, first.PositionY);
                var end = point(last.PositionX, last.PositionY);
                var forward = start + ";" + end, reverse = end + ";" + start;
                if (type === 0 && start === end) return "";
                if (type === 1) { // cdrCurveSegment
                    var control1 = point(segment.StartingControlPointX, segment.StartingControlPointY);
                    var control2 = point(segment.EndingControlPointX, segment.EndingControlPointY);
                    forward = [start, control1, control2, end].join(";");
                    reverse = [end, control2, control1, start].join(";");
                }
                return type + ":" + (forward < reverse ? forward : reverse);
            } catch (error) {
                return null;
            }
        }

        function inspectCurve(shape, type, label) {
            var openCount = 0, duplicateCount = 0, firstMatch, unreadable = false;
            try {
                var subpaths = (type === 3 ? shape.Curve : shape.DisplayCurve).SubPaths;
                if (!subpaths || !finite(subpaths.Count) || subpaths.Count < 1) {
                    throw new Error("Unreadable subpaths");
                }
                for (var i = 1; i <= subpaths.Count; i++) {
                    if (segmentsLeft <= 0) { scanLimited = true; break; }
                    segmentsLeft--;
                    var subpath = subpaths.Item(i);
                    var closed = subpath.Closed;
                    if (closed === false) openCount++;
                    else if (closed !== true) throw new Error("Unreadable closed state");
                    var segments = subpath.Segments;
                    if (!segments || !finite(segments.Count)) throw new Error("Unreadable segments");
                    for (var j = 1; j <= segments.Count; j++) {
                        if (segmentsLeft <= 0) { scanLimited = true; break; }
                        segmentsLeft--;
                        var key = segmentSignature(segments.Item(j));
                        if (key === null) unreadable = true;
                        if (!key) continue;
                        if (checkedSegments[key]) {
                            duplicateCount++;
                            if (!firstMatch) firstMatch = checkedSegments[key];
                        } else {
                            checkedSegments[key] = label;
                        }
                    }
                }
            } catch (error) {
                unreadable = true;
            }
            if (unreadable) flag(label + " has vector geometry that could not be checked completely.");
            if (openCount) flag(label + " has " + openCount + " open subpath(s).");
            if (duplicateCount) {
                flag(label + " has " + duplicateCount + " segment(s) coinciding with " +
                    firstMatch + (duplicateCount > 1 ? " or another checked segment." : "."));
            }
        }

        function walk(collection, prefix, depth) {
            if (!collection || !finite(collection.Count)) {
                flag(prefix + ": contained objects could not be checked.");
                return;
            }
            if (depth > 50) { scanLimited = true; return; }
            for (var i = 1; i <= collection.Count; i++) {
                if (shapeCount >= 3000) { scanLimited = true; return; }
                var shape = collection.Item(i);
                shapeCount++;
                var id = readable(shape, "StaticID");
                if (finite(id) && id > 0) {
                    if (seenShapes[id]) continue;
                    seenShapes[id] = true;
                }
                var name = readable(shape, "Name"), label = prefix + "." + i;
                if (typeof name === "string" && name.trim()) {
                    label += ' "' + name.replace(/\s+/g, " ").slice(0, 50) + '"';
                }
                var type = Number(shape.Type);
                if (type === 5) flag(label + " contains a bitmap that will engrave as an image.");
                if (type === 1 || type === 2 || type === 3 || type === 4) inspectCurve(shape, type, label);
                if (type === 7) walk(readable(shape, "Shapes"), label, depth + 1);
                var clip = readable(shape, "PowerClip");
                if (clip) walk(readable(clip, "Shapes"), label + " PowerClip", depth + 1);
            }
        }

        function compare(label, actual, expected) {
            if (expected === null) return;
            if (!finite(expected) || expected <= 0) throw new Error(label + " target must be a positive number or null.");
            if (Math.abs(actual - expected) > TOLERANCE_MM) {
                flag("Selection " + label + " differs from " + expected.toFixed(2) +
                    " mm by more than " + TOLERANCE_MM + " mm.");
            }
        }

        var width = Number(host.ConvertUnits(range.SizeWidth, document.Unit, 3)); // cdrMillimeter
        var height = Number(host.ConvertUnits(range.SizeHeight, document.Unit, 3));
        if (!finite(width) || !finite(height) || width < 0 || height < 0) {
            throw new Error("The selected artwork dimensions could not be read.");
        }
        if (!finite(TOLERANCE_MM) || TOLERANCE_MM < 0) throw new Error("TOLERANCE_MM must be zero or more.");
        compare("width", width, EXPECTED_WIDTH_MM);
        compare("height", height, EXPECTED_HEIGHT_MM);
        walk(range, "Object", 0);
        if (scanLimited) flag("The scan reached its artwork limit. Check smaller selections for full coverage.");
        if (findingCount > findings.length) findings.push("• " + (findingCount - findings.length) + " additional finding(s).");
        var message = "Selection measures " + width.toFixed(2) + " × " + height.toFixed(2) + " mm\n" +
            (findingCount ? "\nFindings (" + findingCount + ")\n" + findings.join("\n") :
                "\nNo findings in the selected artwork.") +
            "\n\nPath checks cover rectangles, ellipses, curves and polygons. " +
            "Duplicate detection compares exact straight and Bézier segments with readable geometry. " +
            "Partial overlaps and differently split paths require manual inspection." +
            (EXPECTED_WIDTH_MM === null && EXPECTED_HEIGHT_MM === null ?
                "\nSet EXPECTED_WIDTH_MM or EXPECTED_HEIGHT_MM in the script to compare against a target." : "");
        return { width: width, height: height, message: message };
    }

    try {
        if (!host.Documents.Count) throw new Error("Open a drawing first.");
        var selection = host.ActiveSelectionRange;
        if (!selection.Count) throw new Error("Select the artwork with the Pick tool.");
        var document = host.ActiveDocument;
        var report = inspectSelection(document, selection);
        alert("Check Artwork Before Engraving\n\n" + report.message);
    } catch (error) {
        alert("Check Artwork Before Engraving stopped.\n\n" + String(error.message || error));
    }
}());
