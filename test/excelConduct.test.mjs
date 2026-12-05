import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConductWorkbook } from '../public/js/excelConduct.js';

class FakeSheet {
    constructor(name) { this.name = name; this.cells = new Map(); this.rows = new Map(); this.columns = new Map(); this.merges = []; }
    getCell(r, c) { const k = `${r},${c}`; if (!this.cells.has(k)) this.cells.set(k, {}); return this.cells.get(k); }
    getRow(r) { if (!this.rows.has(r)) this.rows.set(r, {}); return this.rows.get(r); }
    getColumn(c) { if (!this.columns.has(c)) this.columns.set(c, {}); return this.columns.get(c); }
    mergeCells(...range) { this.merges.push(range); }
}
class FakeWorkbook { addWorksheet(name) { this.sheet = new FakeSheet(name); return this.sheet; } }

const summary = {
    columns: [{ label: 'T1' }, { label: 'T2' }],
    students: [
        { id: 'a', name: 'An', groupName: 'Tổ 1', cells: [3, null], gradedDays: 4, total: 3, suggested: 'Khá' },
        { id: 'b', name: 'Bình', groupName: 'Tổ 2', cells: [null, null], gradedDays: 0, total: null, suggested: 'Chưa chấm' }
    ]
};
const finals = new Map([['a', { finalRank: 'Tốt', note: 'Tiến bộ' }]]);

test('bảng hạnh kiểm: cột tuần, tổng, gợi ý, hạnh kiểm chốt và ghi chú', () => {
    const { sheet } = buildConductWorkbook({ Workbook: FakeWorkbook }, { title: 'Học kỳ I', summary, finals });
    assert.equal(sheet.getCell(1, 1).value, 'HẠNH KIỂM - HỌC KỲ I');
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(c => sheet.getCell(3, c).value),
        ['Học sinh', 'Tổ', 'T1', 'T2', 'Số ngày chấm', 'Tổng điểm trừ', 'Gợi ý', 'Hạnh kiểm chốt', 'Ghi chú']);
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7, 8, 9].map(c => sheet.getCell(4, c).value),
        ['An', 'Tổ 1', 3, '', 4, 3, 'Khá', 'Tốt', 'Tiến bộ']);
});

test('học sinh chưa chấm và chưa chốt: ô để trống, không có màu hạnh kiểm', () => {
    const { sheet } = buildConductWorkbook({ Workbook: FakeWorkbook }, { title: 'Học kỳ I', summary, finals });
    assert.deepEqual([5, 6, 7, 8, 9].map(c => sheet.getCell(5, c).value), [0, '', 'Chưa chấm', '', '']);
    assert.equal(sheet.getCell(5, 8).fill, undefined);
});
