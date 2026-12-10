import { loadState, syncRosterFromServer, syncCriteriaFromServer } from './config.js';
import { escapeHtml } from './renderer.js';
import { bindGlobalActions } from './actions.js';
import { openSheet, setDbStatus, showTableMessage } from './sheet.js';
import { setupWeekPicker } from './weekPicker.js';
import { loadPermissions, sameGroup } from './permissions.js';

export let appState = loadState();

// Tải danh sách học sinh và bộ đề mục, sau đó mở bảng chấm của tổ và ngày đang chọn
async function loadRoster() {
    showTableMessage('Đang tải danh sách học sinh và bộ đề mục...');
    setDbStatus('bg-amber-400', 'Đang tải danh sách...');
    try {
        await Promise.all([syncRosterFromServer(appState), syncCriteriaFromServer(appState)]);
    } catch (err) {
        console.error('Không thể tải danh sách học sinh hoặc bộ đề mục:', err);
        setDbStatus('bg-rose-400', 'Chưa tải được danh sách');
        showTableMessage(`
            <p class="text-rose-700 font-semibold mb-1">Không tải được danh sách học sinh hoặc bộ đề mục. Tạm khóa chấm và lưu.</p>
            <p class="mb-3">${escapeHtml(err.message)}</p>
            <button type="button" id="btnRetryRoster" class="bg-navy-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer">Thử lại</button>
        `);
        document.getElementById('btnRetryRoster').addEventListener('click', loadRoster);
        return;
    }

    appState.rosterLoaded = true;
    selectLeaderGroup();
    await openSheet(appState);
}

// Tổ trưởng mở sổ thì thấy ngay tổ của mình
function selectLeaderGroup() {
    const leaderId = appState.permissions?.leaderGroupId;
    if (leaderId === null || leaderId === undefined) return;
    const index = appState.groups.findIndex(g => sameGroup(g.id, leaderId));
    if (index === -1) return;
    appState.activeGroupIndex = index;
    document.getElementById('groupSelectorDesktop').value = String(index);
}

window.addEventListener('DOMContentLoaded', async () => {
    // Quyền sửa quyết định bảng nào được mở khóa (bảng luôn khóa cho tới khi biết quyền); máy chủ vẫn chặn mọi lần ghi sai quyền
    appState.permissions = await loadPermissions();
    // Chọn tuần/ngày trước để lần mở bảng đầu tiên đã đúng ngày
    await setupWeekPicker(appState);
    bindGlobalActions(appState);
    loadRoster();
});
