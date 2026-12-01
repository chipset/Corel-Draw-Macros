/* CorelDRAW Mac: select one object with a live, outside, one-step contour.
 * Separates the contour, then uses it to trim the nearest overlapping object
 * behind the control object on the SAME layer. Deletes the detached contour
 * only after all trims succeed; keeps the control and trimmed background.
 * Does not save. Changes use one named undo group. See ../CONTOUR-TRIM.md.
 */
(function () {
    "use strict";
    var LIMIT = 10000;
    var editing = false;

    function fail(message) { throw new Error(message); }
    function id(shape) {
        var value = Number(shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("Cannot identify an object safely.");
        return value;
    }
    function basicVector(shape) { return [1, 2, 3, 4].indexOf(Number(shape.Type)) >= 0; }
    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        for (var i = 0; i < box.length; i++) {
            if (!isFinite(box[i])) fail("Cannot read object bounds safely.");
        }
        if (box[2] < box[0] || box[3] < box[1]) fail("Invalid object bounds.");
        return box;
    }
    function overlaps(a, b) {
        return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    }

    try {
        if (!host.Documents.Count) fail("Open a drawing first.");
        var selection = host.ActiveSelectionRange;
        var count = Number(selection.Count);
        if (count < 1 || count > 2) {
            fail("Select one object with a live contour, optionally with its own contour also selected.");
        }
        var selected = [], owner = null, contourEffect = null;
        for (var i = 1; i <= count; i++) {
            var item = selection.Item(i);
            selected.push(item);
            var effects = item.Effects;
            if (Number(effects.Count) > LIMIT) fail("Too many effects.");
            for (var j = 1; j <= effects.Count; j++) {
                var effect = effects.Item(j);
                if (Number(effect.Type) === 6) { // cdrContour
                    if (contourEffect) fail("Select an object with exactly one live contour.");
                    owner = item;
                    contourEffect = effect;
                }
            }
        }
        if (!owner) fail("No live contour found. Select the original text/object, before breaking its contour apart.");
        if (!basicVector(owner) && Number(owner.Type) !== 6) fail("Ungroup the foreground object first.");
        if (owner.Locked) fail("Unlock the foreground object first.");
        if (Number(owner.Effects.Count) !== 1) fail("The foreground must have only its contour effect.");
        var contour = contourEffect.Contour;
        if (Number(contour.Direction) !== 1 || Number(contour.Steps) !== 1) {
            fail("Use an outside contour with one step.");
        }
        var ownerID = id(owner), liveGroup = contour.ContourGroup, groupID = id(liveGroup);
        for (var s = 0; s < selected.length; s++) {
            var selectedID = id(selected[s]);
            if (selectedID !== ownerID && selectedID !== groupID) {
                fail("Select only the foreground object and its own contour, not the background.");
            }
        }

        var layer = owner.Layer;
        if (layer.Editable === false) fail("Make the foreground layer editable first.");
        var siblings = layer.Shapes;
        if (Number(siblings.Count) > LIMIT) fail("This layer has too many objects; move the artwork to a simpler layer.");
        var ownerIndex = 0;
        for (var p = 1; p <= siblings.Count; p++) {
            if (id(siblings.Item(p)) === ownerID) { ownerIndex = p; break; }
        }
        if (!ownerIndex) fail("The foreground is inside a group. Ungroup it first.");

        // Layer.Shapes is front-to-back. Capture target BEFORE separation changes indices.
        var contourBounds = bounds(liveGroup), target = null;
        for (var b = ownerIndex + 1; b <= siblings.Count; b++) {
            var candidate = siblings.Item(b);
            if (id(candidate) === groupID) continue;
            if (overlaps(contourBounds, bounds(candidate))) { target = candidate; break; }
        }
        if (!target) fail("No overlapping object behind the contour was found on the same layer.");
        if (target.Locked) fail("The object behind is locked. Unlock it first.");
        if (!target.Selectable) fail("The object behind is hidden or not selectable. Make it selectable before trimming.");
        if (!basicVector(target)) {
            fail("The object behind must be a rectangle, ellipse, curve or polygon. " +
                "Ungroup vector backgrounds or trace bitmap backgrounds first.");
        }
        if (Number(target.Effects.Count) !== 0) fail("The object behind has live effects. Prepare a plain vector background first.");
        var targetID = id(target);
        var document = host.ActiveDocument;
        document.BeginCommandGroup("Break Contour and Trim Behind");
        editing = true;
        try {
            var detached = contourEffect.Separate();
            if (!detached || !Number(detached.Count)) fail("No detached contour objects were returned.");
            var cutters = [], cleanupRoots = [], seen = {}, visited = 0;
            function collect(shape, depth) {
                if (++visited > LIMIT || depth > 100) fail("The detached contour is too complex.");
                var shapeID = id(shape);
                if (shapeID === ownerID) fail("A detached contour group contains the foreground unexpectedly.");
                if (shapeID === targetID) fail("Separation returned the background unexpectedly.");
                if (seen[shapeID]) fail("Repeated detached contour object.");
                seen[shapeID] = true;
                if (Number(shape.Type) === 7) { // contour output may be a group
                    var children = shape.Shapes;
                    if (Number(children.Count) > LIMIT) fail("Too many contour parts.");
                    for (var c = 1; c <= children.Count; c++) collect(children.Item(c), depth + 1);
                } else {
                    if (!basicVector(shape)) fail("The detached contour is not a basic vector.");
                    cutters.push(shape);
                }
            }
            if (Number(detached.Count) > LIMIT) fail("Too many detached contour objects.");
            for (var d = 1; d <= detached.Count; d++) {
                var root = detached.Item(d);
                if (id(root) === ownerID) continue;
                collect(root, 0);
                cleanupRoots.push(root);
            }
            if (!cutters.length) fail("No usable detached contour was returned.");
            for (var k = 0; k < cutters.length; k++) {
                // Cutter.Trim(target, LeaveSource, LeaveTarget): keep cutter, replace target.
                target = cutters[k].Trim(target, true, false);
                if (!target) fail("Trim returned no resulting background object.");
            }
            // Delete whole detached groups (or individual roots), after every trim succeeds.
            // Snapshot above avoids changed collection indices and leaves no empty contour groups.
            for (var r = 0; r < cleanupRoots.length; r++) cleanupRoots[r].Delete();
            target.CreateSelection();
        } finally {
            document.EndCommandGroup();
        }
    } catch (error) {
        alert("Break Contour and Trim Behind stopped.\n\n" + String(error.message || error) +
            (editing ? "\n\nInspect the drawing. If this run changed it, Undo 'Break Contour and Trim Behind' " +
                "before retrying. Check the Undo action name first." : ""));
    }
}());
