/* CorelDRAW 2021 for Mac. Select top-level artwork, not the jig guides.
 * Place one plain, unrotated rectangle per position on a JIG SLOTS layer.
 * The guides may be locked. Copies go on JIG SLOT ARTWORK; originals stay put.
 */
(function () {
    "use strict";

    var NAME = "Fill Jig Slots";
    var GUIDE_LAYER = "JIG SLOTS";
    var OUTPUT_LAYER = "JIG SLOT ARTWORK";
    var INSET_MM = 1;
    var MILLIMETERS = 3;
    var RECTANGLE = 1;
    var started = false;
    var output = null;

    function fail(message) { throw new Error(message); }

    function box(object, label) {
        var edges = [Number(object.LeftX), Number(object.BottomY), Number(object.RightX), Number(object.TopY)];
        if (!edges.every(isFinite) || edges[2] <= edges[0] || edges[3] <= edges[1]) {
            fail("Cannot read positive bounds of " + label + ".");
        }
        return { left: edges[0], bottom: edges[1], right: edges[2], top: edges[3],
            width: edges[2] - edges[0], height: edges[3] - edges[1],
            x: (edges[0] + edges[2]) / 2, y: (edges[1] + edges[3]) / 2 };
    }

    function overlaps(a, b) {
        return a.left < b.right && b.left < a.right && a.bottom < b.top && b.bottom < a.top;
    }

    function same(a, b, tolerance) {
        return Math.abs(a.left - b.left) <= tolerance && Math.abs(a.bottom - b.bottom) <= tolerance &&
            Math.abs(a.right - b.right) <= tolerance && Math.abs(a.top - b.top) <= tolerance;
    }

    try {
        if (!host.Documents.Count) fail("Open a jig drawing first.");
        if (typeof INSET_MM !== "number" || !isFinite(INSET_MM) || INSET_MM < 0) {
            fail("Set INSET_MM to a finite, nonnegative number.");
        }
        var document = host.ActiveDocument;
        var page = document.ActivePage;
        var selection = host.ActiveSelectionRange;
        if (!selection || !Number(selection.Count)) fail("Select the artwork to repeat with the Pick tool.");

        var guide = null;
        var layers = page.Layers;
        for (var l = 1; l <= layers.Count; l++) {
            var layer = layers.Item(l);
            if (String(layer.Name) === GUIDE_LAYER) {
                if (guide) fail("Keep exactly one JIG SLOTS layer on the active page.");
                guide = layer;
            }
            if (String(layer.Name) === OUTPUT_LAYER) {
                fail("Remove or rename the existing " + OUTPUT_LAYER + " layer before rerunning.");
            }
        }
        if (!guide || !Number(guide.Shapes.Count)) fail("Put at least one rectangle on a JIG SLOTS layer.");
        var inset = Number(host.ConvertUnits(INSET_MM, MILLIMETERS, document.Unit));
        if (!isFinite(inset) || inset < 0 || (INSET_MM > 0 && inset === 0)) {
            fail("CorelDRAW could not convert INSET_MM to document units.");
        }
        var slots = [];
        var slotIDs = Object.create(null);
        for (var s = 1; s <= guide.Shapes.Count; s++) {
            var frame = guide.Shapes.Item(s);
            if (Number(frame.Type) !== RECTANGLE || Number(frame.RotationAngle) % 360 !== 0) {
                fail("Every JIG SLOTS frame must be an unrotated rectangle.");
            }
            var id = Number(frame.StaticID);
            if (!isFinite(id) || id <= 0 || slotIDs[id]) fail("CorelDRAW could not identify distinct jig slots.");
            slotIDs[id] = true;
            var outer = box(frame, "a jig slot");
            var inner = { left: outer.left + inset, bottom: outer.bottom + inset,
                right: outer.right - inset, top: outer.top - inset };
            inner.width = inner.right - inner.left;
            inner.height = inner.top - inner.bottom;
            inner.x = (inner.left + inner.right) / 2;
            inner.y = (inner.bottom + inner.top) / 2;
            if (!(inner.width > 0 && inner.height > 0)) fail("INSET_MM leaves no usable space in a jig slot.");
            for (var previous = 0; previous < slots.length; previous++) {
                if (overlaps(outer, slots[previous].outer)) fail("JIG SLOTS frames overlap.");
            }
            slots.push({ outer: outer, inner: inner });
        }

        var topLevel = Object.create(null);
        var pageOrder = [];
        for (var p = 1; p <= page.Shapes.Count; p++) {
            var pageShape = page.Shapes.Item(p);
            topLevel[Number(pageShape.StaticID)] = true;
            pageOrder.push(pageShape);
        }
        var selected = Object.create(null);
        var sourceByID = Object.create(null);
        var source = [];
        for (var i = 1; i <= selection.Count; i++) {
            var shape = selection.Item(i);
            var shapeID = Number(shape.StaticID);
            if (!isFinite(shapeID) || shapeID <= 0 || selected[shapeID]) fail("Select distinct artwork objects.");
            selected[shapeID] = true;
            if (slotIDs[shapeID] || String(shape.Layer.Name) === GUIDE_LAYER) fail("Select only artwork, not JIG SLOTS guides.");
            if (!topLevel[shapeID]) fail("Select top-level artwork; select the whole group for grouped artwork.");
            if (shape.Locked || shape.Layer.Editable === false) fail("Unlock the selected artwork and its layer first.");
            var part = { shape: shape, bounds: box(shape, "selected artwork"), id: shapeID };
            sourceByID[shapeID] = part;
            source.push(part);
        }
        // Page objects are topmost first; copy back-to-front to retain stacking.
        var ordered = [];
        for (var order = pageOrder.length - 1; order >= 0; order--) {
            var orderedPart = sourceByID[Number(pageOrder[order].StaticID)];
            if (orderedPart) ordered.push(orderedPart);
        }
        if (ordered.length !== source.length) fail("CorelDRAW could not order all selected artwork on the page.");
        source = ordered;
        var sourceBounds = { left: Infinity, bottom: Infinity, right: -Infinity, top: -Infinity };
        source.forEach(function (part) {
            sourceBounds.left = Math.min(sourceBounds.left, part.bounds.left);
            sourceBounds.bottom = Math.min(sourceBounds.bottom, part.bounds.bottom);
            sourceBounds.right = Math.max(sourceBounds.right, part.bounds.right);
            sourceBounds.top = Math.max(sourceBounds.top, part.bounds.top);
        });
        sourceBounds.width = sourceBounds.right - sourceBounds.left;
        sourceBounds.height = sourceBounds.top - sourceBounds.bottom;
        if (!(sourceBounds.width > 0 && sourceBounds.height > 0)) fail("Selected artwork must have positive width and height.");
        var tolerance = Math.max(0.0001, Math.max(sourceBounds.width, sourceBounds.height) * 0.0001);
        var slotGuide = slots.map(function (slot, index) {
            var x = Number(host.ConvertUnits(slot.outer.x, document.Unit, MILLIMETERS));
            var y = Number(host.ConvertUnits(slot.outer.y, document.Unit, MILLIMETERS));
            if (!isFinite(x) || !isFinite(y)) fail("CorelDRAW could not measure jig slot centers in millimeters.");
            return "Slot " + (index + 1) + ": center " + x.toFixed(2) + ", " + y.toFixed(2) + " mm";
        });

        document.BeginCommandGroup(NAME);
        try {
            started = true;
            output = page.CreateLayer(OUTPUT_LAYER);
            if (!output || String(output.Name) !== OUTPUT_LAYER) fail("CorelDRAW could not create " + OUTPUT_LAYER + ".");
            for (var slotIndex = 0; slotIndex < slots.length; slotIndex++) {
                var target = slots[slotIndex].inner;
                var scale = Math.min(target.width / sourceBounds.width, target.height / sourceBounds.height);
                var desiredWidth = sourceBounds.width * scale;
                var desiredHeight = sourceBounds.height * scale;
                var copies = host.CreateShapeRange();
                source.forEach(function (part) {
                    var copy = part.shape.CopyToLayer(output);
                    if (!copy || Number(copy.StaticID) === part.id ||
                        String(copy.Layer.Name) !== OUTPUT_LAYER || !same(box(copy, "a copied object"), part.bounds, tolerance)) {
                        fail("CorelDRAW could not copy the selected artwork into a jig slot.");
                    }
                    copies.Add(copy);
                });
                copies.SetSize(desiredWidth, desiredHeight);
                var resized = box(copies, "the resized copies");
                copies.Move(target.x - resized.x, target.y - resized.y);
                var placed = box(copies, "the placed copies");
                if (Math.abs(placed.x - target.x) > tolerance || Math.abs(placed.y - target.y) > tolerance ||
                    Math.abs(placed.width - desiredWidth) > tolerance || Math.abs(placed.height - desiredHeight) > tolerance ||
                    placed.left < target.left - tolerance || placed.bottom < target.bottom - tolerance ||
                    placed.right > target.right + tolerance || placed.top > target.top + tolerance) {
                    fail("CorelDRAW could not verify a centered slot fit.");
                }
            }
            if (Number(output.Shapes.Count) !== slots.length * source.length) {
                fail("CorelDRAW did not retain every jig slot copy.");
            }
            source.forEach(function (part) {
                if (!same(box(part.shape, "source artwork"), part.bounds, tolerance)) {
                    fail("The original artwork changed during jig placement.");
                }
            });
        } catch (error) {
            try { if (output) output.Delete(); }
            catch (_) { fail(String(error.message || error) + " Inspect the drawing and Undo " + NAME + "."); }
            throw error;
        } finally {
            document.EndCommandGroup();
        }
        alert("Placed artwork in " + slots.length + " jig " + (slots.length === 1 ? "slot." : "slots.") +
            "\n" + slotGuide.slice(0, 20).join("\n") +
            (slotGuide.length > 20 ? "\n…and " + (slotGuide.length - 20) + " more slots." : ""));
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (started ? "\n\nIf the drawing changed, use Undo " + NAME + "." : ""));
    }
}());
