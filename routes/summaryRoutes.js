const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/summaryService');

router.get('/week', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    try {
        const result = await service.getWeekData(supabaseAdmin, req.query);
        res.status(result.status).json(result.body);
    } catch (err) {
        console.error('Lỗi tải tổng kết tuần:', err);
        res.status(500).json({ success: false, message: 'Không tải được dữ liệu tổng kết tuần.' });
    }
});

module.exports = router;
