const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const script = (raster, preset) => fs.readFileSync(path.join(root,
    'Sticker Cut Contour - ' + (raster ? 'Raster' : 'Vector') +
    (preset ? ' - ' + preset + ' mm' : '') + '.js'), 'utf8');
const collection = items => ({ get Count() { return items.length; }, Item: i => items[i - 1] });
const outer = [0, 0, 30, 30], hole = [8, 8, 20, 20], island = [10, 10, 12, 12], remote = [40, 0, 50, 10];
const expanded = [-2, -2, 32, 32], second = [38, -2, 52, 12];
const bounds = boxes => [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])),
    Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))];
const overlap = (a, b) => a[0] <= b[2] && a[2] >= b[0] && a[1] <= b[3] && a[3] >= b[1];

function geometry(boxes, open = false) {
    return {
        boxes,
        SubPaths: collection(boxes.map(box => ({
            Closed: !open,
            Nodes: collection([{ PositionX: box[0], PositionY: box[1] }, { PositionX: box[2], PositionY: box[3] }]),
            Segments: { Count: 4 },
            IsPointInside(x, y) { return x > box[0] && x < box[2] && y > box[1] && y < box[3]; },
            GetCopy() { return geometry([box], open); }
        }))),
        IntersectsWith(other) {
            const encloses = (a, b) => a.every((n, i) => i < 2 ? n < b[i] : n > b[i]);
            return boxes.some(a => other.boxes.some(b => overlap(a, b) && !encloses(a, b) && !encloses(b, a)));
        }
    };
}

function fixture(options = {}) {
    let nextID = 1, selection, boundaries = 0;
    const alerts = [], offsets = [], layers = [], commands = [];
    function layer(name) {
        const objects = [];
        const result = {
            Name: name, Visible: true, Editable: true, objects, Shapes: collection(objects),
            CreateCurve(curve) {
                if (name === 'Sticker Kiss Cut' && options.styleFailure) {
                    const cut = shape(result, curve);
                    cut.Outline.Color.CopyAssign = () => { throw Error('Style failed'); };
                    return cut;
                }
                return shape(result, curve);
            },
            Delete() { layers.splice(layers.indexOf(this), 1); }
        };
        layers.unshift(result);
        return result;
    }
    function shape(parent, curve, type = 3) {
        const [LeftX, BottomY, RightX, TopY] = bounds(curve.boxes);
        const result = {
            StaticID: nextID++, Type: type, Layer: parent, Curve: curve, LeftX, BottomY, RightX, TopY,
            Effects: { Count: 0 },
            Fill: { Type: 1, ApplyNoFill() { this.Type = 0; }, ApplyUniformFill() { this.Type = 1; } },
            Outline: { Type: 0, Width: 0, Color: { CopyAssign(color) {
                this.rgb = color;
                this.IsSpot = color.IsSpot;
                this.Name = color.Name;
            } },
                SetNoOutline() { this.Type = 0; } },
            CopyToLayer(destination) {
                const copy = shape(destination, curve, type);
                if (options.stroke && curve === strokeInput) {
                    copy.Fill.ApplyNoFill();
                    copy.Outline.Type = 1;
                    copy.Outline.Width = 2;
                    copy.Outline.ConvertToObject = () => {
                        copy.Curve = geometry([[1, 0, 20, 2]]);
                        copy.BottomY = 0;
                        copy.TopY = 2;
                        copy.Fill.ApplyUniformFill();
                        copy.Outline.SetNoOutline();
                        return copy;
                    };
                }
                return copy;
            },
            ConvertToCurves() { this.Type = 3; },
            Delete() { parent.objects.splice(parent.objects.indexOf(this), 1); },
            CreateContour(direction, width, steps) {
                assert.equal(direction, 1);
                assert.equal(steps, 1);
                offsets.push(width);
                const box = [LeftX - width, BottomY - width, RightX + width, TopY + width];
                const output = shape(parent, geometry([box], options.openOffset));
                return { Separate: () => collection([output, this]) };
            }
        };
        if (type === 5) result.Bitmap = { Trace(...args) {
            assert.deepEqual(args.slice(-3), [false, true, false]);
            if (options.traceFailure) throw Error('Trace failed');
            return { Finish: () => collection([shape(parent, geometry([outer, hole]))]) };
        } };
        parent.objects.push(result);
        return result;
    }
    function createRange(items = []) {
        return Object.assign(collection(items), {
            Add: item => items.push(item),
            CreateSelection() { selection = items.slice(); },
            CreateBoundary(x, y, placeOnTop, deleteSource) {
                assert.equal(deleteSource, false);
                const boxes = items.flatMap(item => item.Curve.boxes);
                assert.ok(x < bounds(boxes)[0] && y < bounds(boxes)[1]);
                const output = boundaries++ === 0 && options.initialPaths ? options.initialPaths : boxes;
                const final = boundaries === 2 && options.finalPaths ? options.finalPaths : output;
                return shape(items[0].Layer, geometry(final, options.openBoundary));
            }
        });
    }
    const artwork = layer('Artwork');
    const strokeInput = options.stroke && geometry([[1, 1, 20, 1]], true);
    const sources = options.stroke ? [shape(artwork, strokeInput)] :
        options.raster ? [shape(artwork, geometry([outer]), 5)] :
        [shape(artwork, geometry([outer, hole])), shape(artwork, geometry([remote]))];
    const existing = options.existing ? shape(layer('Sticker Kiss Cut'), geometry([options.existing])) : null;
    selection = sources.slice();
    const host = {
        Documents: { Count: 1 },
        ActiveDocument: {
            Unit: 3,
            BeginCommandGroup(name) { commands.push(name); },
            EndCommandGroup() { commands.push('end'); }
        },
        ActivePage: { Layers: collection(layers), CreateLayer: layer },
        get ActiveSelectionRange() { return createRange(selection); },
        CreateShapeRange: () => createRange(),
        ConvertUnits(value) { return value; },
        CreateRGBColor: (...rgb) => rgb,
        OutlineStyles: { Item: () => ({ DashCount: 0 }) },
        Palettes: collection([{
            Name: 'Roland VersaWorks',
            Colors: options.paletteColorsUnavailable ? undefined : options.paletteColorsMethod ? () => collection([
                { Name: 'PerfCutContour', IsSpot: true }
            ]) : collection(options.noPerfSwatch ? [] : [
                { Name: 'PerfCutContour', IsSpot: false },
                { Name: 'PerfCutContour', IsSpot: true }
            ])
        }])
    };
    function run(width = 2, raster = options.raster || false, preset = null) {
        const code = preset ? script(raster, preset) :
            script(raster).replace('var OFFSET_MM = 2;', 'var OFFSET_MM = ' + width + ';');
        vm.runInNewContext(code, { host, alert: message => alerts.push(message) });
    }
    return { run, sources, artwork, offsets, layers, alerts, commands, existing,
        get selection() { return selection; },
        get cuts() { return layers.find(l => l.Name === 'Sticker Kiss Cut')?.objects || []; }
    };
}

for (const raster of [false, true]) {
    for (const width of [1, 2, 3]) {
        test((raster ? 'raster' : 'vector') + ' ' + width + ' mm preset uses its named offset', () => {
            const f = fixture({ raster });
            f.run(width, raster, width);
            assert.deepEqual(f.offsets, raster ? [width] : [width, width]);
            assert.equal(f.cuts.length, raster ? 1 : 2);
            assert.match(f.alerts[0], new RegExp('Outside margin ' + width + ' mm'));
        });
    }
}

test('vector contours discard holes and nested islands before and after contouring', () => {
    const f = fixture({ initialPaths: [hole, remote, island, outer], finalPaths: [second, hole, expanded, island] });
    f.run();
    assert.deepEqual(f.offsets, [2, 2]);
    assert.equal(f.cuts.length, 2);
    assert.deepEqual(f.cuts.map(s => s.Curve.boxes[0]), [second, expanded]);
    for (const cut of f.cuts) {
        assert.equal(cut.Curve.SubPaths.Count, 1);
        assert.equal(cut.Curve.SubPaths.Item(1).Closed, true);
        assert.equal(cut.Fill.Type, 0);
        assert.equal(cut.Outline.Color.Name, 'PerfCutContour');
        assert.equal(cut.Outline.Color.IsSpot, true);
    }
    assert.deepEqual(f.artwork.objects, f.sources);
    assert.deepEqual(f.selection, f.cuts);
    assert.match(f.alerts[0], /2 closed/);
    assert.equal(f.commands.length, 2);
});

test('every contour template assigns the Roland perforated-cut spot swatch', () => {
    for (const raster of [false, true]) {
        for (const preset of [null, 1, 2, 3]) {
            const f = fixture({ raster });
            f.run(preset || 2, raster, preset);
            assert.ok(f.cuts.length > 0);
            for (const cut of f.cuts) {
                assert.equal(cut.Outline.Color.Name, 'PerfCutContour');
                assert.equal(cut.Outline.Color.IsSpot, true);
            }
        }
    }
});

test('missing Roland perforated-cut swatch stops before drawing', () => {
    const f = fixture({ noPerfSwatch: true });
    f.run();
    assert.equal(f.cuts.length, 0);
    assert.deepEqual(f.commands, []);
    assert.match(f.alerts[0], /PerfCutContour/);
});

test('raster and vector contours read CorelDRAW palette Colors as a method', () => {
    for (const raster of [false, true]) {
        const f = fixture({ raster, paletteColorsMethod: true });
        f.run();
        assert.ok(f.cuts.length > 0);
        assert.equal(f.cuts[0].Outline.Color.Name, 'PerfCutContour');
    }
});

test('CorelDRAW 2021 Mac still creates a raster cut when palette colors are unavailable', () => {
    const f = fixture({ raster: true, paletteColorsUnavailable: true });
    f.run();
    assert.equal(f.cuts.length, 1);
    assert.deepEqual(f.cuts[0].Outline.Color.rgb, [255, 0, 255]);
    assert.match(f.alerts[0], /apply.*PerfCutContour.*manually/i);
});

test('raster traces a copy and supports a zero-width finished edge', () => {
    const f = fixture({ raster: true });
    f.run(0);
    assert.deepEqual(f.offsets, []);
    assert.equal(f.cuts.length, 1);
    assert.deepEqual(f.cuts[0].Curve.boxes, [outer]);
    assert.deepEqual(f.artwork.objects, f.sources);
});

test('converts an open stroke in place on the copy while preserving the source', () => {
    const f = fixture({ stroke: true });
    f.run();
    assert.equal(f.sources[0].Curve.SubPaths.Item(1).Closed, false);
    assert.equal(f.cuts.length, 1);
    assert.deepEqual(f.cuts[0].Curve.boxes, [[-1, -2, 22, 4]]);
});

test('overlapping existing cuts stop a rerun at another width', () => {
    const f = fixture({ existing: expanded });
    f.run(3);
    assert.deepEqual(f.cuts, [f.existing]);
    assert.deepEqual(f.selection, f.sources);
    assert.match(f.alerts[0], /existing cut/i);
    assert.equal(f.layers.length, 2);
});

test('open geometry and trace or styling failures leave no cuts or temporary layers', () => {
    for (const options of [{ openBoundary: true }, { openOffset: true }, { raster: true, traceFailure: true }, { styleFailure: true }]) {
        const f = fixture(options);
        f.run();
        assert.equal(f.cuts.length, 0);
        assert.equal(f.layers.length, 1);
        assert.deepEqual(f.selection, f.sources);
        assert.deepEqual(f.artwork.objects, f.sources);
        assert.match(f.alerts[0], /stopped/i);
    }
});

test('invalid width and a vector selection passed to raster stop before editing', () => {
    for (const [width, raster] of [[-1, false], [2, true]]) {
        const f = fixture();
        f.run(width, raster);
        assert.deepEqual(f.commands, []);
        assert.equal(f.cuts.length, 0);
        assert.match(f.alerts[0], /stopped/i);
    }
});
