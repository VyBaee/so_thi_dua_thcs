// Đổi mật khẩu bắt buộc ở lần đăng nhập đầu (sau khi tạo tài khoản hoặc được đặt lại mật khẩu).
// Sau khi đổi, mật khẩu do người dùng tự đặt và dùng thường xuyên; quên thì giáo viên/admin đặt lại để lặp lại vòng này.
const { parseNewPassword } = require('../validation/passwordInput');

const fail = (status, message) => ({ status, body: { success: false, message } });

// isSameAsCurrent(email, password) -> Promise<boolean>: mật khẩu mới có trùng mật khẩu đang dùng (mật khẩu tạm) không
async function changeOwnPassword(db, user, body, isSameAsCurrent) {
    if (!user.mustChangePassword) {
        return fail(409, 'Tài khoản không ở trạng thái cần đổi mật khẩu. Nếu quên mật khẩu, hãy nhờ giáo viên đặt lại.');
    }

    const parsed = parseNewPassword(body?.newPassword, user.email);
    if (parsed.error) return fail(400, parsed.error);
    if (body.confirmPassword !== undefined && body.confirmPassword !== parsed.password) {
        return fail(400, 'Hai lần nhập mật khẩu không giống nhau.');
    }
    if (await isSameAsCurrent(user.email, parsed.password)) {
        return fail(400, 'Mật khẩu mới phải khác mật khẩu tạm.');
    }

    const { error } = await db.auth.admin.updateUserById(user.id, { password: parsed.password });
    if (error) throw error;

    const { error: flagError } = await db.from('profiles').update({ must_change_password: false }).eq('id', user.id);
    if (flagError) throw flagError;

    return { status: 200, body: { success: true } };
}

module.exports = { changeOwnPassword };
