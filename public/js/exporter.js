import { persistState, hasMarks } from './config.js';
import { evaluateMember } from './evaluator.js';
import { showToast } from './actions.js';

export async function saveCurrentGroupToDB(appState) {
    persistState(appState);
    const group = appState.groups[appState.activeGroupIndex];
    const criteria = appState.criteria;
    const dateVal = document.getElementById('recordDate').value;
    const noteVal = document.getElementById('recordNote').value.trim();

    if (!dateVal) {
        showToast('Hãy chọn ngày chấm trước khi lưu.', '⚠️');
        return;
    }
    if (group.members.length === 0) {
        showToast(`${group.name} chưa có học sinh nào để lưu.`, '⚠️');
        return;
    }
    if (group.draftDate && group.draftDate !== dateVal && group.members.some(hasMarks)) {
        const ok = window.confirm(`Dấu chấm của ${group.name} được nhập khi đang chọn ngày ${group.draftDate}, nhưng bạn đang lưu cho ngày ${dateVal}.\n\nVẫn lưu cho ngày ${dateVal}?`);
        if (!ok) return;
    }

    const payload = {
        date: dateVal,
        note: noteVal,
        groupId: group.id,
        groupName: group.name,
        savedAt: new Date().toISOString(),
        members: group.members.map(m => {
            const ev = evaluateMember(m, criteria);
            const minusList = criteria.minus
                .filter(c => m.minusChecked && m.minusChecked[c.id])
                .map(c => c.label);
            const plusList = criteria.plus
                .filter(c => m.plusChecked && m.plusChecked[c.id])
                .map(c => c.label);

            return {
                memberId: m.id,
                memberName: m.name,
                rank: ev.rank,
                penaltyScore: ev.finalScore,
                minusViolations: minusList,
                plusAchievements: plusList,
                scoreRawInput: m.scoreNumber ? String(m.scoreNumber).trim() : null,
                scoresList: ev.parsedScores,
                scoreNetPenaltyDelta: ev.numberNetDelta
            };
        })
    };

    const btn = document.getElementById('btnSaveGroup');
    const dot = document.getElementById('dbStatusDot');
    const txt = document.getElementById('dbStatusText');
    btn.disabled = true;
    dot.className = 'w-2 h-2 rounded-full bg-amber-400 inline-block animate-ping';
    txt.textContent = 'Đang lưu...';

    const fail = (message) => {
        dot.className = 'w-2 h-2 rounded-full bg-rose-400 inline-block';
        txt.textContent = 'Chưa lưu được';
        showToast(`Chưa lưu được: ${message}`, '⚠️');
    };

    try {
        const res = await fetch('/api/evaluations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const result = await res.json().catch(() => null);

        // Chỉ báo thành công khi server xác nhận
        if (!res.ok || !result?.success) {
            fail(result?.message || `Máy chủ báo lỗi (mã ${res.status}).`);
            return;
        }

        group.draftDate = dateVal;
        persistState(appState);
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400 inline-block';
        txt.textContent = `Đã lưu ${group.name} lúc ${new Date().toLocaleTimeString('vi-VN', {hour: '2-digit', minute:'2-digit'})}`;
        showToast(result.message, '✅');
    } catch (err) {
        fail('Không kết nối được máy chủ. Bản nháp vẫn còn trên trình duyệt này.');
    } finally {
        btn.disabled = false;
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