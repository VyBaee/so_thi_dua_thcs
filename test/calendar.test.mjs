import test from 'node:test';
import assert from 'node:assert/strict';
import {
    isIsoDate, addDays, weekdayIndex, mondayOf, isSchoolDay, buildCalendar,
    studyWeeks, findWeek, defaultWeek, defaultDay, pickYear, weekLabel, formatShort, formatFull
} from '../public/js/calendar.js';

// 07/09/2026 là thứ 2
const HK1 = '2026-09-07';

test('ngày tháng: kiểm tra hợp lệ, cộng ngày, thứ trong tuần', () => {
    assert.ok(isIsoDate('2026-09-07'));
    assert.ok(!isIsoDate('2026-02-30'));
    assert.ok(!isIsoDate('07/09/2026'));
    assert.ok(!isIsoDate(20260907));
    assert.equal(addDays('2026-12-30', 3), '2027-01-02');
    assert.equal(weekdayIndex('2026-09-07'), 0); // thứ 2
    assert.equal(weekdayIndex('2026-09-12'), 5); // thứ 7
    assert.equal(weekdayIndex('2026-09-13'), 6); // chủ nhật
    assert.equal(mondayOf('2026-09-13'), '2026-09-07');
    assert.equal(mondayOf('2026-09-09'), '2026-09-07');
    assert.equal(formatShort('2026-09-07'), '07/09');
    assert.equal(formatFull('2026-09-07'), '07/09/2026');
});

test('ngày học mặc định thứ 2 đến thứ 6; nghỉ và học bù là ngoại lệ', () => {
    assert.ok(isSchoolDay('2026-09-09', []));            // thứ 4
    assert.ok(!isSchoolDay('2026-09-12', []));           // thứ 7
    assert.ok(!isSchoolDay('2026-09-13', []));           // chủ nhật
    assert.ok(!isSchoolDay('2026-09-09', [{ day: '2026-09-09', kind: 'off' }]));
    assert.ok(isSchoolDay('2026-09-12', [{ day: '2026-09-12', kind: 'makeup' }]));
    assert.ok(isSchoolDay('2026-09-09', [{ day: '2026-09-09', kind: 'makeup' }])); // học bù sai chỗ không làm mất ngày học
});

test('không có ngày nghỉ: học kỳ I đúng 18 tuần, học kỳ II đúng 17 tuần', () => {
    const cal = buildCalendar({ hk1Start: HK1, hk2Start: '2027-01-11', exceptions: [] });
    assert.deepEqual(cal.problems, []);
    const weeks = studyWeeks(cal);
    assert.equal(weeks.filter(w => w.semester === 1).length, 18);
    assert.equal(weeks.filter(w => w.semester === 2).length, 17);
    assert.equal(weeks[0].number, 1);
    assert.equal(weeks[0].start, '2026-09-07');
    assert.equal(weeks[0].end, '2026-09-13');
    assert.equal(cal.semesters[1].end, '2027-01-10'); // tuần 18 bắt đầu 04/01/2027
    assert.equal(weeks.find(w => w.semester === 2 && w.number === 17).end, '2027-05-09');
});

test('ngày bắt đầu giữa tuần vẫn tính từ thứ 2 của tuần đó', () => {
    const cal = buildCalendar({ hk1Start: '2026-09-09', exceptions: [] });
    assert.equal(cal.semesters[1].start, '2026-09-07');
});

test('tuần nghỉ cả tuần không được đánh số, các tuần sau dồn lên', () => {
    const offWeek = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18'].map(day => ({ day, kind: 'off' }));
    const cal = buildCalendar({ hk1Start: HK1, exceptions: offWeek });
    const weeks = cal.weeks;
    assert.equal(weeks[1].start, '2026-09-14');
    assert.equal(weeks[1].number, null);       // tuần nghỉ
    assert.equal(weeks[2].number, 2);          // tuần sau dồn lên thành tuần 2
    assert.equal(studyWeeks(cal).length, 18);  // vẫn đủ 18 tuần học
    assert.equal(cal.semesters[1].end, '2027-01-17'); // kéo dài thêm một tuần
});

test('nghỉ lẻ một ngày giữa tuần thì tuần vẫn được đánh số', () => {
    const cal = buildCalendar({ hk1Start: HK1, exceptions: [{ day: '2026-09-09', kind: 'off' }] });
    assert.equal(cal.weeks[0].number, 1);
    assert.equal(cal.weeks[0].days[2].schoolDay, false);
    assert.equal(cal.weeks[0].days[1].schoolDay, true);
});

test('tuần nghỉ cả tuần nhưng có học bù thứ 7 thì tuần vẫn được đánh số', () => {
    const exceptions = ['2026-09-14', '2026-09-15', '2026-09-16', '2026-09-17', '2026-09-18'].map(day => ({ day, kind: 'off' }));
    exceptions.push({ day: '2026-09-19', kind: 'makeup' });
    const cal = buildCalendar({ hk1Start: HK1, exceptions });
    assert.equal(cal.weeks[1].number, 2);
});

test('học kỳ II bắt đầu trước khi học kỳ I kết thúc thì báo vấn đề và không dựng học kỳ II', () => {
    const cal = buildCalendar({ hk1Start: HK1, hk2Start: '2026-12-07' });
    assert.equal(cal.problems.length, 1);
    assert.match(cal.problems[0], /Học kỳ II phải bắt đầu sau/);
    assert.equal(cal.semesters[2], undefined);
});

test('chưa nhập ngày bắt đầu thì báo vấn đề, lịch rỗng', () => {
    const cal = buildCalendar({ hk1Start: null });
    assert.equal(cal.weeks.length, 0);
    assert.equal(cal.problems.length, 1);
});

test('lịch nghỉ quá nhiều làm không đủ tuần thì báo vấn đề, không lặp vô hạn', () => {
    const exceptions = [];
    for (let i = 0; i < 400; i++) exceptions.push({ day: addDays('2026-09-07', i), kind: 'off' });
    const cal = buildCalendar({ hk1Start: HK1, exceptions });
    assert.ok(cal.weeks.length <= 60);
    assert.match(cal.problems[0], /Học kỳ I mới đếm được/);
});

test('findWeek, defaultWeek, defaultDay', () => {
    const cal = buildCalendar({ hk1Start: HK1, hk2Start: '2027-01-11' });
    assert.equal(findWeek(cal, '2026-09-10').number, 1);
    assert.equal(findWeek(cal, '2026-09-13').number, 1);   // chủ nhật vẫn thuộc tuần 1
    assert.equal(findWeek(cal, '2026-08-20'), null);

    assert.equal(defaultWeek(cal, '2026-09-10').number, 1);
    assert.equal(defaultWeek(cal, '2026-08-20').number, 1);                 // chưa khai giảng: tuần đầu
    const gap = buildCalendar({ hk1Start: HK1, hk2Start: '2027-02-01' });
    assert.equal(defaultWeek(gap, '2027-01-20').number, 18);                // nghỉ giữa hai học kỳ: tuần học gần nhất đã qua
    assert.equal(defaultWeek(gap, '2027-01-20').semester, 1);
    assert.equal(defaultWeek(cal, '2030-01-01').semester, 2);               // hết năm học: tuần cuối
    assert.equal(defaultWeek({ weeks: [] }, '2026-09-10'), null);

    const week1 = cal.weeks[0];
    assert.equal(defaultDay(week1, '2026-09-10'), '2026-09-10');            // hôm nay thuộc tuần
    assert.equal(defaultDay(week1, '2026-10-30'), '2026-09-07');            // ngày học đầu tiên của tuần
});

test('pickYear chọn năm học đang diễn ra', () => {
    const years = [{ name: '2025-2026', hk1_start: '2025-09-05' }, { name: '2026-2027', hk1_start: '2026-09-07' }];
    assert.equal(pickYear(years, '2026-10-01').name, '2026-2027');
    assert.equal(pickYear(years, '2026-06-01').name, '2025-2026');
    assert.equal(pickYear(years, '2020-01-01').name, '2025-2026');  // chưa tới năm nào: năm sớm nhất
    assert.equal(pickYear([], '2026-10-01'), null);
});

test('weekLabel dễ đọc', () => {
    const cal = buildCalendar({ hk1Start: HK1, hk2Start: '2027-01-11' });
    assert.equal(weekLabel(cal.weeks[0]), 'Tuần 1 (HK I) · 07/09 – 13/09');
});
