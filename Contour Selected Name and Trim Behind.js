/* CorelDRAW for Mac. Select one editable name above a vector on the same layer.
 * Creates an outside, one-step, 1 pt contour, then separates it and trims the
 * nearest overlapping vector behind the name. Keeps the text editable.
 */
(function () {
    "use strict";
    var NAME = "Contour Selected Name and Trim Behind";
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

    function findOwnerIndex(siblings, ownerID) {
        if (Number(siblings.Count) > LIMIT) fail("This layer has too many objects; move the artwork to a simpler layer.");
        for (var i = 1; i <= siblings.Count; i++) {
            if (id(siblings.Item(i)) === ownerID) return i;
        }
        fail("The foreground is inside a group. Ungroup it first.");
    }

    function outsideContour(effect) {
        var contour = effect && effect.Contour;
        if (!contour) fail("CorelDRAW did not return a live contour.");
        if (Number(contour.Direction) !== 1 || Number(contour.Steps) !== 1) {
            fail("Use an outside contour with one step.");
        }
        return contour;
    }

    try {
        if (!host.Documents.Count) fail("Open a drawing first.");
        var selection = host.ActiveSelectionRange;
        var owner = Number(selection.Count) === 1 ? selection.Item(1) : null;
        if (!owner || Number(owner.Type) !== 6 || !String(owner.Text.Story.Text).trim()) {
            fail("Use the Pick tool to select one nonempty editable text object.");
        }
        if (owner.Locked) fail("Unlock the foreground object first.");

        var effects = owner.Effects;
        var effectCount = Number(effects.Count);
        var contourEffect = effectCount === 1 ? effects.Item(1) : null;
        if (effectCount !== 0 && (!contourEffect || Number(contourEffect.Type) !== 6)) {
            fail("The foreground may have only one live contour and no other effects.");
        }

        var ownerID = id(owner);
        var layer = owner.Layer;
        if (layer.Editable === false) fail("Make the foreground layer editable first.");
        var siblings = layer.Shapes;
        var ownerIndex = findOwnerIndex(siblings, ownerID);
        var contour = contourEffect ? outsideContour(contourEffect) : null;
        var document = host.ActiveDocument;
        var width, white;
        if (!contour) {
            width = Number(host.ConvertUnits(2, 14, document.Unit)); // cdrPoint
            if (!isFinite(width) || width <= 0) fail("CorelDRAW could not convert the contour width.");
            white = host.CreateRGBColor(255, 255, 255);
        }

        document.BeginCommandGroup(NAME);
        try {
            if (!contour) {
                editing = true;
                // Match Contour Selected Name, including the Mac bridge's optional arguments.
                contourEffect = owner.CreateContour(1, width, 1, 0, white, white, white, 0, 0, 0, 0, 0);
                contour = outsideContour(contourEffect);
                siblings = layer.Shapes;
                ownerIndex = findOwnerIndex(siblings, ownerID);
            }

            var liveGroup = contour.ContourGroup;
            var groupID = id(liveGroup);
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
            editing = true;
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
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (editing ? "\n\nIf this run changed the drawing, check the Undo action name and undo '" +
                NAME + "' before retrying." : ""));
    }
}());
