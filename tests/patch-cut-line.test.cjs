const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const script = path.join(__dirname, '..', 'Make a Patch Cut Line.js');
const collection = items => ({ get Count() { return items.length; }, Item: index => items[index - 1] });
const curve = (closed = true, count = 1) => ({
    SubPaths: collection(Array.from({ length: count }, () => ({ Closed: closed })))
});

function fixture(options = {}) {
    let nextId = 10;
    const alerts = [], calls = [];
    const layers = [];
    const doc = {
        Unit: 1,
        BeginCommandGroup(name) { calls.push(['begin', name]); },
        EndCommandGroup() { calls.push(['end']); }
    };
    function layer(name) {
        const objects = [];
        const result = {
            Name: name, Visible: true, Editable: true, objects, Shapes: collection(objects),
            CreateCurve(path) {
                if (options.createFailure) throw new Error('Native curve failure');
                const cut = shape(result, 3, options.cutBox || [-2 / 25.4, -2 / 25.4, 2 + 2 / 25.4, 1 + 2 / 25.4], path);
                if (options.ignoreName) Object.defineProperty(cut, 'Name', {get: () => '', set() {}});
                return cut;
            },
            Delete() { layers.splice(layers.indexOf(result), 1); }
        };
        layers.push(result);
        return result;
    }
    const artwork = layer('Artwork');
    const cutLayer = options.existingLayer ? layer('Patch Cut Lines') : null;
    const box = [0, 0, 2, 1];
    function shape(parent, type, bounds, geometry, topLevel = true) {
        const [LeftX, BottomY, RightX, TopY] = bounds;
        const target = {
            Type: type, StaticID: nextId++, Layer: parent, Name: '', LeftX, BottomY, RightX, TopY,
            Curve: geometry, Effects: collection([]),
            Fill: { Type: 1, ApplyNoFill() { this.Type = 0; } },
            Outline: {
                Color: { CopyAssign(color) {
                    if (options.styleFailure) throw new Error('Native stroke failure');
                    this.rgb = color;
                } },
                Style: { DashCount: 2 }
            },
            CreateSelection() { calls.push(['select', this.StaticID]); },
            Delete() { parent.objects.splice(parent.objects.indexOf(target), 1); }
        };
        if (topLevel) parent.objects.push(target);
        target.ConvertToCurves = function () {
            target.Type = 3;
            target.Curve = geometry;
        };
        return target;
    }
    const source = shape(artwork, options.type || 1, box, curve(!options.open, options.compound ? 2 : 1));
    if (options.sourceEffects) source.Effects = collection([{ Type: 6 }]);
    source.Duplicate = function (x, y) {
        assert.deepEqual([x, y], [0, 0]);
        const duplicate = shape(artwork, source.Type, box, source.Curve);
        duplicate.CreateContour = function (direction, offset, steps, blend, first, second, third, spacing, color, cap, corner, miter) {
            assert.deepEqual([direction, steps, blend, spacing, color, cap, corner, miter], [1, 1, 0, 0, 0, 0, 2, 0]);
            assert.strictEqual(offset, 2 / 25.4);
            calls.push(['contour', duplicate.StaticID]);
            const path = curve(!options.openResult, options.multiplePaths ? 2 : 1);
            const bounds = [-offset, -offset, 2 + offset, 1 + offset];
            const group = shape(artwork, 7, bounds, null);
            const leaf = shape(artwork, 3, bounds, path, false);
            group.Shapes = collection([leaf]);
            return {
                Contour: { ContourGroup: group },
                Separate() {
                    if (options.extraResult) shape(artwork, 3, bounds, path);
                    if (options.separateFailure) throw new Error('Could not separate');
                    return collection([duplicate, group]);
                }
            };
        };
        return duplicate;
    };
    if (options.duplicateLine) {
        const previous = shape(cutLayer, 3, box, curve());
        previous.Name = 'Patch Cut Line for ' + source.StaticID;
    }
    if (options.otherCutBox) shape(cutLayer, 3, options.otherCutBox, curve());
    if (options.lockedLayer) cutLayer.Editable = false;

    const host = {
        Documents: { Count: 1 }, ActiveDocument: doc,
        ActivePage: { Layers: collection(layers), CreateLayer: layer },
        ActiveSelectionRange: collection(options.noSelection ? [] : [source]),
        ConvertUnits(value, from, to) {
            assert.deepEqual([from, to], [3, 1]);
            return value / 25.4;
        },
        CreateRGBColor: (...rgb) => rgb,
        OutlineStyles: { Item(index) { assert.equal(index, 0); return { DashCount: 0 }; } }
    };
    function run() { vm.runInNewContext(fs.readFileSync(script, 'utf8'), {host, alert: msg => alerts.push(msg)}, {filename: script}); }
    return { artwork, source, layers, alerts, calls, run };
}

test('adds one offset curve on the cut layer, with solid red stroke and no fill', () => {
    const f = fixture();
    f.run();
    assert.deepEqual(f.alerts, []);
    assert.deepEqual(f.artwork.objects, [f.source]);
    assert.equal(f.source.Type, 1);
    const layer = f.layers[1];
    assert.equal(layer.Name, 'Patch Cut Lines');
    assert.equal(layer.objects.length, 1);
    const cut = layer.objects[0];
    assert.equal(cut.Curve.SubPaths.Count, 1);
    assert.equal(cut.Curve.SubPaths.Item(1).Closed, true);
    assert.deepEqual([cut.LeftX, cut.BottomY, cut.RightX, cut.TopY], [-2 / 25.4, -2 / 25.4, 2 + 2 / 25.4, 1 + 2 / 25.4]);
    assert.equal(cut.Fill.Type, 0);
    assert.deepEqual(cut.Outline.Color.rgb, [255, 0, 0]);
    assert.equal(cut.Outline.Style.DashCount, 0);
    assert.ok(Math.abs(cut.Outline.Width - 0.1 / 25.4) < 1e-12);
    assert.deepEqual(f.calls.map(call => call[0]), ['begin', 'contour', 'select', 'end']);
});

test('a repeat keeps the existing cut rather than adding a second laser path', () => {
    const f = fixture({ existingLayer: true, duplicateLine: true });
    f.run();
    assert.match(f.alerts[0], /already exists/);
    assert.equal(f.layers[1].objects.length, 1);
    assert.deepEqual(f.calls, []);
});

test('a repeat stops when CorelDRAW silently ignored the original cut name', () => {
    const f = fixture({ ignoreName: true });
    f.run();
    assert.deepEqual(f.alerts, []);
    const firstCut = f.layers[1].objects[0];
    assert.equal(firstCut.Name, '');

    f.run();
    assert.match(f.alerts[0], /same size and position/i);
    assert.deepEqual(f.layers[1].objects, [firstCut]);
    assert.deepEqual(f.artwork.objects, [f.source]);
});

test('creates a cut when an unnamed path of the same size is elsewhere', () => {
    const f = fixture({
        existingLayer: true,
        otherCutBox: [4 - 2 / 25.4, -2 / 25.4, 6 + 2 / 25.4, 1 + 2 / 25.4]
    });
    f.run();
    assert.deepEqual(f.alerts, []);
    assert.equal(f.layers[1].objects.length, 2);
});

for (const [options, reason] of [
    [{ noSelection: true }, /select one/i],
    [{ type: 3, open: true }, /closed/i],
    [{ type: 2, open: true }, /closed/i],
    [{ type: 3, compound: true }, /single closed/i],
    [{ type: 7 }, /rectangle|ellipse/i],
    [{ existingLayer: true, lockedLayer: true }, /unlock/i],
    [{ sourceEffects: true }, /effects/i]
]) {
    test('refuses invalid input without persistent edits ' + JSON.stringify(options), () => {
        const f = fixture(options);
        f.run();
        assert.match(f.alerts[0], reason);
        assert.deepEqual(f.artwork.objects, [f.source]);
        if (options.existingLayer) assert.equal(f.layers[1].objects.length, 0);
        else assert.equal(f.layers.length, 1);
    });
}

for (const options of [
    { multiplePaths: true },
    { openResult: true },
    { extraResult: true },
    { separateFailure: true },
    { createFailure: true },
    { styleFailure: true },
    { cutBox: [0, 0, 2, 1] }
]) {
    test('cleans temporary shapes after failure ' + JSON.stringify(options), () => {
        const f = fixture(options);
        f.run();
        assert.equal(f.alerts.length, 1);
        assert.deepEqual(f.artwork.objects, [f.source]);
        assert.equal(f.layers.length, 1);
        assert.deepEqual(f.calls.at(-1), ['end']);
    });
}
