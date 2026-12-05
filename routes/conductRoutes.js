const express = require('express');
const router = express.Router();
const { supabaseAdmin } = require('../config/supabase');
const { requireAuth, requireRoles } = require('../middleware/authMiddleware');
const service = require('../services/conductService');

const access = [requireAuth, requireRoles('admin', 'teacher')];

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

router.get('/', ...access, handle(req => service.listConduct(supabaseAdmin, req.query), 'Không tải được hạnh kiểm đã chốt.'));
router.put('/', ...access, handle(req => service.saveConduct(supabaseAdmin, req.body, req.user.id), 'Không lưu được hạnh kiểm.'));

module.exports = router;
