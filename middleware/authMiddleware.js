const { supabaseAdmin } = require('../config/supabase');

async function attachUser(req, res, next) {
    const token = req.cookies?.sb_access_token;
    const povRole = req.cookies?.admin_pov_role; // 'admin' | 'teacher' | 'student'
    const povStudentId = req.cookies?.admin_pov_student_id;

    if (!token) {
        req.user = null;
        res.locals.user = null;
        return next();
    }

    try {
        const { data: authData, error: authError } = await supabaseAdmin.auth.getUser(token);
        if (authError || !authData?.user) {
            res.clearCookie('sb_access_token');
            req.user = null;
            res.locals.user = null;
            return next();
        }

        const { data: profile } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('id', authData.user.id)
            .single();

        if (!profile) {
            req.user = null;
            res.locals.user = null;
            return next();
        }

        // Mặc định role thực tế của tài khoản
        let effectiveRole = profile.role;
        let effectiveStudentId = profile.student_id;

        // Nếu tài khoản gốc là ADMIN, cho phép giả lập góc nhìn (POV) sang teacher hoặc student
        if (profile.role === 'admin' && povRole && ['admin', 'teacher', 'student'].includes(povRole)) {
            effectiveRole = povRole;
            if (povRole === 'student' && povStudentId) {
                effectiveStudentId = povStudentId;
            }
        }

        req.user = {
            id: profile.id,
            email: profile.email,
            fullName: profile.full_name,
            realRole: profile.role,       // Quyền gốc (admin/teacher/student)
            role: effectiveRole,          // Quyền đang hiển thị (POV)
            studentId: effectiveStudentId
        };

        res.locals.user = req.user;
        next();
    } catch (err) {
        console.error('Lỗi xác thực middleware:', err);
        req.user = null;
        res.locals.user = null;
        next();
    }
}

function requireAuth(req, res, next) {
    if (!req.user) {
        if (req.originalUrl.startsWith('/api/')) {
            return res.status(401).json({ success: false, message: 'Vui lòng đăng nhập để tiếp tục.' });
        }
        return res.redirect('/login');
    }
    next();
}

function requireRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!req.user) {
            return res.redirect('/login');
        }
        if (!allowedRoles.includes(req.user.role)) {
            if (req.originalUrl.startsWith('/api/')) {
                return res.status(403).json({ success: false, message: 'Bạn không có quyền thực hiện thao tác này.' });
            }
            // Nếu là student cố truy cập trang quản lý, đẩy về trang cá nhân của student
            if (req.user.role === 'student') {
                return res.redirect('/student');
            }
            return res.status(403).send('Không có quyền truy cập trang này.');
        }
        next();
    };
}

module.exports = { attachUser, requireAuth, requireRoles };