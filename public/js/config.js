import { apiFetch } from './api.js';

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

// Chỉ true khi bảng đang mở đã tải xong dữ liệu thật từ server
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

// localStorage chỉ giữ tổ đang chọn. Bộ đề mục nằm trong database, điểm nháp ở drafts.js
export function loadState() {
    const state = createInitialState();
    try {
        const raw = localStorage.getItem(STORAGE_KEY_MATRIX);
        const saved = JSON.parse(raw);
        // Phiên bản cũ lưu cả điểm nháp ở khóa này và không ghi tài khoản: giữ một bản sao
        if (saved?.groups && !localStorage.getItem(`${STORAGE_KEY_MATRIX}_backup`)) {
            localStorage.setItem(`${STORAGE_KEY_MATRIX}_backup`, raw);
        }
        if ([0, 1, 2, 3].includes(saved?.activeGroupIndex)) state.activeGroupIndex = saved.activeGroupIndex;
    } catch (e) {
        console.error('Lỗi đọc dữ liệu lưu trữ:', e);
    }
    return state;
}

export function persistState(appState) {
    try {
        const { activeGroupIndex } = appState;
        localStorage.setItem(STORAGE_KEY_MATRIX, JSON.stringify({ activeGroupIndex }));
    } catch (e) {
        console.error('Lỗi lưu trạng thái:', e);
    }
}

// Tải danh sách học sinh của 4 tổ từ Supabase.
// Ném lỗi nếu không tải được, để giao diện khóa việc chấm và lưu.
export async function syncRosterFromServer(appState) {
    const { res, data } = await apiFetch('/api/roster');
    if (!res.ok || !data?.success || !Array.isArray(data.groups) || data.groups.length < 4) {
        throw new Error(data?.message || 'Máy chủ không trả về đủ danh sách 4 tổ.');
    }

    appState.groups = data.groups.slice(0, 4).map(srvGroup => ({
        id: `group_${srvGroup.id}`,
        name: srvGroup.name,
        members: srvGroup.students.map(st => ({
            id: st.id, // UUID thật từ Supabase để lưu vào bảng evaluations
            name: st.full_name,
            minusChecked: {},
            plusChecked: {},
            scoreNumber: ''
        }))
    }));
}

// Tải bộ đề mục dùng chung từ Supabase. Ném lỗi nếu không tải được.
export async function syncCriteriaFromServer(appState) {
    const { res, data } = await apiFetch('/api/criteria');
    const c = data?.criteria;
    if (!res.ok || !data?.success || !Array.isArray(c?.minus) || !Array.isArray(c?.plus) || !c.numberLabel) {
        throw new Error(data?.message || 'Máy chủ không trả về bộ tiêu chí.');
    }
    appState.criteria = {
        minus: c.minus.map(({ id, label }) => ({ id, label })),
        plus: c.plus.map(({ id, label }) => ({ id, label })),
        numberLabel: c.numberLabel
    };
}
