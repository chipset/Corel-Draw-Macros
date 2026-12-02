/* CorelDRAW 2021 for Mac. Select top-level artwork on layers named Engrave,
 * Score, and/or Cut. This creates selected, color-mapped copies for LightBurn;
 * the source artwork stays in place. Export only the selected copies.
 * LightBurn layer colors: 00 black, 01 blue, 02 red.
 */
(function () {
    "use strict";

    var NAME = "Map Laser Layers";
    var OUTPUT_PREFIX = "LightBurn ";
    var MAP = {
        Engrave: { layer: "LightBurn 00 Engrave", rgb: [0, 0, 0] },
        Score: { layer: "LightBurn 01 Score", rgb: [0, 0, 255] },
        Cut: { layer: "LightBurn 02 Cut", rgb: [255, 0, 0] }
    };
    var GROUP = 7, BITMAP = 5;

    function fail(message) { throw new Error(message); }
    function id(shape) {
        var value = Number(shape && shape.StaticID);
        if (!isFinite(value) || value <= 0) fail("CorelDRAW could not identify an artwork object.");
        return value;
    }
    function box(shape) {
        var result = [Number(shape.LeftX), Number(shape.BottomY), Number(shape.RightX), Number(shape.TopY)];
        if (!result.every(isFinite) || result[2] <= result[0] || result[3] <= result[1]) {
            fail("CorelDRAW could not measure the artwork.");
        }
        return result;
    }
    function sameBox(left, right) {
        return left.every(function (value, index) { return Math.abs(value - right[index]) <= 0.0001; });
    }
    function walk(shape, depth, visit) {
        if (depth > 40) fail("The artwork has too many nested groups.");
        if (Number(shape.Type) === GROUP) {
            var children = shape.Shapes;
            if (!children || !Number(children.Count)) fail("An artwork group is empty or unreadable.");
            for (var i = 1; i <= children.Count; i++) walk(children.Item(i), depth + 1, visit);
            return;
        }
        visit(shape);
    }
    function checkStyle(shape) {
        if (Number(shape.Type) === BITMAP) fail("Keep bitmap engraving separate; this mapper handles vector artwork only.");
        if (shape.Effects && Number(shape.Effects.Count) > 0) fail("Convert live effects to ordinary artwork first.");
        var fill = Number(shape.Fill && shape.Fill.Type);
        var outline = Number(shape.Outline && shape.Outline.Type);
        if ((fill !== 0 && fill !== 1) || !isFinite(outline) || (fill === 0 && outline === 0)) {
            fail("Use plain vector fills or outlines. Gradients and invisible objects cannot be mapped safely.");
        }
    }
    function colorMatches(color, rgb) {
        return color && Number(color.IsSpot) !== 1 &&
            Number(color.RGBRed) === rgb[0] && Number(color.RGBGreen) === rgb[1] &&
            Number(color.RGBBlue) === rgb[2];
    }
    function style(shape, color, rgb) {
        walk(shape, 0, function (part) {
            if (Number(part.Fill.Type) === 1) {
                part.Fill.UniformColor.CopyAssign(color);
                if (!colorMatches(part.Fill.UniformColor, rgb)) fail("CorelDRAW could not verify the mapped fill color.");
            }
            if (Number(part.Outline.Type) !== 0) {
                part.Outline.Color.CopyAssign(color);
                if (!colorMatches(part.Outline.Color, rgb)) fail("CorelDRAW could not verify the mapped outline color.");
            }
        });
    }

    var created = [], originalSelection = null;
    try {
        if (!Number(host.Documents.Count)) fail("Open a drawing first.");
        var document = host.ActiveDocument;
        var page = document.ActivePage;
        var selected = host.ActiveSelectionRange;
        if (!selected || !Number(selected.Count)) fail("Select vector artwork on Engrave, Score, or Cut layers.");
        originalSelection = selected;

        var topLevel = Object.create(null), sourceLayers = Object.create(null), targets = Object.create(null);
        for (var p = 1; p <= page.Shapes.Count; p++) topLevel[id(page.Shapes.Item(p))] = true;
        for (var l = 1; l <= page.Layers.Count; l++) {
            var layer = page.Layers.Item(l);
            if (String(layer.Name).indexOf(OUTPUT_PREFIX) === 0) targets[String(layer.Name)] = true;
        }
        var sources = [], seen = Object.create(null);
        for (var i = 1; i <= selected.Count; i++) {
            var source = selected.Item(i), sourceID = id(source);
            if (!topLevel[sourceID] || seen[sourceID]) fail("Select distinct top-level artwork on the active page.");
            seen[sourceID] = true;
            var sourceLayer = source.Layer;
            var category = String(sourceLayer && sourceLayer.Name);
            var mapping = MAP[category];
            if (!mapping || !Object.prototype.hasOwnProperty.call(MAP, category)) {
                fail("Selected artwork must be on Engrave, Score, or Cut layers; found " + category + ".");
            }
            if (source.Locked || sourceLayer.Editable === false || sourceLayer.Visible === false) {
                fail("Unlock and show the selected artwork and its source layer first.");
            }
            if (targets[mapping.layer]) fail("Remove or rename existing " + mapping.layer + " output before rerunning.");
            walk(source, 0, checkStyle);
            sources.push({ shape: source, category: category, box: box(source) });
            sourceLayers[category] = true;
        }

        var result = host.CreateShapeRange();
        document.BeginCommandGroup(NAME);
        try {
            var output = Object.create(null);
            ["Engrave", "Score", "Cut"].forEach(function (category) {
                if (!sourceLayers[category]) return;
                var newLayer = page.CreateLayer(MAP[category].layer);
                if (!newLayer || String(newLayer.Name) !== MAP[category].layer) {
                    fail("CorelDRAW could not create the " + MAP[category].layer + " output layer.");
                }
                created.push(newLayer);
                output[category] = newLayer;
            });
            sources.forEach(function (entry) {
                var copy = entry.shape.CopyToLayer(output[entry.category]);
                if (!copy || id(copy) === id(entry.shape) || !sameBox(box(copy), entry.box)) {
                    fail("CorelDRAW did not make a same-size, same-position copy.");
                }
                var rgb = MAP[entry.category].rgb;
                style(copy, host.CreateRGBColor(rgb[0], rgb[1], rgb[2]), rgb);
                result.Add(copy);
            });
            result.CreateSelection();
        } catch (error) {
            var recovery = false;
            created.forEach(function (layer) { try { layer.Delete(); } catch (_) { recovery = true; } });
            try { originalSelection.CreateSelection(); } catch (_) { recovery = true; }
            if (recovery) fail(String(error.message || error) + " Use Undo to remove partial output.");
            throw error;
        } finally {
            document.EndCommandGroup();
        }
        alert(sources.length + " mapped vector " + (sources.length === 1 ? "object" : "objects") +
            " selected for LightBurn export. Check modes, speed, and power in LightBurn.");
    } catch (error) {
        alert(NAME + " stopped.\n\n" + String(error.message || error));
    }
}());
