// Nghiệp vụ lịch năm học. Nhận client database từ ngoài và trả { status, body }.
const { parseYear, parseDaysChange, isUuid } = require('../validation/calendarInput');

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

const fail = (status, message) => ({ status, body: { success: false, message } });
const ok = (body = {}) => ({ status: 200, body: { success: true, ...body } });

const yearRow = y => ({ id: y.id, name: y.name, hk1_start: y.hk1_start, hk2_start: y.hk2_start });

async function getCalendar(db) {
    const { data: years, error } = await db
        .from('school_years')
        .select('id, name, hk1_start, hk2_start')
        .order('hk1_start', { ascending: true });
    if (error) throw error;

    const { data: days, error: daysError } = await db
        .from('calendar_days')
        .select('day, kind')
        .order('day', { ascending: true });
    if (daysError) throw daysError;

    // Ngày đã có bản chấm (hàm trong database trả về danh sách ngày không trùng)
    const { data: graded, error: gradedError } = await db.rpc('graded_dates', { d_from: '2000-01-01', d_to: '2100-12-31' });
    if (gradedError) throw gradedError;

    return ok({
        years: years.map(yearRow),
        days: days.map(d => ({ day: d.day, kind: d.kind })),
        gradedDays: graded || []
    });
}

// Có id thì sửa năm học đó, không có thì tạo năm học mới
async function saveYear(db, body) {
    const parsed = parseYear(body);
    if (parsed.error) return fail(400, parsed.error);
    const values = { name: parsed.name, hk1_start: parsed.hk1_start, hk2_start: parsed.hk2_start };

    let result;
    if (body.id !== undefined && body.id !== null) {
        if (!isUuid(body.id)) return fail(404, 'Không tìm thấy năm học.');
        result = await db.from('school_years').update(values).eq('id', body.id).select('id, name, hk1_start, hk2_start');
        if (!result.error && !result.data?.length) return fail(404, 'Không tìm thấy năm học.');
        if (!result.error) result.data = result.data[0];
    } else {
        result = await db.from('school_years').insert([values]).select('id, name, hk1_start, hk2_start').single();
    }

    if (result.error) {
        if (result.error.code === UNIQUE_VIOLATION) return fail(409, 'Đã có năm học trùng tên này.');
        if (result.error.code === CHECK_VIOLATION) return fail(400, 'Dữ liệu năm học không hợp lệ.');
        throw result.error;
    }
    return ok({ year: yearRow(result.data) });
}

async function deleteYear(db, id) {
    if (!isUuid(id)) return fail(404, 'Không tìm thấy năm học.');
    const { data, error } = await db.from('school_years').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!data?.length) return fail(404, 'Không tìm thấy năm học.');
    return ok();
}

// kind = 'off' | 'makeup' để đánh dấu, null để bỏ đánh dấu
async function setDays(db, body) {
    const parsed = parseDaysChange(body);
    if (parsed.error) return fail(400, parsed.error);

    if (parsed.kind === null) {
        const { error } = await db.from('calendar_days').delete().in('day', parsed.days);
        if (error) throw error;
    } else {
        const rows = parsed.days.map(day => ({ day, kind: parsed.kind }));
        const { error } = await db.from('calendar_days').upsert(rows, { onConflict: 'day' });
        if (error) throw error;
    }
    return ok({ days: parsed.days, kind: parsed.kind });
}

module.exports = { getCalendar, saveYear, deleteYear, setDays };
