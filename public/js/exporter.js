import { persistState } from './config.js';
import { evaluateMember } from './evaluator.js';
import { showToast } from './actions.js';

let lastSavedPayloadStr = '';

export async function saveCurrentGroupToDB(appState) {
    persistState(appState);
    const group = appState.groups[appState.activeGroupIndex];
    const criteria = appState.criteria;
    const dateVal = document.getElementById('recordDate').value || new Date().toISOString().split('T')[0];
    const noteVal = document.getElementById('recordNote').value.trim();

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

    lastSavedPayloadStr = JSON.stringify(payload, null, 2);

    const dot = document.getElementById('dbStatusDot');
    const txt = document.getElementById('dbStatusText');
    dot.className = 'w-2 h-2 rounded-full bg-amber-400 inline-block animate-ping';
    txt.textContent = 'Đang gửi tới Node.js API...';

    // Gọi API Backend Node.js
    try {
        const res = await fetch('/api/evaluations', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: lastSavedPayloadStr
        });
        const result = await res.json();
        dot.className = 'w-2 h-2 rounded-full bg-emerald-400 inline-block';
        txt.textContent = result.message || `Đã lưu ${group.name} lúc ${new Date().toLocaleTimeString('vi-VN', {hour: '2-digit', minute:'2-digit'})}`;
    } catch (err) {
        dot.className = 'w-2 h-2 rounded-full bg-rose-400 inline-block';
        txt.textContent = 'Lỗi kết nối Server (Đã lưu tạm LocalStorage)';
    }

    // Hiển thị Modal xem trước JSON Payload
    document.getElementById('jsonPayloadViewer').textContent = lastSavedPayloadStr;
    const modal = document.getElementById('apiPayloadModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

export function copyPayloadText() {
    const textarea = document.createElement('textarea');
    textarea.value = lastSavedPayloadStr;
    document.body.appendChild(textarea);
    textarea.select();
    try {
        document.execCommand('copy');
        showToast('Đã copy JSON chuẩn cho Node.js Backend!', '📋');
    } catch (e) {
        showToast('Không thể copy tự động.', '⚠️');
    }
    document.body.removeChild(textarea);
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