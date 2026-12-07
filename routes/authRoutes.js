const express = require('express');
const router = express.Router();
const { supabaseAdmin, createAuthClient } = require('../config/supabase');
const { cookieOptions, setSessionCookies, clearSessionCookies } = require('../config/session');
const { requireAuth } = require('../middleware/authMiddleware');
const { changeOwnPassword } = require('../services/passwordService');

// Đăng nhập bằng Email & Password qua Supabase Auth
router.post('/login', async (req, res) => {
    const { email, password } = req.body;

    try {
        const { data, error } = await createAuthClient().auth.signInWithPassword({ email, password });
        if (error?.code === 'user_banned' || /banned/i.test(error?.message || '')) {
            return res.status(403).json({ success: false, message: 'Tài khoản đã bị khóa. Hãy liên hệ giáo viên.' });
        }
        if (error || !data?.session) {
            return res.status(401).json({ success: false, message: 'Sai email hoặc mật khẩu.' });
        }

        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('role')
            .eq('id', data.user.id)
            .single();

        if (profileError || !profile) {
            return res.status(403).json({
                success: false,
                message: 'Tài khoản đã xác thực nhưng chưa có hồ sơ quyền trong bảng profiles.'
            });
        }

        setSessionCookies(res, data.session);
        res.clearCookie('admin_pov_role', { path: '/' });
        res.clearCookie('admin_pov_student_id', { path: '/' });

        return res.json({ success: true, redirectUrl: '/' });
    } catch (err) {
        return res.status(500).json({ success: false, message: 'Lỗi kết nối Supabase Auth.' });
    }
});

// Đăng xuất
router.post('/logout', (req, res) => {
    clearSessionCookies(res);
    res.clearCookie('admin_pov_role', { path: '/' });
    res.clearCookie('admin_pov_student_id', { path: '/' });
    res.json({ success: true, redirectUrl: '/login' });
});

// API dành riêng cho ADMIN: Chuyển đổi góc nhìn (POV) sang teacher / student / admin
router.post('/switch-pov', requireAuth, async (req, res) => {
    if (req.user.realRole !== 'admin') {
        return res.status(403).json({ success: false, message: 'Chỉ Admin mới có quyền đổi POV.' });
    }

    const { targetRole } = req.body;
    if (!['admin', 'teacher', 'student'].includes(targetRole)) {
        return res.status(400).json({ success: false, message: 'Role không hợp lệ.' });
    }

    res.cookie('admin_pov_role', targetRole, cookieOptions());
    res.clearCookie('admin_pov_student_id', { path: '/' });
    res.json({ success: true, redirectUrl: '/' });
});

// Đổi mật khẩu bắt buộc sau khi tạo tài khoản hoặc được đặt lại (chỉ dùng được khi tài khoản đang ở trạng thái đó)
router.post('/change-password', requireAuth, async (req, res) => {
    // Có đăng nhập được bằng mật khẩu này không: nếu được thì nó trùng mật khẩu tạm hiện tại
    const isSameAsCurrent = async (email, password) => {
        const { data } = await createAuthClient().auth.signInWithPassword({ email, password });
        return Boolean(data?.session);
    };
    try {
        const result = await changeOwnPassword(supabaseAdmin, req.user, req.body, isSameAsCurrent);
        res.status(result.status).json(result.body);
    } catch (err) {
        console.error('Lỗi đổi mật khẩu:', err);
        res.status(500).json({ success: false, message: 'Không đổi được mật khẩu. Hãy thử lại.' });
    }
});

module.exports = router;