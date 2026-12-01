const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');

// Lấy danh sách 4 tổ và các học sinh đang hoạt động (is_active = true)
router.get('/', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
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

// Lưu toàn bộ thay đổi kéo thả giữa các tổ vào Supabase
router.post('/save', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const { updates } = req.body; // Mảng [{ id, group_id, position }, ...]
    if (!Array.isArray(updates)) {
        return res.status(400).json({ success: false, message: 'Dữ liệu cập nhật không hợp lệ.' });
    }

    try {
        for (const item of updates) {
            const { error } = await supabaseAdmin
                .from('students')
                .update({
                    group_id: item.group_id,
                    position: item.position
                })
                .eq('id', item.id);

            if (error) throw error;

            const { error: evalError } = await supabaseAdmin
                .from('evaluations')
                .update({ group_id: item.group_id })
                .eq('student_id', item.id);

            if (evalError) throw evalError;
        }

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

// Đánh dấu học sinh chuyển đi (is_active = false, giữ nguyên lịch sử điểm cũ)
router.patch('/students/:id/deactivate', requireAuth, requireRoles('admin', 'teacher'), async (req, res) => {
    const { id } = req.params;
    try {
        const { error } = await supabaseAdmin
            .from('students')
            .update({ is_active: false })
            .eq('id', id);

        if (error) throw error;
        res.json({ success: true, message: 'Đã chuyển trạng thái học sinh sang chuyển đi.' });
    } catch (err) {
        res.status(500).json({ success: false, message: 'Lỗi cập nhật trạng thái học sinh.' });
    }
});

module.exports = router;