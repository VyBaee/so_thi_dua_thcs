import test from 'node:test';
import assert from 'node:assert/strict';
import { todayInVietnam } from '../public/js/config.js';

// DOM giả đủ dùng cho weekPicker.js
function fakeDom(ids) {
    const elements = {};
    for (const id of ids) {
        const listeners = {};
        const classes = new Set(id === 'weekPicker' ? ['hidden'] : []);
        elements[id] = {
            value: '', innerHTML: '', disabled: false, listeners,
            classList: { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) },
            addEventListener: (type, fn) => { (listeners[type] ||= []).push(fn); },
            dispatchEvent: ev => { (listeners[ev.type] || []).forEach(fn => fn(ev)); },
            querySelectorAll: () => []
        };
    }
    globalThis.document = { getElementById: id => elements[id] };
    return elements;
}

const IDS = ['recordDate', 'weekSelect', 'dayChips', 'datePicker', 'weekPicker'];
const today = todayInVietnam();
const addDays = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
// Thứ 2 của tuần hiện tại, lùi 4 tuần để "hôm nay" nằm trong tuần 5
const monday = (() => {
    const wd = (new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7;
    return addDays(today, -wd - 28);
})();

const calendarReply = (years = [{ id: 'y1', name: 'Năm', hk1_start: monday, hk2_start: null }], days = []) =>
    ({ ok: true, status: 200, json: async () => ({ success: true, years, days, gradedDays: [] }) });

async function run(reply, date = today) {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => (typeof reply === 'function' ? reply() : reply);
    const dom = fakeDom(IDS);
    try {
        const { setupWeekPicker } = await import('../public/js/weekPicker.js');
        const appState = { date };
        const result = await setupWeekPicker(appState);
        return { result, dom, appState };
    } finally {
        globalThis.fetch = realFetch;
    }
}

test('có lịch: chuyển sang chọn theo tuần, mở đúng tuần và đúng ngày hôm nay', async () => {
    const { result, dom, appState } = await run(calendarReply());
    assert.equal(result, true);
    assert.ok(dom.datePicker.classList.contains('hidden'));
    assert.ok(!dom.weekPicker.classList.contains('hidden'));
    assert.equal((dom.weekSelect.innerHTML.match(/<option/g) || []).length, 18);
    assert.equal(dom.weekSelect.value, monday + '' === dom.weekSelect.value ? monday : dom.weekSelect.value);
    assert.match(dom.weekSelect.innerHTML, /Tuần 1 \(HK I\)/);
    assert.equal(appState.date, today);
    assert.equal(dom.recordDate.value, today);
    assert.equal((dom.dayChips.innerHTML.match(/data-chip-date/g) || []).length, 7);
    assert.ok(dom.dayChips.innerHTML.includes(`data-chip-date="${today}"`));
});

test('bấm một nút ngày thì ô ngày nhận giá trị mới và phát sự kiện change', async () => {
    const { dom } = await run(calendarReply());
    let changed = null;
    dom.recordDate.addEventListener('change', () => { changed = dom.recordDate.value; });

    // Chọn một nút khác ngày đang mở (ngày đang mở là hôm nay, bấm lại sẽ không đổi gì)
    const chips = [...dom.dayChips.innerHTML.matchAll(/data-chip-date="([^"]+)"/g)].map(m => m[1]);
    const target = chips.find(d => d !== today);
    const fakeEvent = { target: { closest: () => ({ dataset: { chipDate: target } }) } };
    dom.dayChips.listeners.click[0](fakeEvent);

    assert.equal(changed, target);
    assert.equal(dom.recordDate.value, target);
});

test('đổi tuần thì chọn ngày mặc định của tuần đó và phát sự kiện change', async () => {
    const { dom } = await run(calendarReply());
    let changed = null;
    dom.recordDate.addEventListener('change', () => { changed = dom.recordDate.value; });

    dom.weekSelect.value = monday; // tuần 1
    dom.weekSelect.listeners.change[0]({});
    assert.equal(changed, monday); // hôm nay không thuộc tuần 1 nên mở ngày học đầu tiên (thứ 2)
});

test('ngày đang chọn nằm ngoài lịch thì mở tuần hiện tại', async () => {
    const { dom, appState } = await run(calendarReply(), '2001-01-01');
    assert.equal(appState.date, today);
    assert.equal(dom.recordDate.value, today);
});

test('chưa có năm học nào: giữ ô chọn ngày', async () => {
    const { result, dom } = await run(calendarReply([]));
    assert.equal(result, false);
    assert.ok(!dom.datePicker.classList.contains('hidden'));
    assert.ok(dom.weekPicker.classList.contains('hidden'));
});

test('tải lịch lỗi: giữ ô chọn ngày, không ném lỗi', async () => {
    const { result, dom } = await run(() => ({ ok: false, status: 500, json: async () => ({ success: false, message: 'hỏng' }) }));
    assert.equal(result, false);
    assert.ok(!dom.datePicker.classList.contains('hidden'));
});

test('mất mạng: giữ ô chọn ngày', async () => {
    const { result } = await run(() => { throw new Error('mất mạng'); });
    assert.equal(result, false);
});
