/* CorelDRAW 2021 for Mac. Set CUP_PRESET to a preset below and replace the
 * sample measurements with your own. Seam keepout is the total unprinted
 * width across both ends of the flat wrap. All measurements are in mm.
 */
(function () {
    "use strict";

    var CUP_PRESET = "Example Straight Cup";
    var CUP_PRESETS = {
        "Example Straight Cup": {
            sample: true,
            circumferenceMm: 250,
            wrapHeightMm: 105,
            seamKeepoutMm: 4,
            topClearanceMm: 5,
            bottomClearanceMm: 5
        },
        "Example Tapered Cup": {
            sample: true,
            topDiameterMm: 88,
            bottomDiameterMm: 72,
            wrapHeightMm: 105,
            seamKeepoutMm: 4,
            topClearanceMm: 5,
            bottomClearanceMm: 5
        }
    };

    var COMMAND = "Cup Wrap Template Builder";
    var MILLIMETERS = 3;
    var document;

    function measurement(value, name, allowZero) {
        if (typeof value !== "number" || !isFinite(value) || value < 0 || (!allowZero && value === 0)) {
            throw new Error(name + " must be " + (allowZero ? "zero or a positive number" : "a positive number") + " in mm.");
        }
        return value;
    }

    function wrapGeometry(preset) {
        var tapered = preset.topDiameterMm !== undefined || preset.bottomDiameterMm !== undefined;
        var height = measurement(preset.wrapHeightMm, "Wrap height", false);
        var seam = measurement(preset.seamKeepoutMm, "Total seam keepout", true);
        var topClearance = measurement(preset.topClearanceMm, "Top clearance", true);
        var bottom = measurement(preset.bottomClearanceMm, "Bottom clearance", true);
        var topDiameter, bottomDiameter, width;
        if (tapered) {
            if (preset.circumferenceMm !== undefined) {
                throw new Error("Use a circumference or both top and bottom diameters for a preset.");
            }
            topDiameter = measurement(preset.topDiameterMm, "Top diameter", false);
            bottomDiameter = measurement(preset.bottomDiameterMm, "Bottom diameter", false);
            width = Math.PI * Math.max(topDiameter, bottomDiameter);
        } else {
            width = measurement(preset.circumferenceMm, "Circumference", false);
        }
        if (!isFinite(width) || seam >= width / 2) {
            throw new Error("Reduce the seam keepout so both front and back centers fit within the wrap.");
        }
        var top = height - topClearance;
        if (top <= bottom) throw new Error("Top and bottom clearances must leave usable wrap height.");

        return {
            width: width, height: height, left: seam / 2, right: width - seam / 2,
            bottom: bottom, top: top, front: width / 4, back: width * 3 / 4,
            tapered: tapered, topDiameter: topDiameter, bottomDiameter: bottomDiameter
        };
    }

    function guideLayer(page, name) {
        var layer = page.CreateLayer(name);
        if (!layer) throw new Error("CorelDRAW could not create the " + name + " layer.");
        layer.Printable = false;
        if (layer.Printable !== false) {
            throw new Error("CorelDRAW could not verify the nonprinting " + name + " layer.");
        }
        return layer;
    }

    function styleLine(shape, color) {
        if (!shape) throw new Error("CorelDRAW could not draw a wrap guide.");
        shape.Outline.Color.CopyAssign(color);
        shape.Outline.Width = 0.15;
    }

    function line(layer, x1, y1, x2, y2, color) {
        styleLine(layer.CreateLineSegment(x1, y1, x2, y2), color);
    }

    function label(layer, x, y, value, color) {
        var text = layer.CreateArtisticText(x, y, value, 0, 0, "Helvetica", 9, 0, 0, 0, 1);
        if (!text) throw new Error("CorelDRAW could not label a wrap guide.");
        text.Fill.ApplyUniformFill(color);
    }

    function drawGuides(page, geometry) {
        var frameLayer = guideLayer(page, "JIG FRAME");
        var notes = guideLayer(page, "WRAP GUIDES");
        var light = host.CreateRGBColor(119, 129, 143);
        var frameColor = host.CreateRGBColor(31, 110, 94);
        var frontColor = host.CreateRGBColor(25, 91, 163);
        var backColor = host.CreateRGBColor(135, 65, 155);

        var frame = frameLayer.CreateRectangle2(geometry.left, geometry.bottom,
            geometry.right - geometry.left, geometry.top - geometry.bottom);
        styleLine(frame, frameColor);
        frame.Fill.ApplyNoFill();

        if (geometry.left > 0) {
            line(notes, geometry.left, 0, geometry.left, geometry.height, light);
            line(notes, geometry.right, 0, geometry.right, geometry.height, light);
        }
        if (geometry.bottom > 0) {
            line(notes, 0, geometry.bottom, geometry.width, geometry.bottom, light);
        }
        if (geometry.top < geometry.height) {
            line(notes, 0, geometry.top, geometry.width, geometry.top, light);
        }
        line(notes, geometry.front, geometry.bottom, geometry.front, geometry.top, frontColor);
        line(notes, geometry.back, geometry.bottom, geometry.back, geometry.top, backColor);

        if (geometry.width >= 70 && geometry.top - geometry.bottom >= 12) {
            var labelY = geometry.top - 5;
            label(notes, geometry.front + 1.5, labelY, "FRONT", frontColor);
            label(notes, geometry.back + 1.5, labelY, "BACK", backColor);
        }

        frameLayer.Editable = false;
        notes.Editable = false;
    }

    function report(preset, geometry) {
        var wrap = geometry.width.toFixed(2) + " × " + geometry.height.toFixed(2) + " mm";
        var safe = (geometry.right - geometry.left).toFixed(2) + " × " +
            (geometry.top - geometry.bottom).toFixed(2) + " mm";
        return CUP_PRESET + (preset.sample ? "\nSample measurements. Measure your cup before using the template." : "") +
            "\n\nFlat wrap: " + wrap + "\nUsable artwork area: " + safe +
            "\nFront center: " + geometry.front.toFixed(2) + " mm from the left seam edge" +
            "\nBack center: " + geometry.back.toFixed(2) + " mm from the left seam edge" +
            (geometry.tapered ? "\n\nMeasured diameters: " + geometry.topDiameter.toFixed(2) +
                " mm top, " + geometry.bottomDiameter.toFixed(2) + " mm bottom.\n" +
                "This unwarped reference uses the wider end. Use the production software for taper compensation." : "") +
            "\n\nPlace the design on the artwork layer. Save the drawing to reuse the template.";
    }

    try {
        if (!Object.prototype.hasOwnProperty.call(CUP_PRESETS, CUP_PRESET)) {
            throw new Error("Set CUP_PRESET to a name in CUP_PRESETS.");
        }
        var preset = CUP_PRESETS[CUP_PRESET];
        var geometry = wrapGeometry(preset);
        document = host.CreateDocument();
        if (!document) throw new Error("CorelDRAW could not open a new template drawing.");

        var page = document.ActivePage;
        var artworkLayer = document.ActiveLayer;
        document.BeginCommandGroup(COMMAND);
        try {
            document.Unit = MILLIMETERS;
            page.SetSize(geometry.width, geometry.height);
            if (Number(document.Unit) !== MILLIMETERS ||
                    !(Math.abs(Number(page.SizeWidth) - geometry.width) < 0.01) ||
                    !(Math.abs(Number(page.SizeHeight) - geometry.height) < 0.01)) {
                throw new Error("CorelDRAW could not verify the requested wrap size.");
            }
            drawGuides(page, geometry);
        } finally {
            document.EndCommandGroup();
        }
        artworkLayer.Activate();
        alert(report(preset, geometry));
    } catch (error) {
        alert(COMMAND + " stopped.\n\n" + String(error.message || error) +
            (document ? "\n\nThe new template may be incomplete. Review it before saving or exporting." : ""));
    }
}());
