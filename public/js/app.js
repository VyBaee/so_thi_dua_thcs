import { loadState, syncRosterFromServer, rosterStatus } from './config.js';
import { renderActiveGroupMatrix, escapeHtml } from './renderer.js';
import { bindGlobalActions } from './actions.js';

export let appState = loadState();

function setDbStatus(color, text) {
    document.getElementById('dbStatusDot').className = `w-2 h-2 rounded-full ${color} inline-block`;
    document.getElementById('dbStatusText').textContent = text;
}

function showTableMessage(html) {
    document.getElementById('matrixTable').innerHTML =
        `<tbody><tr><td class="px-4 py-10 text-center text-sm text-slate-600">${html}</td></tr></tbody>`;
}

// Tải danh sách thật; chỉ mở khóa bảng và các nút khi thành công
async function loadRoster() {
    showTableMessage('Đang tải danh sách học sinh...');
    setDbStatus('bg-amber-400', 'Đang tải danh sách...');
    try {
        await syncRosterFromServer(appState);
    } catch (err) {
        console.error('Không thể tải danh sách học sinh:', err);
        setDbStatus('bg-rose-400', 'Chưa tải được danh sách');
        showTableMessage(`
            <p class="text-rose-700 font-semibold mb-1">Không tải được danh sách học sinh. Tạm khóa chấm và lưu.</p>
            <p class="mb-3">${escapeHtml(err.message)}</p>
            <button type="button" id="btnRetryRoster" class="bg-navy-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer">Thử lại</button>
        `);
        document.getElementById('btnRetryRoster').addEventListener('click', loadRoster);
        return;
    }

    rosterStatus.ready = true;
    ['btnSaveGroup', 'btnExportCsv', 'btnResetGroup'].forEach(id => {
        document.getElementById(id).disabled = false;
    });
    setDbStatus('bg-emerald-400', 'Đã tải danh sách từ Supabase');
    renderActiveGroupMatrix(appState);
}

window.addEventListener('DOMContentLoaded', () => {
    bindGlobalActions(appState);
    loadRoster();
});
