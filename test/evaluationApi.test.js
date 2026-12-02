const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');

// Đặt biến môi trường giả TRƯỚC khi nạp config, để không cần file .env
process.env.SUPABASE_URL = 'http://localhost:54321';
process.env.SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-key';

const express = require('express');
const { supabaseAdmin } = require('../config/supabase');
const evaluationRoutes = require('../routes/evaluationRoutes');

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';
const ID_OUT = '33333333-3333-4333-8333-333333333333'; // không thuộc tổ

let db;
beforeEach(() => {
    db = { groupStudents: [ID_A, ID_B], evaluations: [], upserted: null };
});

// Database giả: chỉ đủ các lệnh mà routes/evaluationRoutes.js đang dùng
supabaseAdmin.from = (table) => {
    if (table === 'students') {
        const q = {
            select: () => q,
            eq: () => q,
            then: (ok, fail) => Promise.resolve({ data: db.groupStudents.map(id => ({ id })), error: null }).then(ok, fail)
        };
        return q;
    }
    if (table === 'evaluations') {
        const q = {
            select: () => q,
            eq: () => q,
            in: () => q,
            upsert: (rows) => { db.upserted = rows; return Promise.resolve({ error: null }); },
            then: (ok, fail) => Promise.resolve({ data: db.evaluations, error: null }).then(ok, fail)
        };
        return q;
    }
    throw new Error(`Bảng không mong đợi: ${table}`);
};

// Dựng server thật trên cổng ngẫu nhiên, user giả do test quyết định
async function call(user, method, path, body) {
    const app = express();
    app.use(express.json());
    app.use((req, res, next) => { req.user = user; next(); });
    app.use('/api/evaluations', evaluationRoutes);

    const server = await new Promise(resolve => { const s = app.listen(0, () => resolve(s)); });
    try {
        const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: body ? JSON.stringify(body) : undefined
        });
        return { status: res.status, body: await res.json() };
    } finally {
        server.closeAllConnections?.();
        server.close();
    }
}

const teacher = { id: 'u1', role: 'teacher' };
const member = (id, extra = {}) => ({ memberId: id, minusViolations: [], plusAchievements: [], scoreRawInput: '', ...extra });
const post = (extra = {}) => ({ date: '2026-12-02', groupId: 'group_1', note: '', members: [member(ID_A)], ...extra });

test('chưa đăng nhập thì 401', async () => {
    const r = await call(null, 'GET', '/api/evaluations?date=2026-12-02&groupId=1');
    assert.equal(r.status, 401);
});

test('tài khoản học sinh không được lưu điểm: 403', async () => {
    const r = await call({ id: 'u2', role: 'student' }, 'POST', '/api/evaluations', post());
    assert.equal(r.status, 403);
    assert.equal(db.upserted, null);
});

test('GET với ngày sai thì 400', async () => {
    const r = await call(teacher, 'GET', '/api/evaluations?date=hom-nay&groupId=1');
    assert.equal(r.status, 400);
});

test('GET trả về điểm đã lưu đúng dạng', async () => {
    db.evaluations = [{
        student_id: ID_A, group_id: 1, note: 'n',
        details_json: { minusViolations: ['a'], plusAchievements: [], scoreRawInput: '8' }
    }];
    const r = await call(teacher, 'GET', '/api/evaluations?date=2026-12-02&groupId=1');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.records, [{
        studentId: ID_A, groupId: 1, note: 'n',
        minusViolations: ['a'], plusAchievements: [], scoreRawInput: '8'
    }]);
});

test('POST điểm lẻ bị từ chối và không ghi gì vào database', async () => {
    const r = await call(teacher, 'POST', '/api/evaluations', post({ members: [member(ID_A, { scoreRawInput: '3.5' })] }));
    assert.equal(r.status, 400);
    assert.match(r.body.message, /3\.5/);
    assert.equal(db.upserted, null);
});

test('POST học sinh không thuộc tổ thì 409 và không ghi gì', async () => {
    const r = await call(teacher, 'POST', '/api/evaluations', post({ members: [member(ID_A), member(ID_OUT)] }));
    assert.equal(r.status, 409);
    assert.equal(db.upserted, null);
});

test('POST: server tự tính xếp loại, bỏ qua rank do trình duyệt gửi', async () => {
    const r = await call(teacher, 'POST', '/api/evaluations', post({
        members: [
            // 2 lỗi + điểm 3 (cộng 2) = 4: Khá nhắc nhở. Trình duyệt gửi giả "Tốt" nhưng không được tin.
            member(ID_A, { minusViolations: ['a', 'b'], scoreRawInput: '3', rank: 'Tốt', penalty_score: 0 }),
            // 1 lỗi, điểm 8 (gỡ 3) và 4 (cộng 1): 1 - 3 + 1 < 0 về 0, còn có lỗi: Tốt nhắc nhở
            member(ID_B, { minusViolations: ['a'], scoreRawInput: '8, 4' })
        ]
    }));
    assert.equal(r.status, 200);

    const byId = Object.fromEntries(db.upserted.map(row => [row.student_id, row]));
    assert.equal(byId[ID_A].rank, 'Khá nhắc nhở');
    assert.equal(byId[ID_A].penalty_score, 4);
    assert.deepEqual(byId[ID_A].details_json.scoresList, [3]);
    assert.equal(byId[ID_A].details_json.scoreNetPenaltyDelta, 2);
    assert.equal(byId[ID_B].rank, 'Tốt nhắc nhở');
    assert.equal(byId[ID_B].penalty_score, 0);
});

test('POST giữ nguyên tổ và ghi chú của bản chấm đã có ở tổ khác', async () => {
    db.evaluations = [{ student_id: ID_B, group_id: 2, note: 'ghi chú tổ 2', details_json: {} }];
    const r = await call(teacher, 'POST', '/api/evaluations',
        post({ note: 'ghi chú tổ 1', members: [member(ID_A), member(ID_B)] }));
    assert.equal(r.status, 200);

    const byId = Object.fromEntries(db.upserted.map(row => [row.student_id, row]));
    assert.equal(byId[ID_A].group_id, 1);
    assert.equal(byId[ID_A].note, 'ghi chú tổ 1');
    assert.equal(byId[ID_B].group_id, 2);
    assert.equal(byId[ID_B].note, 'ghi chú tổ 2');
});