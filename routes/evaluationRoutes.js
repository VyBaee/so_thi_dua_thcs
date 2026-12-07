const express = require('express');
const path = require('path');
const { pathToFileURL } = require('url');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const { parseEvaluationRequest, parseSheetQuery } = require('../validation/evaluationInput');
const leaderService = require('../services/leaderService');

// Học sinh vào được route ghi, nhưng chỉ khi là tổ trưởng và đúng tổ, đúng ngày (leaderService.checkWrite)
const leaderWrite = [requireAuth, requireRoles('admin', 'teacher', 'student')];

// Dùng chung công thức tính điểm với trình duyệt (public/js/evaluator.js là ES module)
const evaluatorModule = import(pathToFileURL(path.join(__dirname, '../public/js/evaluator.js')).href);

async function fetchGroupStudents(groupId) {
    const { data, error } = await supabaseAdmin
        .from('students')
        .select('id')
        .eq('group_id', groupId)
        .eq('is_active', true);
    if (error) throw error;
    return data.map(s => s.id);
}

async function fetchEvaluations(date, studentIds) {
    if (studentIds.length === 0) return [];
    const { data, error } = await supabaseAdmin
        .from('evaluations')
        .select('student_id, group_id, note, details_json')
        .eq('eval_date', date)
        .in('student_id', studentIds);
    if (error) throw error;
    return data;
}

function toRecord(row) {
    const details = row.details_json || {};
    return {
        studentId: row.student_id,
        groupId: row.group_id,
        note: row.note || '',
        minusViolations: details.minusViolations || [],
        plusAchievements: details.plusAchievements || [],
        scoreRawInput: details.scoreRawInput || ''
    };
}

// Tải điểm đã lưu của các học sinh đang thuộc tổ, theo ngày
router.get('/', requireAuth, requireRoles('admin', 'teacher', 'student'), async (req, res) => {
    const query = parseSheetQuery(req.query);
    if (query.error) {
        return res.status(400).json({ success: false, message: query.error });
    }

    try {
        const studentIds = await fetchGroupStudents(query.groupId);
        const rows = await fetchEvaluations(query.date, studentIds);
        res.json({ success: true, records: rows.map(toRecord) });
    } catch (err) {
        console.error('Lỗi tải evaluations:', err);
        res.status(500).json({ success: false, message: 'Không tải được điểm đã lưu từ Supabase.' });
    }
});

// Trình duyệt hỏi mình được sửa tổ nào, ngày nào (admin/giáo viên: tất cả; tổ trưởng: tổ mình trong tuần này)
router.get('/permissions', requireAuth, requireRoles('admin', 'teacher', 'student'), async (req, res) => {
    try {
        res.json({ success: true, ...(await leaderService.getPermissions(supabaseAdmin, req.user)) });
    } catch (err) {
        console.error('Lỗi tải quyền nhập điểm:', err);
        res.status(500).json({ success: false, message: 'Không tải được quyền nhập điểm.' });
    }
});

// Lưu kết quả chấm thi đua của 1 tổ vào bảng evaluations trên Supabase
router.post('/', ...leaderWrite, async (req, res) => {
    const input = parseEvaluationRequest(req.body);
    if (input.error) {
        return res.status(400).json({ success: false, message: input.error });
    }
    const { date, note, groupId, members } = input;

    try {
        const denied = await leaderService.checkWrite(supabaseAdmin, req.user, { groupId, date });
        if (denied) return res.status(denied.status).json({ success: false, message: denied.message });

        const { evaluateMember, findInvalidScores, describeInvalidScores } = await evaluatorModule;

        const invalid = members.flatMap(m => findInvalidScores(m.scoreRawInput));
        if (invalid.length > 0) {
            return res.status(400).json({
                success: false,
                message: `Ô ghi số chỉ nhận số nguyên 0-10, cách nhau bằng dấu phẩy. Sai: ${describeInvalidScores(invalid.slice(0, 5))}.`
            });
        }

        const groupStudentIds = new Set(await fetchGroupStudents(groupId));
        if (members.some(m => !groupStudentIds.has(m.studentId))) {
            return res.status(409).json({
                success: false,
                message: 'Danh sách tổ đã thay đổi. Hãy tải lại trang rồi lưu lại.'
            });
        }

        // Bản chấm đã có giữ nguyên tổ tại thời điểm chấm, kể cả khi học sinh đã chuyển tổ
        const existingRows = await fetchEvaluations(date, members.map(m => m.studentId));
        const existing = new Map(existingRows.map(r => [r.student_id, r]));

        const rows = members.map(m => {
            // Điểm và xếp loại do server tính, không lấy từ trình duyệt
            const criteria = {
                minus: m.minusViolations.map((_, i) => ({ id: i })),
                plus: m.plusAchievements.map((_, i) => ({ id: i }))
            };
            const allChecked = list => Object.fromEntries(list.map(c => [c.id, true]));
            const result = evaluateMember({
                minusChecked: allChecked(criteria.minus),
                plusChecked: allChecked(criteria.plus),
                scoreNumber: m.scoreRawInput
            }, criteria);

            const saved = existing.get(m.studentId);
            const savedGroupId = saved?.group_id ?? groupId;

            return {
                eval_date: date,
                // Ghi chú thuộc về bảng của tổ lúc chấm: không ghi đè bằng ghi chú tổ khác
                note: savedGroupId === groupId ? note : saved.note,
                group_id: savedGroupId,
                student_id: m.studentId,
                rank: result.rank,
                penalty_score: result.finalScore,
                details_json: {
                    minusViolations: m.minusViolations,
                    plusAchievements: m.plusAchievements,
                    scoreRawInput: m.scoreRawInput || null,
                    scoresList: result.parsedScores,
                    scoreNetPenaltyDelta: result.numberNetDelta
                }
            };
        });

        const { error } = await supabaseAdmin
            .from('evaluations')
            .upsert(rows, { onConflict: 'eval_date,student_id' });

        if (error) {
            // 42P10: chưa có khóa duy nhất (eval_date, student_id)
            if (error.code === '42P10') {
                return res.status(500).json({
                    success: false,
                    message: 'Database chưa được cập nhật. Hãy chạy file supabase/01_unique_eval_per_day.sql.'
                });
            }
            throw error;
        }

        res.json({
            success: true,
            message: `Đã lưu kết quả Tổ ${groupId} (${rows.length} HS) vào Supabase!`,
            records: rows.map(toRecord)
        });
    } catch (err) {
        console.error('Lỗi lưu evaluations:', err);
        res.status(500).json({ success: false, message: 'Lỗi khi lưu kết quả thi đua lên Supabase.' });
    }
});

module.exports = router;
