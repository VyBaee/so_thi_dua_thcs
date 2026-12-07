const { supabaseAdmin, createAuthClient } = require('../config/supabase');
const { setSessionCookies, clearSessionCookies } = require('../config/session');

// Các request song song dùng chung một lần làm mới, vì refresh token chỉ nên dùng một lần
const pendingRefreshes = new Map();

function refreshSession(refreshToken) {
    let pending = pendingRefreshes.get(refreshToken);
    if (!pending) {
        pending = createAuthClient().auth.refreshSession({ refresh_token: refreshToken });
        pendingRefreshes.set(refreshToken, pending);
        const forget = () => setTimeout(() => pendingRefreshes.delete(refreshToken), 10000).unref();
        pending.then(forget, () => pendingRefreshes.delete(refreshToken));
    }
    return pending;
}

// Lỗi mạng hoặc máy chủ xác thực: không được coi là hết phiên
function isTemporaryAuthError(error) {
    return !error.status || error.status >= 500 || error.status === 429;
}

// Tài khoản bị admin khóa (banned_until còn hiệu lực): phiên đang mở cũng phải ngừng ngay
const isBanned = user => Boolean(user?.banned_until) && new Date(user.banned_until).getTime() > Date.now();

// Trả về user từ access token; nếu hết hạn thì làm mới bằng refresh token
async function resolveAuthUser(req, res) {
    const accessToken = req.cookies?.sb_access_token;
    const refreshToken = req.cookies?.sb_refresh_token;

    if (accessToken) {
        const { data, error } = await supabaseAdmin.auth.getUser(accessToken);
        if (!error && data?.user) {
            if (isBanned(data.user)) { clearSessionCookies(res); return null; }
            return data.user;
        }
        if (error && isTemporaryAuthError(error)) throw error;
    }

    if (refreshToken) {
        const { data, error } = await refreshSession(refreshToken);
        if (!error && data?.session && data.user) {
            if (isBanned(data.user)) { clearSessionCookies(res); return null; }
            setSessionCookies(res, data.session);
            return data.user;
        }
        if (error && isTemporaryAuthError(error)) throw error;
    }

    clearSessionCookies(res);
    return null;
}


async function attachUser(req, res, next) {
    const povRole = req.cookies?.admin_pov_role; // 'admin' | 'teacher' | 'student'
    const povStudentId = req.cookies?.admin_pov_student_id;

    req.user = null;
    res.locals.user = null;

    if (!req.cookies?.sb_access_token && !req.cookies?.sb_refresh_token) {
        return next();
    }

    try {
        const authUser = await resolveAuthUser(req, res);
        if (!authUser) return next();

        const { data: profile, error: profileError } = await supabaseAdmin
            .from('profiles')
            .select('*')
            .eq('id', authUser.id)
            .single();

        // PGRST116: không có dòng nào, tức tài khoản chưa có hồ sơ
        if (profileError && profileError.code !== 'PGRST116') throw profileError;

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
            studentId: effectiveStudentId,
            mustChangePassword: profile.must_change_password === true // phải đổi mật khẩu trước khi dùng tiếp
        };

        res.locals.user = req.user;
        next();
    } catch (err) {
        console.error('Lỗi xác thực middleware:', err);
        req.authUnavailable = true;
        req.user = null;
        res.locals.user = null;
        next();
    }
}

function requireAuth(req, res, next) {
    if (req.authUnavailable) {
        const message = 'Tạm thời không kiểm tra được phiên đăng nhập. Vui lòng thử lại.';
        return req.originalUrl.startsWith('/api/')
            ? res.status(503).json({ success: false, message })
            : res.status(503).send(message);
    }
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
            // Học sinh vào nhầm trang quản lý thì về trang xem sổ chấm
            if (req.user.role === 'student') {
                return res.redirect('/');
            }
            return res.status(403).send('Không có quyền truy cập trang này.');
        }
        next();
    };
}

module.exports = { attachUser, requireAuth, requireRoles };