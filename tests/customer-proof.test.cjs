const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { test } = require("node:test");

const macro = path.resolve(__dirname, "../Customer Proof Export.js");

function simulate(settings = {}) {
    const labels = [], exports = [], alerts = [];
    let nextID = 100, openDocs = 1, selected = [], active, savedSource;
    const docPath = "/mock/orders/Mock Job.cdr";
    const collection = entries => ({Count: entries.length, Item: index => entries[index - 1]});
    const noFill = {Type: 0, ApplyNoFill() {}, ApplyUniformFill() {}};
    const line = (id, left, bottom, width, height) => {
        const shape = {
            StaticID: id, Type: 1, LeftX: left, BottomY: bottom,
            SizeWidth: width, SizeHeight: height, Fill: noFill,
            Layer: {Name: "Artwork", Editable: true, Visible: true, Printable: true},
            Outline: {Type: 1, Width: 0.2, Color: {CopyAssign() {}}},
            RotationAngle: 0,
            Move(dx, dy) { this.LeftX += dx; this.BottomY += dy; },
            SetSize(w, h) { this.SizeWidth = w; this.SizeHeight = h; },
            get RightX() {return this.LeftX + this.SizeWidth;},
            get TopY() {return this.BottomY + this.SizeHeight;},
            CreateSelection() { selected = [this]; },
            AddToSelection() { selected.push(this); }
        };
        return shape;
    };
    function makeShapes() {
        const front = line(1, 80, 35, 30, 30);
        front.Type = 7; front.Shapes = collection([]); front.Fill = {Type: 1};
        const cut = line(2, 79, 34, 32, 32);
        cut.Layer.Name = settings.cutLayer || "Sticker Kiss Cut";
        if (settings.ellipseType !== undefined) {
            cut.Type = 2;
            cut.Ellipse = {Type: settings.ellipseType};
        }
        const back = line(3, 180, 50, 47, 38);
        back.Type = 7; back.Shapes = collection([]); back.Fill = {Type: 1};
        const secret = line(4, 400, 35, 60, 20);
        if (settings.locked) front.Locked = true;
        return [cut, front, back, secret];
    }
    function makeRange() {
        let items = [];
        return {
            get Count() { return items.length; },
            get LeftX() { return Math.min(...items.map(item => item.LeftX)); },
            get RightX() { return Math.max(...items.map(item => item.RightX)); },
            get BottomY() { return Math.min(...items.map(item => item.BottomY)); },
            get TopY() { return Math.max(...items.map(item => item.TopY)); },
            Item(index) { return items[index - 1]; },
            Add(shape) { items.push(shape); },
            CreateSelection() { selected = [...items]; },
            SetSize(w, h) {
                const left = this.LeftX, bottom = this.BottomY;
                const sx = w / (this.RightX - left), sy = h / (this.TopY - bottom);
                for (const item of items) {
                    item.LeftX = left + (item.LeftX - left) * sx;
                    item.BottomY = bottom + (item.BottomY - bottom) * sy;
                    item.SetSize(item.SizeWidth * sx, item.SizeHeight * sy);
                }
            },
            Move(dx, dy) { for (const item of items) item.Move(dx, dy); }
        };
    }
    function makeDoc(isMaster, shapes) {
        let activePage;
        const document = {
            Unit: 3, FullFileName: isMaster ? docPath : "", Dirty: false,
            get ActivePage() { return activePage; },
            Activate() { active = document; selected = isMaster ? originalSelection : []; },
            Close() { document.closed = true; openDocs -= 1; },
            PDFSettings: {PublishRange: 0, TextAsCurves: false},
            PublishToPDF(filename) {
                if (settings.exportFail) throw new Error("Save failed");
                exports.push({ filename, entries: [...selected], range: this.PDFSettings.PublishRange });
            },
            Duplicate() {
                if (settings.sameCopy) return document;
                const copy = makeDoc(false, makeShapes());
                openDocs++;
                copy.Activate();
                return copy;
            }
        };
        const labelLayer = {
            CreateRectangle2(left, bottom, width, height) { return line(nextID++, left, bottom, width, height); },
            CreateArtisticText(left, bottom, text) {
                labels.push(text);
                return line(nextID++, left, bottom, text.length * 1.2, 3);
            }
        };
        activePage = {
            Index: 1, Shapes: collection(shapes),
            CreateLayer(name) { assert.equal(name, "Customer Proof"); return labelLayer; },
            Activate() { selected = []; },
            SetSize() {}
        };
        document.Pages = collection([activePage]);
        return document;
    }
    const shapes = makeShapes();
    if (settings.noCut) shapes[0].Layer.Name = "Other";
    savedSource = makeDoc(true, shapes);
    const originalSelection = settings.select
        ? settings.select(shapes, line)
        : settings.mode === "cup" ? [shapes[2], shapes[1]] : [shapes[0], shapes[1]];
    active = savedSource;
    selected = originalSelection;
    const host = {
        get ActiveDocument() { return active; },
        get ActiveSelectionRange() { return collection(selected); },
        Documents: {get Count() { return openDocs; }},
        ConvertUnits(value, from, to) { assert.equal(from, to); return value; },
        CreateShapeRange() { return makeRange(); },
        CreateRGBColor(r, g, b) { return {r, g, b}; }
    };
    let code = fs.readFileSync(macro, "utf8");
    if (settings.mode) code = code.replace('var MODE = "sticker";', 'var MODE = "' + settings.mode + '";');
    vm.runInNewContext(code, {host, alert: message => alerts.push(message)});
    return {labels, exports, alerts, shapes, active, savedSource, openDocs};
}

test("sticker proof uses finished edge dimensions and exports only proof shapes", () => {
    const result = simulate();
    assert.equal(result.exports.length, 1);
    const pdf = result.exports[0];
    assert.match(pdf.filename, /^\/mock\/orders\/Mock Job - Proof - .*\.pdf$/);
    assert.equal(pdf.range, 2);
    assert.deepEqual(pdf.entries.filter(shape => shape.StaticID < 100).map(shape => shape.StaticID).sort(), [1, 2]);
    assert.ok(result.labels.some(text => /32\.00 x 32\.00 mm/.test(text)));
    assert.ok(result.labels.some(text => /finished cut edge/i.test(text)));
    assert.equal(result.shapes[0].LeftX, 79);
    assert.equal(result.active, result.savedSource);
    assert.equal(result.openDocs, 1);
});

test("cup proof orders panels by source position and shows each size", () => {
    const result = simulate({mode: "cup"});
    assert.equal(result.exports.length, 1);
    const pdf = result.exports[0];
    const leftArt = pdf.entries.find(shape => shape.StaticID === 1);
    const rightArt = pdf.entries.find(shape => shape.StaticID === 3);
    assert.ok(leftArt.LeftX < rightArt.LeftX);
    assert.ok(Math.abs(leftArt.SizeWidth / rightArt.SizeWidth - 30 / 47) < 0.0001);
    assert.ok(result.labels.find(text => /Front.*30\.00 x 30\.00 mm/.test(text)));
    assert.ok(result.labels.find(text => /Back.*47\.00 x 38\.00 mm/.test(text)));
    assert.equal(result.shapes[2].LeftX, 180);
    assert.equal(result.active, result.savedSource);
});

test("rejects locked and nested artwork without publishing", () => {
    const locked = simulate({locked: true});
    assert.deepEqual(locked.exports, []);
    assert.match(locked.alerts[0], /unlock/i);
    const nested = simulate({select: (shapes, shape) => [shapes[0], shape(90, 5, 5, 10, 10)]});
    assert.deepEqual(nested.exports, []);
    assert.match(nested.alerts[0], /top-level/i);
});

test("rejects missing configured cut layer and an alias of the source CDR", () => {
    const noCut = simulate({noCut: true});
    assert.deepEqual(noCut.exports, []);
    assert.match(noCut.alerts[0], /Sticker Kiss Cut/);
    const alias = simulate({sameCopy: true});
    assert.deepEqual(alias.exports, []);
    assert.match(alias.alerts[0], /independent copy/i);
    assert.equal(alias.openDocs, 1);
});

test("matches cut layer capitalization and refuses an open ellipse arc", () => {
    const ellipse = simulate({cutLayer: "sticker kiss cut", ellipseType: 0});
    assert.equal(ellipse.exports.length, 1, ellipse.alerts[0]);
    const arc = simulate({ellipseType: 1});
    assert.deepEqual(arc.exports, []);
    assert.match(arc.alerts[0], /closed, unfilled outline/i);
});

test("closes the verified proof copy when export fails", () => {
    const result = simulate({exportFail: true});
    assert.deepEqual(result.exports, []);
    assert.equal(result.openDocs, 1);
    assert.equal(result.active, result.savedSource);
    assert.match(result.alerts[0], /Save failed/);
});
