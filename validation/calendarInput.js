const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DAYS_PER_REQUEST = 400;

function isIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

// 0 = thứ 2 ... 6 = chủ nhật
function weekdayIndex(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

const isUuid = value => typeof value === 'string' && UUID_REGEX.test(value);

// { name, hk1_start, hk2_start } hoặc { error }
function parseYear(body) {
    const name = typeof body?.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
    if (!name || name.length > 50) return { error: 'Tên năm học phải có từ 1 đến 50 ký tự (ví dụ 2026-2027).' };
    if (!isIsoDate(body.hk1_start)) return { error: 'Cần nhập ngày bắt đầu học kỳ I hợp lệ.' };

    const hk2 = body.hk2_start === '' || body.hk2_start == null ? null : body.hk2_start;
    if (hk2 !== null && !isIsoDate(hk2)) return { error: 'Ngày bắt đầu học kỳ II không hợp lệ.' };
    if (hk2 !== null && hk2 <= body.hk1_start) return { error: 'Học kỳ II phải bắt đầu sau học kỳ I.' };

    return { name, hk1_start: body.hk1_start, hk2_start: hk2 };
}

// { days, kind } với kind là 'off', 'makeup' hoặc null (xóa đánh dấu), hoặc { error }
function parseDaysChange(body) {
    const kind = body?.kind ?? null;
    if (kind !== null && kind !== 'off' && kind !== 'makeup') return { error: 'Loại ngày phải là nghỉ hoặc học bù.' };

    const days = body?.days;
    if (!Array.isArray(days) || days.length === 0 || days.length > MAX_DAYS_PER_REQUEST) {
        return { error: 'Danh sách ngày không hợp lệ.' };
    }
    if (!days.every(isIsoDate) || new Set(days).size !== days.length) return { error: 'Có ngày sai định dạng hoặc bị trùng.' };

    if (kind === 'off' && days.some(d => weekdayIndex(d) > 4)) return { error: 'Chỉ đánh dấu nghỉ cho các ngày từ thứ 2 đến thứ 6.' };
    if (kind === 'makeup' && days.some(d => weekdayIndex(d) < 5)) return { error: 'Chỉ đánh dấu học bù cho thứ 7 hoặc chủ nhật.' };

    return { days, kind };
}

module.exports = { isIsoDate, weekdayIndex, isUuid, parseYear, parseDaysChange };
