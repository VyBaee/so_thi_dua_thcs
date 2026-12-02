const test = require('node:test');
const assert = require('node:assert/strict');
const { parseEvaluationRequest, parseSheetQuery } = require('../validation/evaluationInput');
const { parseRosterUpdates } = require('../validation/rosterInput');

const ID_A = '11111111-1111-4111-8111-111111111111';
const ID_B = '22222222-2222-4222-8222-222222222222';

const member = (id, extra = {}) => ({ memberId: id, minusViolations: [], plusAchievements: [], scoreRawInput: '', ...extra });
const request = (extra = {}) => ({ date: '2026-12-02', groupId: 'group_1', note: '', members: [member(ID_A)], ...extra });

test('parseSheetQuery: nhận ngày và tổ hợp lệ', () => {
    assert.deepEqual(parseSheetQuery({ date: '2026-12-02', groupId: '3' }), { date: '2026-12-02', groupId: 3 });
    assert.deepEqual(parseSheetQuery({ date: '2026-12-02', groupId: 'group_2' }), { date: '2026-12-02', groupId: 2 });
});

test('parseSheetQuery: từ chối ngày hoặc tổ sai', () => {
    assert.ok(parseSheetQuery({ date: '2026-13-40', groupId: '1' }).error);
    assert.ok(parseSheetQuery({ date: '02/12/2026', groupId: '1' }).error);
    assert.ok(parseSheetQuery({ date: '1999-01-01', groupId: '1' }).error);
    assert.ok(parseSheetQuery({ date: '2026-12-02', groupId: '0' }).error);
    assert.ok(parseSheetQuery({ date: '2026-12-02', groupId: 'abc' }).error);
    assert.ok(parseSheetQuery({}).error);
});

test('parseEvaluationRequest: yêu cầu hợp lệ', () => {
    const r = parseEvaluationRequest(request({ note: '  ghi chú  ', members: [member(ID_A.toUpperCase(), { scoreRawInput: ' 8, 4 ' })] }));
    assert.equal(r.error, undefined);
    assert.equal(r.groupId, 1);
    assert.equal(r.note, 'ghi chú');
    assert.equal(r.members[0].studentId, ID_A);
    assert.equal(r.members[0].scoreRawInput, '8, 4');
});

test('parseEvaluationRequest: từ chối danh sách học sinh rỗng, trùng, sai id', () => {
    assert.ok(parseEvaluationRequest(request({ members: [] })).error);
    assert.ok(parseEvaluationRequest(request({ members: [member(ID_A), member(ID_A)] })).error);
    assert.ok(parseEvaluationRequest(request({ members: [member('khong-phai-uuid')] })).error);
});

test('parseEvaluationRequest: từ chối văn bản quá dài và đề mục sai kiểu', () => {
    assert.ok(parseEvaluationRequest(request({ note: 'x'.repeat(201) })).error);
    assert.ok(parseEvaluationRequest(request({ members: [member(ID_A, { scoreRawInput: '1,'.repeat(101) })] })).error);
    assert.ok(parseEvaluationRequest(request({ members: [member(ID_A, { minusViolations: 'sai' })] })).error);
    assert.ok(parseEvaluationRequest(request({ members: [member(ID_A, { plusAchievements: [123] })] })).error);
});

test('parseEvaluationRequest: bỏ các trường rank/điểm do trình duyệt gửi lên', () => {
    const r = parseEvaluationRequest(request({ members: [member(ID_A, { rank: 'Tốt', penalty_score: 0 })] }));
    assert.deepEqual(Object.keys(r.members[0]).sort(), ['minusViolations', 'plusAchievements', 'scoreRawInput', 'studentId']);
});

test('parseRosterUpdates: dữ liệu hợp lệ', () => {
    const rows = parseRosterUpdates([{ id: ID_A, group_id: 1, position: 1 }, { id: ID_B, group_id: 2, position: 1 }]);
    assert.equal(rows.length, 2);
});

test('parseRosterUpdates: từ chối dữ liệu sai', () => {
    assert.equal(parseRosterUpdates([]), null);
    assert.equal(parseRosterUpdates('x'), null);
    assert.equal(parseRosterUpdates([{ id: 'abc', group_id: 1, position: 1 }]), null);
    assert.equal(parseRosterUpdates([{ id: ID_A, group_id: 1.5, position: 1 }]), null);
    assert.equal(parseRosterUpdates([{ id: ID_A, group_id: 1, position: 0 }]), null);
    assert.equal(parseRosterUpdates([{ id: ID_A, group_id: 1, position: 1 }, { id: ID_A, group_id: 2, position: 2 }]), null);
});