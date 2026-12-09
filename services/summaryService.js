// Dữ liệu thô cho trang Tổng kết tuần: bản chấm trong khoảng ngày, học sinh và tổ.
// Việc tính tổng kết nằm ở public/js/weekSummary.js để trình duyệt và kiểm thử dùng chung.
const PAGE_SIZE = 1000; // PostgREST trả tối đa 1000 dòng mỗi lần
const MAX_WEEK_DAYS = 7;
const MAX_PERIOD_DAYS = 400; // một năm học

const fail = (status, message) => ({ status, body: { success: false, message } });

function isIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function daysBetween(from, to) {
    return (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
}

async function fetchEvaluations(db, from, to) {
    const rows = [];
    for (let start = 0; ; start += PAGE_SIZE) {
        const { data, error } = await db
            .from('evaluations')
            .select('eval_date, student_id, group_id, rank, penalty_score')
            .gte('eval_date', from)
            .lte('eval_date', to)
            .order('eval_date', { ascending: true })
            .order('student_id', { ascending: true })
            .range(start, start + PAGE_SIZE - 1);
        if (error) throw error;
        rows.push(...data);
        if (data.length < PAGE_SIZE) return rows;
    }
}

async function getRangeData(db, query, maxDays) {
    const { from, to } = query || {};
    if (!isIsoDate(from) || !isIsoDate(to) || to < from || daysBetween(from, to) >= maxDays) {
        return fail(400, `Cần khoảng ngày hợp lệ (from, to dạng YYYY-MM-DD, tối đa ${maxDays} ngày).`);
    }

    const [rows, studentsResult, groupsResult] = await Promise.all([
        fetchEvaluations(db, from, to),
        db.from('students').select('id, full_name, group_id, position, is_active').order('group_id', { ascending: true }).order('position', { ascending: true }),
        db.from('groups').select('id, name').order('id', { ascending: true })
    ]);
    if (studentsResult.error) throw studentsResult.error;
    if (groupsResult.error) throw groupsResult.error;

    return {
        status: 200,
        body: {
            success: true,
            records: rows.map(r => ({
                date: r.eval_date,
                studentId: r.student_id,
                groupId: r.group_id,
                rank: r.rank,
                penalty: r.penalty_score
            })),
            students: studentsResult.data.map(s => ({
                id: s.id,
                name: s.full_name,
                groupId: s.group_id,
                active: s.is_active !== false
            })),
            groups: groupsResult.data
        }
    };
}

const getWeekData = (db, query) => getRangeData(db, query, MAX_WEEK_DAYS);
const getPeriodData = (db, query) => getRangeData(db, query, MAX_PERIOD_DAYS);

module.exports = { getWeekData, getPeriodData };
