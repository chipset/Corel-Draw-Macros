const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '../Cup Wrap Template Builder.js');

function run(options = {}) {
    let script = fs.readFileSync(scriptPath, 'utf8');
    for (const [key, value] of Object.entries(options.edits || {})) {
        const pattern = new RegExp(key + ': [^,\\n]+');
        assert.match(script, pattern);
        script = script.replace(pattern, key + ': ' + JSON.stringify(value));
    }
    if (options.preset) {
        script = script.replace('var CUP_PRESET = "Example Straight Cup";',
            'var CUP_PRESET = ' + JSON.stringify(options.preset) + ';');
    }

    const source = Object.freeze({ Name: 'Existing customer artwork' });
    const events = [];
    const created = [];
    const alerts = [];
    const host = {
        ActiveDocument: source,
        CreateRGBColor(...values) { return values; },
        CreateDocument() {
            const layers = [];
            const page = {
                CreateLayer(name) {
                    const layer = {
                        Name: name, Printable: true, Editable: true, Shapes: [],
                        CreateRectangle2(...geometry) {
                            const item = shape('rectangle', geometry);
                            this.Shapes.push(item);
                            return item;
                        },
                        CreateLineSegment(...geometry) {
                            const item = shape('line', geometry);
                            this.Shapes.push(item);
                            return item;
                        },
                        CreateArtisticText(...geometry) {
                            const item = shape('label', geometry);
                            this.Shapes.push(item);
                            return item;
                        },
                        Activate() { events.push(['activate', this.Name]); }
                    };
                    if (options.ignorePrintable) {
                        Object.defineProperty(layer, 'Printable', { get: () => true, set() {} });
                    }
                    layers.push(layer);
                    return layer;
                },
                SetSize(width, height) {
                    this.SizeWidth = width;
                    this.SizeHeight = height;
                }
            };
            const document = {
                Unit: 1, ActivePage: page, Layers: layers,
                ActiveLayer: { Name: 'Layer 1', Activate() { events.push(['activate', this.Name]); } },
                BeginCommandGroup(name) { events.push(['begin', name]); },
                EndCommandGroup() { events.push(['end']); }
            };
            created.push(document);
            host.ActiveDocument = document;
            return document;
        }
    };
    function shape(kind, geometry) {
        return {
            kind, geometry,
            Fill: { ApplyNoFill() {}, ApplyUniformFill() {} },
            Outline: { Width: 0, Color: { CopyAssign() {} } }
        };
    }
    vm.runInNewContext(script, { host, alert: message => alerts.push(message) }, { filename: scriptPath });
    return { source, host, events, created, alerts };
}

function layer(document, name) {
    return document.Layers.find(entry => entry.Name === name);
}

test('places the reusable jig frame inside all measured clearances in a separate mm drawing', () => {
    const { source, host, created, alerts, events } = run();
    assert.equal(source.Name, 'Existing customer artwork');
    assert.equal(created.length, 1);
    const [document] = created;
    assert.equal(host.ActiveDocument, document);
    assert.equal(document.Unit, 3);
    assert.deepEqual([document.ActivePage.SizeWidth, document.ActivePage.SizeHeight], [250, 105]);
    const frame = layer(document, 'JIG FRAME');
    assert.equal(frame.Printable, false);
    assert.equal(frame.Shapes.length, 1);
    assert.deepEqual(frame.Shapes[0].geometry, [2, 5, 246, 95]);
    assert.equal(layer(document, 'WRAP GUIDES').Printable, false);
    assert.deepEqual(events, [
        ['begin', 'Cup Wrap Template Builder'], ['end'], ['activate', 'Layer 1']
    ]);
    assert.match(alerts[0], /Sample measurements/i);
});

test('places front and back centerlines half a circumference apart', () => {
    const { created } = run();
    const guides = layer(created[0], 'WRAP GUIDES').Shapes;
    assert.ok(guides.some(guide => guide.kind === 'line' && JSON.stringify(guide.geometry) === '[62.5,5,62.5,100]'));
    assert.ok(guides.some(guide => guide.kind === 'line' && JSON.stringify(guide.geometry) === '[187.5,5,187.5,100]'));
    assert.ok(guides.some(guide => guide.kind === 'line' && JSON.stringify(guide.geometry) === '[2,0,2,105]'));
    assert.ok(guides.some(guide => guide.kind === 'line' && JSON.stringify(guide.geometry) === '[248,0,248,105]'));
});

test('records both taper diameters and uses the wider rim as an unwarped reference', () => {
    const { created, alerts } = run({ preset: 'Example Tapered Cup' });
    const document = created[0];
    assert.equal(document.ActivePage.SizeWidth, 88 * Math.PI);
    assert.equal(document.ActivePage.SizeHeight, 105);
    assert.match(alerts[0], /88(?:\.00)? mm top.*72(?:\.00)? mm bottom/);
    assert.match(alerts[0], /unwarped/i);
});

for (const options of [
    { preset: 'Missing preset' },
    { edits: { circumferenceMm: 0 } },
    { edits: { topClearanceMm: 104 } },
    { edits: { seamKeepoutMm: 125 } },
    { edits: { bottomClearanceMm: -1 } },
    { preset: 'Example Tapered Cup', edits: { topDiameterMm: 0 } }
]) {
    test('refuses invalid settings before opening a drawing ' + JSON.stringify(options), () => {
        const { source, host, created, alerts } = run(options);
        assert.equal(created.length, 0);
        assert.equal(host.ActiveDocument, source);
        assert.equal(alerts.length, 1);
        assert.match(alerts[0], /stopped/i);
    });
}

test('closes the Undo group if CorelDRAW cannot create safely nonprinting guide layers', () => {
    const { source, created, alerts, events } = run({ ignorePrintable: true });
    assert.equal(source.Name, 'Existing customer artwork');
    assert.equal(created.length, 1);
    assert.deepEqual(events, [['begin', 'Cup Wrap Template Builder'], ['end']]);
    assert.match(alerts[0], /nonprinting/i);
});
