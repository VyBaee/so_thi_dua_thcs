// Quản lý tài khoản đăng nhập của học sinh (chỉ admin dùng). Nhận client Supabase admin từ ngoài
// (supabaseAdmin hoặc bản giả khi kiểm thử). Mật khẩu tạm chỉ có trong kết quả trả về một lần, không lưu ở đâu cả.
const crypto = require('crypto');
const { isUuid } = require('../validation/conductInput');

const EMAIL_DOMAIN = (process.env.STUDENT_EMAIL_DOMAIN || 'thcs.edu.vn').trim().toLowerCase();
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

// Email theo tên: Nguyễn Minh Anh -> nmanh@thcs.edu.vn (chữ cái đầu của họ và tên đệm + tên, không dấu).
// Trùng thì thêm số đếm từ 1: nmanh, nmanh1, nmanh2, ... nmanh10, nmanh11...
function emailLocalPart(fullName) {
    const words = String(fullName || '')
        .normalize('NFD').replace(/[̀-ͯ]/g, '') // bỏ dấu
        .replace(/đ/g, 'd').replace(/Đ/g, 'D')
        .toLowerCase()
        .split(/[^a-z]+/)
        .filter(Boolean);
    if (words.length === 0) return 'user';
    const given = words[words.length - 1]; // tên gọi là từ cuối
    return words.slice(0, -1).map(w => w[0]).join('') + given;
}

const emailFor = (local, n = 0) => `${local}${n > 0 ? n : ''}@${EMAIL_DOMAIN}`;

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
        db.from('students').select('id, full_name, group_id, position, is_active'),
        db.from('groups').select('id, name, leader_student_id').order('id', { ascending: true }),
        db.from('profiles').select('id, email, role, student_id').eq('role', 'student'),
        listAuthUsers(db)
    ]);
    for (const r of [students, groups, profiles]) if (r.error) throw r.error;

    const groupName = new Map(groups.data.map(g => [g.id, g.name]));
    const leaderOf = new Map(groups.data.map(g => [g.id, g.leader_student_id]));
    const authById = new Map(users.map(u => [u.id, u]));
    const profileByStudent = new Map(profiles.data.filter(p => p.student_id).map(p => [p.student_id, p]));

    // Danh sách học sinh theo tổ, bắt đầu từ tổ 1; trong tổ theo thứ tự sắp xếp, rồi theo tên
    const groupOrder = new Map(groups.data.map((g, i) => [g.id, i]));
    const rank = s => (groupOrder.has(s.group_id) ? groupOrder.get(s.group_id) : groupOrder.size);
    const sorted = [...students.data].sort((a, b) =>
        rank(a) - rank(b) || (a.position ?? 0) - (b.position ?? 0) || String(a.full_name).localeCompare(String(b.full_name), 'vi'));

    return {
        status: 200,
        body: {
            success: true,
            emailDomain: EMAIL_DOMAIN,
            groups: groups.data.map(g => ({ id: g.id, name: g.name })),
            students: sorted.map(s => {
                const profile = profileByStudent.get(s.id);
                return {
                    id: s.id,
                    name: s.full_name,
                    groupId: s.group_id,
                    groupName: groupName.get(s.group_id) || '',
                    active: s.is_active !== false,
                    isLeader: leaderOf.get(s.group_id) === s.id, // chỉ tính khi học sinh vẫn ở đúng tổ đó
                    account: profile ? { email: profile.email, locked: isLocked(authById.get(profile.id)) } : null
                };
            })
        }
    };
}

const isDuplicateEmail = error =>
    error && (error.status === 422 || /already|registered|exists|duplicate/i.test(error.message || ''));

// Email đã có trong hồ sơ (không phân biệt hoa thường)
async function takenEmails(db) {
    const { data, error } = await db.from('profiles').select('email');
    if (error) throw error;
    return new Set(data.map(p => String(p.email || '').toLowerCase()));
}

// Tạo tài khoản đăng nhập + hồ sơ. Lỗi giữa chừng thì xóa tài khoản đăng nhập vừa tạo.
async function createAuthAccount(db, { fullName, role, studentId = null }, makePassword) {
    const password = makePassword();
    const local = emailLocalPart(fullName);
    const taken = await takenEmails(db);

    let n = 0; // 0: không số, rồi 1, 2, 3 ... 10, 11 ...
    for (let attempt = 0; attempt < CREATE_ATTEMPTS + taken.size; attempt++, n++) {
        const email = emailFor(local, n);
        if (taken.has(email)) continue;

        const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true });
        if (error) {
            if (isDuplicateEmail(error)) continue; // email này đã bị người khác lấy, thử số kế tiếp
            throw error;
        }

        const { error: profileError } = await db.from('profiles').insert({
            id: data.user.id, email, full_name: fullName, role, student_id: studentId,
            must_change_password: true // lần đăng nhập đầu phải đổi mật khẩu tạm
        });
        if (profileError) {
            await db.auth.admin.deleteUser(data.user.id);
            throw profileError;
        }
        return { status: 200, body: { success: true, email, password } };
    }
    return fail(409, 'Không tìm được email trống cho tài khoản mới. Hãy thử lại.');
}

// Thêm học sinh mới vào tổ và tạo luôn tài khoản. Tạo tài khoản lỗi thì xóa học sinh vừa thêm.
async function createStudentWithAccount(db, body, makePassword = generatePassword) {
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim().replace(/\s+/g, ' ') : '';
    if (!fullName || fullName.length > 100) return fail(400, 'Họ tên học sinh phải có từ 1 đến 100 ký tự.');
    const groupId = Number(body?.groupId);
    if (!Number.isInteger(groupId)) return fail(400, 'Hãy chọn tổ cho học sinh.');

    const { data: groups, error: groupError } = await db.from('groups').select('id, name').eq('id', groupId);
    if (groupError) throw groupError;
    if (!groups[0]) return fail(404, 'Không tìm thấy tổ.');

    const { data: members, error: membersError } = await db.from('students').select('id, position').eq('group_id', groupId);
    if (membersError) throw membersError;
    const position = members.reduce((max, m) => Math.max(max, Number(m.position) || 0), 0) + 1; // xếp cuối tổ

    const { data: created, error: insertError } = await db
        .from('students').insert({ full_name: fullName, group_id: groupId, position, is_active: true }).select('id');
    if (insertError) throw insertError;
    const studentId = created[0].id;

    let result;
    try {
        result = await createAccount(db, { studentId }, makePassword);
    } catch (err) {
        await db.from('students').delete().eq('id', studentId);
        throw err;
    }
    if (result.status !== 200) {
        await db.from('students').delete().eq('id', studentId);
        return result;
    }
    return { status: 200, body: { ...result.body, studentId, name: fullName, groupId, groupName: groups[0].name } };
}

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

    return createAuthAccount(db, { fullName: student.full_name, role: 'student', studentId }, makePassword);
}

// ----- Tài khoản giáo viên: chỉ admin gọi (route chặn) -----

async function createTeacherAccount(db, body, makePassword = generatePassword) {
    const fullName = typeof body?.fullName === 'string' ? body.fullName.trim().replace(/\s+/g, ' ') : '';
    if (!fullName || fullName.length > 100) return fail(400, 'Họ tên giáo viên phải có từ 1 đến 100 ký tự.');
    return createAuthAccount(db, { fullName, role: 'teacher' }, makePassword);
}

async function listTeachers(db) {
    const [profiles, users] = await Promise.all([
        db.from('profiles').select('id, email, full_name, role'),
        listAuthUsers(db)
    ]);
    if (profiles.error) throw profiles.error;
    const authById = new Map(users.map(u => [u.id, u]));
    return {
        status: 200,
        body: {
            success: true,
            teachers: profiles.data
                .filter(p => p.role === 'teacher')
                .sort((a, b) => String(a.full_name).localeCompare(String(b.full_name), 'vi'))
                .map(p => ({ id: p.id, name: p.full_name, email: p.email, locked: isLocked(authById.get(p.id)) }))
        }
    };
}

async function findTeacher(db, profileId) {
    if (!isUuid(profileId)) return { error: fail(400, 'Giáo viên không hợp lệ.') };
    const { data, error } = await db.from('profiles').select('id, email, role').eq('id', profileId);
    if (error) throw error;
    const profile = data.find(p => p.role === 'teacher'); // không động vào admin, học sinh hay phụ huynh
    return profile ? { profile } : { error: fail(404, 'Không tìm thấy tài khoản giáo viên.') };
}

// ----- Học sinh -----

async function findStudentAccount(db, studentId) {
    if (!isUuid(studentId)) return { error: fail(400, 'Học sinh không hợp lệ.') };
    const profile = await studentProfile(db, studentId);
    if (!profile) return { error: fail(404, 'Học sinh này chưa có tài khoản.') };
    return { profile };
}

async function resetWith(db, found, makePassword) {
    if (found.error) return found.error;
    const password = makePassword();
    // Bật cờ trước: nếu bước đổi mật khẩu lỗi thì chỉ phải đổi lại, không bao giờ có mật khẩu tạm mà không bị bắt đổi
    const { error: flagError } = await db.from('profiles').update({ must_change_password: true }).eq('id', found.profile.id);
    if (flagError) throw flagError;
    const { error } = await db.auth.admin.updateUserById(found.profile.id, { password });
    if (error) throw error;
    return { status: 200, body: { success: true, email: found.profile.email, password } };
}

async function lockWith(db, found, locked) {
    if (typeof locked !== 'boolean') return fail(400, 'Cần chỉ rõ khóa hay mở khóa.');
    if (found.error) return found.error;
    const { error } = await db.auth.admin.updateUserById(found.profile.id, { ban_duration: locked ? LOCK_DURATION : 'none' });
    if (error) throw error;
    return { status: 200, body: { success: true, locked } };
}

const resetPassword = async (db, studentId, makePassword = generatePassword) => resetWith(db, await findStudentAccount(db, studentId), makePassword);
const setLocked = async (db, studentId, locked) => lockWith(db, await findStudentAccount(db, studentId), locked);
const resetTeacherPassword = async (db, profileId, makePassword = generatePassword) => resetWith(db, await findTeacher(db, profileId), makePassword);
const setTeacherLocked = async (db, profileId, locked) => lockWith(db, await findTeacher(db, profileId), locked);

// ----- Tổ trưởng -----

// studentId null: bỏ tổ trưởng của tổ. Đặt người mới thì thay người cũ (mỗi tổ một tổ trưởng).
async function setGroupLeader(db, body) {
    const groupId = Number(body?.groupId);
    if (!Number.isInteger(groupId)) return fail(400, 'Tổ không hợp lệ.');
    const studentId = body?.studentId ?? null;

    if (studentId !== null) {
        if (!isUuid(studentId)) return fail(400, 'Học sinh không hợp lệ.');
        const { data, error } = await db.from('students').select('id, group_id, is_active').eq('id', studentId);
        if (error) throw error;
        const student = data[0];
        if (!student) return fail(404, 'Không tìm thấy học sinh.');
        if (student.is_active === false) return fail(409, 'Học sinh này đã nghỉ, không làm tổ trưởng được.');
        if (student.group_id !== groupId) return fail(409, 'Học sinh không thuộc tổ này.');
    }

    const { error } = await db.from('groups').update({ leader_student_id: studentId }).eq('id', groupId);
    if (error) throw error;
    return { status: 200, body: { success: true, groupId, studentId } };
}

module.exports = {
    listAccounts, createAccount, createStudentWithAccount, resetPassword, setLocked,
    createTeacherAccount, listTeachers, resetTeacherPassword, setTeacherLocked,
    setGroupLeader, generatePassword, emailFor, emailLocalPart
};
