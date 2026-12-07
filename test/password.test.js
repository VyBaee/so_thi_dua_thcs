const test = require('node:test');
const assert = require('node:assert/strict');
const { parseNewPassword } = require('../validation/passwordInput');
const { changeOwnPassword } = require('../services/passwordService');
const { passwordGate } = require('../middleware/passwordGate');

test('mật khẩu mới: đủ 8 ký tự, không quá 72, không toàn dấu cách, không lặp một ký tự, không trùng tên đăng nhập', () => {
    assert.equal(parseNewPassword('Matkhau8').password, 'Matkhau8');
    assert.match(parseNewPassword('ngan').error, /ít nhất 8/);
    assert.match(parseNewPassword('x'.repeat(73)).error, /tối đa 72/);
    assert.match(parseNewPassword('        ').error, /dấu cách/);
    assert.match(parseNewPassword('aaaaaaaa').error, /dễ đoán/);
    assert.match(parseNewPassword('hs001@thcs.edu.vn', 'hs001@thcs.edu.vn').error, /trùng/);
    assert.match(parseNewPassword('Abcdefghij', 'abcdefghij@thcs.edu.vn').error, /trùng/); // trùng phần trước dấu @, không phân biệt hoa thường
    assert.match(parseNewPassword(undefined).error, /nhập/);
});

function fakeDb({ authError = null, flagError = null } = {}) {
    const log = { passwords: [], flags: [] };
    return {
        log,
        auth: { admin: { async updateUserById(id, attrs) { log.passwords.push([id, attrs.password]); return { error: authError }; } } },
        from(table) {
            assert.equal(table, 'profiles');
            return { update(attrs) { return { async eq(col, id) { log.flags.push([id, attrs.must_change_password]); return { error: flagError }; } }; } };
        }
    };
}
const user = { id: 'u1', email: 'hs001@thcs.edu.vn', mustChangePassword: true };
const never = async () => false;

test('đổi mật khẩu lần đầu: đặt mật khẩu mới rồi tắt cờ bắt buộc', async () => {
    const db = fakeDb();
    const res = await changeOwnPassword(db, user, { newPassword: 'Matkhau8', confirmPassword: 'Matkhau8' }, never);
    assert.deepEqual([res.status, res.body.success], [200, true]);
    assert.deepEqual(db.log.passwords, [['u1', 'Matkhau8']]);
    assert.deepEqual(db.log.flags, [['u1', false]]);
});

test('không đổi được khi: mật khẩu yếu, hai lần nhập khác nhau, trùng mật khẩu tạm', async () => {
    const db = fakeDb();
    assert.equal((await changeOwnPassword(db, user, { newPassword: 'ngan' }, never)).status, 400);
    const mismatch = await changeOwnPassword(db, user, { newPassword: 'Matkhau8', confirmPassword: 'Matkhau9' }, never);
    assert.match(mismatch.body.message, /không giống/);
    const same = await changeOwnPassword(db, user, { newPassword: 'Matkhau8' }, async () => true);
    assert.match(same.body.message, /khác mật khẩu tạm/);
    assert.deepEqual(db.log, { passwords: [], flags: [] }); // các lần lỗi không đổi gì
});

test('tài khoản không bị bắt đổi mật khẩu thì không dùng được đường này (tránh đổi mật khẩu không cần mật khẩu cũ)', async () => {
    const db = fakeDb();
    const res = await changeOwnPassword(db, { ...user, mustChangePassword: false }, { newPassword: 'Matkhau8' }, never);
    assert.equal(res.status, 409);
    assert.equal(db.log.passwords.length, 0);
});

test('lỗi Supabase thì ném lỗi, và không tắt cờ khi chưa đổi được mật khẩu', async () => {
    const db = fakeDb({ authError: new Error('auth hỏng') });
    await assert.rejects(() => changeOwnPassword(db, user, { newPassword: 'Matkhau8' }, never), /auth hỏng/);
    assert.equal(db.log.flags.length, 0);
});

function run(req) {
    let blocked = null;
    let passed = false;
    const res = { status(code) { this.code = code; return this; }, json(body) { blocked = { code: this.code, body }; } };
    passwordGate(req, res, () => { passed = true; });
    return { blocked, passed };
}

test('cổng đổi mật khẩu: chặn mọi API trừ đổi mật khẩu và đăng xuất; trang web và người khác không bị ảnh hưởng', () => {
    const must = { mustChangePassword: true };
    const blocked = run({ user: must, path: '/api/evaluations' });
    assert.equal(blocked.blocked.code, 403);
    assert.equal(blocked.blocked.body.code, 'MUST_CHANGE_PASSWORD');
    assert.equal(run({ user: must, path: '/api/accounts/teachers' }).passed, false);

    assert.equal(run({ user: must, path: '/api/auth/change-password' }).passed, true);
    assert.equal(run({ user: must, path: '/api/auth/logout' }).passed, true);
    assert.equal(run({ user: must, path: '/' }).passed, true);            // trang vẫn mở để hiện hộp thoại
    assert.equal(run({ user: must, path: '/js/app.js' }).passed, true);

    assert.equal(run({ user: { mustChangePassword: false }, path: '/api/evaluations' }).passed, true);
    assert.equal(run({ user: null, path: '/api/auth/login' }).passed, true);
});
