const test = require('node:test');
const assert = require('node:assert/strict');
const { getWeekData, getPeriodData } = require('../services/summaryService');

// Database giả: evaluations có hỗ trợ gte/lte/order/range, students và groups chỉ cần select/order
function fakeDb({ evaluations = [], students = [], groups = [] } = {}) {
    const calls = { ranges: [] };
    const db = {
        calls,
        from(name) {
            const filters = [];
            let range = null;
            const b = {
                select() { return b; },
                gte(col, v) { filters.push(r => r[col] >= v); return b; },
                lte(col, v) { filters.push(r => r[col] <= v); return b; },
                order() { return b; },
                range(a, z) { range = [a, z]; calls.ranges.push([a, z]); return b; },
                then(resolve, reject) {
                    const source = name === 'evaluations' ? evaluations : name === 'students' ? students : groups;
                    let rows = source.filter(r => filters.every(f => f(r)));
                    if (range) rows = rows.slice(range[0], range[1] + 1);
                    return Promise.resolve({ data: rows, error: null }).then(resolve, reject);
                }
            };
            return b;
        }
    };
    return db;
}

const row = (date, student, extra = {}) => ({ eval_date: date, student_id: student, group_id: 1, rank: 'Tốt', penalty_score: 0, ...extra });

test('trả bản chấm trong khoảng ngày, học sinh và tổ', async () => {
    const db = fakeDb({
        evaluations: [row('2026-09-06', 'a'), row('2026-09-07', 'a', { rank: 'Khá', penalty_score: 2 }), row('2026-09-13', 'b'), row('2026-09-14', 'b')],
        students: [{ id: 'a', full_name: 'An', group_id: 1, position: 1, is_active: true }, { id: 'b', full_name: 'Bình', group_id: null, position: 2, is_active: false }],
        groups: [{ id: 1, name: 'Tổ 1' }]
    });
    const { status, body } = await getWeekData(db, { from: '2026-09-07', to: '2026-09-13' });
    assert.equal(status, 200);
    assert.deepEqual(body.records.map(r => [r.date, r.studentId, r.penalty]), [['2026-09-07', 'a', 2], ['2026-09-13', 'b', 0]]);
    assert.deepEqual(body.students, [
        { id: 'a', name: 'An', groupId: 1, active: true },
        { id: 'b', name: 'Bình', groupId: null, active: false }
    ]);
    assert.deepEqual(body.groups, [{ id: 1, name: 'Tổ 1' }]);
});

test('lấy đủ dữ liệu khi nhiều hơn một trang (1000 dòng)', async () => {
    const evaluations = Array.from({ length: 2500 }, (_, i) => row('2026-09-07', `s${i}`));
    const { body } = await getWeekData(fakeDb({ evaluations }), { from: '2026-09-07', to: '2026-09-07' });
    assert.equal(body.records.length, 2500);
});

test('khoảng ngày sai thì trả 400', async () => {
    const db = fakeDb();
    for (const query of [
        {}, { from: '2026-09-07' }, { from: 'x', to: 'y' },
        { from: '2026-09-13', to: '2026-09-07' },   // ngược
        { from: '2026-09-07', to: '2026-09-14' },   // 8 ngày
        { from: '2026-02-30', to: '2026-03-02' }    // ngày không có thật
    ]) {
        const { status } = await getWeekData(db, query);
        assert.equal(status, 400, JSON.stringify(query));
    }
});

test('lỗi database thì ném lỗi để route trả 500', async () => {
    const db = { from: () => { const b = { select: () => b, gte: () => b, lte: () => b, order: () => b, range: () => b, then: r => r({ data: null, error: new Error('hỏng') }) }; return b; } };
    await assert.rejects(() => getWeekData(db, { from: '2026-09-07', to: '2026-09-13' }), /hỏng/);
});

test('getPeriodData nhận khoảng đến một năm học nhưng không quá 400 ngày', async () => {
    const evaluations = [row('2026-09-07', 'a'), row('2027-05-09', 'a')];
    const ok = await getPeriodData(fakeDb({ evaluations }), { from: '2026-09-07', to: '2027-05-09' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.records.length, 2);
    assert.equal((await getPeriodData(fakeDb(), { from: '2026-01-01', to: '2027-03-01' })).status, 400);
    assert.equal((await getWeekData(fakeDb(), { from: '2026-09-07', to: '2027-05-09' })).status, 400);
});
