// Bảng chấm đang mở (một tổ, một ngày): tải từ DB, phủ bản nháp lên, theo dõi thay đổi
import { persistState, rosterStatus } from './config.js';
import { apiFetch } from './api.js';
import { renderActiveGroupMatrix, escapeHtml } from './renderer.js';
import * as drafts from './drafts.js';
import { setWeekPickerDisabled } from './weekPicker.js';
import { editRights, applyViewMode } from './permissions.js';

// saved*: dữ liệu đang có trong DB. expected*: dữ liệu DB mà người chấm đã dựa vào khi sửa.
let current = null; // { key, savedContent, savedSignature, savedNote, expected, expectedNote }
let requestId = 0;

// Cập nhật phần "dữ liệu đang có trong DB" của bảng đang mở
function applySaved(sheet, group, records) {
    const byStudent = new Map(records.map(r => [r.studentId, r]));
    sheet.savedContent = {};
    sheet.savedSignature = {};
    group.members.forEach(m => {
        sheet.savedContent[m.id] = drafts.contentOf(byStudent.get(m.id));
        sheet.savedSignature[m.id] = drafts.signatureOf(byStudent.get(m.id));
    });
    sheet.savedNote = drafts.sheetNoteOf(records, group.id);
    return byStudent;
}

// DB hiện tại có khác với dữ liệu người chấm đã dựa vào hay không
export function changedElsewhere(appState, records) {
    const group = activeGroup(appState);
    const byStudent = new Map(records.map(r => [r.studentId, r]));
    return drafts.sheetNoteOf(records, group.id) !== current.expectedNote
        || group.members.some(m => drafts.signatureOf(byStudent.get(m.id)) !== current.expected[m.id]);
}

const userId = () => document.body.dataset.userId;
const activeGroup = appState => appState.groups[appState.activeGroupIndex];

export function setDbStatus(color, text) {
    document.getElementById('dbStatusDot').className = `w-2 h-2 rounded-full ${color} inline-block`;
    document.getElementById('dbStatusText').textContent = text;
}

export function showTableMessage(html) {
    document.getElementById('matrixTable').innerHTML =
        `<tbody><tr><td class="px-4 py-10 text-center text-sm text-slate-600">${html}</td></tr></tbody>`;
    document.getElementById('groupStatsSummary').innerHTML = '';
}

export function setSheetEnabled(enabled) {
    ['btnSaveGroup', 'btnExportExcel', 'btnResetGroup', 'recordNote'].forEach(id => {
        document.getElementById(id).disabled = !enabled;
    });
}

// Khóa toàn bộ thao tác trong lúc đang lưu
export function setSaving(saving) {
    setSheetEnabled(!saving);
    ['recordDate', 'groupSelectorDesktop'].forEach(id => {
        document.getElementById(id).disabled = saving;
    });
    setWeekPickerDisabled(saving);
    document.getElementById('matrixTable').inert = saving;
}

export async function fetchRecords(date, groupId) {
    const query = new URLSearchParams({ date, groupId });
    const { res, data } = await apiFetch(`/api/evaluations?${query}`);
    if (!res.ok || !data?.success || !Array.isArray(data.records)) {
        throw new Error(data?.message || `Máy chủ báo lỗi (mã ${res.status}).`);
    }
    return data.records;
}

export function getSheet() {
    return current;
}

export async function openSheet(appState) {
    const thisRequest = ++requestId;
    const group = activeGroup(appState);
    const date = appState.date;
    const noteInput = document.getElementById('recordNote');

    // Khóa bảng cho tới khi biết dữ liệu đã lưu, tránh lưu bảng trống đè lên DB
    current = null;
    rosterStatus.ready = false;
    setSheetEnabled(false);
    noteInput.value = '';
    document.getElementById('activeGroupBadge').textContent = group.name;
    document.getElementById('memberCountDisplay').textContent = group.members.length;

    if (!date) {
        showTableMessage('Hãy chọn ngày chấm.');
        setDbStatus('bg-amber-400', 'Chưa chọn ngày');
        return;
    }

    showTableMessage('Đang tải điểm đã lưu...');
    setDbStatus('bg-amber-400', 'Đang tải điểm...');

    let records;
    try {
        records = await fetchRecords(date, group.id);
    } catch (err) {
        if (thisRequest !== requestId) return;
        console.error('Không tải được điểm:', err);
        setDbStatus('bg-rose-400', 'Chưa tải được điểm');
        showTableMessage(`
            <p class="text-rose-700 font-semibold mb-1">Không tải được điểm đã lưu. Tạm khóa chấm và lưu.</p>
            <p class="mb-3">${escapeHtml(err.message)}</p>
            <button type="button" id="btnRetrySheet" class="bg-navy-900 text-white text-xs font-semibold px-3 py-1.5 rounded-lg cursor-pointer">Thử lại</button>
        `);
        document.getElementById('btnRetrySheet').addEventListener('click', () => openSheet(appState));
        return;
    }
    if (thisRequest !== requestId) return; // người dùng đã chuyển sang bảng khác

    const sheet = { key: drafts.draftKey(userId(), date, group.id) };
    const byStudent = applySaved(sheet, group, records);

    // Bản nháp của tài khoản này, kể cả phần của học sinh vừa chuyển từ tổ khác sang
    const own = drafts.readDraft(sheet.key);
    const withoutOwn = group.members.map(m => m.id).filter(id => !own?.students[id]);
    const moved = drafts.takeMovedEdits(userId(), date, group, appState.groups, withoutOwn);
    const edits = {};
    group.members.forEach(m => {
        const entry = own?.students[m.id] || moved[m.id];
        if (entry && drafts.contentOf(entry) !== sheet.savedContent[m.id]) edits[m.id] = entry;
    });
    let noteEdit = own?.note && own.note.value.trim() !== sheet.savedNote ? own.note : null;

    // Chỉ hỏi về phần nháp mà DB đã thay đổi kể từ lúc sửa
    const conflicts = Object.keys(edits).filter(id => edits[id].base !== sheet.savedSignature[id]);
    const noteConflict = noteEdit !== null && noteEdit.base !== sheet.savedNote;
    if (conflicts.length || noteConflict) {
        const names = group.members.filter(m => conflicts.includes(m.id)).map(m => m.name);
        if (noteConflict) names.push('ghi chú');
        const discard = window.confirm(
            `${group.name}, ngày ${date}: DB đã thay đổi sau khi bạn tạo bản nháp (${names.join(', ')}).\n\n` +
            'OK: bỏ phần nháp này, dùng dữ liệu trong DB.\nHủy: tiếp tục với bản nháp.');
        if (discard) {
            conflicts.forEach(id => delete edits[id]);
            if (noteConflict) noteEdit = null;
        }
    }

    sheet.expected = {};
    drafts.stripOldCriteria(appState.criteria); // bỏ đề mục cũ của bảng trước
    group.members.forEach(m => {
        Object.assign(m, drafts.marksFromRecord(edits[m.id] || byStudent.get(m.id), appState.criteria));
        // Giữ "base" cũ của phần nháp, để lúc lưu vẫn được cảnh báo ghi đè
        sheet.expected[m.id] = edits[m.id] ? edits[m.id].base : sheet.savedSignature[m.id];
    });
    sheet.expectedNote = noteEdit ? noteEdit.base : sheet.savedNote;

    appState.note = noteEdit ? noteEdit.value : sheet.savedNote;
    noteInput.value = appState.note;
    persistState(appState);
    current = sheet;
    rosterStatus.ready = true;
    setSheetEnabled(true);
    renderActiveGroupMatrix(appState);
    applyViewMode(editRights(appState.permissions, group.id, date)); // khóa bảng nếu không có quyền sửa tổ và ngày này

    if (!sheetEdited(appState)) {
        setDbStatus('bg-emerald-400', records.length ? 'Đang xem điểm đã lưu' : 'Ngày này chưa có điểm đã lưu');
    }
}

// Gọi sau mỗi thay đổi: ghi hoặc xóa bản nháp. Trả về true nếu có thay đổi chưa lưu.
export function sheetEdited(appState) {
    if (!current) return false;
    const group = activeGroup(appState);
    const edits = {};
    group.members.forEach(m => {
        const entry = drafts.toEntry(m, appState.criteria);
        if (drafts.contentOf(entry) !== current.savedContent[m.id]) {
            edits[m.id] = { ...entry, base: current.expected[m.id] };
        } else {
            current.expected[m.id] = current.savedSignature[m.id];
        }
    });

    let noteEdit = null;
    if (appState.note.trim() !== current.savedNote) {
        noteEdit = { value: appState.note, base: current.expectedNote };
    } else {
        current.expectedNote = current.savedNote;
    }

    drafts.saveDraft(current.key, group.members.map(m => m.id), edits, noteEdit);

    const dirty = noteEdit !== null || Object.keys(edits).length > 0;
    setDbStatus(dirty ? 'bg-amber-400' : 'bg-emerald-400', dirty ? 'Có bản nháp chưa lưu' : 'Không có thay đổi chưa lưu');
    return dirty;
}

export function sheetSaved(appState, records) {
    const group = activeGroup(appState);
    applySaved(current, group, records);
    current.expected = { ...current.savedSignature };
    current.expectedNote = current.savedNote;
    drafts.saveDraft(current.key, group.members.map(m => m.id), {}, null);
}
