const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/accountService');

const staff = [requireAuth, requireRoles('admin', 'teacher')];   // học sinh: tạo, đặt lại, khóa, tổ trưởng
const adminOnly = [requireAuth, requireRoles('admin')];          // tài khoản giáo viên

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

const db = supabaseAdmin;
router.get('/', ...staff, handle(() => service.listAccounts(db), 'Không tải được danh sách tài khoản.'));
router.post('/', ...staff, handle(req => service.createAccount(db, req.body), 'Không tạo được tài khoản.'));
router.put('/:studentId/group', ...staff, handle(req => service.setStudentGroup(db, req.params.studentId, req.body), 'Không đổi được tổ.'));
router.put('/leader', ...staff, handle(req => service.setGroupLeader(db, req.body), 'Không đổi được tổ trưởng.'));

// Phải khai báo trước '/:studentId/...' để "teachers" không bị hiểu là một id
router.get('/teachers', ...adminOnly, handle(() => service.listTeachers(db), 'Không tải được danh sách giáo viên.'));
router.post('/teachers', ...adminOnly, handle(req => service.createTeacherAccount(db, req.body), 'Không tạo được tài khoản giáo viên.'));
router.post('/teachers/:id/reset', ...adminOnly, handle(req => service.resetTeacherPassword(db, req.params.id), 'Không đặt lại được mật khẩu.'));
router.post('/teachers/:id/lock', ...adminOnly, handle(req => service.setTeacherLocked(db, req.params.id, req.body?.locked), 'Không đổi được trạng thái khóa.'));

router.post('/:studentId/reset', ...staff, handle(req => service.resetPassword(db, req.params.studentId), 'Không đặt lại được mật khẩu.'));
router.post('/:studentId/lock', ...staff, handle(req => service.setLocked(db, req.params.studentId, req.body?.locked), 'Không đổi được trạng thái khóa.'));

module.exports = router;
