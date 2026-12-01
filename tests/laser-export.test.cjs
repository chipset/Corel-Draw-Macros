const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const macroFolder = path.join(__dirname, '..');
const check = 'Check Artwork Before Engraving';
const exportSvg = 'Export Selection for LightBurn';

function range(items) {
    return { Count: items.length, Item: index => items[index - 1] };
}

function segment(start, end, type = 0) {
    return {
        Type: type,
        StartNode: { PositionX: start[0], PositionY: start[1] },
        EndNode: { PositionX: end[0], PositionY: end[1] }
    };
}

function bezier(start, firstControl, secondControl, end) {
    return {
        ...segment(start, end, 1),
        StartingControlPointX: firstControl[0], StartingControlPointY: firstControl[1],
        EndingControlPointX: secondControl[0], EndingControlPointY: secondControl[1]
    };
}

function pathShape(id, name, closed, segments) {
    return { StaticID: id, Name: name, Type: 3,
        Curve: { SubPaths: range([{ Closed: closed, Segments: range(segments) }]) } };
}

function run(name, options = {}) {
    const alerts = [];
    const results = [];
    const filter = options.filter ?? { TextAsCurves: false, EmbedImages: false, Units: 0, Width: 2, Height: 1 };
    filter.Finish = () => results.push(['finish', filter.TextAsCurves, filter.EmbedImages, filter.Units]);
    const selection = range(options.shapes ?? [{ StaticID: 1, Type: 6, Text: 'Editable name' }]);
    selection.SizeWidth = 2;
    selection.SizeHeight = 1;
    const host = {
        Documents: { Count: options.documents ?? 1 },
        ActiveSelectionRange: selection,
        ActiveDocument: {
            Unit: 1,
            FullFileName: options.file ?? '/Users/example/Projects/Shields.cdr',
            ExportEx(...args) {
                results.push(['export', ...args]);
                return filter;
            }
        },
        ConvertUnits(value, from, to) {
            assert.deepEqual([from, to], [1, 3]);
            return value * 25.4;
        },
        CreateStructExportOptions: () => ({ Overwrite: true }),
        CreateStructPaletteOptions: () => ({ Type: 'palette fixture' })
    };
    const file = path.join(macroFolder, name + '.js');
    let source = fs.readFileSync(file, 'utf8');
    if (options.expectedWidth) source = source.replace('EXPECTED_WIDTH_MM = null', 'EXPECTED_WIDTH_MM = ' + options.expectedWidth);
    vm.runInNewContext(source, { host, alert: value => alerts.push(value) }, { filename: file });
    return { alert: alerts[0], results, selection };
}

test('reports selection size in millimeters and does not export', () => {
    const { alert, results } = run(check, { expectedWidth: 50.8 });
    assert.match(alert, /50\.80 × 25\.40 mm/);
    assert.doesNotMatch(alert, /differs from/);
    assert.deepEqual(results, []);
});

test('flags open paths, reversed duplicate segments, nested bitmaps and dimension mismatch', () => {
    const open = pathShape(3, 'Open mark', false, [segment([1, 2], [3, 4])]);
    const reversed = pathShape(4, 'Copied mark', true, [
        segment([3, 4], [1, 2]), bezier([5, 6], [7, 9], [8, 8], [9, 10])
    ]);
    const bitmap = { StaticID: 5, Name: 'Logo image', Type: 5 };
    const group = { StaticID: 2, Type: 7, Shapes: range([open, bitmap]) };
    const { alert } = run(check, { shapes: [group, reversed], expectedWidth: 40 });
    assert.match(alert, /Open mark.*open subpath/i);
    assert.match(alert, /Copied mark.*coinciding with.*Open mark/i);
    assert.match(alert, /Logo image.*bitmap/i);
    assert.match(alert, /width differs from 40\.00 mm/i);
    assert.match(alert, /exact straight and Bézier segments/i);
});

test('does not misclassify Bezier segments with coincident endpoints', () => {
    const line = pathShape(1, 'Line', true, [segment([1, 2], [3, 4])]);
    const arc = pathShape(2, 'Arc', true, [bezier([1, 2], [2, 5], [4, 6], [3, 4])]);
    const differentArc = pathShape(3, 'Other arc', true, [bezier([1, 2], [1, 5], [4, 6], [3, 4])]);
    const { alert } = run(check, { shapes: [line, arc, differentArc] });
    assert.doesNotMatch(alert, /coinciding with/i);
});

test('flags duplicate Bezier segments with both matching and reversed traversal', () => {
    const original = pathShape(1, 'Original arc', false, [bezier([1, 2], [2, 5], [4, 6], [3, 4])]);
    const forward = pathShape(2, 'Arc copy', false, [bezier([1, 2], [2, 5], [4, 6], [3, 4])]);
    const reverse = pathShape(3, 'Reverse copy', false, [bezier([3, 4], [4, 6], [2, 5], [1, 2])]);
    const { alert } = run(check, { shapes: [original, forward, reverse] });
    assert.match(alert, /Arc copy.*coinciding with.*Original arc/i);
    assert.match(alert, /Reverse copy.*coinciding with.*Original arc/i);
});

test('flags unreadable Bezier handles and still checks subsequent segments', () => {
    const open = pathShape(1, 'Open', false, [segment([0, 0], [1, 0])]);
    const mixed = pathShape(2, 'Mixed', false, [segment([7, 7], [8, 8], 1), segment([1, 0], [0, 0])]);
    const { alert } = run(check, { shapes: [open, mixed] });
    assert.match(alert, /Mixed.*geometry that could not be checked/i);
    assert.match(alert, /Mixed.*coinciding with.*Open/i);
});

test('checks a rectangle display curve without converting the object', () => {
    const edges = [segment([0, 0], [2, 0])];
    const rectangle = { StaticID: 1, Name: 'Cut frame', Type: 1,
        DisplayCurve: { SubPaths: range([{ Closed: true, Segments: range(edges) }]) } };
    const line = pathShape(2, 'Overlay', false, edges);
    const { alert } = run(check, { shapes: [rectangle, line] });
    assert.match(alert, /Overlay.*coinciding with.*Cut frame/);
    assert.equal(rectangle.Type, 1);
});

test('reports unreadable native curve geometry', () => {
    const { alert } = run(check, { shapes: [{ Type: 3, Name: 'Custom path' }] });
    assert.match(alert, /Custom path.*geometry that could not be checked/i);
});

test('retains open-path findings if a later subpath is unreadable', () => {
    const shape = { Type: 3, Name: 'Mixed path', Curve: { SubPaths: range([
        { Closed: false, Segments: range([segment([0, 0], [1, 0])]) },
        { Closed: null }
    ]) } };
    const { alert } = run(check, { shapes: [shape] });
    assert.match(alert, /Mixed path.*open subpath/i);
    assert.match(alert, /Mixed path.*geometry that could not be checked/i);
});

test('exports only the selection with outlined text and preserves native inch scale', () => {
    const { alert, results, selection } = run(exportSvg);
    assert.match(alert, /SVG exported/);
    assert.match(results[0][1], /^\/Users\/example\/Projects\/Shields - LightBurn - .+\.svg$/);
    assert.deepEqual(results[0].slice(2), [1345, 2, { Overwrite: false }, { Type: 'palette fixture' }]);
    assert.deepEqual(results[1], ['finish', true, true, 0]);
    assert.equal(selection.Item(1).Text, 'Editable name');
});

test('preserves explicit metric unit and dimensions without assigning to any scale setting', () => {
    const filter = { TextAsCurves: false, EmbedImages: false,
        get Units() { return 1; }, get Width() { return 50.8; }, get Height() { return 25.4; } };
    const { alert, results } = run(exportSvg, { filter });
    assert.match(alert, /SVG exported/);
    assert.deepEqual(results[1], ['finish', true, true, 1]);
});

test('stops if the native exporter labels inch measurements as millimeters', () => {
    const filter = { TextAsCurves: false, EmbedImages: false, Units: 1, Width: 2, Height: 1 };
    const { alert, results } = run(exportSvg, { filter });
    assert.match(alert, /SVG scale could not be confirmed/i);
    assert.equal(results.length, 1);
});

test('stops if the native exporter uses pixels for the SVG dimensions', () => {
    const filter = { TextAsCurves: false, EmbedImages: false, Units: 3, Width: 192, Height: 96 };
    const { alert, results } = run(exportSvg, { filter });
    assert.match(alert, /SVG.*physical units/i);
    assert.equal(results.length, 1);
});

test('preflights the selection before exporting and includes findings with the path', () => {
    const bitmap = { Name: 'Logo image', Type: 5 };
    const { alert, results } = run(exportSvg, { shapes: [bitmap] });
    assert.match(alert, /Logo image.*bitmap/i);
    assert.match(alert, /50\.80 × 25\.40 mm/);
    assert.equal(results.length, 2);
});

for (const [reason, options, pattern] of [
    ['no drawing', { documents: 0 }, /Open a drawing/],
    ['no selection', { shapes: [] }, /Select the artwork/],
    ['unsaved source', { file: 'Untitled-1' }, /Save the CorelDRAW drawing/]
]) {
    test('does not export when there is ' + reason, () => {
        const { alert, results } = run(exportSvg, options);
        assert.match(alert, pattern);
        assert.deepEqual(results, []);
    });
}

test('does not finish if native SVG settings are unavailable', () => {
    const { alert, results } = run(exportSvg, { filter: {} });
    assert.match(alert, /SVG export setting.*unsupported/i);
    assert.equal(results.length, 1);
});
