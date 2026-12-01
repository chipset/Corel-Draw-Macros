/* CorelDRAW 2021 for Mac.
 * Enter the names below, save your template CDR, then select its editable
 * artistic-text placeholder above a plain vector background on the same layer.
 * Each personalized copy is saved beside the master with a unique suffix.
 */
(function () {
    "use strict";

    // Example: var NAMES = ["George", "Pepperdine", "Stonecipher"];
    var NAMES = [];
    var CONTOUR_POINTS = 2; // Used when the placeholder has no live contour.
    var NAME = "Make a Batch of Names";
    var LIMIT = 10000;

    function fail(message) { throw new Error(message); }

    function filePath(value) {
        var path = String(value || "");
        if (path.indexOf("file://") === 0) path = decodeURI(path.slice(7));
        return path.replace(/^\/private\/(tmp|var)\//, "/$1/");
    }

    function namesToRun() {
        if (!Array.isArray(NAMES) || !NAMES.length) {
            fail('Edit NAMES at the top of this macro. Example: ["George", "Pepperdine"].');
        }
        if (NAMES.length > LIMIT) fail("The name list is too large.");
        if (!isFinite(CONTOUR_POINTS) || CONTOUR_POINTS <= 0) fail("Set CONTOUR_POINTS to a positive number.");
        return NAMES.map(function (name, index) {
            if (typeof name !== "string" || !name.trim() || /[\x00-\x1f\x7f<>:"/\\|?*]/.test(name) ||
                    name.trim().charAt(0) === ".") {
                fail("Enter a name without filename separators or control characters at list entry " + (index + 1) + ".");
            }
            return name.trim();
        });
    }

    function id(shape) {
        var value = Number(shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("Cannot identify an object safely.");
        return value;
    }

    function basicVector(shape) {
        return [1, 2, 3, 4].indexOf(Number(shape.Type)) >= 0;
    }

    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!box.every(isFinite) || box[2] < box[0] || box[3] < box[1]) fail("Cannot read valid object bounds.");
        return box;
    }

    function overlaps(a, b) {
        return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    }

    function positionIn(shapes, shapeID) {
        if (Number(shapes.Count) > LIMIT) fail("The template has too many objects.");
        for (var i = 1; i <= shapes.Count; i++) {
            if (id(shapes.Item(i)) === shapeID) return i;
        }
        fail("Select a top-level name. Ungroup it first if needed.");
    }

    function liveContour(effect) {
        var contour = effect && effect.Contour;
        if (!contour) fail("CorelDRAW did not return a live contour.");
        if (Number(contour.Direction) !== 1 || Number(contour.Steps) !== 1) {
            fail("Use an outside contour with one step.");
        }
        return contour;
    }

    function readPlaceholder(shape) {
        if (!shape || Number(shape.Type) !== 6 || Number(shape.Text.Type) !== 0 ||
                shape.Locked || shape.Layer.Editable === false) {
            fail("Select one unlocked, editable artistic-text placeholder on an editable layer.");
        }
        var story = shape.Text.Story;
        var text = String(story.Text || "");
        var font = String(story.Font || "");
        var size = Number(story.Size);
        if (!text.trim() || !font || !isFinite(size) || size <= 0) {
            fail("Use nonempty placeholder text set in one font and size.");
        }
        var box = bounds(shape);
        if (box[2] <= box[0] || box[3] <= box[1]) fail("The placeholder needs a measurable width and height.");
        positionIn(shape.Layer.Shapes, id(shape));
        var effects = shape.Effects;
        var effectCount = Number(effects.Count);
        var effect = effectCount === 1 ? effects.Item(1) : null;
        if (effectCount !== 0 && (!effect || Number(effect.Type) !== 6)) {
            fail("The placeholder may have one live contour and no other effects.");
        }
        if (effect) liveContour(effect);
        return { text: text, font: font, size: size, box: box, effect: effect };
    }

    function openCopy(master, sourcePath) {
        var count = Number(host.Documents.Count);
        // Duplicate copies the entire drawing into a new untitled document.
        var working = master.Duplicate();
        if (!working || working === master || Number(host.Documents.Count) !== count + 1 ||
                filePath(working.FullFileName).charAt(0) === "/" || filePath(master.FullFileName) !== sourcePath) {
            fail("CorelDRAW did not return an independent copy of the template.");
        }
        return working;
    }

    function closeEnough(a, b) {
        return Math.abs(a - b) <= Math.max(1, Math.abs(a), Math.abs(b)) * 0.00001;
    }

    function replaceAndFit(shape, name, placeholder) {
        var story = shape.Text.Story;
        var bold = story.Bold, italic = story.Italic;
        story.Text = name;
        story = shape.Text.Story;
        story.Font = placeholder.font;
        story.Size = placeholder.size;
        if (typeof bold === "boolean") story.Bold = bold;
        if (typeof italic === "boolean") story.Italic = italic;

        var target = placeholder.box;
        var maxWidth = target[2] - target[0], maxHeight = target[3] - target[1];
        var box = bounds(shape);
        for (var i = 0; i < 3; i++) {
            var ratio = Math.min(maxWidth / (box[2] - box[0]), maxHeight / (box[3] - box[1]));
            if (ratio >= 1) break;
            // Allow for Corel's point-size rounding at the fit boundary.
            story.Size = Number(story.Size) * ratio * 0.999;
            box = bounds(shape);
        }
        if (box[2] <= box[0] || box[3] <= box[1] ||
                box[2] - box[0] > maxWidth || box[3] - box[1] > maxHeight ||
                String(story.Text) !== name || String(story.Font) !== placeholder.font) {
            fail("CorelDRAW could not fit and verify the name in the placeholder.");
        }
        shape.Move((target[0] + target[2] - box[0] - box[2]) / 2,
            (target[1] + target[3] - box[1] - box[3]) / 2);
        var placed = bounds(shape);
        if (!closeEnough(placed[0] + placed[2], target[0] + target[2]) ||
                !closeEnough(placed[1] + placed[3], target[1] + target[3])) {
            fail("CorelDRAW could not center the name in the placeholder.");
        }
    }

    function contourAndTrim(owner, originalEffect, document) {
        var contourEffect = originalEffect;
        if (!contourEffect) {
            var width = Number(host.ConvertUnits(CONTOUR_POINTS, 14, document.Unit));
            if (!isFinite(width) || width <= 0) fail("CorelDRAW could not convert the contour width.");
            var white = host.CreateRGBColor(255, 255, 255);
            contourEffect = owner.CreateContour(1, width, 1, 0, white, white, white, 0, 0, 0, 0, 0);
        }
        var contour = liveContour(contourEffect);
        var ownerID = id(owner);
        var siblings = owner.Layer.Shapes;
        var ownerIndex = positionIn(siblings, ownerID);
        var liveGroup = contour.ContourGroup;
        var groupID = id(liveGroup);

        // Same contour search as Contour Selected Name and Trim Behind.
        var contourBounds = bounds(liveGroup), target = null;
        for (var b = ownerIndex + 1; b <= siblings.Count; b++) {
            var candidate = siblings.Item(b);
            if (id(candidate) === groupID) continue;
            if (overlaps(contourBounds, bounds(candidate))) {
                target = candidate;
                break;
            }
        }
        if (!target) fail("No overlapping background found behind the name on the same layer.");
        if (target.Locked || !target.Selectable || !basicVector(target) || Number(target.Effects.Count) !== 0) {
            fail("The nearest overlapping background must be a selectable, unlocked rectangle, ellipse, curve, or polygon without live effects.");
        }
        var targetID = id(target);
        var detached = contourEffect.Separate();
        if (!detached || !Number(detached.Count) || Number(detached.Count) > LIMIT) {
            fail("CorelDRAW returned an empty or oversized detached contour.");
        }

        var cutters = [], roots = [], seen = {}, visited = 0;
        function collect(shape, depth) {
            if (++visited > LIMIT || depth > 100) fail("The detached contour is too complex.");
            var shapeID = id(shape);
            if (shapeID === ownerID || shapeID === targetID || seen[shapeID]) {
                fail("Separation returned an unexpected or repeated part.");
            }
            seen[shapeID] = true;
            if (Number(shape.Type) === 7) {
                var children = shape.Shapes;
                if (Number(children.Count) > LIMIT) fail("Too many contour parts.");
                for (var c = 1; c <= children.Count; c++) collect(children.Item(c), depth + 1);
            } else {
                if (!basicVector(shape)) fail("The detached contour is not a basic vector.");
                cutters.push(shape);
            }
        }
        for (var d = 1; d <= detached.Count; d++) {
            var root = detached.Item(d);
            if (id(root) === ownerID) continue;
            collect(root, 0);
            roots.push(root);
        }
        if (!cutters.length) fail("No usable detached contour was returned.");
        for (var k = 0; k < cutters.length; k++) {
            target = cutters[k].Trim(target, true, false); // Keep cutter, replace target.
            if (!target) fail("Trim returned no resulting background object.");
        }
        for (var r = 0; r < roots.length; r++) roots[r].Delete();
    }

    function outputPath(folder, name, runID, index) {
        var stem = name.slice(0, 48).replace(/[\ud800-\udbff]$/, "").trim();
        return folder + "/" + stem + " - " + runID + "-" + index + ".cdr";
    }

    function resultMessage(total, completed, folder) {
        var message = completed.length + " of " + total + " CDR files saved";
        if (!completed.length) return message + ".";
        message += " in:\n" + folder + "\n\n";
        var fileNames = completed.slice(0, 8).map(function (path) { return path.slice(folder.length + 1); });
        return message + fileNames.join("\n") +
            (completed.length > fileNames.length ? "\n…and " + (completed.length - fileNames.length) + " more." : "");
    }

    var names = [], completed = [], folder = "", currentName = "", working = null;
    try {
        names = namesToRun();
        if (!host.Documents.Count) fail("Open a saved template CDR.");
        var master = host.ActiveDocument;
        var sourcePath = filePath(master.FullFileName);
        if (sourcePath.charAt(0) !== "/" || !/\.cdr$/i.test(sourcePath) || master.Dirty !== false) {
            fail("Save the template as a CDR before running the batch.");
        }
        folder = sourcePath.slice(0, sourcePath.lastIndexOf("/"));
        var selection = host.ActiveSelectionRange;
        var owner = Number(selection.Count) === 1 ? selection.Item(1) : null;
        var placeholder = readPlaceholder(owner);
        var pageIndex = Number(master.ActivePage.Index);
        if (!isFinite(pageIndex) || pageIndex < 1 || pageIndex > Number(master.Pages.Count)) {
            fail("CorelDRAW could not identify the template page.");
        }
        var ownerIndex = positionIn(master.ActivePage.Shapes, id(owner));
        var version = String(host.Version).match(/(\d+)\./);
        if (!version || Number(version[1]) < 23) fail("Use CorelDRAW 2021 or newer.");
        var runID = new Date().toISOString().replace(/[^0-9]/g, "") + "-" +
            Math.floor(Math.random() * 0x100000000).toString(16);

        for (var i = 0; i < names.length; i++) {
            currentName = names[i];
            working = openCopy(master, sourcePath);
            var copyPage = working.Pages.Item(pageIndex);
            copyPage.Activate();
            var copyOwner = copyPage.Shapes.Item(ownerIndex);
            var copyPlaceholder = readPlaceholder(copyOwner);
            if (placeholder.text !== copyPlaceholder.text || placeholder.font !== copyPlaceholder.font ||
                    !closeEnough(placeholder.size, copyPlaceholder.size) ||
                    !placeholder.box.every(function (value, index) { return closeEnough(value, copyPlaceholder.box[index]); })) {
                fail("The copied placeholder does not match the selected template text.");
            }

            working.BeginCommandGroup(NAME + " — " + currentName);
            try {
                replaceAndFit(copyOwner, currentName, copyPlaceholder);
                contourAndTrim(copyOwner, copyPlaceholder.effect, working);
            } finally {
                working.EndCommandGroup();
            }

            var destination = outputPath(folder, currentName, runID, i + 1);
            var saveOptions = host.CreateStructSaveAsOptions();
            saveOptions.Version = Number(version[1]); // Mac's default of 0 can silently skip saving.
            saveOptions.Overwrite = false;
            saveOptions.Range = 0; // cdrAllPages
            working.SaveAs(destination, saveOptions);
            if (filePath(working.FullFileName) !== destination || working.Dirty !== false) {
                fail("The CDR did not verify after saving. Check the folder before retrying.");
            }
            completed.push(destination);
            working.Close();
            working = null;
        }
        currentName = "";
        master.Activate();
        alert(resultMessage(names.length, completed, folder));
    } catch (error) {
        var status = names.length ? "\n\n" + resultMessage(names.length, completed, folder) : "";
        alert(NAME + " stopped" + (currentName ? " on " + currentName : "") + ".\n\n" +
            String(error.message || error) + status + (working ? "\n\nThe working copy is open for inspection." : ""));
    }
}());
