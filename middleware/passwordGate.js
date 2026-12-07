// Tài khoản đang phải đổi mật khẩu thì mọi API (trừ đổi mật khẩu và đăng xuất) bị chặn.
// Trang web vẫn mở được để hiện hộp thoại đổi mật khẩu (xem views/partials/force-password.ejs).
const ALLOWED = new Set(['/api/auth/change-password', '/api/auth/logout']);

function passwordGate(req, res, next) {
    if (req.user?.mustChangePassword && req.path.startsWith('/api/') && !ALLOWED.has(req.path)) {
        return res.status(403).json({
            success: false,
            code: 'MUST_CHANGE_PASSWORD',
            message: 'Bạn cần đổi mật khẩu trước khi tiếp tục.'
        });
    }
    next();
}

module.exports = { passwordGate, ALLOWED };
