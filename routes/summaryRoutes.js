const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/summaryService');

function handle(action, failMessage) {
    return async (req, res) => {
        try {
            const result = await action(supabaseAdmin, req.query);
            res.status(result.status).json(result.body);
        } catch (err) {
            console.error(failMessage, err);
            res.status(500).json({ success: false, message: failMessage });
        }
    };
}

const access = [requireAuth, requireRoles('admin', 'teacher', 'student')]; // học sinh chỉ xem
router.get('/week', ...access, handle(service.getWeekData, 'Không tải được dữ liệu tổng kết tuần.'));
router.get('/period', ...access, handle(service.getPeriodData, 'Không tải được dữ liệu tổng kết học kỳ.'));

module.exports = router;
