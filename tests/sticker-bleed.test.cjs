const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const script = path.join(__dirname, '../Sticker Bleed and Cut Setup.js');
const bounds = shape => [shape.LeftX, shape.BottomY, shape.RightX, shape.TopY];
const collection = items => ({ get Count() { return items.length; }, Item: index => items[index - 1] });

function fixture(options = {}) {
    const layers = [], calls = [], alerts = [];
    let nextId = 100;
    const color = { Name: 'Blue', IsSpot: false };
    const solid = { DashCount: 0 };
    const document = {
        Unit: 3,
        BeginCommandGroup(name) { calls.push(['begin', name]); },
        EndCommandGroup() { calls.push(['end']); }
    };

    function shape(layer, Type, box, path, topLevel = true) {
        const [LeftX, BottomY, RightX, TopY] = box;
        const item = {
            StaticID: nextId++, Layer: layer, Type, LeftX, BottomY, RightX, TopY, Curve: path,
            Effects: collection([]), Transparency: { Type: 0 },
            Fill: {
                Type: 0, UniformColor: color,
                ApplyUniformFill(fill) { this.Type = 1; this.UniformColor = fill; },
                ApplyNoFill() { this.Type = 0; }
            },
            Outline: {
                Width: 0,
                Color: { CopyAssign(cutColor) {
                    if (options.styleFailure) throw new Error('Native stroke assignment failed');
                    this.applied = cutColor;
                    this.Name = cutColor.Name;
                    this.IsSpot = cutColor.IsSpot;
                } },
                SetNoOutline() { this.Width = 0; }
            },
            OrderBackOf(anchor) {
                layer.objects.splice(layer.objects.indexOf(item), 1);
                layer.objects.splice(layer.objects.indexOf(anchor) + 1, 0, item);
            },
            Delete() { layer.objects.splice(layer.objects.indexOf(item), 1); },
            CreateSelection() {},
            ConvertToCurves() { this.Type = 3; }
        };
        if (topLevel) layer.objects.unshift(item);
        item.Duplicate = (x, y) => {
            assert.deepEqual([x, y], [0, 0]);
            const duplicateBox = options.duplicateOffset ? box.map(value => value + 1) : box;
            const duplicatePath = options.duplicateOffset ? geometry(duplicateBox) : path;
            return shape(layer, Type, duplicateBox, duplicatePath);
        };
        item.CreateContour = (direction, offset, steps, blend, outline, fill, finish, spacing, color, cap, corner, miter) => {
            assert.deepEqual([direction, steps, corner], [1, 1, 2]);
            calls.push(['offset', offset]);
            const offsetBox = [box[0] - offset, box[1] - offset, box[2] + offset, box[3] + offset];
            const group = shape(layer, 7, offsetBox, null);
            const leaf = shape(layer, 3, offsetBox, geometry(offsetBox, !options.openContour), false);
            group.Shapes = collection([leaf]);
            return {
                Contour: { ContourGroup: group },
                Separate() {
                    if (options.separateFailure) throw new Error('Native separation failure');
                    return collection([group, item]);
                }
            };
        };
        return item;
    }

    function geometry(box, closed = true) {
        return { box, SubPaths: collection([{ Closed: closed }]) };
    }
    function makeLayer(Name) {
        const objects = [];
        const result = {
            Name, Editable: true, Visible: true, objects, Shapes: collection(objects),
            CreateCurve(curve) { return shape(result, 3, curve.box, curve); },
            Delete() { layers.splice(layers.indexOf(result), 1); }
        };
        layers.push(result);
        return result;
    }

    const artwork = makeLayer('Artwork');
    const initialBox = [5, 5, 25, 15];
    const underlying = shape(artwork, 1, [0, 0, 100, 100], geometry([0, 0, 100, 100]));
    const source = shape(artwork, options.type || 1, initialBox, geometry(initialBox, !options.open));
    source.Fill.Type = options.fill === undefined ? 1 : options.fill;
    if (options.transparent) source.Transparency.Type = 1;
    if (options.powerclip) source.PowerClip = { Shapes: collection([]) };
    if (options.bitmapOverlap) shape(artwork, 5, [10, 10, 20, 12], null);
    if (options.bitmapFar) shape(artwork, 5, [110, 110, 115, 115], null);

    const page = {
        Layers: collection(layers), CreateLayer: makeLayer,
        get Shapes() { return collection(layers.flatMap(layer => layer.objects)); }
    };
    const spotCut = { Name: 'CutContour', IsSpot: true };
    const processCut = { Name: 'CutContour', IsSpot: false };
    const host = {
        Documents: { Count: 1 }, ActiveDocument: document, ActivePage: page,
        ActiveSelectionRange: collection(options.selection || [source]),
        Palettes: collection([{ Colors: collection([options.processCut ? processCut : spotCut]) }]),
        ConvertUnits(value, from, to) { assert.deepEqual([from, to], [3, 3]); return value; },
        CreateRGBColor(...rgb) { return { rgb }; },
        OutlineStyles: { Item(index) { assert.equal(index, 0); return solid; } }
    };
    const run = (override = value => value) => vm.runInNewContext(override(fs.readFileSync(script, 'utf8')), {
        host, alert: message => alerts.push(message)
    }, { filename: script });
    return { source, underlying, artwork, layers, calls, alerts, run, color, solid };
}

test('cuts at the finished outline and builds a separate same-fill bleed behind the artwork', () => {
    const fixtureResult = fixture();
    const { source, underlying, artwork, layers, calls, alerts, run, color, solid } = fixtureResult;
    run();
    const bleed = artwork.objects[2];
    assert.deepEqual(artwork.objects.slice(0, 2), [source, underlying]);
    assert.deepEqual(bounds(bleed), [3.5, 3.5, 26.5, 16.5]);
    assert.equal(bleed.Fill.UniformColor, color);
    assert.equal(bleed.Outline.Width, 0);
    const [cut] = layers[1].objects;
    assert.equal(layers[1].Name, 'Sticker Kiss Cut');
    assert.deepEqual(bounds(cut), bounds(source));
    assert.equal(cut.Fill.Type, 0);
    assert.deepEqual(cut.Outline.Color.applied.rgb, [255, 0, 255]);
    assert.equal(cut.Outline.Style, solid);
    assert.equal(source.Type, 1);
    assert.deepEqual(calls.map(item => item[0]), ['begin', 'offset', 'end']);
    assert.match(alerts[0], /1.5 mm bleed/);
});

test('adds an independent larger through-cut only when configured', () => {
    const { run, layers, source } = fixture();
    run(code => code.replace('var THROUGH_OFFSET_MM = null;', 'var THROUGH_OFFSET_MM = 3;'));
    assert.equal(layers[2].Name, 'Sticker Through Cut');
    const [through] = layers[2].objects;
    assert.deepEqual(bounds(through), [2, 2, 28, 18]);
    assert.deepEqual(bounds(layers[1].objects[0]), bounds(source));
});

test('assigns a named spot swatch if configured and present', () => {
    const { run, layers } = fixture();
    run(code => code.replace('var KISS_SPOT_NAME = "";', 'var KISS_SPOT_NAME = "CutContour";'));
    assert.equal(layers[1].objects[0].Outline.Color.IsSpot, true);
    assert.equal(layers[1].objects[0].Outline.Color.Name, 'CutContour');
});

test('refuses RGB with a configured spot name before creating anything', () => {
    const { run, layers, calls, alerts } = fixture({ processCut: true });
    run(code => code.replace('var KISS_SPOT_NAME = "";', 'var KISS_SPOT_NAME = "CutContour";'));
    assert.equal(layers.length, 1);
    assert.deepEqual(calls, []);
    assert.match(alerts[0], /spot.*CutContour/i);
});

for (const options of [{ fill: 2 }, { transparent: true }, { powerclip: true }]) {
    test('leaves unsupported automatic bleed to manual review ' + JSON.stringify(options), () => {
        const { run, artwork, layers, alerts } = fixture(options);
        run();
        assert.equal(artwork.objects.length, 2);
        assert.equal(layers[1].objects.length, 1);
        assert.match(alerts[0], /manual bleed/i);
    });
}

test('reports overlapping rasters without flagging a bitmap far away', () => {
    const { run, alerts } = fixture({ bitmapOverlap: true, bitmapFar: true });
    run();
    assert.match(alerts[0], /1 overlapping bitmap/);
});

test('stops on a coincident repeat without relying on shape names', () => {
    const { run, artwork, layers, alerts } = fixture();
    run();
    run();
    assert.equal(artwork.objects.length, 3);
    assert.equal(layers[1].objects.length, 1);
    assert.match(alerts[1], /already exists/i);
});

for (const options of [
    { open: true, type: 3 }, { type: 5 }, { openContour: true }, { separateFailure: true },
    { styleFailure: true }, { duplicateOffset: true }
]) {
    test('refuses or cleans up a failed run ' + JSON.stringify(options), () => {
        const { run, artwork, layers, alerts, source, underlying } = fixture(options);
        run();
        assert.equal(layers.length, 1);
        assert.deepEqual(artwork.objects, [source, underlying]);
        assert.match(alerts[0], /stopped/i);
    });
}
