const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/accountService');

const adminOnly = [requireAuth, requireRoles('admin')];

function handle(action, failMessage) {
    return async (req, res) => {
        try {
            const result = await action(req);
            // Mật khẩu tạm không được để trình duyệt hay proxy lưu lại
            res.set('Cache-Control', 'no-store');
            res.status(result.status).json(result.body);
        } catch (err) {
            console.error(failMessage, err);
            res.status(500).json({ success: false, message: failMessage });
        }
    };
}

router.get('/', ...adminOnly, handle(() => service.listAccounts(supabaseAdmin), 'Không tải được danh sách tài khoản.'));
router.post('/', ...adminOnly, handle(req => service.createAccount(supabaseAdmin, req.body), 'Không tạo được tài khoản.'));
router.post('/:studentId/reset', ...adminOnly, handle(req => service.resetPassword(supabaseAdmin, req.params.studentId), 'Không đặt lại được mật khẩu.'));
router.post('/:studentId/lock', ...adminOnly, handle(req => service.setLocked(supabaseAdmin, req.params.studentId, req.body?.locked), 'Không đổi được trạng thái khóa.'));

module.exports = router;
