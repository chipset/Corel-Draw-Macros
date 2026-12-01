/* CorelDRAW 2021 for Mac. Exports one customer proof PDF beside a saved CDR.
 * Sticker mode: select the artwork and its finished cut edge.
 * Cup mode: select the front and back artwork as two top-level objects or
 * groups. Put the front on the left and the back on the right.
 */
(function () {
    "use strict";

    var MODE = "sticker"; // "sticker" or "cup"
    var STICKER_CUT_LAYER = "Sticker Kiss Cut";
    var NAME = "Customer Proof Export";
    var MM = 3; // cdrMillimeter
    var PROOF_WIDTH = 180;
    var PROOF_HEIGHT = 106;
    var master = null, proof = null, filename = "", published = false, failure = "";

    function fail(message) { throw new Error(message); }

    function shapeID(shape) {
        var id = Number(shape && shape.StaticID);
        if (!isFinite(id) || id <= 0) fail("Cannot identify a shape in the selection.");
        return id;
    }

    function box(shape) {
        var left = Number(shape.LeftX), right = Number(shape.RightX);
        var bottom = Number(shape.BottomY), top = Number(shape.TopY);
        if (![left, right, bottom, top].every(isFinite) || right <= left || top <= bottom) {
            fail("Artwork and cut edges must have a measurable width and height.");
        }
        return {left: left, right: right, bottom: bottom, top: top};
    }

    function sameBox(a, b) {
        return ["left", "right", "bottom", "top"].every(function (key) {
            return Math.abs(a[key] - b[key]) <= 0.00001 * Math.max(1, Math.abs(a[key]), Math.abs(b[key]));
        });
    }

    function selectionInfo(page, selection) {
        var pageShapes = page.Shapes, positions = Object.create(null);
        for (var i = 1; i <= pageShapes.Count; i++) positions[shapeID(pageShapes.Item(i))] = i;
        var selected = [];
        for (var j = 1; j <= selection.Count; j++) {
            var item = selection.Item(j);
            var index = positions[shapeID(item)];
            if (!index) fail("Select whole, top-level artwork objects on the active page.");
            if (item.Locked || item.Layer.Editable === false || item.Layer.Visible === false) {
                fail("Show and unlock the selected artwork and its layers.");
            }
            selected.push({
                index: index, box: box(item), type: Number(item.Type), layer: String(item.Layer.Name), shape: item
            });
        }
        return selected;
    }

    function isClosedOutline(item) {
        var type = Number(item.Type);
        if (type === 1 || type === 4) return true;
        if (type === 2) {
            var ellipse = item.Ellipse;
            var ellipseType = ellipse && ellipse.Type;
            return ellipseType != null && (Number(ellipseType) === 0 || Number(ellipseType) === 2); // cdrEllipse or cdrPie
        }
        var subpaths = type === 3 && item.Curve && item.Curve.SubPaths;
        return !!subpaths && Number(subpaths.Count) === 1 && Number(subpaths.Item(1).Closed) === 1;
    }

    function layout(selected) {
        if (MODE === "cup") {
            if (selected.length !== 2) fail("Select exactly two artwork objects or groups for the cup front and back.");
            selected.sort(function (a, b) { return a.box.left - b.box.left; });
            if (selected[0].box.right > selected[1].box.left) fail("Place the front to the left of the back without overlap.");
            return -1;
        }
        if (MODE !== "sticker") fail("Set MODE to sticker or cup near the top of this script.");
        var cutIndex = -1;
        var cutLayer = STICKER_CUT_LAYER.toLowerCase();
        selected.forEach(function (item, index) {
            if (item.layer.toLowerCase() !== cutLayer) return;
            if (cutIndex !== -1) fail("Select one finished cut edge on the " + STICKER_CUT_LAYER + " layer.");
            if (!isClosedOutline(item.shape) || !item.shape.Fill || Number(item.shape.Fill.Type) !== 0) {
                fail("The selected finished cut edge must be one closed, unfilled outline.");
            }
            cutIndex = index;
        });
        if (cutIndex === -1 || selected.length < 2) {
            fail("Select the artwork and one finished cut edge on the " + STICKER_CUT_LAYER + " layer.");
        }
        return cutIndex;
    }

    function units(value) { return Number(host.ConvertUnits(value, MM, proof.Unit)); }

    function dimension(item) {
        var w = Number(host.ConvertUnits(item.right - item.left, master.Unit, MM));
        var h = Number(host.ConvertUnits(item.top - item.bottom, master.Unit, MM));
        return w.toFixed(2) + " x " + h.toFixed(2) + " mm";
    }

    function onlyProof(proofItems) {
        if (!proofItems.length) fail("The proof page is empty.");
        proofItems[0].CreateSelection();
        for (var i = 1; i < proofItems.length; i++) proofItems[i].AddToSelection();
        var current = host.ActiveSelectionRange;
        var own = Object.create(null);
        proofItems.forEach(function (shape) { own[shapeID(shape)] = true; });
        if (Number(current.Count) !== proofItems.length) fail("Could not select the proof artwork for export.");
        for (var j = 1; j <= current.Count; j++) {
            if (!own[shapeID(current.Item(j))]) fail("Could not isolate the proof artwork for export.");
        }
    }

    function proofCopy(sourcePath) {
        var count = Number(host.Documents.Count);
        var duplicate = master.Duplicate();
        if (!duplicate || duplicate === master || Number(host.Documents.Count) !== count + 1 ||
                String(duplicate.FullFileName || "") || String(master.FullFileName) !== sourcePath) {
            fail("CorelDRAW did not return an independent copy of the source drawing.");
        }
        return duplicate;
    }

    function place(range, original, scale, centerX, centerY) {
        var w = original.right - original.left, h = original.top - original.bottom;
        if (!isFinite(scale) || scale <= 0) fail("Could not fit the artwork onto the proof.");
        range.SetSize(w * scale, h * scale);
        var sized = box(range);
        range.Move(centerX - (sized.left + sized.right) / 2, centerY - (sized.bottom + sized.top) / 2);
        var placed = box(range);
        var tolerance = Math.max(units(0.05), 0.00001);
        if (Math.abs((placed.left + placed.right) / 2 - centerX) > tolerance ||
                Math.abs((placed.bottom + placed.top) / 2 - centerY) > tolerance ||
                Math.abs(placed.right - placed.left - w * scale) > tolerance ||
                Math.abs(placed.top - placed.bottom - h * scale) > tolerance) {
            fail("CorelDRAW did not place the artwork in the proof panel.");
        }
    }

    function createProof(page, original, proofItems, cutIndex) {
        page.SetSize(units(PROOF_WIDTH), units(PROOF_HEIGHT));
        var x0 = Number(page.LeftX), y0 = Number(page.BottomY);
        x0 = isFinite(x0) ? x0 : 0;
        y0 = isFinite(y0) ? y0 : 0;
        var layer = page.CreateLayer("Customer Proof");
        if (!layer) fail("Could not create the proof annotation layer.");
        var ink = host.CreateRGBColor(28, 42, 61);
        var divider = host.CreateRGBColor(165, 174, 188);
        var accent = host.CreateRGBColor(218, 0, 128);

        function label(x, y, content, size) {
            var shape = layer.CreateArtisticText(x0 + units(x), y0 + units(y), content, 0, 0, "Helvetica", size, 0, 0, 0, 1);
            if (!shape) fail("Could not create a proof label.");
            if (shape.Fill) shape.Fill.ApplyUniformFill(ink);
            proofItems.push(shape);
        }

        function border(x, y, width, height) {
            var shape = layer.CreateRectangle2(x0 + units(x), y0 + units(y), units(width), units(height));
            if (!shape) fail("Could not create a proof frame.");
            shape.Fill.ApplyNoFill();
            shape.Outline.Color.CopyAssign(divider);
            shape.Outline.Width = units(0.2);
            proofItems.push(shape);
        }

        var artwork = proofItems.slice();
        proofItems.forEach(function (shape) {
            if (shape.Layer.Printable === false) {
                shape.Layer.Printable = true;
                if (shape.Layer.Printable === false) fail("CorelDRAW kept a selected artwork layer out of the proof.");
            }
        });
        border(2, 2, 176, 102);
        label(8, 94, MODE === "cup" ? "Cup artwork proof" : "Sticker artwork proof", 21);
        label(8, 85, "Review spelling, size and placement. Preview is scaled.", 10);

        if (MODE === "cup") {
            border(8, 12, 79, 66);
            border(93, 12, 79, 66);
            var front = box(artwork[0]), back = box(artwork[1]);
            var cupScale = Math.min(
                units(69) / Math.max(front.right - front.left, back.right - back.left),
                units(52) / Math.max(front.top - front.bottom, back.top - back.bottom));
            place(artwork[0], front, cupScale, x0 + units(47.5), y0 + units(46));
            place(artwork[1], back, cupScale, x0 + units(132.5), y0 + units(46));
            label(10, 7, "Front   " + dimension(original[0].box), 10);
            label(95, 7, "Back   " + dimension(original[1].box), 10);
            return;
        }

        border(8, 16, 164, 62);
        var range = host.CreateShapeRange();
        artwork.forEach(function (shape) { range.Add(shape); });
        var sticker = box(range);
        var stickerScale = Math.min(units(154) / (sticker.right - sticker.left),
            units(52) / (sticker.top - sticker.bottom));
        place(range, sticker, stickerScale, x0 + units(90), y0 + units(47));
        var cut = artwork[cutIndex];
        cut.Fill.ApplyNoFill();
        cut.Outline.Color.CopyAssign(accent);
        cut.Outline.Width = units(0.3);
        label(10, 10, "Finished size  " + dimension(original[cutIndex].box), 11);
        label(10, 6, "Magenta line = finished cut edge. Anything outside it will be trimmed.", 9);
    }

    try {
        if (!host.Documents.Count) fail("Open a CorelDRAW drawing first.");
        master = host.ActiveDocument;
        var sourcePath = String(master.FullFileName || "");
        if (sourcePath.charAt(0) !== "/" || !/\.cdr$/i.test(sourcePath)) fail("Save the drawing as a CDR first.");
        var selected = selectionInfo(master.ActivePage, host.ActiveSelectionRange);
        var cutIndex = layout(selected);
        var pageIndex = Number(master.ActivePage.Index);
        if (!isFinite(pageIndex) || pageIndex < 1 || pageIndex > Number(master.Pages.Count)) fail("Cannot identify the active page.");
        proof = proofCopy(sourcePath);
        var page = proof.Pages.Item(pageIndex);
        page.Activate();

        var proofItems = selected.map(function (item) {
            var copied = page.Shapes.Item(item.index);
            if (!copied || Number(copied.Type) !== item.type || String(copied.Layer.Name) !== item.layer ||
                    !sameBox(box(copied), item.box)) {
                fail("The selected artwork does not match the proof copy.");
            }
            return copied;
        });
        createProof(page, selected, proofItems, cutIndex);
        onlyProof(proofItems);

        var settings = proof.PDFSettings;
        settings.PublishRange = 2; // pdfSelection
        settings.TextAsCurves = true;
        if (Number(settings.PublishRange) !== 2 || settings.TextAsCurves !== true) {
            fail("CorelDRAW did not accept the proof's PDF export settings.");
        }
        var slash = sourcePath.lastIndexOf("/");
        var stem = sourcePath.slice(slash + 1, -4).slice(0, 60).replace(/[\ud800-\udbff]$/, "");
        var suffix = new Date().toISOString().replace(/[:.]/g, "-") + "-" + Math.random().toString(36).slice(2, 10);
        filename = sourcePath.slice(0, slash + 1) + stem + " - Proof - " + suffix + ".pdf";
        proof.PublishToPDF(filename);
        published = true;
    } catch (error) {
        failure = String(error.message || error);
    } finally {
        if (proof) {
            try {
                proof.Dirty = false;
                proof.Close();
            } catch (closeError) {
                failure += (failure ? "\n" : "") + "The unsaved proof copy is still open.";
            }
        }
        if (proof && master) {
            try { master.Activate(); } catch (_) { /* The source drawing may already be active. */ }
        }
    }

    if (published) {
        alert("Customer proof exported.\n" + filename + (failure ? "\n\n" + failure : ""));
    } else {
        alert(NAME + " stopped.\n\n" + failure);
    }
}());
