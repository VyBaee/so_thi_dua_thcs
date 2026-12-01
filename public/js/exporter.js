import { persistState, rosterStatus } from './config.js';
import { apiFetch } from './api.js';
import { fetchRecords, getSheet, openSheet, sheetSaved, changedElsewhere, setSaving, setDbStatus } from './sheet.js';
import { toEntry } from './drafts.js';
import { evaluateMember, findDecimalScores } from './evaluator.js';
import { showToast } from './actions.js';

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
    const withDecimals = group.members.filter(m => findDecimalScores(m.scoreNumber).length > 0);
    if (withDecimals.length > 0) {
        showToast(`Chưa lưu: chỉ nhận điểm nguyên. Hãy sửa điểm của ${withDecimals.map(m => m.name).join(', ')}.`, '⚠️');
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
        setDbStatus('bg-emerald-400', `Đã lưu ${group.name} lúc ${new Date().toLocaleTimeString('vi-VN', {hour: '2-digit', minute:'2-digit'})}`);
        showToast(data.message, '✅');
    } catch (err) {
        fail(`${err.message || 'Không kết nối được máy chủ.'} Bản nháp vẫn còn trên trình duyệt này.`);
    } finally {
        setSaving(false);
        if (reload) openSheet(appState);
    }
}

export function exportCurrentGroupCSV(appState) {
    const group = appState.groups[appState.activeGroupIndex];
    const criteria = appState.criteria;
    const members = group.members;
    const dateVal = document.getElementById('recordDate').value || '';
    const noteVal = document.getElementById('recordNote').value.trim();

    let csv = '\uFEFF'; // UTF-8 BOM cho Excel tiếng Việt
    csv += `"SỔ CHẤM THI ĐUA - ${group.name.toUpperCase()}","Ngày: ${dateVal}","${noteVal}"\n\n`;

    const headerRow = ['"Đề mục thi đua"', ...members.map(m => `"${m.name.replace(/"/g, '""')}"`)];
    csv += headerRow.join(',') + '\n';

    csv += '"--- NHÓM 1: ĐIỂM TRỪ ---"\n';
    criteria.minus.forEach(item => {
        const row = [
            `"${item.label.replace(/"/g, '""')}"`,
            ...members.map(m => (m.minusChecked && m.minusChecked[item.id]) ? '"X"' : '""')
        ];
        csv += row.join(',') + '\n';
    });

    csv += '"--- NHÓM 2: ĐIỂM CỘNG ---"\n';
    criteria.plus.forEach(item => {
        const row = [
            `"${item.label.replace(/"/g, '""')}"`,
            ...members.map(m => (m.plusChecked && m.plusChecked[item.id]) ? '"X"' : '""')
        ];
        csv += row.join(',') + '\n';
    });

    csv += '"--- NHÓM 3: DÒNG GHI SỐ (0-10) ---"\n';
    const numRow = [
        `"${criteria.numberLabel.replace(/"/g, '""')}"`,
        ...members.map(m => (m.scoreNumber !== undefined && String(m.scoreNumber).trim() !== '') ? `"${String(m.scoreNumber).trim().replace(/"/g, '""')}"` : '""')
    ];
    csv += numRow.join(',') + '\n\n';

    const rankRow = [
        '"XẾP LOẠI THI ĐUA"',
        ...members.map(m => `"${evaluateMember(m, criteria).rank}"`)
    ];
    csv += rankRow.join(',') + '\n';

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `So_Thi_Dua_${group.name.replace(/\s+/g, '_')}_${dateVal}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast(`Đã xuất file Excel (.csv) cho ${group.name}!`, '📊');
}