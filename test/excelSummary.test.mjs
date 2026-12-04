import test from 'node:test';
import assert from 'node:assert/strict';
import { buildWeekWorkbook, trendText } from '../public/js/excelSummary.js';
import { summarizeWeek } from '../public/js/weekSummary.js';

class FakeSheet {
    constructor(name) { this.name = name; this.cells = new Map(); this.rows = new Map(); this.columns = new Map(); this.merges = []; this.views = null; }
    getCell(r, c) { const k = `${r},${c}`; if (!this.cells.has(k)) this.cells.set(k, {}); return this.cells.get(k); }
    getRow(r) { if (!this.rows.has(r)) this.rows.set(r, {}); return this.rows.get(r); }
    getColumn(c) { if (!this.columns.has(c)) this.columns.set(c, {}); return this.columns.get(c); }
    mergeCells(...range) { this.merges.push(range); }
}
class FakeWorkbook { addWorksheet(name) { this.sheet = new FakeSheet(name); return this.sheet; } }
const FakeExcelJS = { Workbook: FakeWorkbook };

const days = ['2026-09-07', '2026-09-08', '2026-09-09', '2026-09-10', '2026-09-11', '2026-09-12', '2026-09-13']
    .map((date, i) => ({ date, schoolDay: i < 4 }));
const summary = summarizeWeek({
    days,
    groups: [{ id: 1, name: 'Tổ 1' }, { id: 2, name: 'Tổ 2' }],
    students: [{ id: 'a', name: 'An', groupId: 1, active: true }, { id: 'd', name: 'Dũng', groupId: 2, active: true }],
    records: [
        { date: '2026-09-07', studentId: 'a', groupId: 1, rank: 'Khá', penalty: 2 },
        { date: '2026-09-08', studentId: 'a', groupId: 1, rank: 'Khá', penalty: 3 }
    ]
});

function build() {
    const wb = buildWeekWorkbook(FakeExcelJS, { weekTitle: 'Tuần 1 (HK I) · 07/09 – 13/09', summary });
    const sheet = wb.sheet;
    const find = text => [...sheet.cells.entries()].filter(([, c]) => c.value === text).map(([k]) => k);
    return { sheet, find };
}

test('có tiêu đề, bảng xếp hạng tổ và bảng học sinh', () => {
    const { sheet, find } = build();
    assert.match(sheet.getCell(1, 1).value, /TỔNG KẾT THI ĐUA - TUẦN 1/);
    assert.equal(find('Học sinh').length, 1);
    assert.equal(find('An').length, 1);
    assert.equal(find('Tổ 1').length >= 2, true); // trong bảng tổ và trong bảng học sinh
});

test('học sinh: điểm trừ từng ngày, tổng tuần và xếp loại tuần', () => {
    const { sheet, find } = build();
    const [row] = find('An')[0].split(',').map(Number);
    assert.equal(sheet.getCell(row, 3).value, 2);       // T2
    assert.equal(sheet.getCell(row, 4).value, 3);       // T3
    assert.equal(sheet.getCell(row, 5).value, '');      // T4 chưa chấm
    assert.equal(sheet.getCell(row, 10).value, 2);      // số ngày chấm
    assert.equal(sheet.getCell(row, 11).value, 5);      // điểm trừ tuần
    assert.equal(sheet.getCell(row, 12).value, 'Trung bình');
});

test('học sinh chưa chấm hiện "Chưa chấm", ngày không học được tô xám', () => {
    const { sheet, find } = build();
    const [row] = find('Dũng')[0].split(',').map(Number);
    assert.equal(sheet.getCell(row, 12).value, 'Chưa chấm');
    assert.equal(sheet.getCell(row, 11).value, '');
    assert.ok(sheet.getCell(row, 7).fill);   // T6 nghỉ
});

test('khung xếp hạng tổ có hạng và so tuần trước', () => {
    const { sheet, find } = build();
    const [row] = find('Tổ 1')[0].split(',').map(Number);
    assert.equal(sheet.getCell(row, 2).value, 1);
    assert.equal(sheet.getCell(row, 7).value, '-');
});

test('trendText', () => {
    assert.equal(trendText('better'), 'Tiến bộ');
    assert.equal(trendText('worse'), 'Giảm');
    assert.equal(trendText(null), '-');
});
