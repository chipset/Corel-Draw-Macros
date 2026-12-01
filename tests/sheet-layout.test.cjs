const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const script = path.join(__dirname, '../Sheet Layout and Yield.js');
function collection(items) {
    return {get Count() { return items.length; }, Item(index) { return items[index - 1]; }};
}

function fixture(options = {}) {
    const alerts = [];
    const log = [];
    const pages = [];
    let nextID = 10;
    let activePage;
    const inch = options.unitsPerInch || 1;

    function shape(layer, left, bottom, width, height) {
        const item = {
            StaticID: nextID++, Layer: layer,
            LeftX: left, BottomY: bottom,
            get RightX() { return this.LeftX + width; },
            get TopY() { return this.BottomY + height; },
            CopyToLayer(targetLayer) {
                if (options.copyFails) throw new Error('Native copy failure');
                log.push('copy ' + layer.Name);
                return shape(targetLayer, left, bottom, width, height);
            },
            Move(x, y) { this.LeftX += x; this.BottomY += y; }
        };
        layer.items.unshift(item);
        return item;
    }

    function page(width, height, left = 0, bottom = 0) {
        const layers = [];
        const result = {
            SizeWidth: width, SizeHeight: height, LeftX: left, BottomY: bottom,
            Layers: collection(layers),
            get Shapes() { return collection(layers.flatMap(layer => layer.items)); },
            Activate() { activePage = result; },
            CreateLayer(name) {
                assert.equal(activePage, result);
                const items = [];
                const layer = {Name: name, Shapes: collection(items), items, Printable: true};
                layers.unshift(layer);
                return layer;
            }
        };
        pages.push(result);
        return result;
    }

    const master = page(8.5 * inch, 11 * inch);
    master.Activate();
    const printLayer = master.CreateLayer('Print');
    const cutLayer = master.CreateLayer('Kiss Cut');
    cutLayer.Printable = false;
    const cut = shape(cutLayer, 4 * inch, 3 * inch, (options.itemWidth || 2) * inch, 3 * inch);
    const print = shape(printLayer, 4.25 * inch, 3.25 * inch, 1.5 * inch, 2.5 * inch);
    const selected = options.detached ? [{StaticID: 999}] : [cut, print];
    const document = {
        Unit: 9,
        get ActivePage() { return activePage; },
        Pages: collection(pages),
        BeginCommandGroup(name) { log.push('begin ' + name); },
        EndCommandGroup() { log.push('end'); },
        AddPagesEx(count, width, height) {
            log.push('add ' + count);
            for (let index = 0; index < count; index++) page(width, height, -2 * inch, 4 * inch);
        }
    };
    const host = {
        Documents: {Count: 1},
        ActiveDocument: document,
        ActiveSelectionRange: collection(selected),
        ConvertUnits(value, from, to) {
            assert.deepEqual([from, to], [1, 9]);
            return value * inch;
        }
    };
    return {host, master, pages, print, cut, log, alerts, active: () => activePage};
}

function run(options, settingEdits = []) {
    const f = fixture(options);
    let source = fs.readFileSync(script, 'utf8');
    for (const [setting, replacement] of settingEdits) {
        assert.ok(source.includes(setting), 'test setting exists in script: ' + setting);
        source = source.replace(setting, replacement);
    }
    vm.runInNewContext(source, {host: f.host, alert: message => f.alerts.push(message)});
    return f;
}

test('lays out 42 pieces on one new physical 18 × 24 sheet and reports 8 more on a second sheet', () => {
    const f = run();
    assert.equal(f.pages.length, 2);
    const page = f.pages[1];
    assert.equal(page.SizeWidth, 18);
    assert.equal(page.SizeHeight, 24);
    assert.equal(f.active(), page);
    assert.match(f.alerts[0], /42 pieces per sheet/);
    assert.match(f.alerts[0], /2 sheets.*1 full.*8 pieces/i);
    assert.match(f.alerts[0], /1 layout page/);
    assert.equal(f.log[0], 'begin Sheet Layout and Yield');
    assert.equal(f.log.at(-1), 'end');
});

test('preserves source, cut registration, layer names, printability and stacking', () => {
    const f = run();
    const page = f.pages[1];
    const cut = page.Layers.Item(1);
    const print = page.Layers.Item(2);
    assert.equal(cut.Name, 'Kiss Cut');
    assert.equal(cut.Printable, false);
    assert.equal(print.Name, 'Print');
    assert.equal(cut.Shapes.Count, 42);
    assert.equal(print.Shapes.Count, 42);
    for (let i = 1; i <= 42; i++) {
        const a = cut.Shapes.Item(i), b = print.Shapes.Item(i);
        assert.equal(b.LeftX - a.LeftX, 0.25);
        assert.equal(b.BottomY - a.BottomY, 0.25);
    }
    assert.equal(cut.Shapes.Item(42).LeftX, -1.5);
    assert.equal(cut.Shapes.Item(42).TopY, 27.5);
    assert.equal(cut.Shapes.Item(41).LeftX, 1);
    assert.equal(cut.Shapes.Item(35).TopY, 24);
    assert.equal(f.cut.LeftX, 4);
    assert.equal(f.print.BottomY, 3.25);
    assert.equal(f.master.Shapes.Count, 2);
});

test('optionally builds all sheets, with only the remainder on the last page', () => {
    const f = run({}, [['CREATE_ALL_SHEETS = false', 'CREATE_ALL_SHEETS = true']]);
    assert.equal(f.pages.length, 3);
    assert.equal(f.pages[1].Shapes.Count, 84);
    assert.equal(f.pages[2].Shapes.Count, 16);
    assert.match(f.alerts[0], /2 layout pages/);
});

test('converts the selected stock, margins and spacing to document units', () => {
    const f = run({unitsPerInch: 25.4});
    const page = f.pages[1];
    assert.ok(Math.abs(page.SizeWidth - 457.2) < 0.0001);
    assert.ok(Math.abs(page.Layers.Item(1).Shapes.Item(42).LeftX + 38.1) < 0.0001);
    assert.match(f.alerts[0], /42 pieces per sheet/);
});

test('rejects an oversize item before adding pages', () => {
    const f = run({itemWidth: 18});
    assert.deepEqual(f.log, []);
    assert.match(f.alerts[0], /does not fit/i);
});

test('rejects selected children outside the top-level page artwork before editing', () => {
    const f = run({detached: true});
    assert.deepEqual(f.log, []);
    assert.match(f.alerts[0], /top-level/i);
});

test('leaves a named Undo action and reports a partial native failure', () => {
    const f = run({copyFails: true});
    assert.deepEqual(f.log, ['begin Sheet Layout and Yield', 'add 1', 'end']);
    assert.match(f.alerts[0], /Native copy failure/);
    assert.match(f.alerts[0], /Undo/i);
    assert.equal(f.master.Shapes.Count, 2);
});
