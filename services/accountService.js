// Quản lý tài khoản đăng nhập của học sinh (chỉ admin dùng). Nhận client Supabase admin từ ngoài
// (supabaseAdmin hoặc bản giả khi kiểm thử). Mật khẩu tạm chỉ có trong kết quả trả về một lần, không lưu ở đâu cả.
const crypto = require('crypto');
const { isUuid } = require('../validation/conductInput');

const EMAIL_DOMAIN = (process.env.STUDENT_EMAIL_DOMAIN || 'lop.local').trim().toLowerCase();
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; // bỏ ký tự dễ nhầm: 0 O 1 l I
const PASSWORD_LENGTH = 10;
const LOCK_DURATION = '876000h'; // khoảng 100 năm
const CREATE_ATTEMPTS = 5;

const fail = (status, message) => ({ status, body: { success: false, message } });

function generatePassword() {
    let out = '';
    for (let i = 0; i < PASSWORD_LENGTH; i++) out += PASSWORD_CHARS[crypto.randomInt(PASSWORD_CHARS.length)];
    return out;
}

const emailFor = number => `hs${String(number).padStart(3, '0')}@${EMAIL_DOMAIN}`;
const numberOf = email => {
    const match = new RegExp(`^hs(\\d+)@${EMAIL_DOMAIN.replace(/\./g, '\\.')}$`).exec(String(email || '').toLowerCase());
    return match ? Number(match[1]) : 0;
};

const isLocked = user => Boolean(user?.banned_until) && new Date(user.banned_until).getTime() > Date.now();

async function listAuthUsers(db) {
    const users = [];
    for (let page = 1; ; page++) {
        const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
        if (error) throw error;
        users.push(...data.users);
        if (data.users.length < 1000) return users;
    }
}

async function studentProfile(db, studentId) {
    const { data, error } = await db
        .from('profiles')
        .select('id, email, role, student_id')
        .eq('student_id', studentId);
    if (error) throw error;
    return data.find(p => p.role === 'student') || null;
}

async function listAccounts(db) {
    const [students, groups, profiles, users] = await Promise.all([
        db.from('students').select('id, full_name, group_id, position, is_active').order('group_id', { ascending: true }).order('position', { ascending: true }),
        db.from('groups').select('id, name'),
        db.from('profiles').select('id, email, role, student_id').eq('role', 'student'),
        listAuthUsers(db)
    ]);
    for (const r of [students, groups, profiles]) if (r.error) throw r.error;

    const groupName = new Map(groups.data.map(g => [g.id, g.name]));
    const authById = new Map(users.map(u => [u.id, u]));
    const profileByStudent = new Map(profiles.data.filter(p => p.student_id).map(p => [p.student_id, p]));

    return {
        status: 200,
        body: {
            success: true,
            emailDomain: EMAIL_DOMAIN,
            students: students.data.map(s => {
                const profile = profileByStudent.get(s.id);
                return {
                    id: s.id,
                    name: s.full_name,
                    groupId: s.group_id,
                    groupName: groupName.get(s.group_id) || '',
                    active: s.is_active !== false,
                    account: profile ? { email: profile.email, locked: isLocked(authById.get(profile.id)) } : null
                };
            })
        }
    };
}

async function nextNumber(db) {
    const { data, error } = await db.from('profiles').select('email');
    if (error) throw error;
    return data.reduce((max, p) => Math.max(max, numberOf(p.email)), 0) + 1;
}

const isDuplicateEmail = error =>
    error && (error.status === 422 || /already|registered|exists|duplicate/i.test(error.message || ''));

async function createAccount(db, body, makePassword = generatePassword) {
    const studentId = body?.studentId;
    if (!isUuid(studentId)) return fail(400, 'Thiếu học sinh cần tạo tài khoản.');

    const { data: students, error: studentError } = await db
        .from('students').select('id, full_name, is_active').eq('id', studentId);
    if (studentError) throw studentError;
    const student = students[0];
    if (!student) return fail(404, 'Không tìm thấy học sinh.');
    if (student.is_active === false) return fail(409, 'Học sinh này đã nghỉ, không tạo tài khoản.');
    if (await studentProfile(db, studentId)) return fail(409, 'Học sinh này đã có tài khoản.');

    const password = makePassword();
    let number = await nextNumber(db);

    for (let attempt = 0; attempt < CREATE_ATTEMPTS; attempt++, number++) {
        const email = emailFor(number);
        const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
        if (error) {
            if (isDuplicateEmail(error)) continue; // số này đã bị người khác lấy, thử số kế tiếp
            throw error;
        }

        const { error: profileError } = await db.from('profiles').insert({
            id: data.user.id,
            email,
            full_name: student.full_name,
            role: 'student',
            student_id: studentId
        });
        if (profileError) {
            await db.auth.admin.deleteUser(data.user.id); // không để lại tài khoản đăng nhập mà không có hồ sơ
            throw profileError;
        }
        return { status: 200, body: { success: true, email, password } };
    }
    return fail(409, 'Không tìm được email trống cho tài khoản mới. Hãy thử lại.');
}

async function findStudentAccount(db, studentId) {
    if (!isUuid(studentId)) return { error: fail(400, 'Học sinh không hợp lệ.') };
    const profile = await studentProfile(db, studentId);
    if (!profile) return { error: fail(404, 'Học sinh này chưa có tài khoản.') };
    return { profile };
}

async function resetPassword(db, studentId, makePassword = generatePassword) {
    const { profile, error } = await findStudentAccount(db, studentId);
    if (error) return error;

    const password = makePassword();
    const { error: updateError } = await db.auth.admin.updateUserById(profile.id, { password });
    if (updateError) throw updateError;
    return { status: 200, body: { success: true, email: profile.email, password } };
}

async function setLocked(db, studentId, locked) {
    if (typeof locked !== 'boolean') return fail(400, 'Cần chỉ rõ khóa hay mở khóa.');
    const { profile, error } = await findStudentAccount(db, studentId);
    if (error) return error;

    const { error: updateError } = await db.auth.admin.updateUserById(profile.id, { ban_duration: locked ? LOCK_DURATION : 'none' });
    if (updateError) throw updateError;
    return { status: 200, body: { success: true, locked } };
}

module.exports = { listAccounts, createAccount, resetPassword, setLocked, generatePassword, emailFor, numberOf };
