const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../services/criteriaService');
const { parseCriterionLabel, parseCriterionType, isUuid } = require('../validation/criteriaInput');

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Database giả trong bộ nhớ, chỉ đủ các lệnh mà services/criteriaService.js dùng.
// Có luật "không trùng tên giữa các đề mục đang dùng cùng loại" giống chỉ mục trong database thật.
function fakeDb(seed = [], failWith = null) {
    let counter = 0;
    const table = seed.map(row => ({ id: uuid(++counter), is_active: true, position: 0, created_at: counter, ...row }));

    const conflicts = (candidate, ignoreId) => table.some(r =>
        r.id !== ignoreId && r.is_active && candidate.is_active
        && r.kind === candidate.kind
        && (candidate.kind === 'number' || r.label.toLowerCase() === candidate.label.toLowerCase()));

    function builder(op, payload) {
        const filters = [];
        const orders = [];
        let single = false;
        let wantsRows = false;

        const run = () => {
            if (failWith) return { data: null, error: failWith };
            const matched = table.filter(r => filters.every(f => f(r)));

            if (op === 'select') {
                const sorted = [...matched].sort((a, b) => {
                    for (const [col, asc] of orders) {
                        if (a[col] !== b[col]) return (a[col] < b[col] ? -1 : 1) * (asc ? 1 : -1);
                    }
                    return 0;
                });
                return { data: sorted.map(r => ({ ...r })), error: null };
            }
            if (op === 'insert') {
                const row = { id: uuid(++counter), is_active: true, position: 0, created_at: counter, ...payload[0] };
                if (conflicts(row, null)) return { data: null, error: { code: '23505' } };
                table.push(row);
                return { data: wantsRows ? (single ? { ...row } : [{ ...row }]) : null, error: null };
            }
            // update
            for (const row of matched) {
                if (conflicts({ ...row, ...payload }, row.id)) return { data: null, error: { code: '23505' } };
            }
            matched.forEach(r => Object.assign(r, payload));
            return { data: matched.map(r => ({ ...r })), error: null };
        };

        const q = {
            select() { wantsRows = true; return q; },
            eq(col, val) { filters.push(r => r[col] === val); return q; },
            in(col, vals) { filters.push(r => vals.includes(r[col])); return q; },
            order(col, { ascending = true } = {}) { orders.push([col, ascending]); return q; },
            single() { single = true; return q; },
            then(ok, fail) { return Promise.resolve(run()).then(ok, fail); }
        };
        return q;
    }

    return {
        rows: table,
        from(name) {
            assert.equal(name, 'criteria');
            return {
                select: () => builder('select'),
                insert: rows => builder('insert', rows),
                update: changes => builder('update', changes)
            };
        }
    };
}

const seedRows = () => [
    { kind: 'minus', label: 'Đi học muộn', position: 1 },
    { kind: 'minus', label: 'Mất trật tự', position: 2 },
    { kind: 'plus', label: 'Phát biểu', position: 1 },
    { kind: 'number', label: 'Điểm kiểm tra', position: 0 }
];

test('validation: tên đề mục được rút gọn khoảng trắng và giới hạn 200 ký tự', () => {
    assert.equal(parseCriterionLabel('  Đi   học  muộn '), 'Đi học muộn');
    assert.equal(parseCriterionLabel(''), null);
    assert.equal(parseCriterionLabel('   '), null);
    assert.equal(parseCriterionLabel(123), null);
    assert.equal(parseCriterionLabel('x'.repeat(201)), null);
    assert.equal(parseCriterionLabel('x'.repeat(200)), 'x'.repeat(200));
    assert.equal(parseCriterionType('minus'), 'minus');
    assert.equal(parseCriterionType('number'), null);
    assert.ok(isUuid(uuid(1)));
    assert.ok(!isUuid('abc'));
});

test('listCriteria: gom theo loại, đúng thứ tự, bỏ đề mục đã ẩn', async () => {
    const db = fakeDb([...seedRows(), { kind: 'minus', label: 'Đã ẩn', position: 3, is_active: false }]);
    const r = await service.listCriteria(db);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.criteria.minus.map(c => c.label), ['Đi học muộn', 'Mất trật tự']);
    assert.deepEqual(r.body.criteria.plus.map(c => c.label), ['Phát biểu']);
    assert.equal(r.body.criteria.numberLabel, 'Điểm kiểm tra');
    assert.ok(isUuid(r.body.criteria.minus[0].id));
});

test('listCriteria: chưa có dòng ghi số thì dùng tên mặc định', async () => {
    const r = await service.listCriteria(fakeDb([{ kind: 'minus', label: 'A', position: 1 }]));
    assert.match(r.body.criteria.numberLabel, /Điểm kiểm tra/);
});

test('addCriterion: thêm xuống cuối nhóm và chuẩn hóa tên', async () => {
    const db = fakeDb(seedRows());
    const r = await service.addCriterion(db, { type: 'minus', label: '  Không   làm trực nhật ' });
    assert.equal(r.status, 200);
    assert.equal(r.body.criterion.label, 'Không làm trực nhật');
    const list = await service.listCriteria(db);
    assert.deepEqual(list.body.criteria.minus.map(c => c.label), ['Đi học muộn', 'Mất trật tự', 'Không làm trực nhật']);
});

test('addCriterion: từ chối loại hoặc tên sai', async () => {
    const db = fakeDb(seedRows());
    assert.equal((await service.addCriterion(db, { type: 'number', label: 'A' })).status, 400);
    assert.equal((await service.addCriterion(db, { type: 'minus', label: '  ' })).status, 400);
    assert.equal((await service.addCriterion(db, {})).status, 400);
    assert.equal((await service.addCriterion(db, undefined)).status, 400);
});

test('addCriterion: trùng tên (không phân biệt hoa thường) thì 409', async () => {
    const db = fakeDb(seedRows());
    assert.equal((await service.addCriterion(db, { type: 'minus', label: 'đi học MUỘN' })).status, 409);
    // cùng tên nhưng khác nhóm thì được
    assert.equal((await service.addCriterion(db, { type: 'plus', label: 'Đi học muộn' })).status, 200);
});

test('addCriterion: tối đa 50 đề mục mỗi nhóm', async () => {
    const db = fakeDb(Array.from({ length: 50 }, (_, i) => ({ kind: 'minus', label: `Mục ${i}`, position: i + 1 })));
    const r = await service.addCriterion(db, { type: 'minus', label: 'Mục thừa' });
    assert.equal(r.status, 400);
    assert.equal(db.rows.length, 50);
});

test('renameCriterion: đổi tên, chặn trùng, id lạ thì 404', async () => {
    const db = fakeDb(seedRows());
    const [first, second] = db.rows;
    const ok = await service.renameCriterion(db, first.id, { label: 'Đến lớp muộn' });
    assert.equal(ok.status, 200);
    assert.equal(db.rows[0].label, 'Đến lớp muộn');

    assert.equal((await service.renameCriterion(db, second.id, { label: 'đến lớp muộn' })).status, 409);
    assert.equal((await service.renameCriterion(db, first.id, { label: '' })).status, 400);
    assert.equal((await service.renameCriterion(db, 'khong-phai-uuid', { label: 'A' })).status, 404);
    assert.equal((await service.renameCriterion(db, uuid(999), { label: 'A' })).status, 404);
    // không sửa được dòng ghi số bằng route này
    assert.equal((await service.renameCriterion(db, db.rows[3].id, { label: 'A' })).status, 404);
});

test('hideCriterion: ẩn đề mục, không ẩn đề mục cuối của nhóm', async () => {
    const db = fakeDb(seedRows());
    const [first, second, plus] = db.rows;

    assert.equal((await service.hideCriterion(db, first.id)).status, 200);
    assert.equal(db.rows[0].is_active, false);

    assert.equal((await service.hideCriterion(db, second.id)).status, 409); // còn một mục trừ
    assert.equal(db.rows[1].is_active, true);
    assert.equal((await service.hideCriterion(db, plus.id)).status, 409);

    assert.equal((await service.hideCriterion(db, first.id)).status, 404); // đã ẩn
    assert.equal((await service.hideCriterion(db, 'abc')).status, 404);
});

test('đã ẩn một đề mục thì có thể tạo lại đề mục cùng tên', async () => {
    const db = fakeDb(seedRows());
    await service.hideCriterion(db, db.rows[0].id);
    const r = await service.addCriterion(db, { type: 'minus', label: 'Đi học muộn' });
    assert.equal(r.status, 200);
});

test('setNumberLabel: sửa dòng có sẵn, tạo mới nếu chưa có, từ chối tên rỗng', async () => {
    const db = fakeDb(seedRows());
    const r = await service.setNumberLabel(db, { label: ' Điểm 15 phút ' });
    assert.equal(r.body.numberLabel, 'Điểm 15 phút');
    assert.equal(db.rows.filter(c => c.kind === 'number').length, 1);
    assert.equal(db.rows[3].label, 'Điểm 15 phút');

    const empty = fakeDb([{ kind: 'minus', label: 'A', position: 1 }]);
    await service.setNumberLabel(empty, { label: 'Điểm mới' });
    assert.equal(empty.rows.filter(c => c.kind === 'number').length, 1);

    assert.equal((await service.setNumberLabel(db, { label: '' })).status, 400);
});

test('lỗi database được ném ra để route ghi log và trả 500', async () => {
    const db = fakeDb(seedRows(), { code: 'XX000', message: 'hỏng' });
    await assert.rejects(() => service.listCriteria(db));
    await assert.rejects(() => service.addCriterion(db, { type: 'minus', label: 'A' }));
});
