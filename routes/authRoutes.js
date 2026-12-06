const express = require('express');
const router = express.Router();
const { supabaseAdmin, createAuthClient } = require('../config/supabase');
const { cookieOptions, setSessionCookies, clearSessionCookies } = require('../config/session');
const { requireAuth } = require('../middleware/authMiddleware');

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

        const redirectUrl = profile.role === 'student' ? '/student' : '/';
        return res.json({ success: true, redirectUrl });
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

    const { targetRole, sampleStudentId } = req.body;
    if (!['admin', 'teacher', 'student'].includes(targetRole)) {
        return res.status(400).json({ success: false, message: 'Role không hợp lệ.' });
    }

    res.cookie('admin_pov_role', targetRole, cookieOptions());

    let studentIdToUse = sampleStudentId || null;
    // Nếu chọn POV student mà chưa chỉ định học sinh cụ thể, lấy học sinh đầu tiên đang active để xem thử
    if (targetRole === 'student' && !studentIdToUse) {
        const { data: firstStudent } = await supabaseAdmin
            .from('students')
            .select('id')
            .eq('is_active', true)
            .order('group_id', { ascending: true })
            .order('position', { ascending: true })
            .limit(1)
            .single();
        studentIdToUse = firstStudent?.id || null;
    }

    if (studentIdToUse) {
        res.cookie('admin_pov_student_id', studentIdToUse, cookieOptions());
    } else {
        res.clearCookie('admin_pov_student_id');
    }

    const redirectUrl = targetRole === 'student' ? '/student' : '/';
    res.json({ success: true, redirectUrl });
});

module.exports = router;