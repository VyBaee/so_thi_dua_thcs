const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');

// Lưu kết quả chấm thi đua của 1 tổ vào bảng evaluations trên Supabase
router.post('/', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const { date, note, groupId, groupName, members } = req.body;

    if (!date || !Array.isArray(members)) {
        return res.status(400).json({ success: false, message: 'Dữ liệu chấm điểm không hợp lệ.' });
    }

    try {
        // Chuyển đổi groupId ('group_1' -> 1)
        const numericGroupId = typeof groupId === 'string' && groupId.startsWith('group_')
            ? Number(groupId.replace('group_', ''))
            : Number(groupId);

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

        // Khử trùng theo (eval_date, group_id, student_id) để tránh lỗi 23505 khi upsert
        const uniqueRows = new Map();
        for (const m of members) {
            if (!m || !uuidRegex.test(String(m.memberId || ''))) continue;

            const row = {
                eval_date: date,
                note: note || '',
                group_id: Number.isNaN(numericGroupId) ? null : numericGroupId,
                student_id: String(m.memberId),
                rank: m.rank,
                penalty_score: Number(m.penaltyScore) || 0,
                details_json: {
                    minusViolations: m.minusViolations,
                    plusAchievements: m.plusAchievements,
                    scoreRawInput: m.scoreRawInput,
                    scoresList: m.scoresList,
                    scoreNetPenaltyDelta: m.scoreNetPenaltyDelta
                }
            };
            uniqueRows.set(`${row.eval_date}_${row.group_id}_${row.student_id}`, row);
        }

        const rowsToInsert = Array.from(uniqueRows.values());

        if (rowsToInsert.length === 0) {
            return res.status(400).json({ success: false, message: 'Không có học sinh hợp lệ để lưu.' });
        }

        const { error } = await supabaseAdmin
            .from('evaluations')
            .upsert(rowsToInsert, { onConflict: 'eval_date,group_id,student_id' });

        if (error) throw error;

        res.json({
            success: true,
            message: `Đã lưu kết quả ${groupName} (${rowsToInsert.length} HS) vào Supabase!`
        });

        
    } catch (err) {
        console.error('Lỗi lưu evaluations:', err);
        res.status(500).json({ success: false, message: 'Lỗi khi lưu kết quả thi đua lên Supabase.' });
    }
});

module.exports = router;