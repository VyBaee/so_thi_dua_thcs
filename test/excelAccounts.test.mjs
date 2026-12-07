import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAccountsWorkbook } from '../public/js/excelAccounts.js';

class FakeSheet {
    constructor() { this.cells = new Map(); this.columns = new Map(); }
    getCell(r, c) { const k = `${r},${c}`; if (!this.cells.has(k)) this.cells.set(k, {}); return this.cells.get(k); }
    getColumn(c) { if (!this.columns.has(c)) this.columns.set(c, {}); return this.columns.get(c); }
}
class FakeWorkbook { addWorksheet() { this.sheet = new FakeSheet(); return this.sheet; } }

test('danh sách tài khoản: tiêu đề cột, từng học sinh một dòng, mật khẩu dạng chữ', () => {
    const { sheet } = buildAccountsWorkbook({ Workbook: FakeWorkbook }, {
        rows: [
            { name: 'An', groupName: 'Tổ 1', email: 'hs001@lop.local', password: 'Abc23456xy' },
            { name: 'Bình', groupName: 'Tổ 2', email: 'hs002@lop.local', password: '12345e6789' }
        ]
    });
    assert.deepEqual([1, 2, 3, 4, 5].map(c => sheet.getCell(1, c).value), ['STT', 'Học sinh', 'Tổ', 'Email đăng nhập', 'Mật khẩu tạm']);
    assert.deepEqual([1, 2, 3, 4, 5].map(c => sheet.getCell(2, c).value), [1, 'An', 'Tổ 1', 'hs001@lop.local', 'Abc23456xy']);
    assert.equal(sheet.getCell(3, 5).value, '12345e6789');
    assert.equal(sheet.getCell(3, 5).numFmt, '@');
});
