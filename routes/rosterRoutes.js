const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const { parseRosterUpdates } = require('../validation/rosterInput');

// Lấy danh sách 4 tổ và các học sinh đang hoạt động (is_active = true)
router.get('/', requireAuth, requireRoles('admin', 'teacher', 'student'), async (req, res) => {
    try {
        const { data: groups, error: gErr } = await supabaseAdmin
            .from('groups')
            .select('*')
            .order('id', { ascending: true });

        if (gErr) throw gErr;

        const { data: students, error: sErr } = await supabaseAdmin
            .from('students')
            .select('*')
            .eq('is_active', true)
            .order('position', { ascending: true })
            .order('created_at', { ascending: true });

        if (sErr) throw sErr;

        const result = groups.map(g => ({
            id: g.id,
            name: g.name,
            students: students.filter(s => s.group_id === g.id)
        }));

        res.json({ success: true, groups: result });
    } catch (err) {
        console.error('Lỗi lấy danh sách tổ:', err);
        res.status(500).json({ success: false, message: 'Không thể tải danh sách học sinh từ Supabase.' });
    }
});

// Lưu toàn bộ thay đổi kéo thả giữa các tổ vào Supabase (một transaction)
router.post('/save', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const updates = parseRosterUpdates(req.body?.updates); // [{ id, group_id, position }, ...]
    if (!updates) {
        return res.status(400).json({ success: false, message: 'Dữ liệu cập nhật không hợp lệ.' });
    }

    try {
        const { error } = await supabaseAdmin.rpc('save_roster', { updates });

        if (error?.message === 'ROSTER_CHANGED') {
            return res.status(409).json({
                success: false,
                message: 'Danh sách đã thay đổi từ nơi khác nên chưa lưu gì. Hãy tải lại trang rồi sắp xếp lại.'
            });
        }
        // PGRST202: chưa tạo hàm save_roster trong database
        if (error?.code === 'PGRST202') {
            return res.status(500).json({
                success: false,
                message: 'Database chưa được cập nhật. Hãy chạy file supabase/03_save_roster_function.sql.'
            });
        }
        if (error) throw error;

        res.json({ success: true, message: 'Đã lưu danh sách phân tổ mới vào Supabase!' });
    } catch (err) {
        console.error('Lỗi lưu phân tổ:', err);
        res.status(500).json({ success: false, message: 'Lỗi khi lưu danh sách vào database.' });
    }
});

// Thêm học sinh mới chuyển đến vào tổ chỉ định
router.post('/students', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const { full_name, group_id } = req.body;
    if (!full_name || !group_id) {
        return res.status(400).json({ success: false, message: 'Thiếu tên học sinh hoặc tổ.' });
    }

    try {
        const { data, error } = await supabaseAdmin
            .from('students')
            .insert([{
                full_name: full_name.trim(),
                group_id: Number(group_id),
                position: 999,
                is_active: true
            }])
            .select()
            .single();

        if (error) throw error;
        res.json({ success: true, student: data, message: `Đã thêm "${data.full_name}" vào Tổ ${group_id}.` });
    } catch (err) {
        console.error('Lỗi thêm học sinh:', err);
        res.status(500).json({ success: false, message: 'Không thể thêm học sinh mới.' });
    }
});

// Đổi tên học sinh
router.patch('/students/:id', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const fullName = typeof req.body?.full_name === 'string' ? req.body.full_name.trim() : '';
    if (!fullName || fullName.length > 100) {
        return res.status(400).json({ success: false, message: 'Tên học sinh phải có từ 1 đến 100 ký tự.' });
    }

    try {
        const { data, error } = await supabaseAdmin
            .from('students')
            .update({ full_name: fullName })
            .eq('id', req.params.id)
            .select('id, full_name');

        if (error) throw error;
        if (!data?.length) {
            return res.status(404).json({ success: false, message: 'Không tìm thấy học sinh.' });
        }
        res.json({ success: true, student: data[0], message: `Đã đổi tên thành "${data[0].full_name}".` });
    } catch (err) {
        console.error('Lỗi đổi tên học sinh:', err);
        res.status(500).json({ success: false, message: 'Không thể đổi tên học sinh.' });
    }
});

// Danh sách học sinh đã chuyển đi, để khôi phục khi bấm nhầm
router.get('/inactive', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('students')
            .select('id, full_name, group_id')
            .eq('is_active', false)
            .order('full_name', { ascending: true });

        if (error) throw error;

        const counts = {};
        if (data.length) {
            const { data: evals, error: eErr } = await supabaseAdmin
                .from('evaluations')
                .select('student_id')
                .in('student_id', data.map(s => s.id));
            if (eErr) throw eErr;
            evals.forEach(e => { counts[e.student_id] = (counts[e.student_id] || 0) + 1; });
        }

        res.json({
            success: true,
            students: data.map(s => ({ ...s, eval_count: counts[s.id] || 0 }))
        });
    } catch (err) {
        console.error('Lỗi lấy danh sách chuyển đi:', err);
        res.status(500).json({ success: false, message: 'Không thể tải danh sách học sinh đã chuyển đi.' });
    }
});

async function setActive(req, res, isActive, successMessage) {
    try {
        const changes = { is_active: isActive };
        if (isActive) changes.position = 999; // xếp cuối tổ

        const { data, error } = await supabaseAdmin
            .from('students')
            .update(changes)
            .eq('id', req.params.id)
            .select('id');

        if (error) throw error;
        if (!data?.length) {
            return res.status(404).json({ success: false, message: 'Không tìm thấy học sinh.' });
        }
        res.json({ success: true, message: successMessage });
    } catch (err) {
        console.error('Lỗi cập nhật trạng thái học sinh:', err);
        res.status(500).json({ success: false, message: 'Lỗi cập nhật trạng thái học sinh.' });
    }
}

// Đánh dấu học sinh chuyển đi (is_active = false, giữ nguyên lịch sử điểm cũ)
router.patch('/students/:id/deactivate', requireAuth, requireRoles('admin', 'teacher'), (req, res) =>
    setActive(req, res, false, 'Đã chuyển trạng thái học sinh sang chuyển đi.'));

// Khôi phục học sinh về lại tổ cũ
router.patch('/students/:id/reactivate', requireAuth, requireRoles('admin', 'teacher'), (req, res) =>
    setActive(req, res, true, 'Đã khôi phục học sinh.'));

// Xóa vĩnh viễn học sinh ĐÃ chuyển đi. Điểm của em đó bị xóa theo (ON DELETE CASCADE).
router.delete('/students/:id', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    try {
        const { data, error } = await supabaseAdmin
            .from('students')
            .delete()
            .eq('id', req.params.id)
            .eq('is_active', false) // không bao giờ xóa học sinh đang học
            .select('id, full_name');

        if (error) throw error;
        if (!data?.length) {
            return res.status(404).json({ success: false, message: 'Không tìm thấy học sinh đã chuyển đi.' });
        }
        res.json({ success: true, message: `Đã xóa vĩnh viễn "${data[0].full_name}".` });
    } catch (err) {
        console.error('Lỗi xóa học sinh:', err);
        res.status(500).json({ success: false, message: 'Không thể xóa học sinh.' });
    }
});

module.exports = router;
