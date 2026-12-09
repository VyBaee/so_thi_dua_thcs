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
        groups: [{ id: 1, name: 'Tổ 1', leader_student_id: null }, { id: 2, name: 'Tổ 2', leader_student_id: null }],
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
                delete() { op = 'delete'; return b; },
                update(attrs) { op = 'update'; payload = attrs; return b; },
                then(resolve, reject) {
                    let result;
                    if (op === 'update') {
                        for (const r of state[name].filter(r => filters.every(f => f(r)))) Object.assign(r, payload);
                        state.groupUpdates = (state.groupUpdates || 0) + 1;
                        result = { data: null, error: null };
                    } else if (op === 'delete') {
                        state[name] = state[name].filter(r => !filters.every(f => f(r)));
                        result = { data: null, error: null };
                    } else if (op === 'insert') {
                        if (failProfileInsert && name === 'profiles') result = { data: null, error: new Error('insert hỏng') };
                        else {
                            const row = { ...payload };
                            if (name === 'students') Object.assign(row, { id: uuid(++counter), ...row });
                            state[name].push(row);
                            result = { data: [{ ...row }], error: null };
                        }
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

test('email theo tên: chữ cái đầu của họ và tên đệm + tên, không dấu, viết thường', () => {
    const local = service.emailLocalPart;
    assert.equal(local('Nguyễn Minh Anh'), 'nmanh');
    assert.equal(local('Trần Thị Thu Hà'), 'tttha');
    assert.equal(local('Đặng Quốc Đạt'), 'dqdat');
    assert.equal(local('Lê Văn A'), 'lva');
    assert.equal(local('  Phạm   Hương  '), 'phuong');
    assert.equal(local('An'), 'an');                       // chỉ có tên
    assert.equal(local('Nguyễn-Văn Bình'), 'nvbinh');       // dấu gạch nối coi như khoảng cách
    assert.equal(local('O\'Brien Tuấn'), 'obtuan');
    assert.equal(local('123 ???'), 'user');                // không có chữ cái nào
    assert.equal(service.emailFor('nmanh'), 'nmanh@thcs.edu.vn');
    assert.equal(service.emailFor('nmanh', 1), 'nmanh1@thcs.edu.vn');
    assert.equal(service.emailFor('nmanh', 12), 'nmanh12@thcs.edu.vn');
});

test('tạo tài khoản học sinh: email theo tên, tạo cả hồ sơ student gắn đúng học sinh, trả mật khẩu một lần', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'Nguyễn Minh Anh' }] });
    const res = await service.createAccount(db, { studentId: S1 }, fixed);
    assert.equal(res.status, 200);
    assert.deepEqual([res.body.email, res.body.password], ['nmanh@thcs.edu.vn', 'Pass1234ab']);
    assert.equal(db.state.created[0].email_confirm, true);
    assert.deepEqual(db.state.profiles.map(p => [p.email, p.role, p.student_id, p.full_name]), [['nmanh@thcs.edu.vn', 'student', S1, 'Nguyễn Minh Anh']]);
    assert.ok(!JSON.stringify(db.state.profiles).includes('Pass1234ab')); // mật khẩu không được lưu
    assert.equal(db.state.profiles[0].must_change_password, true);       // lần đầu đăng nhập phải đổi mật khẩu tạm
});

test('trùng tên thì thêm số: nmanh, nmanh1, nmanh2 ... (kể cả khi trùng với tài khoản cũ có tên miền khác không ảnh hưởng)', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'Nguyễn Minh Anh' }, { id: S2, full_name: 'Ngô Mai Anh' }, { id: S3, full_name: 'Nguyễn Mai Anh' }],
        profiles: [
            { id: uuid(1), email: 'nmanh@thcs.edu.vn', role: 'student', student_id: GONE },
            { id: uuid(2), email: 'NMANH2@thcs.edu.vn', role: 'teacher', student_id: null },   // không phân biệt hoa thường
            { id: uuid(3), email: 'nmanh3@lop.local', role: 'student', student_id: uuid(99) } // tên miền khác: không chiếm chỗ
        ]
    });
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).body.email, 'nmanh1@thcs.edu.vn'); // số đầu tiên là 1
    assert.equal((await service.createAccount(db, { studentId: S2 }, fixed)).body.email, 'nmanh3@thcs.edu.vn'); // bỏ qua 2 đã có
});

test('email bị lấy mất giữa chừng (có trong Auth mà chưa có hồ sơ) thì thử số kế tiếp', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An' }], takenEmails: ['an@thcs.edu.vn', 'an1@thcs.edu.vn'] });
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).body.email, 'an2@thcs.edu.vn');
});

test('học sinh đã có tài khoản, đã nghỉ, không tồn tại hoặc id sai: không tạo gì', async () => {
    const db = fakeDb({
        students: [{ id: S1, full_name: 'An' }, { id: S3, full_name: 'Chi', is_active: false }],
        profiles: [{ id: uuid(1), email: 'hs001@thcs.edu.vn', role: 'student', student_id: S1 }]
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
        profiles: [{ id: uuid(1), email: 'hs001@thcs.edu.vn', role: 'student', student_id: S1 }]
    });
    const res = await service.resetPassword(db, S1, fixed);
    assert.deepEqual([res.status, res.body.email, res.body.password], [200, 'hs001@thcs.edu.vn', 'Pass1234ab']);
    assert.deepEqual(db.state.updates, [[uuid(1), { password: 'Pass1234ab' }]]);
    assert.equal(db.state.profiles[0].must_change_password, true); // đặt lại thì bắt đổi mật khẩu lần đăng nhập kế tiếp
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
        profiles: [{ id: uuid(1), email: 'hs001@thcs.edu.vn', role: 'student', student_id: S1 }],
        authUsers: [{ id: uuid(1), email: 'hs001@thcs.edu.vn' }]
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
    assert.equal(res.body.emailDomain, 'thcs.edu.vn');
    assert.deepEqual(res.body.students.map(s => [s.name, s.groupName, s.active, s.account]), [
        ['An', 'Tổ 1', true, null], ['Bình', 'Tổ 1', true, null], ['Chi', 'Tổ 1', false, null]
    ]);
});

test('tạo tài khoản giáo viên: email theo tên, vai trò teacher, không gắn học sinh', async () => {
    const db = fakeDb();
    const res = await service.createTeacherAccount(db, { fullName: '  Nguyễn   Văn A ' }, fixed);
    assert.deepEqual([res.status, res.body.email, res.body.password], [200, 'nva@thcs.edu.vn', 'Pass1234ab']);
    const profile = db.state.profiles.find(p => p.email === 'nva@thcs.edu.vn');
    assert.deepEqual([profile.role, profile.student_id, profile.full_name], ['teacher', null, 'Nguyễn Văn A']);
    assert.equal((await service.createTeacherAccount(db, { fullName: 'Nguyễn Văn A' }, fixed)).body.email, 'nva1@thcs.edu.vn'); // trùng tên
    assert.equal((await service.createTeacherAccount(db, { fullName: '  ' }, fixed)).status, 400);
    assert.equal((await service.createTeacherAccount(db, { fullName: 'x'.repeat(101) }, fixed)).status, 400);
});

test('danh sách giáo viên chỉ có hồ sơ vai trò teacher, kèm trạng thái khóa', async () => {
    const db = fakeDb({
        profiles: [
            { id: uuid(1), email: 'gv001@thcs.edu.vn', full_name: 'Cô A', role: 'teacher', student_id: null },
            { id: uuid(2), email: 'admin@thcs.edu.vn', full_name: 'Admin', role: 'admin', student_id: null },
            { id: uuid(3), email: 'hs001@thcs.edu.vn', full_name: 'An', role: 'student', student_id: S1 }
        ],
        authUsers: [{ id: uuid(1), email: 'gv001@thcs.edu.vn', banned_until: new Date(Date.now() + 1e10).toISOString() }]
    });
    const { teachers } = (await service.listTeachers(db)).body;
    assert.deepEqual(teachers.map(t => [t.name, t.locked]), [['Cô A', true]]);
});

test('đặt lại mật khẩu và khóa giáo viên: chỉ với hồ sơ teacher, không đụng admin hoặc học sinh', async () => {
    const db = fakeDb({
        profiles: [
            { id: uuid(1), email: 'gv001@thcs.edu.vn', full_name: 'Cô A', role: 'teacher' },
            { id: uuid(2), email: 'admin@thcs.edu.vn', full_name: 'Admin', role: 'admin' }
        ],
        authUsers: [{ id: uuid(1), email: 'gv001@thcs.edu.vn' }]
    });
    assert.equal((await service.resetTeacherPassword(db, uuid(1), fixed)).body.password, 'Pass1234ab');
    assert.equal((await service.setTeacherLocked(db, uuid(1), true)).body.locked, true);
    assert.equal(db.state.updates.length, 2);
    assert.equal((await service.resetTeacherPassword(db, uuid(2), fixed)).status, 404);
    assert.equal((await service.setTeacherLocked(db, uuid(2), true)).status, 404);
    assert.equal((await service.resetTeacherPassword(db, 'x', fixed)).status, 400);
    assert.equal(db.state.updates.length, 2);
});

test('đặt tổ trưởng: đúng tổ, học sinh đang học; đặt người mới thay người cũ; null là bỏ', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An', group_id: 1 }, { id: S2, full_name: 'Bình', group_id: 2 }, { id: S3, full_name: 'Chi', group_id: 1, is_active: false }] });
    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: S1 })).status, 200);
    assert.equal(db.state.groups[0].leader_student_id, S1);

    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: S2 })).status, 409); // Bình ở tổ 2
    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: S3 })).status, 409); // đã nghỉ
    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: GONE })).status, 404);
    assert.equal((await service.setGroupLeader(db, { groupId: 'x', studentId: S1 })).status, 400);
    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: 'x' })).status, 400);
    assert.equal(db.state.groups[0].leader_student_id, S1); // các lần lỗi không đổi gì

    assert.equal((await service.setGroupLeader(db, { groupId: 2, studentId: S2 })).status, 200);
    assert.equal(db.state.groups[1].leader_student_id, S2);
    assert.equal((await service.setGroupLeader(db, { groupId: 1, studentId: null })).status, 200);
    assert.equal(db.state.groups[0].leader_student_id, null);
});

test('danh sách học sinh đánh dấu tổ trưởng; học sinh đã chuyển tổ thì không còn là tổ trưởng', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An', group_id: 1 }, { id: S2, full_name: 'Bình', group_id: 2 }] });
    db.state.groups[0].leader_student_id = S1;
    db.state.groups[1].leader_student_id = S1; // dữ liệu cũ: An từng là tổ trưởng tổ 2 rồi chuyển sang tổ 1
    const list = (await service.listAccounts(db)).body;
    assert.deepEqual(list.students.map(s => [s.name, s.isLeader]), [['An', true], ['Bình', false]]);
    assert.deepEqual(list.groups, [{ id: 1, name: 'Tổ 1' }, { id: 2, name: 'Tổ 2' }]);
});

test('đếm số khi trùng qua cả 10, 11, 12: nmanh, nmanh1 ... nmanh9, nmanh10, nmanh11', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'Nguyễn Minh Anh' }] });
    const taken = ['nmanh', ...Array.from({ length: 10 }, (_, i) => `nmanh${i + 1}`)];
    db.state.profiles.push(...taken.map((e, i) => ({ id: uuid(200 + i), email: `${e}@thcs.edu.vn`, role: 'student', student_id: GONE })));
    assert.equal((await service.createAccount(db, { studentId: S1 }, fixed)).body.email, 'nmanh11@thcs.edu.vn');
});


test('thêm học sinh mới + tài khoản: vào cuối tổ đã chọn, email tự sinh, trả mật khẩu một lần', async () => {
    const db = fakeDb({ students: [{ id: S1, full_name: 'An', group_id: 2, position: 3 }] });
    const res = await service.createStudentWithAccount(db, { fullName: '  Nguyễn   Minh Anh ', groupId: 2 }, fixed);
    assert.deepEqual([res.status, res.body.email, res.body.password, res.body.groupName, res.body.name], [200, 'nmanh@thcs.edu.vn', 'Pass1234ab', 'Tổ 2', 'Nguyễn Minh Anh']);
    const student = db.state.students.find(s => s.full_name === 'Nguyễn Minh Anh');
    assert.deepEqual([student.group_id, student.position, student.is_active], [2, 4, true]);
    const profile = db.state.profiles.find(p => p.email === 'nmanh@thcs.edu.vn');
    assert.deepEqual([profile.role, profile.student_id, profile.must_change_password], ['student', student.id, true]);
});

test('thêm học sinh mới: dữ liệu sai bị từ chối, tạo tài khoản lỗi thì không để lại học sinh', async () => {
    const db = fakeDb({ students: [] });
    assert.equal((await service.createStudentWithAccount(db, { fullName: ' ', groupId: 1 }, fixed)).status, 400);
    assert.equal((await service.createStudentWithAccount(db, { fullName: 'An', groupId: 'x' }, fixed)).status, 400);
    assert.equal((await service.createStudentWithAccount(db, { fullName: 'An', groupId: 9 }, fixed)).status, 404);
    assert.equal(db.state.students.length, 0);

    const broken = fakeDb({ students: [], failProfileInsert: true });
    await assert.rejects(service.createStudentWithAccount(broken, { fullName: 'An', groupId: 1 }, fixed));
    assert.equal(broken.state.students.length, 0); // đã xóa học sinh vừa thêm
});

test('danh sách tài khoản: học sinh xếp theo tổ từ tổ 1, rồi thứ tự trong tổ; học sinh chưa có tổ xuống cuối', async () => {
    const db = fakeDb({ students: [
        { id: S1, full_name: 'Hà', group_id: 2, position: 1 },
        { id: S2, full_name: 'Bình', group_id: 1, position: 2 },
        { id: S3, full_name: 'An', group_id: 1, position: 1 },
        { id: uuid(9), full_name: 'Lạc', group_id: null, position: 1 }
    ] });
    const res = await service.listAccounts(db);
    assert.deepEqual(res.body.students.map(s => s.name), ['An', 'Bình', 'Hà', 'Lạc']);
});
