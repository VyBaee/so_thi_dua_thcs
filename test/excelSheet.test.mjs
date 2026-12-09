import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGroupWorkbook, formatDateVN, sheetNameFor } from '../public/js/excelSheet.js';

// ExcelJS giả: chỉ ghi lại những gì được ghi vào, để kiểm tra bố cục
class FakeSheet {
    constructor(name, options) {
        this.name = name;
        this.options = options;
        this.cells = new Map();
        this.rows = new Map();
        this.columns = new Map();
        this.merges = [];
        this.views = null;
    }
    getCell(r, c) {
        const key = `${r},${c}`;
        if (!this.cells.has(key)) this.cells.set(key, {});
        return this.cells.get(key);
    }
    getRow(r) {
        if (!this.rows.has(r)) this.rows.set(r, {});
        return this.rows.get(r);
    }
    getColumn(c) {
        if (!this.columns.has(c)) this.columns.set(c, {});
        return this.columns.get(c);
    }
    mergeCells(...range) { this.merges.push(range); }
}
class FakeWorkbook {
    addWorksheet(name, options) {
        this.sheet = new FakeSheet(name, options);
        return this.sheet;
    }
}
const FakeExcelJS = { Workbook: FakeWorkbook };

const criteria = {
    minus: [{ id: 'm1', label: 'Đi học muộn' }, { id: 'm2', label: 'Mất trật tự' }],
    plus: [{ id: 'p1', label: 'Phát biểu' }],
    numberLabel: 'Điểm kiểm tra'
};
const group = {
    name: 'Tổ 1',
    members: [
        { id: 'a', name: 'Trần Quốc Bảo', minusChecked: { m1: 3 }, plusChecked: {}, scoreNumber: '' },
        { id: 'b', name: 'Lê Thu Hà', minusChecked: {}, plusChecked: { p1: true }, scoreNumber: ' 8, 4 ' }
    ]
};

const build = (extra = {}) => buildGroupWorkbook(FakeExcelJS, { group, criteria, date: '2026-12-02', note: '', ...extra }).sheet;
const value = (sheet, r, c) => sheet.getCell(r, c).value;

test('formatDateVN và sheetNameFor', () => {
    assert.equal(formatDateVN('2026-12-02'), '02/12/2026');
    assert.equal(formatDateVN('khong-hop-le'), 'khong-hop-le');
    assert.equal(sheetNameFor('Tổ 1', '2026-12-02'), 'Tổ 1 - 2026-12-02');
    assert.equal(sheetNameFor('A/B:C*D?[E]', 'x'), 'ABCDE - x');
    assert.equal(sheetNameFor('x'.repeat(40), 'y').length, 31);
});

test('tiêu đề, ngày và dòng tên học sinh', () => {
    const s = build();
    assert.equal(value(s, 1, 1), 'SỔ CHẤM THI ĐUA - TỔ 1');
    assert.equal(value(s, 2, 1), 'Ngày: 02/12/2026');
    assert.equal(value(s, 4, 1), 'Đề mục thi đua');
    assert.equal(value(s, 4, 2), 'Trần Quốc Bảo');
    assert.equal(value(s, 4, 3), 'Lê Thu Hà');
});

test('ô đếm ghi số lần, đề mục "Giúp đỡ bạn tiến bộ" ghi X, đúng ô của đúng học sinh', () => {
    const s = build();
    assert.equal(value(s, 5, 1), 'NHÓM 1: ĐIỂM TRỪ');
    assert.equal(value(s, 6, 1), 'Đi học muộn');
    assert.equal(value(s, 6, 2), 3); // làm 3 lần
    assert.equal(value(s, 6, 3), '');
    assert.equal(value(s, 7, 2), '');
    assert.equal(value(s, 8, 1), 'NHÓM 2: ĐIỂM CỘNG');
    assert.equal(value(s, 9, 1), 'Phát biểu');
    assert.equal(value(s, 9, 2), '');
    assert.equal(value(s, 9, 3), 1);

    const withHelp = build({ criteria: { ...criteria, plus: [...criteria.plus, { id: 'p2', label: 'Giúp đỡ bạn tiến bộ' }] }, group: { ...group, members: [{ ...group.members[1], plusChecked: { p1: 2, p2: true } }] } });
    assert.equal(value(withHelp, 9, 2), 2);
    assert.equal(value(withHelp, 10, 2), 'X');
});

test('dòng ghi số luôn là chữ và được cắt khoảng trắng', () => {
    const s = build();
    assert.equal(value(s, 10, 1), 'NHÓM 3: DÒNG GHI SỐ (0-10)');
    assert.equal(value(s, 11, 1), 'Điểm kiểm tra');
    assert.equal(value(s, 11, 2), '');
    assert.equal(value(s, 11, 3), '8, 4');
    assert.equal(s.getCell(11, 3).numFmt, '@');
});

test('xếp loại tính đúng và tô đúng màu', () => {
    const s = build();
    assert.equal(value(s, 13, 1), 'XẾP LOẠI THI ĐUA');
    assert.equal(value(s, 13, 2), 'Khá');          // 1 lỗi
    assert.equal(value(s, 13, 3), 'Tốt nhắc nhở'); // 1 cộng, điểm 8 gỡ 3, điểm 4 cộng 1 => về 0 nhưng có điểm phạt
    assert.equal(s.getCell(13, 2).fill.fgColor.argb, 'FF2563EB');
    assert.equal(s.getCell(13, 3).fill.fgColor.argb, 'FF0D9488');
});

test('ghi chú chèn thêm một dòng và đẩy bảng xuống', () => {
    const s = build({ note: 'Tuần 12 - Thứ 2' });
    assert.equal(value(s, 3, 1), 'Ghi chú: Tuần 12 - Thứ 2');
    assert.equal(value(s, 5, 1), 'Đề mục thi đua');
    assert.equal(value(s, 14, 1), 'XẾP LOẠI THI ĐUA');
});

test('gộp ô tiêu đề, ngày và các dải nhóm theo bề ngang bảng', () => {
    const s = build();
    const lastCol = 3;
    for (const row of [1, 2, 5, 8, 10]) {
        assert.ok(s.merges.some(m => m[0] === row && m[1] === 1 && m[2] === row && m[3] === lastCol), `dòng ${row} chưa gộp ô`);
    }
});

test('cố định dòng tên và cột đề mục, in A4 ngang vừa một trang', () => {
    const s = build();
    assert.deepEqual(s.views[0], { state: 'frozen', xSplit: 1, ySplit: 4, showGridLines: false });
    assert.equal(s.options.pageSetup.orientation, 'landscape');
    assert.equal(s.options.pageSetup.paperSize, 9);
    assert.equal(s.options.pageSetup.fitToWidth, 1);
});

test('độ rộng cột theo tên học sinh, có giới hạn', () => {
    const longName = 'Nguyễn Thị Phương Thảo Nguyên Anh Khoa Đăng';
    const s = buildGroupWorkbook(FakeExcelJS, {
        group: { name: 'Tổ 2', members: [{ id: 'x', name: 'An' }, { id: 'y', name: longName }] },
        criteria, date: '2026-12-02', note: ''
    }).sheet;
    assert.equal(s.getColumn(1).width, 46);
    assert.equal(s.getColumn(2).width, 14);
    assert.equal(s.getColumn(3).width, 26);
});

test('tổ chưa có học sinh vẫn dựng được và không gộp ô một cột', () => {
    const s = buildGroupWorkbook(FakeExcelJS, { group: { name: 'Tổ 3', members: [] }, criteria, date: '2026-12-02', note: '' }).sheet;
    assert.equal(s.merges.length, 0);
    assert.equal(value(s, 1, 1), 'SỔ CHẤM THI ĐUA - TỔ 3');
});
