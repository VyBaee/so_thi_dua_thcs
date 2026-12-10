// Quyền sửa của người đang đăng nhập ở màn hình chấm điểm.
// Máy chủ mới là nơi quyết định (leaderService.checkWrite); ở đây chỉ khóa hoặc mở giao diện cho khớp.
import { apiFetch } from './api.js';

const NO_RIGHTS = { canEditAll: false, leaderGroupId: null, editableDates: [] };

// Lỗi mạng hoặc máy chủ: coi như chỉ được xem, không mở khóa nhầm
export async function loadPermissions() {
    try {
        const { res, data } = await apiFetch('/api/evaluations/permissions');
        if (!res.ok || !data?.success) return { ...NO_RIGHTS };
        return {
            canEditAll: Boolean(data.canEditAll),
            leaderGroupId: data.leaderGroupId ?? null,
            editableDates: Array.isArray(data.editableDates) ? data.editableDates : []
        };
    } catch (err) {
        console.error('Không tải được quyền nhập điểm:', err);
        return { ...NO_RIGHTS };
    }
}

// Bảng chấm đặt id tổ dạng 'group_3', máy chủ trả số 3: so sánh phần số
export function sameGroup(a, b) {
    const plain = value => String(value ?? '').replace(/^group_/, '');
    return plain(a) !== '' && plain(a) === plain(b);
}

// Được sửa bảng của tổ này vào ngày này không? Trả về { allowed, reason }
export function editRights(permissions, groupId, date) {
    const p = permissions || NO_RIGHTS;
    if (p.canEditAll) return { allowed: true, reason: '' };
    if (p.leaderGroupId === null) return { allowed: false, reason: 'Bạn chỉ được xem.' };
    if (!sameGroup(p.leaderGroupId, groupId)) return { allowed: false, reason: 'Tổ trưởng chỉ nhập điểm cho tổ của mình.' };
    if (!p.editableDates.includes(date)) return { allowed: false, reason: 'Chỉ nhập được các ngày học trong tuần này, từ đầu tuần đến hôm nay.' };
    return { allowed: true, reason: '' };
}

// Khóa hoặc mở bảng chấm theo quyền
export function applyViewMode({ allowed, reason }) {
    const viewOnly = !allowed;
    document.body.dataset.readOnly = viewOnly ? 'true' : 'false';
    document.getElementById('matrixTable').inert = viewOnly;
    document.getElementById('recordNote').readOnly = viewOnly;
    ['btnSaveGroup', 'btnResetGroup'].forEach(id => document.getElementById(id).classList.toggle('hidden', viewOnly));

    const badge = document.getElementById('viewOnlyBadge');
    badge.classList.toggle('hidden', !viewOnly);
    badge.title = reason;

    // Lý do hiện ngay cạnh huy hiệu, không cần rê chuột
    const note = document.getElementById('viewOnlyReason');
    if (note) {
        note.textContent = viewOnly ? reason : '';
        note.classList.toggle('hidden', !viewOnly || !reason);
    }
}
