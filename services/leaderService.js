// Quyền nhập điểm theo vai trò. Admin và giáo viên nhập cho mọi tổ, mọi ngày.
// Tổ trưởng (học sinh được chọn trong groups.leader_student_id) chỉ nhập cho tổ mình,
// trong các ngày học của tuần hiện tại, từ đầu tuần đến hết hôm nay.
// Nhận client database từ ngoài (supabaseAdmin hoặc bản giả khi kiểm thử).
const path = require('path');
const { pathToFileURL } = require('url');

// Dùng chung cách chia tuần với trình duyệt (public/js/calendar.js là ES module)
const calendarModule = import(pathToFileURL(path.join(__dirname, '../public/js/calendar.js')).href);

const STAFF = ['admin', 'teacher'];

// Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD
function todayInVietnam(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
}

async function loadCalendar(db, today) {
    const { buildCalendar, pickYear } = await calendarModule;
    const { data: years, error } = await db.from('school_years').select('id, name, hk1_start, hk2_start');
    if (error) throw error;
    const year = pickYear(years, today);
    if (!year) return null;

    const { data: days, error: daysError } = await db.from('calendar_days').select('day, kind');
    if (daysError) throw daysError;
    return buildCalendar({
        hk1Start: year.hk1_start,
        hk2Start: year.hk2_start,
        exceptions: days.map(d => ({ day: d.day, kind: d.kind }))
    });
}

// { leaderGroupId, editableDates } của một học sinh; không phải tổ trưởng thì leaderGroupId là null
async function getLeaderRights(db, studentId, today) {
    const none = { leaderGroupId: null, editableDates: [] };
    if (!studentId) return none;

    const { data: groups, error } = await db.from('groups').select('id, leader_student_id').eq('leader_student_id', studentId);
    if (error) throw error;
    const { data: students, error: studentError } = await db.from('students').select('id, group_id, is_active').eq('id', studentId);
    if (studentError) throw studentError;

    // Chỉ còn là tổ trưởng khi vẫn đang học và vẫn ở đúng tổ đó
    const student = students[0];
    const group = groups.find(g => student && student.is_active !== false && student.group_id === g.id);
    if (!group) return none;

    const calendar = await loadCalendar(db, today);
    if (!calendar) return { leaderGroupId: group.id, editableDates: [] };

    const { findWeek } = await calendarModule;
    const week = findWeek(calendar, today);
    const editableDates = week ? week.days.filter(d => d.schoolDay && d.date <= today).map(d => d.date) : [];
    return { leaderGroupId: group.id, editableDates };
}

// Cho trình duyệt biết được sửa gì: { canEditAll, leaderGroupId, editableDates }
async function getPermissions(db, user, now = new Date()) {
    if (STAFF.includes(user.role)) return { canEditAll: true, leaderGroupId: null, editableDates: [] };
    return { canEditAll: false, ...(await getLeaderRights(db, user.studentId, todayInVietnam(now))) };
}

// null nếu được lưu; ngược lại { status, message }
async function checkWrite(db, user, { groupId, date }, now = new Date()) {
    if (STAFF.includes(user.role)) return null;
    if (user.role !== 'student') return { status: 403, message: 'Bạn không có quyền nhập điểm.' };

    const rights = await getLeaderRights(db, user.studentId, todayInVietnam(now));
    if (rights.leaderGroupId === null) return { status: 403, message: 'Chỉ tổ trưởng mới được nhập điểm.' };
    if (Number(groupId) !== rights.leaderGroupId) return { status: 403, message: 'Tổ trưởng chỉ nhập điểm cho tổ của mình.' };
    if (!rights.editableDates.includes(date)) {
        return { status: 403, message: 'Tổ trưởng chỉ nhập điểm các ngày học trong tuần hiện tại, không nhập ngày chưa tới.' };
    }
    return null;
}

module.exports = { getPermissions, checkWrite, getLeaderRights, todayInVietnam };
