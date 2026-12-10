import test from 'node:test';
import assert from 'node:assert/strict';
import { editRights, loadPermissions, applyViewMode, sameGroup } from '../public/js/permissions.js';

const staff = { canEditAll: true, leaderGroupId: null, editableDates: [] };
const leader = { canEditAll: false, leaderGroupId: 2, editableDates: ['2026-12-07', '2026-12-08'] };
const plain = { canEditAll: false, leaderGroupId: null, editableDates: [] };

test('admin và giáo viên sửa được mọi tổ, mọi ngày', () => {
    assert.equal(editRights(staff, 3, '2020-01-01').allowed, true);
});

test('tổ trưởng: sửa được đúng tổ mình vào các ngày được phép (id tổ số hoặc chữ đều nhận)', () => {
    assert.equal(editRights(leader, 2, '2026-12-08').allowed, true);
    assert.equal(editRights(leader, '2', '2026-12-07').allowed, true);
});

test('id tổ trong bảng chấm dạng group_N (đúng như app dùng) vẫn khớp với số tổ từ máy chủ', () => {
    assert.equal(editRights(leader, 'group_2', '2026-12-08').allowed, true);
    assert.equal(editRights(leader, 'group_1', '2026-12-08').allowed, false);
    assert.equal(sameGroup(3, 'group_3'), true);
    assert.equal(sameGroup('group_3', '3'), true);
    assert.equal(sameGroup(3, 'group_30'), false);
    assert.equal(sameGroup(null, 'group_3'), false);
});

test('tổ trưởng chỉ xem khi: tổ khác, ngày ngoài tuần, ngày chưa tới', () => {
    assert.match(editRights(leader, 1, '2026-12-08').reason, /tổ của mình/);
    assert.match(editRights(leader, 2, '2026-12-01').reason, /tuần này/);
    assert.equal(editRights(leader, 2, '2026-12-11').allowed, false);
});

test('học sinh thường và chưa biết quyền: chỉ xem', () => {
    assert.equal(editRights(plain, 1, '2026-12-07').allowed, false);
    assert.equal(editRights(undefined, 1, '2026-12-07').allowed, false);
});

async function withFetch(reply, fn) {
    const real = globalThis.fetch;
    globalThis.fetch = async () => (typeof reply === 'function' ? reply() : reply);
    try { return await fn(); } finally { globalThis.fetch = real; }
}
const jsonReply = (ok, body) => ({ ok, status: ok ? 200 : 500, json: async () => body });

test('tải quyền: đọc đúng dữ liệu từ máy chủ', async () => {
    const result = await withFetch(jsonReply(true, { success: true, canEditAll: false, leaderGroupId: 4, editableDates: ['2026-12-07'] }), loadPermissions);
    assert.deepEqual(result, { canEditAll: false, leaderGroupId: 4, editableDates: ['2026-12-07'] });
});

test('tải quyền lỗi (máy chủ lỗi, mất mạng, dữ liệu sai): chỉ xem, không ném lỗi', async () => {
    assert.equal((await withFetch(jsonReply(false, { success: false }), loadPermissions)).canEditAll, false);
    assert.equal((await withFetch(() => { throw new Error('mất mạng'); }, loadPermissions)).leaderGroupId, null);
    assert.deepEqual((await withFetch(jsonReply(true, { success: true, editableDates: 'x' }), loadPermissions)).editableDates, []);
});

test('khóa/mở giao diện: nút lưu, ghi chú, bảng và nhãn "Chỉ xem"', () => {
    const make = () => { const classes = new Set(); return { readOnly: false, inert: false, title: '', classList: { toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)), has: c => classes.has(c) } }; };
    const els = { matrixTable: make(), recordNote: make(), btnSaveGroup: make(), btnResetGroup: make(), viewOnlyBadge: make(), viewOnlyReason: make() };
    globalThis.document = { body: { dataset: {} }, getElementById: id => els[id] };

    applyViewMode({ allowed: false, reason: 'Bạn chỉ được xem.' });
    assert.equal(document.body.dataset.readOnly, 'true');
    assert.equal(els.matrixTable.inert, true);
    assert.equal(els.recordNote.readOnly, true);
    assert.ok(els.btnSaveGroup.classList.has('hidden') && els.btnResetGroup.classList.has('hidden'));
    assert.ok(!els.viewOnlyBadge.classList.has('hidden'));
    assert.equal(els.viewOnlyBadge.title, 'Bạn chỉ được xem.');
    assert.equal(els.viewOnlyReason.textContent, 'Bạn chỉ được xem.'); // lý do hiện ngay cạnh huy hiệu
    assert.ok(!els.viewOnlyReason.classList.has('hidden'));

    applyViewMode({ allowed: true, reason: '' });
    assert.equal(document.body.dataset.readOnly, 'false');
    assert.equal(els.matrixTable.inert, false);
    assert.ok(!els.btnSaveGroup.classList.has('hidden'));
    assert.ok(els.viewOnlyBadge.classList.has('hidden'));
    assert.equal(els.viewOnlyReason.textContent, '');
    assert.ok(els.viewOnlyReason.classList.has('hidden'));
});
