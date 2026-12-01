const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const macro = path.join(__dirname, '../Place Artwork in a Jig.js');

function shape(StaticID, Name, left, bottom, width, height) {
    return {
        StaticID, Name, Type: 1, RotationAngle: 0,
        LeftX: left, BottomY: bottom, RightX: left + width, TopY: bottom + height,
        Layer: { Editable: true }
    };
}

function fixture({ failFit = false, leaveArtworkInPlace = false, modify } = {}) {
    const frame = shape(1, 'JIG FRAME', 50, 20, 40, 20);
    frame.Locked = true;
    const left = shape(2, '', 0, 0, 2, 4);
    const right = shape(3, '', 6, 2, 2, 2);
    const page = [frame, left, right];
    const selected = [left, right];
    const actions = [], alerts = [];
    const collection = objects => ({ Count: objects.length, Item: i => objects[i - 1] });
    const layers = [];
    if (modify) modify({ frame, left, right, page, selected, layers });
    for (const layer of layers) {
        layer.Shapes = collection(layer.extraShapes || page.filter(item => item.Layer === layer));
    }
    const selection = {
        ...collection(selected),
        get SizeWidth() {
            return Math.max(...selected.map(s => s.RightX)) - Math.min(...selected.map(s => s.LeftX));
        },
        get SizeHeight() {
            return Math.max(...selected.map(s => s.TopY)) - Math.min(...selected.map(s => s.BottomY));
        },
        get LeftX() { return Math.min(...selected.map(s => s.LeftX)); },
        get RightX() { return Math.max(...selected.map(s => s.RightX)); },
        get BottomY() { return Math.min(...selected.map(s => s.BottomY)); },
        get TopY() { return Math.max(...selected.map(s => s.TopY)); },
        SetSize(width, height) {
            actions.push(['resize', width, height]);
            if (failFit) throw new Error('fit failed');
            if (leaveArtworkInPlace) return;
            // Exercise a native reference point other than the center.
            const anchorX = this.RightX, anchorY = this.TopY;
            const scaleX = width / this.SizeWidth, scaleY = height / this.SizeHeight;
            for (const item of selected) {
                item.LeftX = anchorX + (item.LeftX - anchorX) * scaleX;
                item.RightX = anchorX + (item.RightX - anchorX) * scaleX;
                item.BottomY = anchorY + (item.BottomY - anchorY) * scaleY;
                item.TopY = anchorY + (item.TopY - anchorY) * scaleY;
            }
        },
        Move(x, y) {
            actions.push(['move', x, y]);
            for (const item of selected) {
                item.LeftX += x;
                item.RightX += x;
                item.BottomY += y;
                item.TopY += y;
            }
        }
    };
    const host = {
        Documents: { Count: 1 },
        ActiveSelectionRange: selection,
        ActiveDocument: {
            ActivePage: { Shapes: collection(page), Layers: collection(layers) },
            BeginCommandGroup: name => actions.push(['begin', name]),
            EndCommandGroup: () => actions.push(['end'])
        }
    };

    vm.runInNewContext(fs.readFileSync(macro, 'utf8'), { host, alert: msg => alerts.push(msg) }, { filename: macro });
    return { frame, left, right, actions, alerts };
}

function nativeGuideLayer({ frame, layers }) {
    Object.defineProperty(frame, 'Name', { get: () => '', set() {} });
    frame.Name = 'JIG FRAME';
    frame.Layer = { Name: 'JIG FRAME', Editable: false };
    layers.push(frame.Layer);
}

test('finds a locked named guide layer when native object-name writes have no effect', () => {
    const { frame, left, right, alerts } = fixture({
        modify(options) {
            nativeGuideLayer(options);
            // A native page can omit hidden guides from its page-wide collection.
            options.page.splice(0, 1);
            options.layers[0].extraShapes = [options.frame];
        }
    });
    assert.deepEqual(alerts, []);
    assert.equal(left.LeftX, 50);
    assert.equal(right.RightX, 90);
    assert.deepEqual([frame.LeftX, frame.BottomY, frame.RightX, frame.TopY], [50, 20, 90, 40]);
});

test('accepts both names when they designate the same frame', () => {
    const { left, alerts } = fixture({
        modify({ frame, layers }) {
            frame.Layer = { Name: 'JIG FRAME', Editable: false };
            layers.push(frame.Layer);
        }
    });
    assert.deepEqual(alerts, []);
    assert.equal(left.LeftX, 50);
});

test('fits a multi-object selection as one centered proportional layout in a locked frame', () => {
    const { frame, left, right, actions, alerts } = fixture();
    assert.deepEqual(alerts, []);
    assert.deepEqual(actions, [
        ['begin', 'Place Artwork in a Jig'],
        ['resize', 40, 20],
        ['move', 82, 36],
        ['end']
    ]);
    assert.deepEqual([left.LeftX, left.BottomY, left.RightX, left.TopY], [50, 20, 60, 40]);
    assert.deepEqual([right.LeftX, right.BottomY, right.RightX, right.TopY], [80, 30, 90, 40]);
    assert.deepEqual([frame.LeftX, frame.BottomY, frame.RightX, frame.TopY], [50, 20, 90, 40]);
});

test('uses the limiting dimension and centers the remaining space', () => {
    const { left, right, alerts } = fixture({
        modify({ frame }) { frame.RightX = 90; frame.TopY = 30; }
    });
    assert.deepEqual(alerts, []);
    assert.equal(left.LeftX, 60);
    assert.equal(right.RightX, 80);
    assert.equal(left.BottomY, 20);
    assert.equal(left.TopY, 30);
});

for (const [title, modify, message] of [
    ['frame included in selection', ({ frame, selected }) => selected.push(frame), /select only the artwork/i],
    ['duplicate frames', ({ page }) => page.push(shape(4, 'JIG FRAME', 0, 0, 25, 25)), /one.*JIG FRAME/i],
    ['duplicate guide layers', options => {
        nativeGuideLayer(options);
        options.layers.push({ Name: 'JIG FRAME', Editable: false });
    }, /one.*JIG FRAME.*layer/i],
    ['an empty guide layer', ({ layers }) => layers.push({ Name: 'JIG FRAME' }), /one.*rectangle/i],
    ['multiple objects in the guide layer', options => {
        nativeGuideLayer(options);
        options.left.Layer = options.layers[0];
    }, /one.*rectangle/i],
    ['different layer and object references', options => {
        nativeGuideLayer(options);
        options.left.Name = 'JIG FRAME';
    }, /different.*JIG FRAME/i],
    ['an item from the guide layer included in selection', options => {
        nativeGuideLayer(options);
        options.selected.push(options.frame);
    }, /select only the artwork/i],
    ['missing frame', ({ page }) => page.shift(), /create.*JIG FRAME/i],
    ['empty selection', ({ selected }) => selected.length = 0, /select.*artwork/i],
    ['locked artwork', ({ left }) => left.Locked = true, /unlock/i],
    ['non-editable artwork layer', ({ left }) => left.Layer.Editable = false, /unlock/i],
    ['nested artwork', ({ page }) => page.splice(1, 1), /top-level/i],
    ['invalid frame bounds', ({ frame }) => frame.RightX = frame.LeftX, /JIG FRAME.*width and height/i],
    ['rotated frame', ({ frame }) => frame.RotationAngle = 45, /unrotated/i],
    ['non-rectangle frame', ({ frame }) => frame.Type = 2, /rectangle/i],
    ['zero-size combined artwork', ({ left, right }) => { left.BottomY = 2; left.TopY = 2; right.TopY = 2; }, /artwork.*width and height/i]
]) {
    test('avoids an edit with ' + title, () => {
        const { actions, alerts } = fixture({ modify });
        assert.deepEqual(actions, []);
        assert.match(alerts[0], message);
    });
}

test('closes the command group and reports recovery when native transform throws', () => {
    const { actions, alerts } = fixture({ failFit: true });
    assert.deepEqual(actions.at(-1), ['end']);
    assert.match(alerts[0], /fit failed.*Undo/s);
});

test('checks the result of a silent native no-op', () => {
    const { actions, alerts } = fixture({ leaveArtworkInPlace: true });
    assert.deepEqual(actions.at(-1), ['end']);
    assert.match(alerts[0], /fit.*could not be verified.*Undo/is);
});
