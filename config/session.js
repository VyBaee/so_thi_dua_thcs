const SESSION_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 ngày, gia hạn mỗi lần làm mới phiên

function cookieOptions(extra = {}) {
    return {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        ...extra
    };
}

function setSessionCookies(res, session) {
    const options = cookieOptions({ maxAge: SESSION_MAX_AGE });
    res.cookie('sb_access_token', session.access_token, options);
    res.cookie('sb_refresh_token', session.refresh_token, options);
}

function clearSessionCookies(res) {
    res.clearCookie('sb_access_token', cookieOptions());
    res.clearCookie('sb_refresh_token', cookieOptions());
}

module.exports = { cookieOptions, setSessionCookies, clearSessionCookies };
