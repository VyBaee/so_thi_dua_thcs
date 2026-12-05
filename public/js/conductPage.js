import { showToast } from './actions.js';
import { apiFetch } from './api.js';
import { todayInVietnam } from './config.js';
import { escapeHtml } from './renderer.js';
import { buildCalendar, pickYear, formatShort } from './calendar.js';
import { summarizePeriod, periodColumns, PERIOD_LABELS, NOT_GRADED } from './periodSummary.js';
import { buildConductWorkbook } from './excelConduct.js';
import { loadExcelJS, downloadWorkbook } from './excelLoader.js';

const RANKS = ['Tốt', 'Tốt nhắc nhở', 'Khá', 'Khá nhắc nhở', 'Trung bình', 'Yếu', 'Kém'];
const $ = id => document.getElementById(id);

const state = {
    years: [], days: [], year: null, calendar: null,
    period: 'hk1', summary: null,
    saved: new Map(),  // studentId -> { finalRank, note } đã lưu trên máy chủ
    draft: new Map()   // studentId -> { finalRank, note } đang sửa trên màn hình
};
let loadToken = 0;

function showMessage(text) {
    const box = $('conductMessage');
    box.textContent = text || '';
    box.classList.toggle('hidden', !text);
}

async function getJson(url) {
    const { res, data } = await apiFetch(url);
    if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không trả về dữ liệu.');
    return data;
}

const sameEntry = (a, b) => (a?.finalRank || '') === (b?.finalRank || '') && (a?.note || '') === (b?.note || '');

function dirtyIds() {
    const ids = new Set([...state.saved.keys(), ...state.draft.keys()]);
    return [...ids].filter(id => !sameEntry(state.saved.get(id), state.draft.get(id)));
}

function refreshButtons() {
    const ready = Boolean(state.summary);
    $('btnSaveConduct').disabled = !ready || dirtyIds().length === 0;
    $('btnFillSuggested').disabled = !ready;
    $('btnExportConduct').disabled = !ready;
}

function renderTable() {
    const { columns, students } = state.summary;
    const narrow = columns.length > 4;
    const head = columns.map(c => `<th class="${narrow ? 'px-1' : 'px-2'} py-2 text-center">${escapeHtml(c.label)}</th>`).join('');
    $('conductHead').innerHTML = `
        <tr class="bg-slate-100 text-slate-700 text-xs">
            <th class="px-3 py-2 text-left">Học sinh</th>
            <th class="px-3 py-2 text-left">Tổ</th>
            ${head}
            <th class="px-2 py-2 text-center">Số ngày chấm</th>
            <th class="px-2 py-2 text-center">Tổng điểm trừ</th>
            <th class="px-2 py-2 text-center">Gợi ý</th>
            <th class="px-2 py-2 text-left">Hạnh kiểm chốt</th>
            <th class="px-2 py-2 text-left">Ghi chú</th>
        </tr>`;

    $('conductRows').innerHTML = students.map(s => {
        const cells = s.cells.map(v => `<td class="${narrow ? 'px-1' : 'px-2'} py-1.5 text-center text-xs ${v === null ? 'text-slate-300' : ''}">${v === null ? '·' : v}</td>`).join('');
        const suggested = s.badgeClass
            ? `<span class="inline-block px-2 py-0.5 rounded border text-xs font-bold ${s.badgeClass}">${escapeHtml(s.suggested)}</span>`
            : `<span class="text-slate-400 text-xs">${NOT_GRADED}</span>`;
        const options = ['<option value="">Chưa chốt</option>', ...RANKS.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`)].join('');
        return `
            <tr class="border-t border-slate-200" data-student="${escapeHtml(s.id)}">
                <td class="px-3 py-1.5 font-medium whitespace-nowrap">${escapeHtml(s.name)}</td>
                <td class="px-3 py-1.5 text-slate-600 whitespace-nowrap">${escapeHtml(s.groupName)}</td>
                ${cells}
                <td class="px-2 py-1.5 text-center">${s.gradedDays}</td>
                <td class="px-2 py-1.5 text-center font-bold">${s.total ?? '-'}</td>
                <td class="px-2 py-1.5 text-center">${suggested}</td>
                <td class="px-2 py-1.5 whitespace-nowrap">
                    <select data-final class="border border-slate-300 rounded-lg px-2 py-1 text-sm bg-white cursor-pointer">${options}</select>
                    <span data-differs class="text-[11px] text-amber-700 font-semibold"></span>
                </td>
                <td class="px-2 py-1.5"><input data-note type="text" maxlength="200" class="border border-slate-300 rounded-lg px-2 py-1 text-sm w-48"></td>
            </tr>`;
    }).join('') || `<tr><td colspan="${columns.length + 7}" class="px-3 py-6 text-center text-slate-500">Chưa có học sinh nào.</td></tr>`;

    syncInputs();
}

function syncRow(row) {
    const id = row.dataset.student;
    const student = state.summary.students.find(s => s.id === id);
    const entry = state.draft.get(id);
    row.querySelector('[data-final]').value = entry?.finalRank || '';
    const noteInput = row.querySelector('[data-note]');
    if (document.activeElement !== noteInput) noteInput.value = entry?.note || ''; // đang gõ thì không ghi đè
    const differs = entry?.finalRank && student.suggested !== NOT_GRADED && entry.finalRank !== student.suggested;
    row.querySelector('[data-differs]').textContent = differs ? 'khác gợi ý' : '';
}

function syncInputs() {
    $('conductRows').querySelectorAll('tr[data-student]').forEach(syncRow);
    refreshButtons();
}

function updateDraft(row) {
    const id = row.dataset.student;
    const finalRank = row.querySelector('[data-final]').value;
    const note = row.querySelector('[data-note]').value.trim();
    if (!finalRank && !note) state.draft.delete(id);
    else state.draft.set(id, { finalRank, note });
    syncRow(row);
    refreshButtons();
}

function describePeriod(pc) {
    const label = state.period === 'year' ? `${PERIOD_LABELS.year} ${state.year.name}` : `${PERIOD_LABELS[state.period]} (${state.year.name})`;
    $('conductPeriodInfo').textContent = `${label}: từ ${formatShort(pc.from)} đến ${formatShort(pc.to)}.`;
}

async function load() {
    const token = ++loadToken;
    state.summary = null;
    state.saved = new Map();
    state.draft = new Map();
    $('conductRows').innerHTML = '';
    $('conductHead').innerHTML = '';
    $('conductPeriodInfo').textContent = '';
    showMessage('');
    refreshButtons();

    const pc = periodColumns(state.calendar, state.period);
    if (!pc) {
        showMessage(`${PERIOD_LABELS[state.period]} chưa có tuần học nào trong lịch năm học.`);
        return;
    }
    try {
        const [data, conduct] = await Promise.all([
            getJson(`/api/summary/period?from=${pc.from}&to=${pc.to}`),
            getJson(`/api/conduct?yearId=${encodeURIComponent(state.year.id)}&period=${state.period}`)
        ]);
        if (token !== loadToken) return; // đã đổi năm học hoặc kỳ trong lúc tải

        state.summary = summarizePeriod({ columns: pc.columns, students: data.students, groups: data.groups, records: data.records });
        for (const r of conduct.results) {
            state.saved.set(r.studentId, { finalRank: r.finalRank, note: r.note });
            state.draft.set(r.studentId, { finalRank: r.finalRank, note: r.note });
        }
        describePeriod(pc);
        if (!state.summary.hasData) showMessage('Kỳ này chưa có bản chấm nào.');
        renderTable();
    } catch (err) {
        if (token !== loadToken) return;
        console.error('Lỗi tải hạnh kiểm:', err);
        showMessage(`Không tải được dữ liệu: ${err.message}`);
    }
}

function fillSuggested() {
    let filled = 0;
    for (const s of state.summary.students) {
        if (s.suggested === NOT_GRADED || state.draft.get(s.id)?.finalRank) continue;
        state.draft.set(s.id, { finalRank: s.suggested, note: state.draft.get(s.id)?.note || '' });
        filled += 1;
    }
    syncInputs();
    showToast(filled ? `Đã điền ${filled} ô theo gợi ý. Bấm "Lưu hạnh kiểm" để chốt.` : 'Không còn ô trống nào có gợi ý.', filled ? '✅' : 'ℹ️');
}

async function save() {
    const ids = dirtyIds();
    const items = ids.map(id => {
        const entry = state.draft.get(id);
        return { studentId: id, finalRank: entry?.finalRank || null, note: entry?.note || '' };
    });
    const orphan = items.find(i => !i.finalRank && i.note);
    if (orphan) {
        const name = state.summary.students.find(s => s.id === orphan.studentId)?.name;
        showToast(`Hãy chọn hạnh kiểm cho ${name} hoặc xóa ghi chú.`, '⚠️');
        return;
    }

    const button = $('btnSaveConduct');
    button.disabled = true;
    try {
        const { res, data } = await apiFetch('/api/conduct', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ yearId: state.year.id, period: state.period, items })
        });
        if (!res.ok || !data?.success) {
            showToast(data?.message || 'Không lưu được hạnh kiểm.', '⚠️');
            return;
        }
        for (const i of items) {
            if (i.finalRank) state.saved.set(i.studentId, { finalRank: i.finalRank, note: i.note });
            else { state.saved.delete(i.studentId); state.draft.delete(i.studentId); }
        }
        showToast(`Đã lưu hạnh kiểm (${data.saved} chốt, ${data.cleared} bỏ chốt).`, '✅');
    } catch (err) {
        showToast('Không lưu được hạnh kiểm. Hãy kiểm tra kết nối.', '⚠️');
    } finally {
        syncInputs();
    }
}

async function exportExcel() {
    const button = $('btnExportConduct');
    button.disabled = true;
    try {
        const ExcelJS = await loadExcelJS();
        const title = `${PERIOD_LABELS[state.period]} ${state.year.name}`;
        const workbook = buildConductWorkbook(ExcelJS, { title, summary: state.summary, finals: state.draft });
        await downloadWorkbook(workbook, `Hanh_kiem_${state.period}_${state.year.name.replace(/[^\p{L}\p{N}-]+/gu, '_')}.xlsx`);
        showToast('Đã xuất file Excel hạnh kiểm!', '📊');
    } catch (err) {
        console.error('Lỗi xuất Excel:', err);
        showToast(`Chưa xuất được Excel: ${err.message}`, '⚠️');
    } finally {
        refreshButtons();
    }
}

function chooseYear(id) {
    state.year = state.years.find(y => y.id === id);
    state.calendar = buildCalendar({
        hk1Start: state.year.hk1_start,
        hk2Start: state.year.hk2_start,
        exceptions: state.days.map(d => ({ day: d.day, kind: d.kind }))
    });
}

function confirmDiscard() {
    return dirtyIds().length === 0 || window.confirm('Có hạnh kiểm chưa lưu. Bỏ các thay đổi này?');
}

async function init() {
    try {
        const data = await getJson('/api/calendar');
        state.years = data.years;
        state.days = data.days;
    } catch (err) {
        showMessage(`Không tải được lịch năm học: ${err.message}`);
        return;
    }
    if (state.years.length === 0) {
        showMessage('Chưa có lịch năm học. Hãy nhờ admin nhập ở mục "Lịch năm học".');
        return;
    }

    const yearSelect = $('yearSelect');
    yearSelect.innerHTML = state.years.map(y => `<option value="${escapeHtml(y.id)}">${escapeHtml(y.name)}</option>`).join('');
    const first = pickYear(state.years, todayInVietnam());
    yearSelect.value = first.id;
    chooseYear(first.id);

    let currentYearId = first.id;
    let currentPeriod = state.period;
    yearSelect.addEventListener('change', () => {
        if (!confirmDiscard()) { yearSelect.value = currentYearId; return; }
        currentYearId = yearSelect.value;
        chooseYear(currentYearId);
        load();
    });
    $('periodSelect').addEventListener('change', event => {
        if (!confirmDiscard()) { event.target.value = currentPeriod; return; }
        currentPeriod = state.period = event.target.value;
        load();
    });

    const rows = $('conductRows');
    rows.addEventListener('change', event => { const row = event.target.closest('tr[data-student]'); if (row) updateDraft(row); });
    rows.addEventListener('input', event => { if (event.target.matches('[data-note]')) updateDraft(event.target.closest('tr[data-student]')); });
    $('btnFillSuggested').addEventListener('click', fillSuggested);
    $('btnSaveConduct').addEventListener('click', save);
    $('btnExportConduct').addEventListener('click', exportExcel);
    window.addEventListener('beforeunload', event => { if (dirtyIds().length > 0) event.preventDefault(); });

    load();
}

document.addEventListener('DOMContentLoaded', init);
