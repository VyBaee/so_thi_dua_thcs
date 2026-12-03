// Lịch năm học: chia tuần học theo ngày bắt đầu từng học kỳ, ngày nghỉ và ngày học bù.
// Chỉ có hàm thuần (không đụng DOM hay mạng) nên dùng chung cho trình duyệt và kiểm thử.
//
// Quy ước: tuần tính từ thứ 2 đến chủ nhật. Ngày học mặc định là thứ 2 đến thứ 6.
// Ngoại lệ ('exceptions'): { day: 'YYYY-MM-DD', kind: 'off' | 'makeup' }
//   off    = ngày trong tuần được nghỉ (lễ, nghỉ đột xuất)
//   makeup = thứ 7 hoặc chủ nhật học bù
// Tuần không còn ngày học nào (nghỉ Tết...) không được đánh số.

export const SEMESTER_WEEKS = { 1: 18, 2: 17 };
const MAX_WEEKS_SCANNED = 60; // chặn vòng lặp nếu lịch nhập sai

const DAY_NAMES = ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7', 'Chủ nhật'];

export function isIsoDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const [y, m, d] = value.split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

function toUtc(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
}

const fromUtc = ms => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso, days) {
    return fromUtc(toUtc(iso) + days * 86400000);
}

// 0 = thứ 2 ... 6 = chủ nhật
export function weekdayIndex(iso) {
    return (new Date(toUtc(iso)).getUTCDay() + 6) % 7;
}

export function mondayOf(iso) {
    return addDays(iso, -weekdayIndex(iso));
}

export const dayName = index => DAY_NAMES[index];

export function formatShort(iso) {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function formatFull(iso) {
    return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function exceptionMap(exceptions) {
    return new Map((exceptions || []).map(e => [e.day, e.kind]));
}

export function isSchoolDay(iso, exceptions) {
    const kind = (exceptions instanceof Map ? exceptions : exceptionMap(exceptions)).get(iso);
    return weekdayIndex(iso) <= 4 ? kind !== 'off' : kind === 'makeup';
}

function buildWeek(start, semester, exceptions) {
    const days = Array.from({ length: 7 }, (_, i) => {
        const date = addDays(start, i);
        return { date, weekday: i, schoolDay: isSchoolDay(date, exceptions), kind: exceptions.get(date) || null };
    });
    return { semester, number: null, start, end: addDays(start, 6), days };
}

// Chia một học kỳ: đếm các tuần còn ngày học cho đến khi đủ số tuần quy định
function buildSemester(semester, startIso, exceptions) {
    const weeks = [];
    let counted = 0;
    let cursor = mondayOf(startIso);

    for (let i = 0; i < MAX_WEEKS_SCANNED && counted < SEMESTER_WEEKS[semester]; i++) {
        const week = buildWeek(cursor, semester, exceptions);
        if (week.days.some(d => d.schoolDay)) week.number = ++counted;
        weeks.push(week);
        cursor = addDays(cursor, 7);
    }

    const lastCounted = [...weeks].reverse().find(w => w.number !== null);
    return {
        weeks,
        info: {
            semester,
            start: mondayOf(startIso),
            end: lastCounted ? lastCounted.end : null,
            weeksCounted: counted,
            weeksNeeded: SEMESTER_WEEKS[semester],
            complete: counted === SEMESTER_WEEKS[semester]
        }
    };
}

// Dựng lịch của một năm học. hk2Start có thể chưa nhập.
// Trả về { weeks, semesters, problems }. Mỗi tuần: { semester, number|null, start, end, days[] }.
export function buildCalendar({ hk1Start, hk2Start = null, exceptions = [] }) {
    const map = exceptionMap(exceptions);
    const problems = [];
    const weeks = [];
    const semesters = {};

    if (isIsoDate(hk1Start)) {
        const first = buildSemester(1, hk1Start, map);
        weeks.push(...first.weeks);
        semesters[1] = first.info;
        if (!first.info.complete) problems.push(`Học kỳ I mới đếm được ${first.info.weeksCounted}/${first.info.weeksNeeded} tuần học. Kiểm tra lại ngày nghỉ.`);
    } else {
        problems.push('Chưa nhập ngày bắt đầu học kỳ I.');
    }

    if (isIsoDate(hk2Start)) {
        const second = buildSemester(2, hk2Start, map);
        const firstEnd = semesters[1]?.end;
        if (firstEnd && second.info.start <= firstEnd) {
            problems.push(`Học kỳ II phải bắt đầu sau khi học kỳ I kết thúc (${formatFull(firstEnd)}).`);
        } else {
            weeks.push(...second.weeks);
            semesters[2] = second.info;
            if (!second.info.complete) problems.push(`Học kỳ II mới đếm được ${second.info.weeksCounted}/${second.info.weeksNeeded} tuần học. Kiểm tra lại ngày nghỉ.`);
        }
    }

    return { weeks, semesters, problems };
}

// Chỉ các tuần học được đánh số (dùng cho danh sách chọn tuần)
export const studyWeeks = calendar => calendar.weeks.filter(w => w.number !== null);

export function weekLabel(week) {
    return `Tuần ${week.number} (HK ${week.semester === 1 ? 'I' : 'II'}) · ${formatShort(week.start)} – ${formatShort(week.end)}`;
}

export function findWeek(calendar, iso) {
    return studyWeeks(calendar).find(w => w.start <= iso && iso <= w.end) || null;
}

// Tuần mở mặc định: tuần có ngày hôm nay; nếu hôm nay không thuộc tuần học nào
// thì lấy tuần học gần nhất đã qua, hoặc tuần đầu tiên nếu năm học chưa bắt đầu.
export function defaultWeek(calendar, todayIso) {
    const weeks = studyWeeks(calendar);
    if (weeks.length === 0) return null;
    return findWeek(calendar, todayIso)
        || [...weeks].reverse().find(w => w.end < todayIso)
        || weeks[0];
}

// Ngày mở mặc định trong tuần: hôm nay nếu thuộc tuần, nếu không thì ngày học đầu tiên
export function defaultDay(week, todayIso) {
    if (todayIso >= week.start && todayIso <= week.end) return todayIso;
    return (week.days.find(d => d.schoolDay) || week.days[0]).date;
}

// Chọn năm học đang dùng: năm bắt đầu gần đây nhất không quá hôm nay; chưa có thì năm sớm nhất
export function pickYear(years, todayIso) {
    if (!years?.length) return null;
    const byStart = [...years].sort((a, b) => (a.hk1_start < b.hk1_start ? 1 : -1));
    return byStart.find(y => y.hk1_start <= todayIso) || byStart[byStart.length - 1];
}
