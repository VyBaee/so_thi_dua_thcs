const test = require('node:test');
const assert = require('node:assert/strict');
const { getPermissions, checkWrite, getLeaderRights, todayInVietnam } = require('../services/leaderService');

const S1 = 'student-1', S2 = 'student-2';

function fakeDb({ groups, students, years, days = [] }) {
    const tables = { groups, students, school_years: years, calendar_days: days };
    return {
        from(name) {
            const filters = [];
            const b = {
                select() { return b; },
                eq(col, v) { filters.push(r => r[col] === v); return b; },
                then(resolve, reject) {
                    return Promise.resolve({ data: tables[name].filter(r => filters.every(f => f(r))), error: null }).then(resolve, reject);
                }
            };
            return b;
        }
    };
}

// Năm học bắt đầu 07/09/2026 (thứ 2). Tuần 14 là 07/12 - 13/12/2026.
const base = () => ({
    groups: [{ id: 1, leader_student_id: S1 }, { id: 2, leader_student_id: null }],
    students: [{ id: S1, group_id: 1, is_active: true }, { id: S2, group_id: 2, is_active: true }],
    years: [{ id: 'y', name: '2026-2027', hk1_start: '2026-09-07', hk2_start: '2027-01-11' }]
});
// Thứ 4, 09/12/2026, 10 giờ sáng giờ Việt Nam
const WED = new Date('2026-12-09T03:00:00Z');
const leader = { role: 'student', studentId: S1 };

test('giờ Việt Nam: 23 giờ UTC đã sang ngày hôm sau', () => {
    assert.equal(todayInVietnam(new Date('2026-12-09T18:30:00Z')), '2026-12-10');
    assert.equal(todayInVietnam(new Date('2026-12-09T03:00:00Z')), '2026-12-09');
});

test('admin và giáo viên được ghi mọi tổ, mọi ngày', async () => {
    const db = fakeDb(base());
    for (const role of ['admin', 'teacher']) {
        assert.equal(await checkWrite(db, { role }, { groupId: 3, date: '2020-01-01' }, WED), null);
        assert.equal((await getPermissions(db, { role }, WED)).canEditAll, true);
    }
});

test('tổ trưởng: được ghi tổ mình, các ngày học từ đầu tuần đến hôm nay', async () => {
    const db = fakeDb(base());
    const rights = await getLeaderRights(db, S1, '2026-12-09');
    assert.equal(rights.leaderGroupId, 1);
    assert.deepEqual(rights.editableDates, ['2026-12-07', '2026-12-08', '2026-12-09']);
    for (const date of rights.editableDates) assert.equal(await checkWrite(db, leader, { groupId: 1, date }, WED), null);
});

test('tổ trưởng bị chặn: tổ khác, ngày tuần trước, ngày chưa tới, ngày ngoài lịch', async () => {
    const db = fakeDb(base());
    const check = (groupId, date) => checkWrite(db, leader, { groupId, date }, WED);
    assert.equal((await check(2, '2026-12-09')).status, 403);          // tổ khác
    assert.match((await check(2, '2026-12-09')).message, /tổ của mình/);
    assert.equal((await check(1, '2026-12-04')).status, 403);          // tuần trước
    assert.equal((await check(1, '2026-12-10')).status, 403);          // ngày mai
    assert.match((await check(1, '2026-12-10')).message, /tuần hiện tại/);
    assert.equal((await check(1, '2027-12-09')).status, 403);          // ngoài lịch
    assert.equal((await check('1', '2026-12-09')), null);              // id tổ dạng chữ vẫn nhận
});

test('ngày nghỉ lễ trong tuần không được nhập, ngày học bù thì được', async () => {
    const db = fakeDb({ ...base(), days: [{ day: '2026-12-08', kind: 'off' }] });
    assert.deepEqual((await getLeaderRights(db, S1, '2026-12-09')).editableDates, ['2026-12-07', '2026-12-09']);
    assert.equal((await checkWrite(db, leader, { groupId: 1, date: '2026-12-08' }, WED)).status, 403);

    const makeup = fakeDb({ ...base(), days: [{ day: '2026-12-12', kind: 'makeup' }] });
    assert.ok((await getLeaderRights(makeup, S1, '2026-12-12')).editableDates.includes('2026-12-12'));
    assert.ok(!(await getLeaderRights(makeup, S1, '2026-12-11')).editableDates.includes('2026-12-12')); // chưa tới
});

test('học sinh thường, học sinh đã chuyển tổ hoặc đã nghỉ thì không phải tổ trưởng', async () => {
    const db = fakeDb(base());
    assert.equal((await checkWrite(db, { role: 'student', studentId: S2 }, { groupId: 2, date: '2026-12-09' }, WED)).status, 403);
    assert.match((await checkWrite(db, { role: 'student', studentId: S2 }, { groupId: 2, date: '2026-12-09' }, WED)).message, /Chỉ tổ trưởng/);
    assert.equal((await checkWrite(db, { role: 'student' }, { groupId: 1, date: '2026-12-09' }, WED)).status, 403);

    const moved = base();
    moved.students[0].group_id = 2; // An chuyển sang tổ 2 nhưng cột tổ trưởng của tổ 1 vẫn còn tên An
    assert.equal((await getLeaderRights(fakeDb(moved), S1, '2026-12-09')).leaderGroupId, null);

    const left = base();
    left.students[0].is_active = false;
    assert.equal((await getLeaderRights(fakeDb(left), S1, '2026-12-09')).leaderGroupId, null);
});

test('vai trò khác (phụ huynh) không có quyền ghi', async () => {
    const db = fakeDb(base());
    assert.equal((await checkWrite(db, { role: 'parent' }, { groupId: 1, date: '2026-12-09' }, WED)).status, 403);
});

test('chưa có lịch năm học: tổ trưởng chưa nhập được nhưng vẫn biết tổ của mình', async () => {
    const db = fakeDb({ ...base(), years: [] });
    const rights = await getLeaderRights(db, S1, '2026-12-09');
    assert.deepEqual(rights, { leaderGroupId: 1, editableDates: [] });
    assert.equal((await checkWrite(db, leader, { groupId: 1, date: '2026-12-09' }, WED)).status, 403);
});

test('quyền gửi cho trình duyệt: tổ trưởng có tổ và các ngày được nhập; học sinh thường thì không', async () => {
    const db = fakeDb(base());
    assert.deepEqual(await getPermissions(db, leader, WED), { canEditAll: false, leaderGroupId: 1, editableDates: ['2026-12-07', '2026-12-08', '2026-12-09'] });
    assert.deepEqual(await getPermissions(db, { role: 'student', studentId: S2 }, WED), { canEditAll: false, leaderGroupId: null, editableDates: [] });
});
