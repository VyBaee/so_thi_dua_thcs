import { persistState, rosterStatus } from './config.js';
import { apiFetch } from './api.js';
import { fetchRecords, getSheet, openSheet, sheetSaved, changedElsewhere, setSaving, setDbStatus } from './sheet.js';
import { toEntry } from './drafts.js';
import { findInvalidScores } from './evaluator.js';
import { showToast } from './actions.js';
import { buildGroupWorkbook } from './excelSheet.js';

export async function saveCurrentGroupToDB(appState) {
    const sheet = getSheet();
    if (!rosterStatus.ready || !sheet) return;

    persistState(appState);
    const group = appState.groups[appState.activeGroupIndex];
    const criteria = appState.criteria;
    const date = appState.date;

    if (group.members.length === 0) {
        showToast(`${group.name} chưa có học sinh nào để lưu.`, '⚠️');
        return;
    }

    // Điểm và xếp loại do server tính lại
    const invalidMembers = group.members.filter(m => findInvalidScores(m.scoreNumber).length > 0);
    if (invalidMembers.length > 0) {
        showToast(`Chưa lưu: ô ghi số bị sai ở ${invalidMembers.map(m => m.name).join(', ')}.`, '⚠️');
        return;
    }

    const payload = {
        date,
        note: appState.note.trim(),
        groupId: group.id,
        members: group.members.map(m => ({ memberId: m.id, ...toEntry(m, criteria) }))
    };

    setSaving(true);
    setDbStatus('bg-amber-400 animate-ping', 'Đang lưu...');
    let reload = false;

    const fail = (message) => {
        setDbStatus('bg-rose-400', 'Chưa lưu được');
        showToast(`Chưa lưu được: ${message}`, '⚠️');
    };

    try {
        // Cảnh báo nếu máy khác đã lưu khác đi so với lúc mở bảng hoặc lúc tạo bản nháp
        if (changedElsewhere(appState, await fetchRecords(date, group.id))) {
            const overwrite = window.confirm(
                `Điểm ngày ${date} của ${group.name} trong DB đã được thay đổi từ nơi khác.\n\nOK: ghi đè bằng bảng đang chấm.\nHủy: không lưu và tải lại.`);
            if (!overwrite) {
                reload = true;
                return;
            }
        }

        const { res, data } = await apiFetch('/api/evaluations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        // Chỉ báo thành công khi server xác nhận
        if (!res.ok || !data?.success) {
            fail(data?.message || `Máy chủ báo lỗi (mã ${res.status}).`);
            return;
        }

        sheetSaved(appState, data.records);
        setDbStatus('bg-emerald-400', `Đã lưu ${group.name} lúc ${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`);
        showToast(data.message, '✅');
    } catch (err) {
        fail(`${err.message || 'Không kết nối được máy chủ.'} Bản nháp vẫn còn trên trình duyệt này.`);
    } finally {
        setSaving(false);
        if (reload) openSheet(appState);
    }
}

const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let exceljsPromise = null;

// Chỉ tải thư viện Excel khi lần đầu bấm xuất, để trang chấm không chậm đi
function loadExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!exceljsPromise) {
        exceljsPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = EXCELJS_URL;
            script.async = true;
            script.onload = () => (window.ExcelJS
                ? resolve(window.ExcelJS)
                : reject(new Error('Thư viện Excel không khởi động được.')));
            script.onerror = () => {
                exceljsPromise = null; // cho phép thử lại
                script.remove();
                reject(new Error('Không tải được thư viện xuất Excel. Hãy kiểm tra kết nối mạng.'));
            };
            document.head.appendChild(script);
        });
    }
    return exceljsPromise;
}

export async function exportCurrentGroupExcel(appState) {
    const group = appState.groups[appState.activeGroupIndex];
    if (group.members.length === 0) {
        showToast(`${group.name} chưa có học sinh nào để xuất.`, '⚠️');
        return;
    }

    const date = document.getElementById('recordDate').value || appState.date || '';
    const note = document.getElementById('recordNote').value.trim();
    const button = document.getElementById('btnExportExcel');
    button.disabled = true;

    try {
        const ExcelJS = await loadExcelJS();
        const workbook = buildGroupWorkbook(ExcelJS, { group, criteria: appState.criteria, date, note });
        const buffer = await workbook.xlsx.writeBuffer();

        const url = URL.createObjectURL(new Blob([buffer], { type: XLSX_MIME }));
        const link = document.createElement('a');
        link.href = url;
        link.download = `So_Thi_Dua_${group.name.replace(/\s+/g, '_')}_${date}.xlsx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 10000);

        showToast(`Đã xuất file Excel cho ${group.name}!`, '📊');
    } catch (err) {
        console.error('Lỗi xuất Excel:', err);
        showToast(`Chưa xuất được Excel: ${err.message}`, '⚠️');
    } finally {
        // Đang lưu lên DB thì bảng bị khóa: không mở nút lại
        if (!document.getElementById('matrixTable').inert) button.disabled = false;
    }
}
