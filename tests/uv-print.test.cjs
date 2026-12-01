const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptPath = join(__dirname, '../UV Print Artwork Prep.js');
const range = shapes => ({ Count: shapes.length, Item: i => shapes[i - 1], SizeWidth: 100, SizeHeight: 50, LeftX: 5, BottomY: 10 });

function fixture(overrides = {}) {
    const alerts = [], exports = [], fills = [];
    const bitmap = { StaticID: 2, Type: 5, SizeWidth: 100, SizeHeight: 50, LeftX: 5, BottomY: 10, RotationAngle: 0, Bitmap: { SizeWidth: 600, SizeHeight: 300 } };
    const vector = {
        StaticID: 1, Type: 1, SizeWidth: 100, SizeHeight: 50, LeftX: 5, BottomY: 10, RotationAngle: 0,
        Fill: { Type: 1, ApplyUniformFill(color) { fills.push(['source', color]); } },
        Effects: { Count: 0 }, Transparency: { Type: 0 }, Outline: { Type: 0 },
        CreateSelection() {}
    };
    const copy = {
        ...vector,
        StaticID: 10,
        Fill: { Type: 1, ApplyUniformFill(color) { fills.push(['copy', color]); } },
        CreateSelection() {}
    };
    const shapes = overrides.shapes ? overrides.shapes(bitmap, vector) : [vector];
    let count = 1, finished = 0, closed = 0;
    const source = {
        FullFileName: overrides.unsaved ? '' : '/scratch/Label.cdr',
        Unit: 3,
        ActivePage: { Index: 1, Shapes: range(shapes) },
        ExportEx(...args) { exports.push(['source', ...args]); return filter(); },
        Duplicate() {
            if (overrides.badDuplicate) return source;
            count++;
            return duplicate;
        },
        Activate() {}
    };
    const duplicate = {
        FullFileName: '',
        Unit: 3,
        ActivePage: { Index: 1, Shapes: range([copy]) },
        // Mutating this scratch document must never touch the source.
        Dirty: true,
        ExportEx(...args) { exports.push(['copy', ...args]); return filter(); },
        Close() { closed++; count--; }
    };
    function filter() {
        return overrides.noFilter ? null : { Transparency: 2, Finish() { finished++; } };
    }
    const host = {
        Documents: { get Count() { return count; } },
        ActiveDocument: source,
        ActiveSelectionRange: range(shapes),
        ConvertUnits(v, from, to) {
            assert.equal(from, 3);
            return to === 1 ? v / 25.4 : v;
        },
        CreateStructPaletteOptions: () => ({ palette: true }),
        CreateStructExportOptions: () => ({}),
        CreateRGBColor: (...args) => args
    };
    let script = readFileSync(scriptPath, 'utf8');
    Object.entries(overrides.settings || {}).forEach(([key, value]) => {
        script = script.replace(new RegExp('var ' + key + ' = [^;]*;'), 'var ' + key + ' = ' + JSON.stringify(value) + ';');
    });
    vm.runInNewContext(script, { host, alert: message => alerts.push(message) });
    return { alerts, exports, fills, finished, closed };
}

test('exports only selected art as transparent 300 DPI PNG with its dimensions', () => {
    const r = fixture();
    assert.equal(r.finished, 1);
    const [doc, path, ...args] = r.exports[0];
    assert.equal(doc, 'source');
    assert.match(path, /^\/scratch\/Label - UV Print - .*\.png$/);
    assert.deepEqual(args, [802, 2, { Overwrite: false, ImageType: 4, SizeX: 1181, SizeY: 591, ResolutionX: 300, ResolutionY: 300, Transparent: true }, {palette: true}]);
    assert.match(r.alerts[0], /100\.00 × 50\.00 mm/);
});

test('preserves aspect when specifying a target width', () => {
    const r = fixture({settings: {TARGET_WIDTH_MM: 50, EXPORT_DPI: 600}});
    const {SizeX, SizeY, ResolutionX, ResolutionY} = r.exports[0][4];
    assert.deepEqual([SizeX, SizeY, ResolutionX, ResolutionY], [1181, 591, 600, 600]);
    assert.match(r.alerts[0], /50\.00 × 25\.00 mm/);
});

test('rejects incompatible target dimensions before creating a file', () => {
    const r = fixture({settings: {TARGET_WIDTH_MM: 100, TARGET_HEIGHT_MM: 51}});
    assert.equal(r.exports.length, 0);
    assert.match(r.alerts[0], /aspect ratio/i);
});

test('flags covering backgrounds and a bitmap whose effective DPI is low', () => {
    const r = fixture({shapes: (bitmap, vector) => [vector, bitmap]});
    assert.match(r.alerts[0], /possible background/i);
    assert.match(r.alerts[0], /152 DPI.*300 DPI/i);
});

test('estimates bitmap DPI at the requested output size', () => {
    const r = fixture({shapes: bitmap => [bitmap], settings: {TARGET_WIDTH_MM: 50}});
    assert.doesNotMatch(r.alerts[0], /below 300 DPI/i);
});

test('unavailable effective DPI is reported for rotated bitmaps', () => {
    const r = fixture({shapes: bitmap => [{...bitmap, RotationAngle: 35}]});
    assert.match(r.alerts[0], /could not estimate bitmap DPI/i);
});

test('a white ink coverage preview recolors a scratch duplicate only', () => {
    const r = fixture({settings: {WHITE_INK_PREVIEW: true}});
    assert.deepEqual(r.exports.map(x => x[0]), ['source', 'copy']);
    assert.deepEqual(r.exports[0].slice(2), r.exports[1].slice(2));
    assert.deepEqual(r.fills, [['copy', [255, 255, 255]]]);
    assert.match(r.exports[1][1], / - White Coverage Preview\.png$/);
    assert.match(r.alerts[0], /preview only/i);
    assert.equal(r.closed, 1);
});

test('unsupported white coverage leaves the full-color PNG available', () => {
    const r = fixture({shapes: bitmap => [bitmap], settings: {WHITE_INK_PREVIEW: true}});
    assert.deepEqual(r.exports.map(x => x[0]), ['source']);
    assert.match(r.alerts[0], /preview skipped/i);
});

test('refuses to recolor or close a duplicate with ambiguous identity', () => {
    const r = fixture({badDuplicate: true, settings: {WHITE_INK_PREVIEW: true}});
    assert.deepEqual(r.exports.map(x => x[0]), ['source']);
    assert.equal(r.closed, 0);
    assert.deepEqual(r.fills, []);
    assert.match(r.alerts[0], /independent scratch document/i);
});

test('unsaved drawing or unreadable PNG filter stops explicitly', () => {
    const unsaved = fixture({unsaved: true});
    assert.equal(unsaved.exports.length, 0);
    assert.match(unsaved.alerts[0], /save the drawing/i);
    const noFilter = fixture({noFilter: true});
    assert.equal(noFilter.finished, 0);
    assert.match(noFilter.alerts[0], /stopped.*PNG exporter/s);
});
