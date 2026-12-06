const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/calendarService');

const readAccess = [requireAuth, requireRoles('admin', 'teacher', 'student')];
const editAccess = [requireAuth, requireRoles('admin', 'teacher')]; // admin và giáo viên sửa lịch năm học

function handle(action, failMessage) {
    return async (req, res) => {
        try {
            const result = await action(req);
            res.status(result.status).json(result.body);
        } catch (err) {
            console.error(failMessage, err);
            res.status(500).json({ success: false, message: failMessage });
        }
    };
}

router.get('/', ...readAccess, handle(() => service.getCalendar(supabaseAdmin), 'Không tải được lịch năm học.'));
router.put('/year', ...editAccess, handle(req => service.saveYear(supabaseAdmin, req.body), 'Không thể lưu năm học.'));
router.delete('/year/:id', ...editAccess, handle(req => service.deleteYear(supabaseAdmin, req.params.id), 'Không thể xóa năm học.'));
router.put('/days', ...editAccess, handle(req => service.setDays(supabaseAdmin, req.body), 'Không thể lưu ngày nghỉ.'));

module.exports = router;
