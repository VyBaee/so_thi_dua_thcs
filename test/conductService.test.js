const test = require('node:test');
const assert = require('node:assert/strict');
const { listConduct, saveConduct } = require('../services/conductService');
const { parseConductSave } = require('../validation/conductInput');

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const YEAR = uuid(1);
const A = uuid(11), B = uuid(12), C = uuid(13);

// Database giả cho bảng conduct_results
function fakeDb(initial = [], { upsertError = null } = {}) {
    const rows = initial.map(r => ({ ...r }));
    const log = [];
    return {
        rows, log,
        from(name) {
            assert.equal(name, 'conduct_results');
            const filters = [];
            let op = 'select';
            let payload = null;
            const b = {
                select() { return b; },
                eq(col, v) { filters.push(r => r[col] === v); return b; },
                in(col, vs) { filters.push(r => vs.includes(r[col])); return b; },
                upsert(data, options) { op = 'upsert'; payload = { data, options }; return b; },
                delete() { op = 'delete'; return b; },
                then(resolve, reject) {
                    let result;
                    if (op === 'select') {
                        result = { data: rows.filter(r => filters.every(f => f(r))).map(r => ({ ...r })), error: null };
                    } else if (op === 'upsert') {
                        log.push(['upsert', payload.options.onConflict]);
                        if (upsertError) result = { data: null, error: upsertError };
                        else {
                            for (const row of payload.data) {
                                const i = rows.findIndex(r => r.school_year_id === row.school_year_id && r.student_id === row.student_id && r.period === row.period);
                                if (i >= 0) rows[i] = { ...rows[i], ...row }; else rows.push({ ...row });
                            }
                            result = { data: null, error: null };
                        }
                    } else {
                        log.push(['delete']);
                        for (let i = rows.length - 1; i >= 0; i--) if (filters.every(f => f(rows[i]))) rows.splice(i, 1);
                        result = { data: null, error: null };
                    }
                    return Promise.resolve(result).then(resolve, reject);
                }
            };
            return b;
        }
    };
}

const base = { yearId: YEAR, period: 'hk1' };

test('lưu hạnh kiểm đã chốt rồi đọc lại', async () => {
    const db = fakeDb();
    const saved = await saveConduct(db, { ...base, items: [{ studentId: A, finalRank: 'Khá', note: ' chăm ' }, { studentId: B, finalRank: 'Tốt' }] }, uuid(99));
    assert.equal(saved.status, 200);
    assert.equal(saved.body.saved, 2);
    assert.equal(db.rows.find(r => r.student_id === A).confirmed_by, uuid(99));

    const listed = await listConduct(db, base);
    assert.deepEqual(listed.body.results.map(r => [r.studentId, r.finalRank, r.note]), [[A, 'Khá', 'chăm'], [B, 'Tốt', '']]);
});

test('lưu lại thì ghi đè, không tạo thêm dòng', async () => {
    const db = fakeDb();
    await saveConduct(db, { ...base, items: [{ studentId: A, finalRank: 'Khá' }] });
    await saveConduct(db, { ...base, items: [{ studentId: A, finalRank: 'Yếu' }] });
    assert.equal(db.rows.length, 1);
    assert.equal(db.rows[0].final_rank, 'Yếu');
    assert.deepEqual(db.log[0], ['upsert', 'school_year_id,student_id,period']);
});

test('hạnh kiểm trống thì bỏ chốt học sinh đó, giữ nguyên người khác và kỳ khác', async () => {
    const db = fakeDb([
        { school_year_id: YEAR, student_id: A, period: 'hk1', final_rank: 'Khá' },
        { school_year_id: YEAR, student_id: B, period: 'hk1', final_rank: 'Tốt' },
        { school_year_id: YEAR, student_id: A, period: 'hk2', final_rank: 'Tốt' }
    ]);
    const res = await saveConduct(db, { ...base, items: [{ studentId: A, finalRank: null }] });
    assert.equal(res.body.cleared, 1);
    assert.deepEqual(db.rows.map(r => [r.student_id, r.period]), [[B, 'hk1'], [A, 'hk2']]);
});

test('chỉ đọc đúng năm học và kỳ được hỏi', async () => {
    const db = fakeDb([
        { school_year_id: YEAR, student_id: A, period: 'hk1', final_rank: 'Khá' },
        { school_year_id: YEAR, student_id: A, period: 'year', final_rank: 'Tốt' }
    ]);
    const res = await listConduct(db, { yearId: YEAR, period: 'year' });
    assert.deepEqual(res.body.results.map(r => r.finalRank), ['Tốt']);
});

test('dữ liệu sai thì trả 400', async () => {
    const db = fakeDb();
    const bad = [
        { ...base, items: [] },
        { ...base, items: [{ studentId: 'x', finalRank: 'Khá' }] },
        { ...base, items: [{ studentId: A, finalRank: 'Giỏi' }] },
        { ...base, items: [{ studentId: A, finalRank: 'Khá' }, { studentId: A, finalRank: 'Tốt' }] },
        { ...base, items: [{ studentId: A, finalRank: 'Khá', note: 'x'.repeat(201) }] },
        { yearId: 'x', period: 'hk1', items: [{ studentId: A, finalRank: 'Khá' }] },
        { yearId: YEAR, period: 'hk3', items: [{ studentId: A, finalRank: 'Khá' }] }
    ];
    for (const body of bad) assert.equal((await saveConduct(db, body)).status, 400, JSON.stringify(body));
    assert.equal((await listConduct(db, { yearId: YEAR })).status, 400);
    assert.equal(db.rows.length, 0);
});

test('năm học hoặc học sinh không còn thì trả 409; lỗi khác được ném ra', async () => {
    const fk = fakeDb([], { upsertError: { code: '23503' } });
    assert.equal((await saveConduct(fk, { ...base, items: [{ studentId: C, finalRank: 'Khá' }] })).status, 409);

    const other = fakeDb([], { upsertError: new Error('hỏng') });
    await assert.rejects(() => saveConduct(other, { ...base, items: [{ studentId: C, finalRank: 'Khá' }] }), /hỏng/);
});

test('parseConductSave gom ghi chú rỗng thành chuỗi trống', () => {
    const r = parseConductSave({ ...base, items: [{ studentId: A, finalRank: null }] });
    assert.deepEqual(r.items, [{ studentId: A, finalRank: null, note: '' }]);
});
