import test from 'node:test';
import assert from 'node:assert/strict';
import { suggestConduct, periodColumns, summarizePeriod, NOT_GRADED } from '../public/js/periodSummary.js';
import { buildCalendar } from '../public/js/calendar.js';

const calendar = buildCalendar({ hk1Start: '2026-09-07', hk2Start: '2027-01-11', exceptions: [] });

test('gợi ý: cộng điểm trừ rồi áp thang; chưa chấm thì không gợi ý', () => {
    assert.equal(suggestConduct({ total: 0, anyPenalty: false, gradedDays: 40 }).rank, 'Tốt');
    assert.equal(suggestConduct({ total: 0, anyPenalty: true, gradedDays: 40 }).rank, 'Tốt nhắc nhở');
    assert.equal(suggestConduct({ total: 3, anyPenalty: true, gradedDays: 40 }).rank, 'Khá');
    assert.equal(suggestConduct({ total: 7, anyPenalty: true, gradedDays: 40 }).rank, 'Yếu');
    assert.equal(suggestConduct({ total: 30, anyPenalty: true, gradedDays: 40 }).rank, 'Kém');
    assert.equal(suggestConduct({ total: 0, anyPenalty: false, gradedDays: 0 }), null);
});

test('cột học kỳ I: 18 tuần, mỗi tuần một cột, khoảng ngày từ tuần đầu đến tuần cuối', () => {
    const p = periodColumns(calendar, 'hk1');
    assert.equal(p.columns.length, 18);
    assert.equal(p.columns[0].label, 'T1');
    assert.equal(p.from, '2026-09-07');
    assert.equal(p.to, '2027-01-10');
});

test('cột học kỳ II: 17 tuần, đánh số lại từ T1', () => {
    const p = periodColumns(calendar, 'hk2');
    assert.equal(p.columns.length, 17);
    assert.equal(p.columns[0].label, 'T1');
    assert.equal(p.from, '2027-01-11');
    assert.equal(p.to, '2027-05-09');
});

test('cả năm: hai cột học kỳ, từ đầu HK I đến cuối HK II', () => {
    const p = periodColumns(calendar, 'year');
    assert.deepEqual(p.columns.map(c => c.label), ['HK I', 'HK II']);
    assert.equal(p.from, '2026-09-07');
    assert.equal(p.to, '2027-05-09');
});

test('chưa có học kỳ II thì cả năm chỉ có cột HK I, học kỳ II là null', () => {
    const only1 = buildCalendar({ hk1Start: '2026-09-07', hk2Start: null, exceptions: [] });
    assert.deepEqual(periodColumns(only1, 'year').columns.map(c => c.label), ['HK I']);
    assert.equal(periodColumns(only1, 'hk2'), null);
});

const rec = (date, studentId, groupId, rank, penalty) => ({ date, studentId, groupId, rank, penalty });
const groups = [{ id: 1, name: 'Tổ 1' }, { id: 2, name: 'Tổ 2' }];
const students = [
    { id: 'a', name: 'An', groupId: 1, active: true },
    { id: 'b', name: 'Bình', groupId: 2, active: true },
    { id: 'e', name: 'Em', groupId: null, active: false }
];
const columns = [{ label: 'T1', from: '2026-09-07', to: '2026-09-13' }, { label: 'T2', from: '2026-09-14', to: '2026-09-20' }];

test('tổng theo cột và tổng kỳ; cột không có bản chấm là null', () => {
    const records = [
        rec('2026-09-07', 'a', 1, 'Khá', 2), rec('2026-09-08', 'a', 1, 'Khá', 1),
        rec('2026-09-15', 'a', 1, 'Tốt', 0)
    ];
    const a = summarizePeriod({ columns, students, groups, records }).students.find(s => s.id === 'a');
    assert.deepEqual(a.cells, [3, 0]);
    assert.equal(a.total, 3);
    assert.equal(a.gradedDays, 3);
    assert.equal(a.suggested, 'Khá');

    const b = summarizePeriod({ columns, students, groups, records }).students.find(s => s.id === 'b');
    assert.deepEqual(b.cells, [null, null]);
    assert.equal(b.suggested, NOT_GRADED);
    assert.equal(b.total, null);
});

test('học sinh đã nghỉ chỉ hiện khi có bản chấm trong kỳ, theo tổ lúc chấm', () => {
    assert.equal(summarizePeriod({ columns, students, groups, records: [] }).students.find(s => s.id === 'e'), undefined);
    const e = summarizePeriod({ columns, students, groups, records: [rec('2026-09-07', 'e', 2, 'Tốt', 0)] }).students.find(s => s.id === 'e');
    assert.equal(e.groupName, 'Tổ 2');
    assert.equal(e.suggested, 'Tốt');
});

test('cả năm cộng cả hai học kỳ', () => {
    const cols = [{ label: 'HK I', from: '2026-09-07', to: '2027-01-10' }, { label: 'HK II', from: '2027-01-11', to: '2027-05-09' }];
    const records = [rec('2026-10-01', 'a', 1, 'Khá', 1), rec('2027-02-01', 'a', 1, 'Khá', 2)];
    const a = summarizePeriod({ columns: cols, students, groups, records }).students.find(s => s.id === 'a');
    assert.deepEqual(a.cells, [1, 2]);
    assert.equal(a.total, 3);
});
