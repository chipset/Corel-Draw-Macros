/* CorelDRAW for Mac. Select artwork in a saved CDR, then run this script.
 * Exports a transparent PNG beside the drawing at the configured size and DPI.
 */
(function () {
    "use strict";

    // Leave both dimensions null for the selection's current physical size.
    // Set one to scale proportionally. Two dimensions must match the artwork aspect ratio.
    var TARGET_WIDTH_MM = null;
    var TARGET_HEIGHT_MM = null;
    var EXPORT_DPI = 300;
    // Optional. Supports plain, solid vector art and text. This is a visual preview.
    var WHITE_INK_PREVIEW = false;

    function finite(value) {
        return typeof value === "number" && isFinite(value);
    }

    function positive(value) {
        return finite(value) && value > 0;
    }

    function read(object, property) {
        try { return object && object[property]; } catch (error) { return undefined; }
    }

    function inches(value, unit) {
        return Number(host.ConvertUnits(value, unit, 1)); // cdrInch
    }

    function bounds(shape) {
        var result = [shape.LeftX, shape.BottomY, shape.SizeWidth, shape.SizeHeight];
        if (!result.every(finite)) throw new Error("CorelDRAW could not read the artwork bounds.");
        return result;
    }

    function outputSize(box, unit) {
        var sourceWidth = inches(box[2], unit) * 25.4;
        var sourceHeight = inches(box[3], unit) * 25.4;
        if (!positive(sourceWidth) || !positive(sourceHeight)) throw new Error("Select artwork with a nonzero width and height.");
        if ((TARGET_WIDTH_MM !== null && !positive(TARGET_WIDTH_MM)) ||
                (TARGET_HEIGHT_MM !== null && !positive(TARGET_HEIGHT_MM))) {
            throw new Error("Set each target dimension to a positive number or null.");
        }
        if (!positive(EXPORT_DPI) || Math.floor(EXPORT_DPI) !== EXPORT_DPI || EXPORT_DPI < 36 || EXPORT_DPI > 2400) {
            throw new Error("Set EXPORT_DPI to a whole number from 36 to 2400.");
        }

        var widthScale = TARGET_WIDTH_MM === null ? null : TARGET_WIDTH_MM / sourceWidth;
        var heightScale = TARGET_HEIGHT_MM === null ? null : TARGET_HEIGHT_MM / sourceHeight;
        if (widthScale !== null && heightScale !== null && Math.abs(widthScale - heightScale) > widthScale * 0.0001) {
            throw new Error("Target dimensions must preserve the selection's aspect ratio. Set either width or height to null.");
        }

        var scale = widthScale === null ? (heightScale === null ? 1 : heightScale) : widthScale;
        var widthMM = sourceWidth * scale, heightMM = sourceHeight * scale;
        var widthPixels = Math.max(1, Math.round(widthMM * EXPORT_DPI / 25.4));
        var heightPixels = Math.max(1, Math.round(heightMM * EXPORT_DPI / 25.4));
        if (widthPixels > 16384 || heightPixels > 16384 || widthPixels * heightPixels > 100000000) {
            throw new Error("Export would exceed the 16,384-pixel side or 100-megapixel limit. Lower the requested dimensions or DPI.");
        }
        return { widthMM: widthMM, heightMM: heightMM, widthPixels: widthPixels, heightPixels: heightPixels, scale: scale };
    }

    function sameBox(first, second) {
        return first.every(function (value, index) {
            return Math.abs(value - second[index]) <= Math.max(1, Math.abs(value)) * 0.000001;
        });
    }

    function inspect(selection, box, unit, size) {
        var findings = [], total = 0, scanned = 0, depthLimited = false;

        function flag(message) {
            total++;
            if (findings.length < 12) findings.push(message);
        }

        function inspectBitmap(shape, label) {
            var bitmap = read(shape, "Bitmap");
            var angle = read(shape, "RotationAngle");
            var pw = read(bitmap, "SizeWidth"), ph = read(bitmap, "SizeHeight");
            var width = read(shape, "SizeWidth"), height = read(shape, "SizeHeight");
            if (!finite(angle) || angle % 360 !== 0 || !positive(pw) || !positive(ph) || !positive(width) || !positive(height)) {
                flag("Could not estimate bitmap DPI for " + label + ". Review its placed resolution in CorelDRAW.");
                return;
            }
            var dpi = Math.min(pw / (size.scale * inches(width, unit)), ph / (size.scale * inches(height, unit)));
            if (!positive(dpi)) flag("Could not estimate bitmap DPI for " + label + ".");
            else if (dpi + 0.5 < EXPORT_DPI) {
                flag(label + " is about " + Math.round(dpi) + " DPI at output size, below " + EXPORT_DPI + " DPI.");
            }
        }

        function walk(shapes, prefix, depth) {
            if (depth > 32) { depthLimited = true; return; }
            if (scanned >= 5000) return;
            for (var index = 1; index <= shapes.Count && scanned < 5000; index++) {
                scanned++;
                var shape = shapes.Item(index), type = shape.Type, label = prefix + index;
                if (type === 5) inspectBitmap(shape, label);
                if (type === 5 || (type === 1 && read(read(shape, "Fill"), "Type") > 0)) {
                    try {
                        if (sameBox(box, bounds(shape))) {
                            flag(label + " covers the export bounds. Review this possible background if those pixels should be transparent.");
                        }
                    } catch (error) {
                        flag(label + " could not be checked for a background.");
                    }
                }
                var children = type === 7 && read(shape, "Shapes");
                if (children) walk(children, label + ".", depth + 1);
                var clipShapes = read(read(shape, "PowerClip"), "Shapes");
                if (clipShapes) walk(clipShapes, label + " clip.", depth + 1);
            }
        }
        walk(selection, "Object ", 0);
        if (depthLimited || scanned >= 5000) flag("The full selection exceeded the artwork check limit.");
        if (total > findings.length) findings.push((total - findings.length) + " more findings.");
        return findings.length ? "\n\nPreflight\n• " + findings.join("\n• ") : "";
    }

    function destination(document) {
        var path = String(document.FullFileName || "");
        if (path.indexOf("file://") === 0) path = decodeURI(path.slice(7));
        if (path.charAt(0) !== "/" || !/\.cdr$/i.test(path)) throw new Error("Save the drawing as a CDR before exporting.");
        var slash = path.lastIndexOf("/");
        var base = path.slice(slash + 1, -4).replace(/[\x00-\x1f:]/g, "_").slice(0, 48);
        var stamp = new Date().toISOString().replace(/[:.]/g, "-");
        var nonce = Math.random().toString(36).slice(2, 10);
        return path.slice(0, slash + 1) + base + " - UV Print - " + stamp + "-" + nonce;
    }

    function exportPNG(document, path, size) {
        var options = host.CreateStructExportOptions();
        options.Overwrite = false;
        options.ImageType = 4; // cdrRGBColorImage
        options.SizeX = size.widthPixels;
        options.SizeY = size.heightPixels;
        options.ResolutionX = EXPORT_DPI;
        options.ResolutionY = EXPORT_DPI;
        options.Transparent = true;
        // The Mac bridge needs both options objects. cdrPNG, cdrSelection.
        var filter = document.ExportEx(path, 802, 2, options, host.CreateStructPaletteOptions());
        if (!filter) throw new Error("CorelDRAW did not return the PNG exporter.");
        filter.Finish();
    }

    function coverageStyle(shape) {
        if ([1, 2, 3, 4, 6].indexOf(shape.Type) < 0 || read(read(shape, "Effects"), "Count") !== 0 ||
                read(read(shape, "Transparency"), "Type") !== 0 || read(shape, "PowerClip")) {
            throw new Error("Use only ungrouped solid vector objects and text without live effects or transparency.");
        }
        var fill = read(read(shape, "Fill"), "Type"), outline = read(read(shape, "Outline"), "Type");
        if ((fill !== 0 && fill !== 1) || (outline !== 0 && outline !== 1) || (fill === 0 && outline === 0)) {
            throw new Error("Use solid fills and ordinary outlines for white coverage.");
        }
        return { fill: fill !== 0, outline: outline !== 0 };
    }

    function previewWhite(document, selection, path, box, size) {
        var page = document.ActivePage, shapes = page.Shapes, locators = [];
        var sourcePage = page.Index, sourceCount = shapes.Count;
        for (var s = 1; s <= selection.Count; s++) {
            var shape = selection.Item(s), style = coverageStyle(shape), index = 1;
            if (!positive(shape.StaticID)) throw new Error("The selected shape has no stable identity.");
            while (index <= shapes.Count && shapes.Item(index).StaticID !== shape.StaticID) index++;
            if (index > shapes.Count) throw new Error("Select whole top-level vector objects.");
            locators.push({ index: index, type: shape.Type, box: bounds(shape), style: style });
        }

        var sourcePath = String(document.FullFileName);
        var count = Number(host.Documents.Count), copy = document.Duplicate();
        if (!copy || copy === document || Number(host.Documents.Count) !== count + 1 ||
                String(copy.FullFileName || "").charAt(0) === "/" || /^file:\/\//.test(String(copy.FullFileName || "")) ||
                String(document.FullFileName) !== sourcePath) {
            throw new Error("CorelDRAW did not confirm an independent scratch document.");
        }

        try {
            if (copy.ActivePage.Index !== sourcePage) copy.Pages.Item(sourcePage).Activate();
            var copyShapes = copy.ActivePage.Shapes;
            if (copyShapes.Count !== sourceCount) throw new Error("The scratch page layout did not match.");
            var verified = locators.map(function (locator) {
                var item = copyShapes.Item(locator.index);
                if (item.Type !== locator.type || !sameBox(locator.box, bounds(item))) {
                    throw new Error("The selected shapes did not match the scratch page.");
                }
                return { shape: item, style: locator.style };
            });
            var white = host.CreateRGBColor(255, 255, 255);
            verified.forEach(function (item, index) {
                if (item.style.fill) item.shape.Fill.ApplyUniformFill(white);
                if (item.style.outline) item.shape.Outline.Color.CopyAssign(white);
                if (index === 0) item.shape.CreateSelection();
                else item.shape.AddToSelection();
            });
            if (!sameBox(box, bounds(host.ActiveSelectionRange))) {
                throw new Error("The scratch selection moved, so an aligned preview could not be confirmed.");
            }
            exportPNG(copy, path, size);
        } finally {
            // This is the independent, unsaved copy whose identity was checked above.
            copy.Dirty = false;
            try { copy.Close(); } finally { document.Activate(); }
        }
    }

    try {
        if (!host.Documents.Count) throw new Error("Open a CorelDRAW drawing.");
        var document = host.ActiveDocument, selection = host.ActiveSelectionRange;
        if (!selection.Count) throw new Error("Select the artwork with the Pick tool.");
        var base = destination(document), box = bounds(selection);
        var size = outputSize(box, document.Unit), findingText = inspect(selection, box, document.Unit, size);
        var path = base + ".png";
        exportPNG(document, path, size);
        var report = "UV print PNG exported\n" + path + "\n\n" +
            size.widthMM.toFixed(2) + " × " + size.heightMM.toFixed(2) + " mm at " + EXPORT_DPI + " DPI\n" +
            size.widthPixels + " × " + size.heightPixels + " px";
        if (WHITE_INK_PREVIEW) {
            try {
                var previewPath = base + " - White Coverage Preview.png";
                previewWhite(document, selection, previewPath, box, size);
                report += "\n\nWhite ink coverage preview only\n" + previewPath +
                    "\nConfigure the production ink layers in your printer software.";
            } catch (error) {
                report += "\n\nWhite ink coverage preview skipped.\n" + (error.message || error);
            }
        }
        alert(report + findingText);
    } catch (error) {
        alert("UV Print Artwork Prep stopped.\n\n" + (error.message || error));
    }
}());
