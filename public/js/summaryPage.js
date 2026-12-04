import { showToast } from './actions.js';
import { apiFetch } from './api.js';
import { todayInVietnam } from './config.js';
import { escapeHtml } from './renderer.js';
import {
    buildCalendar, pickYear, studyWeeks, defaultWeek, weekLabel, dayName, formatShort, weekdayIndex
} from './calendar.js';
import { summarizeWeek } from './weekSummary.js';
import { buildWeekWorkbook, trendText } from './excelSummary.js';
import { loadExcelJS, downloadWorkbook } from './excelLoader.js';

const $ = id => document.getElementById(id);
const state = { weeks: [], week: null, summary: null };

const TREND_CLASS = { better: 'text-emerald-700', worse: 'text-rose-700', same: 'text-slate-600' };

function showMessage(text) {
    const box = $('summaryMessage');
    box.textContent = text || '';
    box.classList.toggle('hidden', !text);
}

async function getJson(url) {
    const { res, data } = await apiFetch(url);
    if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không trả về dữ liệu.');
    return data;
}

async function loadWeeks() {
    const data = await getJson('/api/calendar');
    const year = pickYear(data.years, todayInVietnam());
    if (!year) return [];
    const calendar = buildCalendar({
        hk1Start: year.hk1_start,
        hk2Start: year.hk2_start,
        exceptions: data.days.map(d => ({ day: d.day, kind: d.kind }))
    });
    state.calendar = calendar;
    return studyWeeks(calendar);
}

const rangeUrl = week => `/api/summary/week?from=${week.start}&to=${week.end}`;

async function loadSummary(week) {
    const index = state.weeks.indexOf(week);
    const prev = index > 0 ? state.weeks[index - 1] : null;
    const [current, previous] = await Promise.all([
        getJson(rangeUrl(week)),
        prev ? getJson(rangeUrl(prev)) : Promise.resolve({ records: [] })
    ]);
    return summarizeWeek({
        days: week.days.map(d => ({ date: d.date, schoolDay: d.schoolDay })),
        students: current.students,
        groups: current.groups,
        records: current.records,
        prevRecords: previous.records
    });
}

function trendHtml(trend) {
    return `<span class="${TREND_CLASS[trend] || 'text-slate-400'}">${escapeHtml(trendText(trend))}</span>`;
}

function renderGroups(summary) {
    $('groupRows').innerHTML = summary.groups.map(g => `
        <tr class="border-t border-slate-200">
            <td class="px-3 py-2 font-bold">${g.position ?? '-'}</td>
            <td class="px-3 py-2">${escapeHtml(g.name)}</td>
            <td class="px-3 py-2 text-center">${g.gradedCount}</td>
            <td class="px-3 py-2 text-center">${g.avg ?? '-'}</td>
            <td class="px-3 py-2 text-center">${trendHtml(g.trend)}</td>
        </tr>`).join('') || '<tr><td colspan="5" class="px-3 py-4 text-center text-slate-500">Chưa có tổ nào.</td></tr>';
}

function renderStudents(summary) {
    const dayHead = summary.days.map(d => `
        <th class="px-2 py-2 text-center ${d.schoolDay ? '' : 'bg-slate-200 text-slate-500'}">
            ${dayName(weekdayIndex(d.date))}<div class="text-[11px] font-normal">${formatShort(d.date)}</div>
        </th>`).join('');
    $('studentHead').innerHTML = `
        <tr class="bg-slate-100 text-slate-700 text-xs">
            <th class="px-3 py-2 text-left">Học sinh</th>
            <th class="px-3 py-2 text-left">Tổ</th>
            ${dayHead}
            <th class="px-2 py-2 text-center">Số ngày chấm</th>
            <th class="px-2 py-2 text-center">Điểm trừ tuần</th>
            <th class="px-2 py-2 text-center">Xếp loại tuần</th>
            <th class="px-2 py-2 text-center">So tuần trước</th>
        </tr>`;

    const rows = summary.students.map(s => {
        const cells = summary.days.map(d => {
            const entry = s.cells[d.date];
            if (!entry) return `<td class="px-2 py-2 text-center ${d.schoolDay ? 'text-slate-300' : 'bg-slate-100 text-slate-300'}">${d.schoolDay ? '·' : ''}</td>`;
            return `<td class="px-1 py-1 text-center"><span title="${escapeHtml(entry.rank)}" class="inline-block min-w-8 px-1.5 py-0.5 rounded border text-xs font-bold ${entry.badgeClass}">${entry.penalty}</span></td>`;
        }).join('');
        const rank = s.badgeClass
            ? `<span class="inline-block px-2 py-0.5 rounded border text-xs font-bold ${s.badgeClass}">${escapeHtml(s.rank)}</span>`
            : `<span class="text-slate-400 text-xs">${escapeHtml(s.rank)}</span>`;
        return `
            <tr class="border-t border-slate-200">
                <td class="px-3 py-1.5 font-medium">${escapeHtml(s.name)}</td>
                <td class="px-3 py-1.5 text-slate-600">${escapeHtml(s.groupName)}</td>
                ${cells}
                <td class="px-2 py-1.5 text-center">${s.gradedDays}/${summary.schoolDayCount}</td>
                <td class="px-2 py-1.5 text-center font-bold">${s.total ?? '-'}</td>
                <td class="px-2 py-1.5 text-center">${rank}</td>
                <td class="px-2 py-1.5 text-center">${trendHtml(s.trend)}</td>
            </tr>`;
    }).join('');
    $('studentRows').innerHTML = rows || `<tr><td colspan="${summary.days.length + 6}" class="px-3 py-6 text-center text-slate-500">Chưa có học sinh nào.</td></tr>`;
}

async function showWeek(week) {
    state.week = week;
    showMessage('');
    $('btnExportWeek').disabled = true;
    try {
        const summary = await loadSummary(week);
        if (state.week !== week) return; // người dùng đã đổi sang tuần khác trong lúc tải
        state.summary = summary;
        renderGroups(summary);
        renderStudents(summary);
        if (!summary.hasData) showMessage('Tuần này chưa có bản chấm nào.');
        $('btnExportWeek').disabled = false;
    } catch (err) {
        console.error('Lỗi tải tổng kết tuần:', err);
        showMessage(`Không tải được tổng kết tuần: ${err.message}`);
    }
}

async function exportWeek() {
    if (!state.summary) return;
    const button = $('btnExportWeek');
    button.disabled = true;
    try {
        const ExcelJS = await loadExcelJS();
        const workbook = buildWeekWorkbook(ExcelJS, { weekTitle: weekLabel(state.week), summary: state.summary });
        await downloadWorkbook(workbook, `Tong_ket_tuan_${state.week.number}_HK${state.week.semester}_${state.week.start}.xlsx`);
        showToast('Đã xuất file Excel tổng kết tuần!', '📊');
    } catch (err) {
        console.error('Lỗi xuất Excel:', err);
        showToast(`Chưa xuất được Excel: ${err.message}`, '⚠️');
    } finally {
        button.disabled = false;
    }
}

async function init() {
    $('btnExportWeek').addEventListener('click', exportWeek);
    try {
        state.weeks = await loadWeeks();
    } catch (err) {
        showMessage(`Không tải được lịch năm học: ${err.message}`);
        return;
    }
    if (state.weeks.length === 0) {
        showMessage('Chưa có lịch năm học. Hãy nhờ admin nhập ở mục "Lịch năm học".');
        $('btnExportWeek').disabled = true;
        return;
    }
    const select = $('weekSelect');
    select.innerHTML = state.weeks.map(w => `<option value="${w.start}">${escapeHtml(weekLabel(w))}</option>`).join('');
    const first = defaultWeek(state.calendar, todayInVietnam());
    select.value = first.start;
    select.addEventListener('change', () => showWeek(state.weeks.find(w => w.start === select.value)));
    showWeek(first);
}

document.addEventListener('DOMContentLoaded', init);
