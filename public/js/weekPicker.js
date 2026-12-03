// Bộ chọn tuần + các nút thứ 2..chủ nhật ở trang chấm, thay cho ô chọn ngày.
// Chưa có lịch năm học (hoặc tải lỗi) thì giữ nguyên ô chọn ngày cũ để vẫn chấm được.
import { apiFetch } from './api.js';
import { todayInVietnam } from './config.js';
import { escapeHtml } from './renderer.js';
import {
    buildCalendar, pickYear, studyWeeks, findWeek, defaultWeek, defaultDay, weekLabel, dayName
} from './calendar.js';

const $ = id => document.getElementById(id);

async function loadCalendar() {
    const { res, data } = await apiFetch('/api/calendar');
    if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không trả về lịch năm học.');

    const year = pickYear(data.years, todayInVietnam());
    if (!year) return null;

    const calendar = buildCalendar({
        hk1Start: year.hk1_start,
        hk2Start: year.hk2_start,
        exceptions: data.days.map(d => ({ day: d.day, kind: d.kind }))
    });
    return studyWeeks(calendar).length ? calendar : null;
}

function chipHtml(day, selectedDate) {
    const short = day.weekday === 6 ? 'CN' : `T${day.weekday + 2}`;
    const selected = day.date === selectedDate;
    const classes = selected
        ? 'bg-emerald-600 text-white border-emerald-400'
        : day.schoolDay
            ? 'bg-navy-800 text-white border-slate-600 hover:bg-navy-900'
            : 'bg-navy-800 text-slate-500 border-slate-700 hover:text-slate-300';
    const title = `${dayName(day.weekday)} ${day.date.slice(8, 10)}/${day.date.slice(5, 7)}${day.schoolDay ? '' : day.kind === 'off' ? ' (nghỉ)' : ' (không học)'}`;

    return `<button type="button" data-chip-date="${day.date}" title="${escapeHtml(title)}" class="px-2 py-1 rounded-md border text-xs font-semibold cursor-pointer transition ${classes}"><span>${short}</span><span class="hidden sm:inline text-[10px] font-normal"> ${day.date.slice(8, 10)}</span></button>`;
}

// Trả về true nếu đã chuyển sang chọn theo tuần, false nếu giữ ô chọn ngày
export async function setupWeekPicker(appState) {
    let calendar;
    try {
        calendar = await loadCalendar();
    } catch (err) {
        console.error('Không tải được lịch năm học, dùng ô chọn ngày:', err);
        return false;
    }
    if (!calendar) return false;

    const today = todayInVietnam();
    const dateInput = $('recordDate');
    const weeks = studyWeeks(calendar);

    // Ngày đang chọn thuộc tuần học nào thì mở tuần đó; không thì mở tuần hiện tại
    let week = findWeek(calendar, appState.date) || defaultWeek(calendar, today);
    if (appState.date < week.start || appState.date > week.end) appState.date = defaultDay(week, today);
    dateInput.value = appState.date;

    const select = $('weekSelect');
    select.innerHTML = weeks
        .map(w => `<option value="${w.start}">${escapeHtml(weekLabel(w))}</option>`)
        .join('');

    const render = () => {
        select.value = week.start;
        $('dayChips').innerHTML = week.days.map(d => chipHtml(d, appState.date)).join('');
    };

    // Đổi ngày bằng cách báo cho ô ngày (ẩn) như khi người dùng tự đổi, để mọi xử lý cũ vẫn chạy
    const chooseDate = (date) => {
        dateInput.value = date;
        dateInput.dispatchEvent(new Event('change'));
        render();
    };

    select.addEventListener('change', () => {
        week = weeks.find(w => w.start === select.value) || week;
        chooseDate(defaultDay(week, today));
    });

    $('dayChips').addEventListener('click', (e) => {
        const chip = e.target.closest('button[data-chip-date]');
        if (chip && chip.dataset.chipDate !== appState.date) chooseDate(chip.dataset.chipDate);
    });

    $('datePicker').classList.add('hidden');
    $('weekPicker').classList.remove('hidden');
    $('weekPicker').classList.add('flex');
    render();
    return true;
}

// Khóa/mở bộ chọn tuần cùng lúc với phần còn lại khi đang lưu
export function setWeekPickerDisabled(disabled) {
    const picker = $('weekPicker');
    if (!picker) return;
    $('weekSelect').disabled = disabled;
    picker.querySelectorAll('button').forEach(b => { b.disabled = disabled; });
}
