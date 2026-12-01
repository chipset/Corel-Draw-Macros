const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scriptPath = path.join(__dirname, '../Make a Batch of Names.js');
const masterPath = '/drawings/Name Template.cdr';
const range = items => ({ get Count() { return items.length; }, Item(index) { return items[index - 1]; } });

function fixture(options = {}) {
    const copies = [];
    const outputs = [];
    const alerts = [];
    const documents = [];
    const trimCalls = [];

    function document(fileName, batchIndex) {
        const story = { Text: 'Template', Size: 60, Font: 'Helvetica', Bold: false, Italic: true };
        const owner = {
            StaticID: 112, Type: 6, Locked: false, Selectable: true,
            Layer: null, Text: { Type: 0, Story: story }, Effects: range([]),
            LeftX: 10, BottomY: 20,
            get RightX() { return this.LeftX + story.Text.length * story.Size / 60; },
            get TopY() { return this.BottomY + story.Size / 60; },
            Move(x, y) { this.LeftX += x; this.BottomY += y; },
            CreateContour(direction, width, steps) {
                assert.equal(direction, 1);
                assert.equal(steps, 1);
                assert.equal(width, 2 / 72);
                let group = {
                    StaticID: 115, Type: 7, LeftX: 0, BottomY: 0, RightX: 30, TopY: 30,
                    Shapes: range([{
                        StaticID: 116, Type: 3,
                        Trim(target, keepSource, keepTarget) {
                            assert.equal(target, background);
                            assert.equal(keepSource, true);
                            assert.equal(keepTarget, false);
                            if (batchIndex === options.trimFailsAt) throw new Error('Trim test failure');
                            trimCalls.push(story.Text);
                            background.trimmed = true;
                            return background;
                        }
                    }]),
                    Delete() { siblings.splice(siblings.indexOf(group), 1); }
                };
                siblings.splice(1, 0, group);
                return {
                    Contour: { Direction: direction, Steps: steps, ContourGroup: group },
                    Separate() { return range([owner, group]); }
                };
            }
        };
        const background = {
            StaticID: 113, Type: 1, Locked: false, Selectable: true, Effects: range([]),
            LeftX: 0, BottomY: 0, RightX: 40, TopY: 40
        };
        if (batchIndex === options.mismatchAt) owner.Text.Story.Text = 'Other name';
        const siblings = [owner, background];
        owner.Layer = { Shapes: range(siblings), Editable: true };
        const page = { Index: 1, Shapes: range(siblings), Activate() {} };
        const doc = {
            Unit: 1, FullFileName: fileName, Dirty: batchIndex === 0 ? !!options.dirty : false,
            Pages: range([page]), ActivePage: page,
            BeginCommandGroup() {},
            EndCommandGroup() {},
            SaveAs(destination, saveOptions) {
                assert.equal(saveOptions.Version, 23);
                assert.equal(saveOptions.Overwrite, false);
                assert.equal(saveOptions.Range, 0);
                if (batchIndex === options.silentSaveAt) return;
                const item = {
                    destination, text: story.Text, size: story.Size, font: story.Font,
                    centerX: (owner.LeftX + owner.RightX) / 2,
                    centerY: (owner.BottomY + owner.TopY) / 2,
                    trimmed: background.trimmed
                };
                outputs.push(item);
                this.FullFileName = destination;
                this.Dirty = false;
            },
            Activate() { host.ActiveDocument = doc; },
            Close() { documents.splice(documents.indexOf(doc), 1); }
        };
        return { doc, owner, background };
    }

    const master = document(options.untitled ? '' : masterPath, 0);
    documents.push(master.doc);
    function copy() {
        if (options.wrongCopy) return master.doc;
        const entry = document(options.linkedCopy ? '/drawings/Other drawing.cdr' : '', copies.length + 1);
        copies.push(entry);
        documents.push(entry.doc);
        return entry.doc;
    }
    const host = {
        Documents: range(documents), ActiveDocument: master.doc,
        ActiveSelectionRange: range([master.owner]), Version: 'Version 23.1.0.389',
        ConvertUnits(points, unit, documentUnit) {
            assert.equal(documentUnit, 1);
            assert.equal(unit, 14);
            return points / 72;
        },
        CreateRGBColor: (r, g, b) => ({ r, g, b }),
        CreateStructSaveAsOptions: () => ({ Version: 0 })
    };
    master.doc.Duplicate = copy;
    return { master, copies, outputs, alerts, trimCalls, documents, host };
}

function run(names, options) {
    const f = fixture(options);
    const source = fs.readFileSync(scriptPath, 'utf8');
    const configured = source.replace('var NAMES = [];', 'var NAMES = ' + JSON.stringify(names) + ';');
    assert.notEqual(configured, source, 'test should have configured the supplied names');
    vm.runInNewContext(configured, { host: f.host, alert: message => f.alerts.push(message) });
    return f;
}

test('makes named CDR copies, fits long names, and leaves the master untouched', () => {
    const f = run(['Amy', 'Alexandriana', 'Amy']);
    assert.deepEqual(f.outputs.map(o => o.text), ['Amy', 'Alexandriana', 'Amy']);
    assert.deepEqual(f.trimCalls, ['Amy', 'Alexandriana', 'Amy']);
    assert.equal(f.outputs[0].size, 60);
    assert.ok(f.outputs[1].size < 60);
    assert.ok(f.outputs[1].size * 'Alexandriana'.length / 60 <= 8);
    assert.deepEqual(f.outputs.map(o => o.font), ['Helvetica', 'Helvetica', 'Helvetica']);
    for (const output of f.outputs) {
        assert.ok(output.trimmed);
        assert.ok(Math.abs(output.centerX - 14) < 0.001);
        assert.ok(Math.abs(output.centerY - 20.5) < 0.001);
    }
    assert.equal(new Set(f.outputs.map(o => o.destination)).size, 3);
    assert.match(f.outputs[0].destination, /^\/drawings\/Amy.+\.cdr$/);
    assert.equal(f.master.owner.Text.Story.Text, 'Template');
    assert.equal(f.master.background.trimmed, undefined);
    assert.deepEqual(f.documents, [f.master.doc]);
    assert.equal(f.host.ActiveDocument, f.master.doc);
    assert.match(f.alerts[0], /3 of 3/);
});

test('refuses a duplicate already associated with an on-disk drawing', () => {
    const f = run(['Amy'], { linkedCopy: true });
    assert.equal(f.outputs.length, 0);
    assert.equal(f.copies[0].owner.Text.Story.Text, 'Template');
    assert.match(f.alerts[0], /independent copy/);
});

test('never edits the master when CorelDRAW returns it as an alleged copy', () => {
    const f = run(['Amy'], { wrongCopy: true });
    assert.equal(f.master.owner.Text.Story.Text, 'Template');
    assert.equal(f.outputs.length, 0);
    assert.match(f.alerts[0], /independent copy/);
});

test('stops before output on invalid names and an unsaved master', () => {
    for (const [names, options] of [
        [['Amy', '\n'], {}], [['../Amy'], {}], [['Amy'], { dirty: true }], [['Amy'], { untitled: true }]
    ]) {
        const f = run(names, options);
        assert.equal(f.copies.length, 0);
        assert.equal(f.outputs.length, 0);
    }
});

test('refuses to mutate a copy whose placeholder differs', () => {
    const f = run(['Amy'], { mismatchAt: 1 });
    assert.equal(f.outputs.length, 0);
    assert.equal(f.copies[0].owner.Text.Story.Text, 'Other name');
    assert.match(f.alerts[0], /placeholder/);
});

test('reports completed files and stops at a failed trim', () => {
    const f = run(['Amy', 'Sam', 'Pat'], { trimFailsAt: 2 });
    assert.deepEqual(f.outputs.map(o => o.text), ['Amy']);
    assert.equal(f.copies.length, 2);
    assert.match(f.alerts[0], /1 of 3/);
    assert.match(f.alerts[0], /Sam/);
    assert.match(f.alerts[0], /Trim test failure/);
});

test('does not report a silent native save as completed', () => {
    const f = run(['Amy', 'Sam'], { silentSaveAt: 1 });
    assert.equal(f.outputs.length, 0);
    assert.equal(f.copies.length, 1);
    assert.match(f.alerts[0], /0 of 2/);
    assert.match(f.alerts[0], /did not verify/);
});
