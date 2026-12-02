/* CorelDRAW 2021 for Mac.
 * Save a CDR template and select one editable artistic-text placeholder.
 * Each row becomes a separate CDR beside the master; the master is unchanged.
 * All three fields are rendered into the one selected placeholder. Optional
 * logo variants are preloaded on template layers named LOGO <key>.
 */
(function () {
    "use strict";

    // Example: [{name: "Ada", date: "2026-12-02", number: "001"}]
    var ROWS = [];
    var TEXT_TEMPLATE = "{name} {date} #{number}";
    var OUTPUT_FORMAT = "cdr"; // "cdr", "svg" for LightBurn, or "png" for E1.
    var EXPORT_DPI = 300; // Used only for PNG.
    var NAME = "Make a Variable Job Batch";
    var LIMIT = 1000;

    function fail(message) { throw new Error(message); }

    function filePath(value) {
        var path = String(value || "");
        if (path.indexOf("file://") === 0) path = decodeURI(path.slice(7));
        return path.replace(/^\/private\/(tmp|var)\//, "/$1/");
    }

    function records() {
        if (!Array.isArray(ROWS) || !ROWS.length || ROWS.length > LIMIT) {
            fail("Edit ROWS at the top of this macro with 1 to " + LIMIT + " name/date/number records.");
        }
        if (typeof TEXT_TEMPLATE !== "string" || !TEXT_TEMPLATE.trim() ||
                ["name", "date", "number"].some(function (field) {
                    return TEXT_TEMPLATE.indexOf("{" + field + "}") < 0;
                })) {
            fail("TEXT_TEMPLATE must contain {name}, {date}, and {number}.");
        }
        return ROWS.map(function (row, index) {
            if (!row || typeof row !== "object" || Array.isArray(row)) {
                fail("Record " + (index + 1) + " must have name, date, and number text.");
            }
            var result = {};
            ["name", "date", "number"].forEach(function (field) {
                var value = row[field];
                if (typeof value !== "string" || !value.trim() || /[\x00-\x1f\x7f]/.test(value)) {
                    fail("Record " + (index + 1) + " needs nonempty " + field + " text without control characters.");
                }
                result[field] = value.trim();
            });
            if (row.logo !== undefined && row.logo !== null) {
                if (typeof row.logo !== "string" || !row.logo.trim() ||
                        /[\x00-\x1f\x7f]/.test(row.logo)) {
                    fail("Record " + (index + 1) + " has an invalid logo key.");
                }
                result.logo = row.logo.trim();
            }
            return result;
        });
    }

    function logoKeys(page) {
        var result = Object.create(null), layers = page.Layers;
        if (!layers || !isFinite(Number(layers.Count))) fail("CorelDRAW could not read the template layers.");
        for (var i = 1; i <= layers.Count; i++) {
            var layer = layers.Item(i), name = String(layer.Name);
            if (name.indexOf("LOGO ") !== 0) continue;
            var key = name.slice(5);
            if (!key || Object.prototype.hasOwnProperty.call(result, key)) {
                fail("Give each LOGO layer a distinct, nonempty key.");
            }
            if (!layer.Shapes || Number(layer.Shapes.Count) < 1) {
                fail(name + " is empty. Put the logo artwork on that layer.");
            }
            result[key] = true;
        }
        return result;
    }

    function selectLogo(page, key, keys) {
        var layers = page.Layers, seen = Object.create(null);
        for (var i = 1; i <= layers.Count; i++) {
            var layer = layers.Item(i), name = String(layer.Name);
            if (name.indexOf("LOGO ") !== 0) continue;
            var candidate = name.slice(5);
            if (!Object.prototype.hasOwnProperty.call(keys, candidate) || seen[candidate]) {
                fail("The copied logo layers differ from the template.");
            }
            seen[candidate] = true;
            var enabled = candidate === key;
            layer.Visible = enabled;
            layer.Printable = enabled;
            if (layer.Visible !== enabled || layer.Printable !== enabled) {
                fail("CorelDRAW could not isolate the chosen logo layer.");
            }
        }
        if (Object.keys(seen).length !== Object.keys(keys).length) {
            fail("The copied logo layers differ from the template.");
        }
    }

    function render(row) {
        return TEXT_TEMPLATE.replace(/\{(name|date|number)\}/g, function (_, field) { return row[field]; });
    }

    function shapeID(shape) {
        var value = Number(shape && shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("CorelDRAW could not identify the placeholder.");
        return value;
    }

    function bounds(shape) {
        var box = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!box.every(isFinite) || box[2] <= box[0] || box[3] <= box[1]) {
            fail("The text placeholder needs readable, positive bounds.");
        }
        return box;
    }

    function positionIn(shapes, id) {
        if (!shapes || !isFinite(Number(shapes.Count)) || Number(shapes.Count) > LIMIT * 10) {
            fail("CorelDRAW could not inspect the template objects.");
        }
        for (var i = 1; i <= shapes.Count; i++) {
            if (shapeID(shapes.Item(i)) === id) return i;
        }
        fail("Select a top-level artistic-text placeholder. Ungroup it first if needed.");
    }

    function placeholder(shape) {
        if (!shape || Number(shape.Type) !== 6 || Number(shape.Text.Type) !== 0 ||
                shape.Locked || shape.Layer.Editable === false) {
            fail("Select one unlocked, editable artistic-text placeholder.");
        }
        var story = shape.Text.Story;
        var text = String(story.Text || "");
        var font = String(story.Font || "");
        var size = Number(story.Size);
        if (!text.trim() || !font || !isFinite(size) || size <= 0) {
            fail("Use nonempty placeholder text set in one font and size.");
        }
        if (Number(shape.Effects.Count) !== 0) fail("Remove live effects from the placeholder first.");
        positionIn(shape.Layer.Shapes, shapeID(shape));
        return { text: text, font: font, size: size, box: bounds(shape) };
    }

    function closeEnough(a, b) {
        return Math.abs(a - b) <= Math.max(1, Math.abs(a), Math.abs(b)) * 0.00001;
    }

    function replaceAndFit(shape, value, reference) {
        var story = shape.Text.Story;
        var bold = story.Bold, italic = story.Italic;
        story.Text = value;
        story = shape.Text.Story;
        story.Font = reference.font;
        story.Size = reference.size;
        if (typeof bold === "boolean") story.Bold = bold;
        if (typeof italic === "boolean") story.Italic = italic;
        var target = reference.box;
        var width = target[2] - target[0], height = target[3] - target[1];
        var box = bounds(shape);
        for (var i = 0; i < 4 && (box[2] - box[0] > width || box[3] - box[1] > height); i++) {
            var ratio = Math.min(width / (box[2] - box[0]), height / (box[3] - box[1]));
            story.Size = Number(story.Size) * ratio * 0.999;
            box = bounds(shape);
        }
        if (box[2] - box[0] > width || box[3] - box[1] > height ||
                String(story.Text) !== value || String(story.Font) !== reference.font) {
            fail("CorelDRAW could not fit and verify the record in the placeholder.");
        }
        shape.Move((target[0] + target[2] - box[0] - box[2]) / 2,
            (target[1] + target[3] - box[1] - box[3]) / 2);
        box = bounds(shape);
        if (!closeEnough(box[0] + box[2], target[0] + target[2]) ||
                !closeEnough(box[1] + box[3], target[1] + target[3])) {
            fail("CorelDRAW could not center the record in the placeholder.");
        }
    }

    function outputPath(folder, row, runID, index) {
        var stem = (row.name + " - " + row.number).replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g, "-")
            .replace(/^\.+/, "").slice(0, 70).trim();
        if (!stem) stem = "Job";
        return folder + "/" + stem + " - " + runID + "-" + index + ".cdr";
    }

    function pageSize(document) {
        var page = document.ActivePage;
        var width = Number(host.ConvertUnits(Number(page.SizeWidth), document.Unit, 3));
        var height = Number(host.ConvertUnits(Number(page.SizeHeight), document.Unit, 3));
        if (!isFinite(width) || !isFinite(height) || width <= 0 || height <= 0) {
            fail("CorelDRAW could not measure the template page for export.");
        }
        return { width: width, height: height };
    }

    function exportProduction(document, cdrPath) {
        if (OUTPUT_FORMAT === "cdr") return "";
        var size = pageSize(document), path = cdrPath.slice(0, -4) + "." + OUTPUT_FORMAT;
        var options = host.CreateStructExportOptions();
        options.Overwrite = false;
        var kind;
        if (OUTPUT_FORMAT === "png") {
            var x = Math.round(size.width * EXPORT_DPI / 25.4);
            var y = Math.round(size.height * EXPORT_DPI / 25.4);
            if (x < 1 || y < 1 || x > 16384 || y > 16384 || x * y > 100000000) {
                fail("The PNG export exceeds the safe pixel limit. Lower EXPORT_DPI or the page size.");
            }
            options.ImageType = 4; // cdrRGBColorImage
            options.SizeX = x;
            options.SizeY = y;
            options.ResolutionX = EXPORT_DPI;
            options.ResolutionY = EXPORT_DPI;
            options.Transparent = true;
            kind = 802; // cdrPNG
        } else {
            kind = 1345; // cdrSVG
        }
        var filter = document.ExportEx(path, kind, 1, options, host.CreateStructPaletteOptions()); // cdrCurrentPage
        if (!filter) fail("CorelDRAW did not return the " + OUTPUT_FORMAT.toUpperCase() + " exporter.");
        if (OUTPUT_FORMAT === "svg") {
            if (typeof filter.TextAsCurves !== "boolean" || typeof filter.EmbedImages !== "boolean") {
                fail("CorelDRAW did not expose safe SVG export settings.");
            }
            filter.TextAsCurves = true;
            filter.EmbedImages = true;
            if (filter.TextAsCurves !== true || filter.EmbedImages !== true) {
                fail("CorelDRAW did not accept SVG export settings.");
            }
            var mmPerUnit = [25.4, 1, 10][Number(filter.Units)];
            var actualWidth = Number(filter.Width) * mmPerUnit;
            var actualHeight = Number(filter.Height) * mmPerUnit;
            if (!mmPerUnit || !isFinite(actualWidth) || !isFinite(actualHeight) ||
                    Math.abs(actualWidth - size.width) > Math.max(0.5, size.width * 0.02) ||
                    Math.abs(actualHeight - size.height) > Math.max(0.5, size.height * 0.02)) {
                fail("CorelDRAW could not verify physical SVG page scale.");
            }
        }
        filter.Finish();
        return path;
    }

    function resultMessage(total, completed, folder) {
        var message = completed.length + " of " + total + " CDR files saved";
        if (!completed.length) return message + ".";
        return message + " in:\n" + folder + "\n\n" +
            completed.slice(0, 8).map(function (path) { return path.slice(folder.length + 1); }).join("\n") +
            (completed.length > 8 ? "\n…and " + (completed.length - 8) + " more." : "");
    }

    var rows = [], completed = [], exported = [], folder = "", current = "", working = null;
    try {
        rows = records();
        if (["cdr", "svg", "png"].indexOf(OUTPUT_FORMAT) < 0 ||
                (OUTPUT_FORMAT === "png" && (!isFinite(EXPORT_DPI) || EXPORT_DPI < 36 ||
                EXPORT_DPI > 2400 || Math.floor(EXPORT_DPI) !== EXPORT_DPI))) {
            fail("Set OUTPUT_FORMAT to cdr, svg, or png, and PNG EXPORT_DPI to a whole number from 36 to 2400.");
        }
        if (!Number(host.Documents.Count)) fail("Open a saved template CDR.");
        var master = host.ActiveDocument;
        var sourcePath = filePath(master.FullFileName);
        if (sourcePath.charAt(0) !== "/" || !/\.cdr$/i.test(sourcePath) || master.Dirty !== false) {
            fail("Save the template as a CDR before running the batch.");
        }
        folder = sourcePath.slice(0, sourcePath.lastIndexOf("/"));
        var selection = host.ActiveSelectionRange;
        var selected = Number(selection.Count) === 1 ? selection.Item(1) : null;
        var source = placeholder(selected);
        var pageIndex = Number(master.ActivePage.Index);
        if (!isFinite(pageIndex) || pageIndex < 1 || pageIndex > Number(master.Pages.Count)) {
            fail("CorelDRAW could not identify the template page.");
        }
        var selectedIndex = positionIn(master.ActivePage.Shapes, shapeID(selected));
        var availableLogos = logoKeys(master.ActivePage);
        rows.forEach(function (row, index) {
            if (row.logo && !Object.prototype.hasOwnProperty.call(availableLogos, row.logo)) {
                fail("Record " + (index + 1) + " requests missing logo " + row.logo + ".");
            }
        });
        var version = String(host.Version).match(/(\d+)\./);
        if (!version || Number(version[1]) < 23) fail("Use CorelDRAW 2021 or newer.");
        var runID = new Date().toISOString().replace(/[^0-9]/g, "") + "-" +
            Math.floor(Math.random() * 0x100000000).toString(16);

        for (var i = 0; i < rows.length; i++) {
            current = rows[i].name + " / " + rows[i].number;
            var previousCount = Number(host.Documents.Count);
            working = master.Duplicate();
            if (!working || working === master || Number(host.Documents.Count) !== previousCount + 1 ||
                    filePath(working.FullFileName).charAt(0) === "/" || filePath(master.FullFileName) !== sourcePath) {
                fail("CorelDRAW did not return an independent copy of the template.");
            }
            var copyPage = working.Pages.Item(pageIndex);
            copyPage.Activate();
            var copy = copyPage.Shapes.Item(selectedIndex);
            var copied = placeholder(copy);
            if (copied.text !== source.text || copied.font !== source.font ||
                    !closeEnough(copied.size, source.size) ||
                    !copied.box.every(function (value, n) { return closeEnough(value, source.box[n]); })) {
                fail("The copied placeholder does not match the selected template text.");
            }

            working.BeginCommandGroup(NAME + " — " + current);
            try {
                replaceAndFit(copy, render(rows[i]), copied);
                selectLogo(copyPage, rows[i].logo, availableLogos);
            }
            finally { working.EndCommandGroup(); }

            var destination = outputPath(folder, rows[i], runID, i + 1);
            var saveOptions = host.CreateStructSaveAsOptions();
            saveOptions.Version = Number(version[1]);
            saveOptions.Overwrite = false;
            saveOptions.Range = 0;
            working.SaveAs(destination, saveOptions);
            if (filePath(working.FullFileName) !== destination || working.Dirty !== false) {
                fail("The CDR did not verify after saving. Check the folder before retrying.");
            }
            completed.push(destination);
            var productionPath = exportProduction(working, destination);
            if (productionPath) exported.push(productionPath);
            working.Close();
            working = null;
        }
        current = "";
        master.Activate();
        alert(resultMessage(rows.length, completed, folder) +
            (exported.length ? "\n\n" + exported.length + " " + OUTPUT_FORMAT.toUpperCase() +
                " production files exported beside the CDR copies." : ""));
    } catch (error) {
        alert(NAME + " stopped" + (current ? " on " + current : "") + ".\n\n" +
            String(error.message || error) +
            (rows.length ? "\n\n" + resultMessage(rows.length, completed, folder) : "") +
            (working ? "\n\nThe working copy is open for inspection." : ""));
    }
}());
