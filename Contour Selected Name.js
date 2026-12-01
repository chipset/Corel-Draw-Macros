/* CorelDRAW for Mac. Select one editable text object with the Pick tool, then run. */
(function () {
    "use strict";

    var instructions = "Type the name with CorelDRAW’s Text tool and choose Better Together " +
        "or another font from the font picker. Switch to the Pick tool, select the text object, " +
        "and run Contour Selected Name again.";

    function selectForCopy(text, contour) {
        text.CreateSelection();
        contour.ContourGroup.AddToSelection();
    }

    try {
        if (!host.Documents.Count) {
            alert("Open a drawing first.\n\n" + instructions);
            return;
        }

        var selection = host.ActiveSelectionRange;
        var text = selection.Count === 1 ? selection.Item(1) : null;
        if (!text || Number(text.Type) !== 6 || !String(text.Text.Story.Text).trim()) {
            alert(instructions);
            return;
        }

        var effects = text.Effects;
        for (var index = 1; index <= effects.Count; index++) {
            var existing = effects.Item(index);
            if (Number(existing.Type) === 6) { // cdrContour
                selectForCopy(text, existing.Contour);
                alert("This text already has a contour. Both are selected for copying.");
                return;
            }
        }

        var document = host.ActiveDocument;
        var width = Number(host.ConvertUnits(1, 14, document.Unit)); // cdrPoint
        if (!isFinite(width) || width <= 0) {
            throw new Error("CorelDRAW could not convert the contour width.");
        }

        var white = host.CreateRGBColor(255, 255, 255);
        document.BeginCommandGroup("Contour Selected Name");
        try {
            // Outside, one step. Supply color objects and optional values for the Mac bridge.
            var effect = text.CreateContour(1, width, 1, 0, white, white, white, 0, 0, 0, 0, 0);
            if (!effect || !effect.Contour) {
                throw new Error("CorelDRAW did not return a live contour. Check the selection before retrying.");
            }
        } finally {
            document.EndCommandGroup();
        }
        selectForCopy(text, effect.Contour);
    } catch (error) {
        alert("Contour Selected Name stopped.\n\n" + String(error.message || error));
    }
}());
