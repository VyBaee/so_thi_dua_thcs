const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../services/calendarService');
const { parseYear, parseDaysChange, weekdayIndex, isIsoDate } = require('../validation/calendarInput');

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Database giả trong bộ nhớ cho hai bảng school_years và calendar_days
function fakeDb({ years = [], days = [] } = {}) {
    let counter = 0;
    const tables = {
        school_years: years.map(y => ({ id: uuid(++counter), hk2_start: null, ...y })),
        calendar_days: days.map(d => ({ ...d }))
    };
    const keyOf = { school_years: 'id', calendar_days: 'day' };

    function builder(name, op, payload, options) {
        const table = tables[name];
        const filters = [];
        const orders = [];
        let single = false;
        let wantsRows = false;

        const run = () => {
            const matched = table.filter(r => filters.every(f => f(r)));
            const clone = rows => rows.map(r => ({ ...r }));

            if (op === 'select') {
                const sorted = [...matched].sort((a, b) => {
                    for (const [col, asc] of orders) if (a[col] !== b[col]) return (a[col] < b[col] ? -1 : 1) * (asc ? 1 : -1);
                    return 0;
                });
                return { data: clone(sorted), error: null };
            }
            if (op === 'insert') {
                const row = { id: uuid(++counter), hk2_start: null, ...payload[0] };
                if (name === 'school_years' && table.some(r => r.name === row.name)) return { data: null, error: { code: '23505' } };
                table.push(row);
                return { data: wantsRows ? (single ? { ...row } : [{ ...row }]) : null, error: null };
            }
            if (op === 'update') {
                if (name === 'school_years' && payload.name && table.some(r => r.name === payload.name && !matched.includes(r))) {
                    return { data: null, error: { code: '23505' } };
                }
                matched.forEach(r => Object.assign(r, payload));
                return { data: clone(matched), error: null };
            }
            if (op === 'delete') {
                matched.forEach(r => table.splice(table.indexOf(r), 1));
                return { data: clone(matched), error: null };
            }
            if (op === 'upsert') {
                payload.forEach(row => {
                    const existing = table.find(r => r[options.onConflict] === row[options.onConflict]);
                    if (existing) Object.assign(existing, row); else table.push({ ...row });
                });
                return { data: null, error: null };
            }
            throw new Error(`op lạ: ${op}`);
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
        tables,
        gradedDays: ['2026-09-07', '2026-09-08'],
        rpc(name, args) {
            assert.equal(name, 'graded_dates');
            assert.ok(args.d_from && args.d_to);
            return Promise.resolve({ data: this.gradedDays, error: null });
        },
        from(name) {
            assert.ok(tables[name], `Bảng không mong đợi: ${name}`);
            return {
                select: () => builder(name, 'select'),
                insert: rows => builder(name, 'insert', rows),
                update: changes => builder(name, 'update', changes),
                delete: () => builder(name, 'delete'),
                upsert: (rows, options) => builder(name, 'upsert', rows, options)
            };
        }
    };
}

test('validation: ngày và thứ trong tuần', () => {
    assert.ok(isIsoDate('2026-09-07'));
    assert.ok(!isIsoDate('2026-13-01'));
    assert.equal(weekdayIndex('2026-09-07'), 0);
    assert.equal(weekdayIndex('2026-09-13'), 6);
});

test('parseYear: chuẩn hóa và từ chối dữ liệu sai', () => {
    assert.deepEqual(parseYear({ name: ' 2026-2027 ', hk1_start: '2026-09-07', hk2_start: '' }), { name: '2026-2027', hk1_start: '2026-09-07', hk2_start: null });
    assert.deepEqual(parseYear({ name: 'N', hk1_start: '2026-09-07', hk2_start: '2027-01-11' }).hk2_start, '2027-01-11');
    assert.ok(parseYear({ name: '', hk1_start: '2026-09-07' }).error);
    assert.ok(parseYear({ name: 'N', hk1_start: 'abc' }).error);
    assert.ok(parseYear({ name: 'N', hk1_start: '2026-09-07', hk2_start: '2026-09-01' }).error);
    assert.ok(parseYear({ name: 'N', hk1_start: '2026-09-07', hk2_start: '2026-02-30' }).error);
    assert.ok(parseYear(undefined).error);
});

test('parseDaysChange: nghỉ chỉ cho T2-T6, học bù chỉ cho T7/CN', () => {
    assert.deepEqual(parseDaysChange({ days: ['2026-09-09'], kind: 'off' }), { days: ['2026-09-09'], kind: 'off' });
    assert.deepEqual(parseDaysChange({ days: ['2026-09-12', '2026-09-13'], kind: 'makeup' }).kind, 'makeup');
    assert.equal(parseDaysChange({ days: ['2026-09-12'], kind: null }).kind, null);
    assert.ok(parseDaysChange({ days: ['2026-09-12'], kind: 'off' }).error);
    assert.ok(parseDaysChange({ days: ['2026-09-09'], kind: 'makeup' }).error);
    assert.ok(parseDaysChange({ days: [], kind: 'off' }).error);
    assert.ok(parseDaysChange({ days: ['2026-09-09', '2026-09-09'], kind: 'off' }).error);
    assert.ok(parseDaysChange({ days: ['2026-09-09'], kind: 'lung-tung' }).error);
    assert.ok(parseDaysChange({ days: 'x', kind: 'off' }).error);
});

test('getCalendar: trả năm học và ngày đúng thứ tự', async () => {
    const db = fakeDb({
        years: [{ name: '2026-2027', hk1_start: '2026-09-07' }, { name: '2025-2026', hk1_start: '2025-09-05' }],
        days: [{ day: '2026-09-12', kind: 'makeup' }, { day: '2026-09-09', kind: 'off' }]
    });
    const r = await service.getCalendar(db);
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.years.map(y => y.name), ['2025-2026', '2026-2027']);
    assert.deepEqual(r.body.days.map(d => d.day), ['2026-09-09', '2026-09-12']);
    assert.deepEqual(r.body.gradedDays, ['2026-09-07', '2026-09-08']);
});

test('saveYear: tạo mới, sửa, trùng tên, id lạ', async () => {
    const db = fakeDb();
    const created = await service.saveYear(db, { name: '2026-2027', hk1_start: '2026-09-07', hk2_start: '2027-01-11' });
    assert.equal(created.status, 200);
    const id = created.body.year.id;

    const edited = await service.saveYear(db, { id, name: '2026-2027', hk1_start: '2026-09-08', hk2_start: null });
    assert.equal(edited.body.year.hk1_start, '2026-09-08');
    assert.equal(edited.body.year.hk2_start, null);
    assert.equal(db.tables.school_years.length, 1);

    assert.equal((await service.saveYear(db, { name: '2026-2027', hk1_start: '2026-09-07' })).status, 409);
    assert.equal((await service.saveYear(db, { id: uuid(999), name: 'X', hk1_start: '2026-09-07' })).status, 404);
    assert.equal((await service.saveYear(db, { id: 'abc', name: 'X', hk1_start: '2026-09-07' })).status, 404);
    assert.equal((await service.saveYear(db, { name: '', hk1_start: '2026-09-07' })).status, 400);
});

test('deleteYear: xóa đúng năm, id lạ thì 404', async () => {
    const db = fakeDb({ years: [{ name: 'A', hk1_start: '2026-09-07' }] });
    const id = db.tables.school_years[0].id;
    assert.equal((await service.deleteYear(db, id)).status, 200);
    assert.equal(db.tables.school_years.length, 0);
    assert.equal((await service.deleteYear(db, id)).status, 404);
    assert.equal((await service.deleteYear(db, 'abc')).status, 404);
});

test('setDays: đánh dấu, ghi đè loại, bỏ đánh dấu', async () => {
    const db = fakeDb();
    await service.setDays(db, { days: ['2026-09-09', '2026-09-10'], kind: 'off' });
    assert.equal(db.tables.calendar_days.length, 2);

    await service.setDays(db, { days: ['2026-09-12'], kind: 'makeup' });
    assert.equal(db.tables.calendar_days.length, 3);

    // đánh dấu lại cùng ngày không nhân đôi
    await service.setDays(db, { days: ['2026-09-09'], kind: 'off' });
    assert.equal(db.tables.calendar_days.length, 3);

    const cleared = await service.setDays(db, { days: ['2026-09-09', '2026-09-12'], kind: null });
    assert.equal(cleared.status, 200);
    assert.deepEqual(db.tables.calendar_days.map(d => d.day), ['2026-09-10']);

    assert.equal((await service.setDays(db, { days: ['2026-09-12'], kind: 'off' })).status, 400);
});

test('lỗi database được ném ra để route ghi log', async () => {
    const broken = { from: () => ({ select: () => ({ order: () => Promise.resolve({ data: null, error: { code: 'XX000' } }) }) }) };
    await assert.rejects(() => service.getCalendar(broken));
});
