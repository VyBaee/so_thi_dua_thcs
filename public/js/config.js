export const STORAGE_KEY_MATRIX = 'thcs_matrix_groups_v2';

// Danh sách đề mục mặc định dùng chung cho cả 4 tổ
export const DEFAULT_CRITERIA = {
    minus: [
        { id: 'm1', label: 'Đi học muộn' },
        { id: 'm2', label: 'Quên khăn quàng / đồng phục' },
        { id: 'm3', label: 'Không thuộc bài / thiếu bài tập' },
        { id: 'm4', label: 'Mất trật tự / nói chuyện riêng' },
        { id: 'm5', label: 'Vi phạm vệ sinh / trực nhật' }
    ],
    plus: [
        { id: 'p1', label: 'Phát biểu xây dựng bài' },
        { id: 'p2', label: 'Đạt điểm giỏi (9 - 10)' },
        { id: 'p3', label: 'Nhặt được của rơi / việc tốt' },
        { id: 'p4', label: 'Giúp đỡ bạn tiến bộ' }
    ],
    numberLabel: 'Điểm kiểm tra / Đánh giá (0-10, cách nhau dấu phẩy)'
};

// Ngày hôm nay theo giờ Việt Nam, dạng YYYY-MM-DD
export function todayInVietnam(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
}

export function hasMarks(member) {
    return Object.values(member.minusChecked || {}).some(Boolean)
        || Object.values(member.plusChecked || {}).some(Boolean)
        || String(member.scoreNumber || '').trim() !== '';
}

// Ghi nhớ dấu chấm nháp của tổ được nhập cho ngày nào
export function markDraftDate(appState, group) {
    if (!group.members.some(hasMarks)) delete group.draftDate;
    else if (!group.draftDate) group.draftDate = appState.date;
}

// Chỉ true sau khi tải được danh sách thật từ server (không lưu vào localStorage)
export const rosterStatus = { ready: false };

export function createInitialState() {
    return {
        activeGroupIndex: 0,
        date: todayInVietnam(),
        note: '',
        criteria: JSON.parse(JSON.stringify(DEFAULT_CRITERIA)),
        groups: [1, 2, 3, 4].map(n => ({ id: `group_${n}`, name: `Tổ ${n}`, members: [] }))
    };
}

export function loadState() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY_MATRIX);
        if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && Array.isArray(parsed.groups) && parsed.groups.length === 4 && parsed.criteria) {
                // Bản nháp cũ: gắn ngày đã chấm trước khi chuyển ô ngày về hôm nay
                parsed.groups.forEach(group => markDraftDate(parsed, group));
                parsed.date = todayInVietnam();
                return parsed;
            }
        }
    } catch (e) {
        console.error('Lỗi đọc dữ liệu lưu trữ:', e);
    }
    return createInitialState();
}

export function persistState(appState) {
    try {
        localStorage.setItem(STORAGE_KEY_MATRIX, JSON.stringify(appState));
    } catch (e) {
        console.error('Lỗi lưu trạng thái:', e);
    }
}

// Đồng bộ danh sách học sinh của 4 tổ từ Supabase về bảng chấm điểm.
// Ném lỗi nếu không tải được, để giao diện khóa việc chấm và lưu.
export async function syncRosterFromServer(appState) {
    const res = await fetch('/api/roster');
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !Array.isArray(data.groups) || data.groups.length < 4) {
        throw new Error(data?.message || 'Máy chủ không trả về đủ danh sách 4 tổ.');
    }

    // Ghép dấu chấm nháp theo ID trên mọi tổ, để em vừa chuyển tổ không bị mất
    const oldMembers = new Map();
    appState.groups.forEach(group => {
        (group.members || []).forEach(m => oldMembers.set(m.id, { member: m, draftDate: group.draftDate }));
    });

    appState.groups = data.groups.slice(0, 4).map((srvGroup, idx) => {
        let draftDate = appState.groups[idx]?.draftDate;
        const members = srvGroup.students.map(st => {
            const old = oldMembers.get(st.id);
            // Nếu trong tổ có nhiều ngày nháp, giữ ngày cũ nhất để vẫn được cảnh báo
            if (old?.draftDate && hasMarks(old.member) && (!draftDate || old.draftDate < draftDate)) {
                draftDate = old.draftDate;
            }
            return {
                id: st.id, // UUID thật từ Supabase để lưu vào bảng evaluations
                name: st.full_name,
                minusChecked: old?.member.minusChecked || {},
                plusChecked: old?.member.plusChecked || {},
                scoreNumber: old?.member.scoreNumber || ''
            };
        });
        const group = { id: `group_${srvGroup.id}`, name: srvGroup.name, members, draftDate };
        markDraftDate(appState, group);
        return group;
    });

    persistState(appState);
}
