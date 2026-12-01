const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const moduleDir = path.join(__dirname, '..');
const range = items => ({ Count: items.length, Item: index => items[index - 1] });

function run(points, hasContour = false) {
    const calls = [];
    const alerts = [];
    function shape(StaticID, Type) {
        return {
            StaticID, Type, Selectable: true, Effects: range([]),
            LeftX: 0, RightX: 5, BottomY: 0, TopY: 5
        };
    }
    const text = shape(1, 6);
    text.Text = { Story: { Text: 'Laser sample' } };
    const cutter = shape(2, 3);
    const background = shape(3, 1);
    const trimmed = shape(4, 3);
    const effect = {
        Type: 6,
        Contour: { Direction: 1, Steps: 1, ContourGroup: cutter },
        Separate() { calls.push(['separate']); return range([text, cutter]); }
    };
    text.Layer = { Shapes: range([text, cutter, background]) };
    if (hasContour) text.Effects = range([effect]);
    text.CreateContour = (direction, offset, steps) => {
        calls.push(['create', direction, offset, steps]);
        return effect;
    };
    cutter.Trim = (target, keepSource, keepTarget) => {
        calls.push(['trim', target.StaticID, keepSource, keepTarget]);
        return trimmed;
    };
    cutter.Delete = () => calls.push(['delete', cutter.StaticID]);
    trimmed.CreateSelection = () => calls.push(['select', trimmed.StaticID]);
    const host = {
        Documents: { Count: 1 },
        ActiveSelectionRange: range([text]),
        ActiveDocument: {
            Unit: 3,
            BeginCommandGroup: name => calls.push(['begin', name]),
            EndCommandGroup: () => calls.push(['end'])
        },
        ConvertUnits(value, from, to) {
            assert.deepEqual([from, to], [14, 3]);
            return value / 72;
        },
        CreateRGBColor() { return {}; }
    };
    const name = 'Contour and Trim - ' + points + ' pt';
    const file = path.join(moduleDir, name + '.js');
    vm.runInNewContext(fs.readFileSync(file, 'utf8'), { host, alert: message => alerts.push(message) });
    return { name, calls, alerts, text };
}

for (const points of [1, 2, 3]) {
    test(points + ' pt preset creates the selected offset and trims in one Undo step', () => {
        const { name, calls, alerts, text } = run(points);
        assert.deepEqual(alerts, []);
        assert.deepEqual(calls, [
            ['begin', name], ['create', 1, points / 72, 1], ['separate'],
            ['trim', 3, true, false], ['delete', 2], ['select', 4], ['end']
        ]);
        assert.equal(text.Text.Story.Text, 'Laser sample');
    });
}

test('a preset reports a live contour before applying a different gap', () => {
    const { calls, alerts } = run(2, true);
    assert.deepEqual(calls, []);
    assert.match(alerts[0], /clear the live contour/i);
});
