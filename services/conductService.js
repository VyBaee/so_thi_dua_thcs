// Hạnh kiểm học kỳ / cả năm đã được giáo viên chốt. Nhận client database từ ngoài (supabaseAdmin hoặc bản giả khi kiểm thử).
const { parseConductQuery, parseConductSave } = require('../validation/conductInput');

const FOREIGN_KEY_VIOLATION = '23503';

const fail = (status, message) => ({ status, body: { success: false, message } });

async function listConduct(db, query) {
    const q = parseConductQuery(query);
    if (q.error) return fail(400, q.error);

    const { data, error } = await db
        .from('conduct_results')
        .select('student_id, final_rank, note, confirmed_at')
        .eq('school_year_id', q.yearId)
        .eq('period', q.period);
    if (error) throw error;

    return {
        status: 200,
        body: {
            success: true,
            results: data.map(r => ({
                studentId: r.student_id,
                finalRank: r.final_rank,
                note: r.note || '',
                confirmedAt: r.confirmed_at
            }))
        }
    };
}

// Lưu một lượt nhiều học sinh: có hạnh kiểm thì ghi đè, hạnh kiểm trống thì bỏ chốt
async function saveConduct(db, body, userId) {
    const input = parseConductSave(body);
    if (input.error) return fail(400, input.error);

    const toSave = input.items.filter(i => i.finalRank !== null);
    const toClear = input.items.filter(i => i.finalRank === null).map(i => i.studentId);

    if (toSave.length > 0) {
        const rows = toSave.map(i => ({
            school_year_id: input.yearId,
            student_id: i.studentId,
            period: input.period,
            final_rank: i.finalRank,
            note: i.note || null,
            confirmed_by: userId || null,
            confirmed_at: new Date().toISOString()
        }));
        const { error } = await db
            .from('conduct_results')
            .upsert(rows, { onConflict: 'school_year_id,student_id,period' });
        if (error) {
            if (error.code === FOREIGN_KEY_VIOLATION) {
                return fail(409, 'Năm học hoặc học sinh không còn tồn tại. Hãy tải lại trang.');
            }
            throw error;
        }
    }

    if (toClear.length > 0) {
        const { error } = await db
            .from('conduct_results')
            .delete()
            .eq('school_year_id', input.yearId)
            .eq('period', input.period)
            .in('student_id', toClear);
        if (error) throw error;
    }

    return { status: 200, body: { success: true, saved: toSave.length, cleared: toClear.length } };
}

module.exports = { listConduct, saveConduct };
