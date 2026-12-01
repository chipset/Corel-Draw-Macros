const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const file = path.join(__dirname, '../BN-20A and CE8000 Sheet Fit.js');
const range = items => ({get Count() { return items.length; }, Item: i => items[i - 1]});
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.00001, actual + ' vs ' + expected);

function run(options = {}, settings = []) {
    const alerts = [];
    const commands = [];
    const pages = [];
    let activePage, id = 10;
    const scale = options.inches ? 1 / 25.4 : 1;
    const mm = value => value * scale;

    function shape(layer, x, y, width, height) {
        const item = {
            StaticID: id++, LeftX: x, BottomY: y, Fill: {ApplyNoFill() {}}, Outline: {},
            get RightX() { return this.LeftX + width; },
            get TopY() { return this.BottomY + height; },
            Move(dx, dy) { this.LeftX += dx; this.BottomY += dy; },
            CopyToLayer(destination) {
                if (options.failCopy) throw new Error('Corel copy unavailable');
                return shape(destination, mm(80), mm(60), width, height);
            }
        };
        layer.items.unshift(item);
        return item;
    }
    function makePage(width, height, left = mm(-5), bottom = mm(8)) {
        const layers = [];
        const page = {
            SizeWidth: width, SizeHeight: height, LeftX: left, BottomY: bottom,
            Layers: range(layers),
            Activate() { activePage = page; },
            CreateLayer(Name) {
                const items = [];
                const layer = {
                    Name, items, Shapes: range(items), Printable: true, Editable: true,
                    CreateRectangle2: (x, y, w, h) => shape(layer, x, y, w, h)
                };
                layers.unshift(layer);
                return layer;
            }
        };
        pages.push(page);
        return page;
    }

    const source = makePage(mm(600), mm(700));
    source.Activate();
    const inkLayer = source.CreateLayer('Print Artwork');
    const cutLayer = source.CreateLayer('Sticker Kiss Cut');
    cutLayer.Printable = false;
    const ink = shape(inkLayer, mm(12), mm(15), mm(90), mm(40));
    const cut = shape(cutLayer, mm(10), mm(12), mm(options.width || 95), mm(45));
    const host = {
        Documents: {Count: 1}, ActiveSelectionRange: range(options.detached ? [{StaticID: 900}] : [ink, cut]),
        ActiveDocument: {
            Unit: options.inches ? 1 : 3,
            get ActivePage() { return activePage; },
            Pages: range(pages),
            BeginCommandGroup: name => commands.push(name),
            EndCommandGroup: () => commands.push('end'),
            AddPagesEx(count, width, height) { assert.equal(count, 1); makePage(width, height); }
        },
        ConvertUnits: (value, from, to) => (assert.equal(from, 3), assert.equal(to, options.inches ? 1 : 3), mm(value))
    };
    let sourceCode = fs.readFileSync(file, 'utf8');
    for (const [name, value] of settings) {
        const setting = new RegExp('var ' + name + ' = [^;]+;');
        assert.match(sourceCode, setting);
        sourceCode = sourceCode.replace(setting, 'var ' + name + ' = ' + value + ';');
    }
    vm.runInNewContext(sourceCode, {host, alert: message => alerts.push(message)});
    return {source, pages, activePage, ink, cut, alerts, commands, mm};
}

test('makes an 18 × 24 in sheet with a clear mark border and registered full-scale copies', () => {
    for (const inches of [false, true]) {
        const result = run({inches});
        const {mm, activePage: page} = result;
        assert.equal(result.pages.length, 2);
        close(page.SizeWidth, mm(457.2));
        close(page.SizeHeight, mm(609.6));
        const guide = page.Layers.Item(1), cutLayer = page.Layers.Item(2), inkLayer = page.Layers.Item(3);
        const area = guide.Shapes.Item(1);
        assert.equal(guide.Printable, false);
        assert.equal(guide.Editable, false);
        assert.equal(cutLayer.Printable, false);
        close(area.LeftX - page.LeftX, mm(45));
        close(area.BottomY - page.BottomY, mm(65));
        close(page.LeftX + page.SizeWidth - area.RightX, mm(45));
        close(page.BottomY + page.SizeHeight - area.TopY, mm(45));
        const cut = cutLayer.Shapes.Item(1), ink = inkLayer.Shapes.Item(1);
        close(cut.LeftX + cut.RightX, area.LeftX + area.RightX);
        close(cut.BottomY + cut.TopY, area.BottomY + area.TopY);
        close(cut.RightX - cut.LeftX, mm(95));
        close(ink.LeftX - cut.LeftX, mm(2));
        close(ink.BottomY - cut.BottomY, mm(3));
        close(result.ink.LeftX, mm(12));
        assert.match(result.alerts[0], /Graphtec Studio 2/);
        assert.deepEqual(result.commands, ['BN-20A and CE8000 Sheet Fit', 'end']);
    }
});

test('refuses oversized artwork, unsafe printer widths and malformed selections before editing', () => {
    for (const result of [
        run({width: 368}),
        run({}, [['VERSAWORKS_WIDTH_MM', 481]]),
        run({width: 131}, [['CE8000_WORKING_WIDTH_MM', 220]]),
        run({detached: true})
    ]) {
        assert.equal(result.pages.length, 1);
        assert.deepEqual(result.commands, []);
        assert.match(result.alerts[0], /stopped/i);
    }
});

test('a configured narrower cutter working width limits the output', () => {
    const {activePage, alerts} = run({}, [['CE8000_WORKING_WIDTH_MM', 350]]);
    close(activePage.SizeWidth, 350);
    assert.match(alerts[0], /350\.00 × 609\.60 mm/);
});

test('check-only mode measures the selection without creating a page', () => {
    const result = run({}, [['CHECK_ONLY', true]]);
    assert.equal(result.pages.length, 1);
    assert.deepEqual(result.commands, []);
    assert.match(result.alerts[0], /fits/i);
});

test('closes the named Undo group if a native copy fails after adding the page', () => {
    const result = run({failCopy: true});
    assert.deepEqual(result.commands, ['BN-20A and CE8000 Sheet Fit', 'end']);
    assert.match(result.alerts[0], /Undo/);
});
