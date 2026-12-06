const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/criteriaService');

const access = [requireAuth, requireRoles('admin', 'teacher')];
const readAccess = [requireAuth, requireRoles('admin', 'teacher', 'student')]; // học sinh chỉ xem

// Bọc mỗi route: lỗi bất ngờ ghi log và trả thông báo chung, không lộ chi tiết database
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

router.get('/', ...readAccess, handle(() => service.listCriteria(supabaseAdmin), 'Không tải được bộ tiêu chí từ Supabase.'));
router.post('/', ...access, handle(req => service.addCriterion(supabaseAdmin, req.body), 'Không thể thêm đề mục.'));

// Phải khai báo trước '/:id' để "number-label" không bị hiểu là một id
router.patch('/number-label', ...access, handle(req => service.setNumberLabel(supabaseAdmin, req.body), 'Không thể sửa tên dòng ghi số.'));
router.patch('/:id', ...access, handle(req => service.renameCriterion(supabaseAdmin, req.params.id, req.body), 'Không thể sửa tên đề mục.'));
router.delete('/:id', ...access, handle(req => service.hideCriterion(supabaseAdmin, req.params.id), 'Không thể xóa đề mục.'));

module.exports = router;
