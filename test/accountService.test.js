const test = require('node:test');
const assert = require('node:assert/strict');
const service = require('../services/accountService');

const uuid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = uuid(11), S2 = uuid(12), S3 = uuid(13), GONE = uuid(14);

// Database và Supabase Auth giả trong bộ nhớ
function fakeDb({ students = [], profiles = [], authUsers = [], failProfileInsert = false, takenEmails = [] } = {}) {
    const state = {
        students: students.map(s => ({ position: 0, is_active: true, group_id: 1, ...s })),
        profiles: profiles.map(p => ({ ...p })),
        authUsers: authUsers.map(u => ({ ...u })),
        groups: [{ id: 1, name: 'Tổ 1' }],
        created: [], deleted: [], updates: []
    };
    let counter = 100;

    const db = {
        state,
        from(name) {
            const filters = [];
            let op = 'select';
            let payload = null;
            const b = {
                select() { return b; },
                eq(col, v) { filters.push(r => r[col] === v); return b; },
                order() { return b; },
                insert(row) { op = 'insert'; payload = row; return b; },
                then(resolve, reject) {
                    let result;
                    if (op === 'insert') {
                        if (failProfileInsert) result = { data: null, error: new Error('insert hỏng') };
                        else { state.profiles.push({ ...payload }); result = { data: null, error: null }; }
                    } else {
                        const rows = state[name].filter(r => filters.every(f => f(r)));
                        result = { data: rows.map(r => ({ ...r })), error: null };
                    }
                    return Promise.resolve(result).then(resolve, reject);
                }
            };
            return b;
        },
        auth: {
            admin: {
                async listUsers({ page }) { return { data: { users: page === 1 ? state.authUsers.map(u => ({ ...u })) : [] }, error: null }; },
                async createUser({ email, password, email_confirm }) {
                    if (takenEmails.includes(email)) return { data: null, error: { status: 422, message: 'A user with this email address has already been registered' } };
                    const user = { id: uuid(++counter), email };
                    state.authUsers.push(user);
                    state.created.push({ email, password, email_confirm });
                    return { data: { user }, error: null };
                },
                async updateUserById(id, attrs) {
                    state.updates.push([id, attrs]);
                    const user = state.authUsers.find(u => u.id === id);
                    if (user && 'ban_duration' in attrs) user.banned_until = attrs.ban_duration === 'none' ? null : new Date(Date.now() + 1e10).toISOString();
                    return { data: { user }, error: null };
                },
                async deleteUser(id) { state.deleted.push(id); state.authUsers = state.authUsers.filter(u => u.id !== id); return { error: null }; }
            }
        }
    };
    return db;
}

const base = () => fakeDb({ students: [{ id: S1, full_name: 'An' }, { id: S2, full_name: 'Bình' }, { id: S3, full_name: 'Chi', is_active: false }] });
const fixed = () => 'Pass1234ab';

test('mật khẩu tạm: đủ dài, không có ký tự dễ nhầm, mỗi lần một khác', () => {
    const seen = new Set();
    for (let i = 0; i < 50; i++) {
        const p = service.generatePassword();
        assert.match(p, /^[A-HJ-NP-Za-km-z2-9]{10}$/);
        seen.add(p);
    }
    assert.ok(seen.size > 45);
});

test('email nội bộ: hs001@lop.local và đọc ngược số thứ tự', () => {
    assert.equal(service.emailFor(1), 'hs001@lop.local');
    assert.equal(service.emailFor(42), 'hs042@lop.local');
    assert.equal(service.numberOf('HS007@lop.local'), 7);
    assert.equal(service.numberOf('giaovien@truong.vn'), 0);
});

test('tạo tài khoản: email hs001, tạo cả hồ sơ student gắn đúng học sinh, trả mật khẩu một lần', async () => {
    const db = base();
    const res = await service.createAccount(db, { studentId: S1 }, fixed);
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.email, res.body.password], ['hs001@lop.local', 'Pass1234ab']);
    assert.equal(db.state.created[0].email_confirm, true);
    assert.deepEqual(db.state.profiles.map(p => [p.email, p.role, p.student_id, p.full_name]), [['hs001@lop.local', 'student', S1, 'An']]);
    assert.ok(!JSON.stringify(db.state.profiles).includes('Pass1234ab')); // mật khẩu không được lưu
});

test('số thứ tự tiếp theo dựa trên số lớn nhất đã dùng, kể cả khi có khoảng trống', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'An' }],
        profiles: [{ id: uuid(1), email: 'hs001@lop.local', role: 'student', student_id: GONE }, { id: uuid(2), email: 'hs007@lop.local', role: 'student', student_id: uuid(99) }, { id: uuid(3), email: 'gv@truong.vn', role: 'teacher', student_id: null }]
    });
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).body.email, 'hs008@lop.local');
});

test('email bị lấy mất giữa chừng thì thử số kế tiếp', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An' }], takenEmails: ['hs001@lop.local', 'hs002@lop.local'] });
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).body.email, 'hs003@lop.local');
});

test('học sinh đã có tài khoản, đã nghỉ, không tồn tại hoặc id sai: không tạo gì', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'An' }, { id: S3, full_name: 'Chi', is_active: false }],
        profiles: [{ id: uuid(1), email: 'hs001@lop.local', role: 'student', student_id: S1 }]
    });
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).status, 409);
    assert.equal((await service.createAccount(db, { studentId: S3 }, fixed)).status, 409);
    assert.equal((await service.createAccount(db, { studentId: GONE }, fixed)).status, 404);
    assert.equal((await service.createAccount(db, { studentId: 'x' }, fixed)).status, 400);
    assert.equal(db.state.created.length, 0);
});

test('tạo hồ sơ lỗi thì xóa tài khoản đăng nhập vừa tạo', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An' }], failProfileInsert: true });
    await assert.rejects(() => service.createAccount(db, { studentId: S1 }, fixed), /insert hỏng/);
    assert.equal(db.state.deleted.length, 1);
    assert.equal(db.state.authUsers.length, 0);
});

test('đặt lại mật khẩu: mật khẩu mới trả một lần, đúng tài khoản của học sinh đó', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'An' }],
        profiles: [{ id: uuid(1), email: 'hs001@lop.local', role: 'student', student_id: S1 }]
    });
    const res = await service.resetPassword(db, S1, fixed);
    assert.deepEqual([res.status, res.body.email, res.body.password], [200, 'hs001@lop.local', 'Pass1234ab']);
    assert.deepEqual(db.state.updates, [[uuid(1), { password: 'Pass1234ab' }]]);
    assert.equal((await service.resetPassword(db, S2, fixed)).status, 404);
});

test('không động vào tài khoản giáo viên hoặc admin dù gắn nhầm student_id', async () => {
    const db = fakeDb({ profiles: [{ id: uuid(1), email: 'gv@truong.vn', role: 'teacher', student_id: S1 }] });
    assert.equal((await service.resetPassword(db, S1, fixed)).status, 404);
    assert.equal((await service.setLocked(db, S1, true)).status, 404);
    assert.equal(db.state.updates.length, 0);
});

test('khóa và mở khóa tài khoản, hiện đúng trạng thái trong danh sách', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'An' }, { id: S2, full_name: 'Bình' }],
        profiles: [{ id: uuid(1), email: 'hs001@lop.local', role: 'student', student_id: S1 }],
        authUsers: [{ id: uuid(1), email: 'hs001@lop.local' }]
    });
    assert.equal((await service.setLocked(db, S1, true)).body.locked, true);
    assert.equal(db.state.updates[0][1].ban_duration, '876000h');

    let list = (await service.listAccounts(db)).body.students;
    assert.deepEqual(list.map(s => [s.name, s.account && s.account.locked]), [['An', true], ['Bình', null]]);

    await service.setLocked(db, S1, false);
    assert.equal(db.state.updates[1][1].ban_duration, 'none');
    list = (await service.listAccounts(db)).body.students;
    assert.equal(list[0].account.locked, false);
    assert.equal((await service.setLocked(db, S1, 'yes')).status, 400);
});

test('danh sách: học sinh chưa có tài khoản có account null, kèm tên tổ và tên miền email', async () => {
    const res = await service.listAccounts(base());
    assert.equal(res.body.emailDomain, 'lop.local');
    assert.deepEqual(res.body.students.map(s => [s.name, s.groupName, s.active, s.account]), [
        ['An', 'Tổ 1', true, null], ['Bình', 'Tổ 1', true, null], ['Chi', 'Tổ 1', false, null]
    ]);
});
