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

// Danh sách học sinh mẫu cho 4 tổ
export const SAMPLE_ROSTERS = [
    ['Nguyễn Minh Anh', 'Trần Quốc Bảo', 'Lê Thu Hà', 'Phạm Gia Huy', 'Hoàng Khánh Linh', 'Vũ Đức Mạnh', 'Đặng Ngọc Mai', 'Bùi Tuấn Kiệt'],
    ['Đỗ Phương Thảo', 'Ngô Quang Minh', 'Dương Bảo Ngọc', 'Lý Hoàng Nam', 'Trịnh Thùy Linh', 'Đinh Hải Đăng', 'Phan Tường Vy', 'Võ Minh Quân'],
    ['Hồ Khánh Vy', 'Nguyễn Hoàng Phúc', 'Trần Bảo Trâm', 'Lê Minh Khang', 'Phạm Thanh Trúc', 'Huỳnh Gia Bảo', 'Vũ Thảo Nguyên', 'Đặng Anh Tuấn'],
    ['Bùi Diệu Linh', 'Đỗ Nhật Minh', 'Ngô Hà My', 'Dương Đức Anh', 'Lý Ngọc Hân', 'Trịnh Tuấn Tú', 'Phan Quỳnh Anh', 'Hoàng Gia Hưng']
];

export function createInitialState() {
    const groups = [0, 1, 2, 3].map(idx => {
        const members = SAMPLE_ROSTERS[idx].map((name, mIdx) => ({
            id: `g${idx + 1}_m${mIdx + 1}`,
            name: name,
            minusChecked: {},
            plusChecked: {},
            scoreNumber: ''
        }));

        return {
            id: `group_${idx + 1}`, name: `Tổ ${idx + 1}`,
            members: members
        };
    });

    return {
        activeGroupIndex: 0,
        date: new Date().toISOString().split('T')[0],
        note: '',
        criteria: JSON.parse(JSON.stringify(DEFAULT_CRITERIA)),
        groups: groups
    };
}

export function loadState() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY_MATRIX);
        if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && Array.isArray(parsed.groups) && parsed.groups.length === 4 && parsed.criteria) {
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

// Đồng bộ danh sách học sinh linh hoạt của 4 tổ từ Supabase về bảng chấm điểm
export async function syncRosterFromServer(appState) {
    try {
        const res = await fetch('/api/roster');
        const data = await res.json();
        if (!data.success || !Array.isArray(data.groups)) return appState;

        data.groups.forEach((srvGroup, idx) => {
            if (!appState.groups[idx]) return;
            const oldMembersMap = new Map(
                (appState.groups[idx].members || []).map(m => [m.id, m])
            );

            appState.groups[idx].name = srvGroup.name;
            appState.groups[idx].members = srvGroup.students.map(st => {
                const existing = oldMembersMap.get(st.id);
                return {
                    id: st.id, // Dùng UUID thật từ Supabase để lưu vào bảng evaluations
                    name: st.full_name,
                    minusChecked: existing ? existing.minusChecked : {},
                    plusChecked: existing ? existing.plusChecked : {},
                    scoreNumber: existing ? existing.scoreNumber : ''
                };
            });
        });

        persistState(appState);
    } catch (err) {
        console.warn('Không thể đồng bộ danh sách từ Supabase, dùng dữ liệu tạm:', err);
    }
    return appState;
}