/* CorelDRAW for Mac.
 * Put one unrotated rectangle on a layer named JIG FRAME on the active page.
 * A top-level rectangle with the object name JIG FRAME also works.
 * Size and position the rectangle for the engraving area and save it in the
 * jig template. You can lock the guide layer to keep it out of the selection.
 * With the Pick tool, select the artwork only and run this script.
 */
(function () {
    "use strict";

    var NAME = "Place Artwork in a Jig";
    var FRAME_NAME = "JIG FRAME";
    var started = false;

    function bounds(object, label) {
        var left = object.LeftX, bottom = object.BottomY;
        var right = object.RightX, top = object.TopY;
        var edges = [left, bottom, right, top];
        for (var i = 0; i < edges.length; i++) {
            if (typeof edges[i] !== "number" || !isFinite(edges[i])) {
                throw new Error("Cannot read the bounds of " + label + ".");
            }
        }

        var width = right - left, height = top - bottom;
        if (width <= 0 || height <= 0 || !isFinite(width) || !isFinite(height)) {
            throw new Error(label + " must have positive width and height.");
        }
        return { width: width, height: height, x: left + width / 2, y: bottom + height / 2 };
    }

    try {
        if (!host.Documents.Count) throw new Error("Open a jig drawing first.");
        var document = host.ActiveDocument;
        var artwork = host.ActiveSelectionRange;
        if (!artwork.Count) throw new Error("Use the Pick tool to select the artwork first.");

        var page = document.ActivePage;
        var guideLayer = null;
        var layers = page.Layers;
        for (var l = 1; l <= layers.Count; l++) {
            var layer = layers.Item(l);
            if (layer.Name !== FRAME_NAME) continue;
            if (guideLayer) throw new Error("Keep exactly one " + FRAME_NAME + " layer on the active page.");
            guideLayer = layer;
        }

        var layerFrame = null;
        if (guideLayer) {
            var guideShapes = guideLayer.Shapes;
            if (Number(guideShapes.Count) !== 1) {
                throw new Error("Put exactly one rectangle on the " + FRAME_NAME + " layer.");
            }
            layerFrame = guideShapes.Item(1);
        }

        var shapes = page.Shapes;
        var topLevel = Object.create(null);
        var namedFrame = null;
        for (var i = 1; i <= shapes.Count; i++) {
            var candidate = shapes.Item(i);
            var id = Number(candidate.StaticID);
            if (isFinite(id) && id > 0) topLevel[id] = true;
            if (candidate.Name === FRAME_NAME) {
                if (namedFrame) throw new Error("Keep exactly one " + FRAME_NAME + " object on the active page.");
                namedFrame = candidate;
            }
        }
        if (layerFrame && namedFrame && Number(layerFrame.StaticID) !== Number(namedFrame.StaticID)) {
            throw new Error("The guide layer and named rectangle designate different " + FRAME_NAME + " objects.");
        }
        var frame = layerFrame || namedFrame;
        if (!frame) throw new Error("Create a layer named " + FRAME_NAME + " and put one rectangle in it.");
        if (Number(frame.Type) !== 1 || Number(frame.RotationAngle) % 360 !== 0) {
            throw new Error(FRAME_NAME + " must be an unrotated rectangle.");
        }
        var frameID = Number(frame.StaticID);
        if (!isFinite(frameID) || frameID <= 0) throw new Error("Cannot identify " + FRAME_NAME + " safely.");
        var target = bounds(frame, FRAME_NAME);

        for (var j = 1; j <= artwork.Count; j++) {
            var item = artwork.Item(j);
            var itemID = Number(item.StaticID);
            var itemLayer = item.Layer;
            if (itemID === frameID || itemLayer.Name === FRAME_NAME) {
                throw new Error("Select only the artwork. Leave " + FRAME_NAME + " out of the selection.");
            }
            if (!topLevel[itemID]) throw new Error("Select top-level artwork on the active page. Select the whole group for grouped artwork.");
            if (item.Locked || itemLayer.Editable === false) {
                throw new Error("Unlock the selected artwork and its layer first.");
            }
        }

        var source = bounds(artwork, "The selected artwork");
        var scale = Math.min(target.width / source.width, target.height / source.height);
        var width = source.width * scale, height = source.height * scale;

        document.BeginCommandGroup(NAME);
        try {
            started = true;
            // Size the range together, then measure where CorelDRAW placed it.
            artwork.SetSize(width, height);
            var resized = bounds(artwork, "The resized artwork");
            artwork.Move(target.x - resized.x, target.y - resized.y);
            var actual = bounds(artwork, "The placed artwork");
            var tolerance = Math.max(0.0001, Math.max(target.width, target.height) * 0.0001);
            if (Math.abs(actual.x - target.x) > tolerance || Math.abs(actual.y - target.y) > tolerance ||
                Math.abs(actual.width - width) > tolerance || Math.abs(actual.height - height) > tolerance) {
                throw new Error("The centered fit could not be verified.");
            }
        } finally {
            document.EndCommandGroup();
        }
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (started ? "\n\nIf the artwork changed, check the Undo action name and undo " + NAME + "." : ""));
    }
}());
