/* CorelDRAW 2021 for Mac.
 * Select every part of one finished sticker or patch, including cut paths.
 * This creates stock-size pages and keeps the selected artwork and cut layers
 * in registration. Edit the three settings below for your job.
 */
(function () {
    "use strict";

    var PRESET = "Patch 18 x 24";
    var QUANTITY = 50;
    var CREATE_ALL_SHEETS = false;
    var PRESETS = {
        // Unit 1 is inches. Unit 3 is millimeters.
        "Patch 18 x 24": {unit: 1, width: 18, height: 24, marginX: 0.5, marginY: 0.5, gapX: 0.5, gapY: 0.5},
        "Letter stickers": {unit: 1, width: 8.5, height: 11, marginX: 0.25, marginY: 0.25, gapX: 0.125, gapY: 0.125},
        "A4 stickers": {unit: 3, width: 210, height: 297, marginX: 6, marginY: 6, gapX: 3, gapY: 3}
    };

    var NAME = "Sheet Layout and Yield";
    var changed = false;

    function readBounds(shape) {
        var left = Number(shape.LeftX), bottom = Number(shape.BottomY);
        var right = Number(shape.RightX), top = Number(shape.TopY);
        if (![left, bottom, right, top].every(isFinite) || right < left || top < bottom) {
            throw new Error("CorelDRAW could not measure the artwork.");
        }
        return {left: left, bottom: bottom, right: right, top: top};
    }

    function sourceArtwork(page, selection) {
        var selected = Object.create(null);
        for (var i = 1; i <= selection.Count; i++) {
            var id = Number(selection.Item(i).StaticID);
            if (!isFinite(id) || id <= 0 || selected[id]) {
                throw new Error("CorelDRAW could not identify distinct selected objects.");
            }
            selected[id] = true;
        }

        var left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
        var layers = [];
        var found = 0;
        // Corel stores topmost objects first. Copy back-to-front to retain stacking.
        for (var j = page.Layers.Count; j >= 1; j--) {
            var sourceLayer = page.Layers.Item(j);
            var shapes = sourceLayer.Shapes;
            var parts = [];
            for (var k = shapes.Count; k >= 1; k--) {
                var shape = shapes.Item(k);
                if (!selected[Number(shape.StaticID)]) continue;
                var bounds = readBounds(shape);
                left = Math.min(left, bounds.left);
                bottom = Math.min(bottom, bounds.bottom);
                right = Math.max(right, bounds.right);
                top = Math.max(top, bounds.top);
                parts.push({shape: shape, bounds: bounds});
                found++;
            }
            if (parts.length) layers.push({name: String(sourceLayer.Name), printable: sourceLayer.Printable, parts: parts});
        }
        if (!found || found !== selection.Count) {
            throw new Error("Select all top-level artwork and cut paths for one finished item on the active page.");
        }
        var width = right - left, height = top - bottom;
        if (!(width > 0 && height > 0)) throw new Error("The selected item must have a measurable width and height.");
        return {layers: layers, width: width, height: height, left: left, bottom: bottom};
    }

    function readStock(unit) {
        var preset = PRESETS[PRESET];
        if (!preset || !Object.prototype.hasOwnProperty.call(PRESETS, PRESET)) {
            throw new Error("Choose a PRESET defined in the script.");
        }
        var toDocumentUnit = Number(host.ConvertUnits(1, preset.unit, unit));
        var values = [preset.width, preset.height, preset.marginX, preset.marginY, preset.gapX, preset.gapY];
        if (!(toDocumentUnit > 0) || !isFinite(toDocumentUnit) ||
                !values.every(function (value) { return typeof value === "number" && isFinite(value) && value >= 0; }) ||
                preset.width <= 2 * preset.marginX || preset.height <= 2 * preset.marginY) {
            throw new Error("Set positive sheet dimensions and usable, nonnegative margins and gaps.");
        }
        return {
            width: preset.width * toDocumentUnit,
            height: preset.height * toDocumentUnit,
            marginX: preset.marginX * toDocumentUnit,
            marginY: preset.marginY * toDocumentUnit,
            gapX: preset.gapX * toDocumentUnit,
            gapY: preset.gapY * toDocumentUnit,
            tolerance: toDocumentUnit * (preset.unit === 1 ? 0.00001 : 0.000254)
        };
    }

    function fitCount(usable, itemSize, gap, tolerance) {
        return Math.floor((usable + gap + tolerance) / (itemSize + gap));
    }

    function layOutPage(page, stock, artwork, columns, count) {
        page.Activate();
        var left = Number(page.LeftX) + stock.marginX;
        var bottom = Number(page.BottomY) + stock.height - stock.marginY - artwork.height;
        if (!isFinite(left) || !isFinite(bottom) ||
                Math.abs(Number(page.SizeWidth) - stock.width) > stock.tolerance ||
                Math.abs(Number(page.SizeHeight) - stock.height) > stock.tolerance) {
            throw new Error("CorelDRAW did not create a page matching the preset sheet size.");
        }

        for (var i = 0; i < artwork.layers.length; i++) {
            var source = artwork.layers[i];
            var target = page.CreateLayer(source.name);
            if (!target || String(target.Name) !== source.name) {
                throw new Error("CorelDRAW could not reproduce the layer " + source.name + ".");
            }
            if (typeof source.printable === "boolean" && target.Printable !== source.printable) {
                target.Printable = source.printable;
                if (target.Printable !== source.printable) {
                    throw new Error("CorelDRAW could not preserve print output settings for " + source.name + ".");
                }
            }

            for (var cell = 0; cell < count; cell++) {
                var x = left + (cell % columns) * (artwork.width + stock.gapX);
                var y = bottom - Math.floor(cell / columns) * (artwork.height + stock.gapY);

                for (var p = 0; p < source.parts.length; p++) {
                    var part = source.parts[p];
                    var copy = part.shape.CopyToLayer(target);
                    if (!copy || Number(copy.StaticID) === Number(part.shape.StaticID)) {
                        throw new Error("CorelDRAW could not copy an object to the new sheet.");
                    }
                    var bounds = readBounds(copy);
                    var desiredX = x + part.bounds.left - artwork.left;
                    var desiredY = y + part.bounds.bottom - artwork.bottom;
                    copy.Move(desiredX - bounds.left, desiredY - bounds.bottom);
                    var result = readBounds(copy);
                    if (Math.abs(result.left - desiredX) > stock.tolerance ||
                            Math.abs(result.bottom - desiredY) > stock.tolerance ||
                            Math.abs(result.right - result.left - (part.bounds.right - part.bounds.left)) > stock.tolerance ||
                            Math.abs(result.top - result.bottom - (part.bounds.top - part.bounds.bottom)) > stock.tolerance) {
                        throw new Error("CorelDRAW could not verify the placement or size of a copy.");
                    }
                }
            }
        }
    }

    try {
        if (!host.Documents.Count) throw new Error("Open a drawing first.");
        if (typeof QUANTITY !== "number" || !isFinite(QUANTITY) || QUANTITY < 1 || QUANTITY % 1 !== 0) {
            throw new Error("Set QUANTITY to a positive whole number.");
        }
        var document = host.ActiveDocument;
        var selection = host.ActiveSelectionRange;
        if (!selection.Count) throw new Error("Select one finished item with the Pick tool.");
        var artwork = sourceArtwork(document.ActivePage, selection);
        var stock = readStock(document.Unit);
        var columns = fitCount(stock.width - 2 * stock.marginX, artwork.width, stock.gapX, stock.tolerance);
        var rows = fitCount(stock.height - 2 * stock.marginY, artwork.height, stock.gapY, stock.tolerance);
        var capacity = columns * rows;
        if (!isFinite(capacity) || capacity < 1) {
            throw new Error("The selected item does not fit within the preset margins.");
        }

        var fullSheets = Math.floor(QUANTITY / capacity);
        var remainder = QUANTITY % capacity;
        var totalSheets = fullSheets + (remainder > 0 ? 1 : 0);
        var pageCount = CREATE_ALL_SHEETS ? totalSheets : 1;
        var existingPages = Number(document.Pages.Count);

        document.BeginCommandGroup(NAME);
        try {
            changed = true;
            document.AddPagesEx(pageCount, stock.width, stock.height);
            if (Number(document.Pages.Count) !== existingPages + pageCount) {
                throw new Error("CorelDRAW could not append the requested number of layout pages.");
            }
            for (var pageIndex = 0; pageIndex < pageCount; pageIndex++) {
                var page = document.Pages.Item(existingPages + 1 + pageIndex);
                layOutPage(page, stock, artwork, columns, Math.min(capacity, QUANTITY - pageIndex * capacity));
            }
            document.Pages.Item(existingPages + 1).Activate();
        } finally {
            document.EndCommandGroup();
        }

        alert(PRESET + "\n" + columns + " columns × " + rows + " rows, " + capacity + " pieces per sheet.\n" +
            QUANTITY + " pieces need " + totalSheets + (totalSheets === 1 ? " sheet" : " sheets") +
            " (" + fullSheets + " full" + (remainder ? " and " + remainder + " pieces on the last sheet" : "") + ").\n" +
            "Created " + pageCount + (pageCount === 1 ? " layout page." : " layout pages.") +
            (pageCount < totalSheets ? " Set CREATE_ALL_SHEETS to true to lay out the entire quantity." : ""));
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error) +
            (changed ? "\n\nIf layout pages were added, use Undo " + NAME + " before retrying." : ""));
    }
}());
