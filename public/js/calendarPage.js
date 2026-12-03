import { showToast } from './actions.js';
import { escapeHtml } from './renderer.js';
import { apiFetch } from './api.js';
import { todayInVietnam } from './config.js';
import { buildCalendar, pickYear, weekLabel, formatShort, formatFull, dayName } from './calendar.js';

const today = todayInVietnam();

// Trạng thái trang: năm học đang xem, các ngày nghỉ/học bù, các ngày đã có bản chấm
const state = { years: [], days: new Map(), gradedDays: new Set(), yearId: null };

const $ = id => document.getElementById(id);
const NEW_YEAR = 'new';

async function callApi(url, method, body, failMessage) {
    try {
        const { res, data } = await apiFetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        if (res.ok && data?.success) return data;
        showToast(data?.message || failMessage, '⚠️');
    } catch (err) {
        showToast(`${failMessage} Hãy kiểm tra kết nối.`, '⚠️');
    }
    return null;
}

function currentYear() {
    return state.years.find(y => y.id === state.yearId) || null;
}

function suggestedYearName() {
    const now = new Date();
    const start = now.getMonth() >= 5 ? now.getFullYear() : now.getFullYear() - 1; // từ tháng 6 tính là năm học mới
    return `${start}-${start + 1}`;
}

function renderYearForm() {
    const year = currentYear();
    $('yearSelect').innerHTML = state.years
        .map(y => `<option value="${y.id}"${y.id === state.yearId ? ' selected' : ''}>${escapeHtml(y.name)}</option>`)
        .join('') + `<option value="${NEW_YEAR}"${state.yearId === NEW_YEAR ? ' selected' : ''}>+ Năm học mới</option>`;

    $('yearName').value = year ? year.name : suggestedYearName();
    $('hk1Start').value = year ? year.hk1_start : '';
    $('hk2Start').value = year?.hk2_start || '';
    $('btnDeleteYear').classList.toggle('hidden', !year);
}

function dayButton(day) {
    const isWeekend = day.weekday >= 5;
    const label = `${dayName(day.weekday).replace('Thứ ', 'T').replace('Chủ nhật', 'CN')} ${day.date.slice(8, 10)}`;
    let classes;
    let title;

    if (day.schoolDay && !isWeekend) {
        classes = 'bg-emerald-600 text-white hover:bg-emerald-500';
        title = 'Ngày học. Bấm để đánh dấu nghỉ.';
    } else if (day.schoolDay) {
        classes = 'bg-amber-300 text-amber-900 hover:bg-amber-200';
        title = 'Học bù. Bấm để bỏ học bù.';
    } else if (isWeekend) {
        classes = 'bg-slate-200 text-slate-500 hover:bg-slate-300';
        title = 'Không học. Bấm để đánh dấu học bù.';
    } else {
        classes = 'bg-rose-300 text-rose-900 hover:bg-rose-200';
        title = 'Nghỉ. Bấm để bỏ đánh dấu nghỉ.';
    }

    return `<button type="button" data-day="${day.date}" data-weekday="${day.weekday}" title="${title}" class="px-2 py-1 rounded text-xs font-semibold cursor-pointer transition ${classes}">${label}</button>`;
}

function renderWeeks(calendar) {
    if (calendar.weeks.length === 0) {
        $('weekList').innerHTML = '<div class="text-center py-8 text-slate-500 text-sm">Nhập ngày bắt đầu học kỳ I và bấm Lưu năm học để xem lịch.</div>';
        return;
    }

    $('weekList').innerHTML = calendar.weeks.map(week => {
        const range = `${formatShort(week.start)} – ${formatShort(week.end)}`;
        const label = week.number === null
            ? '<span class="text-slate-400 italic">Tuần nghỉ (không đánh số)</span>'
            : `<span class="font-bold text-navy-900">${escapeHtml(weekLabel(week).split(' · ')[0])}</span>`;

        const ended = week.end < today;
        const noData = week.number !== null && ended && !week.days.some(d => state.gradedDays.has(d.date));
        const note = noData ? '<span class="text-xs text-amber-700 font-medium">Chưa có bản chấm nào</span>' : '';

        return `
            <div class="flex flex-wrap items-center gap-x-3 gap-y-1 border border-slate-200 rounded-lg px-3 py-2 ${week.number === null ? 'bg-slate-50' : 'bg-white'}">
                <div class="w-56 text-sm">${label}<div class="text-xs text-slate-500">${range}</div></div>
                <div class="flex flex-wrap gap-1">${week.days.map(dayButton).join('')}</div>
                <button type="button" data-week-off="${week.start}" class="text-xs font-semibold text-rose-700 border border-rose-300 hover:bg-rose-50 px-2 py-1 rounded cursor-pointer">Nghỉ cả tuần</button>
                ${note}
            </div>`;
    }).join('');
}

function render() {
    renderYearForm();
    const year = currentYear();
    if (!year) {
        $('semesterSummary').innerHTML = '';
        $('calendarProblems').innerHTML = '';
        renderWeeks({ weeks: [] });
        return;
    }

    const calendar = buildCalendar({
        hk1Start: year.hk1_start,
        hk2Start: year.hk2_start,
        exceptions: [...state.days].map(([day, kind]) => ({ day, kind }))
    });

    const summary = [1, 2].map(n => {
        const s = calendar.semesters[n];
        if (!s) return `<div>Học kỳ ${n === 1 ? 'I' : 'II'}: <span class="text-slate-400">chưa có</span></div>`;
        return `<div>Học kỳ ${n === 1 ? 'I' : 'II'}: <strong>${formatFull(s.start)}</strong> đến <strong>${s.end ? formatFull(s.end) : '?'}</strong> (${s.weeksCounted}/${s.weeksNeeded} tuần học)</div>`;
    });
    $('semesterSummary').innerHTML = summary.join('');
    $('calendarProblems').innerHTML = calendar.problems.map(p => `<li>${escapeHtml(p)}</li>`).join('');
    renderWeeks(calendar);
}

async function loadCalendar() {
    const { res, data } = await apiFetch('/api/calendar');
    if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không trả về lịch năm học.');

    state.years = data.years;
    state.days = new Map(data.days.map(d => [d.day, d.kind]));
    state.gradedDays = new Set(data.gradedDays);
    if (!state.yearId || !state.years.some(y => y.id === state.yearId)) {
        state.yearId = pickYear(state.years, today)?.id || NEW_YEAR;
    }
}

// Lưu các ngày nghỉ/học bù lên server rồi mới cập nhật màn hình
async function changeDays(days, kind) {
    const data = await callApi('/api/calendar/days', 'PUT', { days, kind }, 'Không thể lưu ngày nghỉ.');
    if (!data) return;
    days.forEach(day => (kind === null ? state.days.delete(day) : state.days.set(day, kind)));
    render();
}

function bindEvents() {
    $('yearSelect').addEventListener('change', (e) => {
        state.yearId = e.target.value;
        render();
    });

    $('btnSaveYear').addEventListener('click', async () => {
        const year = currentYear();
        const data = await callApi('/api/calendar/year', 'PUT', {
            id: year?.id,
            name: $('yearName').value,
            hk1_start: $('hk1Start').value,
            hk2_start: $('hk2Start').value
        }, 'Không thể lưu năm học.');
        if (!data) return;

        showToast('Đã lưu năm học.', '✅');
        state.yearId = data.year.id;
        await loadCalendar();
        render();
    });

    $('btnDeleteYear').addEventListener('click', async () => {
        const year = currentYear();
        if (!year || !window.confirm(`Xóa năm học "${year.name}"?\n\nBản chấm điểm không bị xóa. Các ngày nghỉ và học bù đã đánh dấu vẫn được giữ.`)) return;

        const data = await callApi(`/api/calendar/year/${year.id}`, 'DELETE', null, 'Không thể xóa năm học.');
        if (!data) return;
        state.yearId = null;
        await loadCalendar();
        render();
    });

    $('weekList').addEventListener('click', async (e) => {
        const dayBtn = e.target.closest('button[data-day]');
        if (dayBtn) {
            const day = dayBtn.dataset.day;
            const isWeekend = Number(dayBtn.dataset.weekday) >= 5;
            const marked = state.days.get(day);
            // Ngày thường: nghỉ <-> không. Cuối tuần: học bù <-> không.
            await changeDays([day], marked ? null : (isWeekend ? 'makeup' : 'off'));
            return;
        }

        const weekBtn = e.target.closest('button[data-week-off]');
        if (weekBtn) {
            const start = weekBtn.dataset.weekOff;
            const weekdays = [0, 1, 2, 3, 4].map(i => new Date(Date.parse(`${start}T00:00:00Z`) + i * 86400000).toISOString().slice(0, 10));
            const allOff = weekdays.every(d => state.days.get(d) === 'off');
            await changeDays(weekdays, allOff ? null : 'off'); // bấm lần nữa để bỏ nghỉ cả tuần
        }
    });
}

window.addEventListener('DOMContentLoaded', async () => {
    bindEvents();
    try {
        await loadCalendar();
        render();
    } catch (err) {
        console.error('Không thể tải lịch năm học:', err);
        $('weekList').innerHTML = `<div class="bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-sm text-center">Lỗi tải lịch năm học: ${escapeHtml(err.message)}</div>`;
    }
});
