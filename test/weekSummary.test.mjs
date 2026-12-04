import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeWeek, compareTrend, NOT_GRADED } from '../public/js/weekSummary.js';
import { rankFromScore } from '../public/js/evaluator.js';

// Tuần T2 07/09 - CN 13/09/2026; thứ 6 (11/09) nghỉ lễ
const days = [
    { date: '2026-09-07', schoolDay: true }, { date: '2026-09-08', schoolDay: true },
    { date: '2026-09-09', schoolDay: true }, { date: '2026-09-10', schoolDay: true },
    { date: '2026-09-11', schoolDay: false }, { date: '2026-09-12', schoolDay: false },
    { date: '2026-09-13', schoolDay: false }
];
const groups = [{ id: 1, name: 'Tổ 1' }, { id: 2, name: 'Tổ 2' }, { id: 3, name: 'Tổ 3' }];
const students = [
    { id: 'a', name: 'An', groupId: 1, active: true },
    { id: 'b', name: 'Bình', groupId: 1, active: true },
    { id: 'c', name: 'Chi', groupId: 2, active: true },
    { id: 'd', name: 'Dũng', groupId: 2, active: true },   // cả tuần chưa chấm
    { id: 'e', name: 'Em', groupId: null, active: false }  // đã nghỉ học, không có bản chấm
];
const rec = (date, studentId, groupId, rank, penalty) => ({ date, studentId, groupId, rank, penalty });

test('rankFromScore giữ đúng thang xếp loại của ngày', () => {
    assert.equal(rankFromScore(0, false).rank, 'Tốt');
    assert.equal(rankFromScore(0, true).rank, 'Tốt nhắc nhở');
    assert.equal(rankFromScore(3, true).rank, 'Khá');
    assert.equal(rankFromScore(4, true).rank, 'Khá nhắc nhở');
    assert.equal(rankFromScore(6, true).rank, 'Trung bình');
    assert.equal(rankFromScore(8, true).rank, 'Yếu');
    assert.equal(rankFromScore(9, true).rank, 'Kém');
});

test('điểm trừ tuần là tổng các ngày đã chấm, xếp loại theo thang của ngày', () => {
    const records = [
        rec('2026-09-07', 'a', 1, 'Khá', 2),
        rec('2026-09-08', 'a', 1, 'Khá', 3),
        rec('2026-09-09', 'a', 1, 'Tốt', 0)
    ];
    const s = summarizeWeek({ days, students, groups, records }).students.find(x => x.id === 'a');
    assert.equal(s.total, 5);
    assert.equal(s.gradedDays, 3);
    assert.equal(s.rank, 'Trung bình');
    assert.equal(s.cells['2026-09-07'].penalty, 2);
    assert.equal(s.cells['2026-09-10'], null);
});

test('cả tuần "Tốt" thì tuần là Tốt; có ngày Tốt nhắc nhở thì tuần là Tốt nhắc nhở', () => {
    const records = [
        rec('2026-09-07', 'a', 1, 'Tốt', 0), rec('2026-09-08', 'a', 1, 'Tốt', 0),
        rec('2026-09-07', 'b', 1, 'Tốt', 0), rec('2026-09-08', 'b', 1, 'Tốt nhắc nhở', 0)
    ];
    const out = summarizeWeek({ days, students, groups, records }).students;
    assert.equal(out.find(x => x.id === 'a').rank, 'Tốt');
    assert.equal(out.find(x => x.id === 'b').rank, 'Tốt nhắc nhở');
});

test('học sinh chưa được chấm ngày nào là "Chưa chấm"; học sinh đã nghỉ không có bản chấm bị ẩn', () => {
    const out = summarizeWeek({ days, students, groups, records: [rec('2026-09-07', 'a', 1, 'Tốt', 0)] }).students;
    assert.equal(out.find(x => x.id === 'd').rank, NOT_GRADED);
    assert.equal(out.find(x => x.id === 'd').total, null);
    assert.equal(out.find(x => x.id === 'e'), undefined);
});

test('học sinh đã nghỉ nhưng có bản chấm trong tuần vẫn hiện, theo tổ lúc chấm', () => {
    const records = [rec('2026-09-07', 'e', 2, 'Khá', 1)];
    const e = summarizeWeek({ days, students, groups, records }).students.find(x => x.id === 'e');
    assert.equal(e.groupName, 'Tổ 2');
    assert.equal(e.total, 1);
});

test('xếp hạng tổ theo điểm trừ trung bình mỗi lượt chấm, thấp hơn là hạng cao hơn', () => {
    const records = [
        rec('2026-09-07', 'a', 1, 'Khá', 3), rec('2026-09-07', 'b', 1, 'Khá', 1),   // Tổ 1: 4/2 = 2
        rec('2026-09-07', 'c', 2, 'Tốt', 0), rec('2026-09-08', 'c', 2, 'Tốt', 0)    // Tổ 2: 0/2 = 0
    ];
    const out = summarizeWeek({ days, students, groups, records }).groups;
    assert.deepEqual(out.map(g => [g.name, g.position, g.avg]), [['Tổ 2', 1, 0], ['Tổ 1', 2, 2], ['Tổ 3', null, null]]);
});

test('tổ chấm ít ngày hơn không bị thiệt: so theo trung bình, không theo tổng', () => {
    const records = [
        rec('2026-09-07', 'a', 1, 'Khá', 1), rec('2026-09-08', 'a', 1, 'Khá', 1),
        rec('2026-09-09', 'a', 1, 'Khá', 1), rec('2026-09-10', 'a', 1, 'Khá', 1), // Tổ 1: tổng 4, 4 lượt, TB 1
        rec('2026-09-07', 'c', 2, 'Khá', 2)                                        // Tổ 2: tổng 2, 1 lượt, TB 2
    ];
    const out = summarizeWeek({ days, students, groups, records }).groups;
    assert.equal(out[0].name, 'Tổ 1');
});

test('hai tổ bằng điểm thì đồng hạng', () => {
    const records = [rec('2026-09-07', 'a', 1, 'Tốt', 0), rec('2026-09-07', 'c', 2, 'Tốt', 0)];
    const out = summarizeWeek({ days, students, groups, records }).groups;
    assert.deepEqual(out.slice(0, 2).map(g => g.position), [1, 1]);
});

test('bản chấm tính cho tổ lúc chấm, kể cả khi học sinh đã chuyển tổ', () => {
    // An hiện ở Tổ 1 nhưng bản chấm ghi Tổ 2
    const out = summarizeWeek({ days, students, groups, records: [rec('2026-09-07', 'a', 2, 'Khá', 2)] });
    assert.equal(out.groups.find(g => g.id === 2).gradedCount, 1);
    assert.equal(out.groups.find(g => g.id === 1).gradedCount, 0);
    assert.equal(out.students.find(x => x.id === 'a').groupName, 'Tổ 2');
});

test('so với tuần trước theo điểm trừ trung bình mỗi lượt chấm', () => {
    assert.equal(compareTrend(1, 2), 'better');
    assert.equal(compareTrend(3, 2), 'worse');
    assert.equal(compareTrend(2, 2), 'same');
    assert.equal(compareTrend(null, 2), null);
    assert.equal(compareTrend(2, null), null);

    const records = [rec('2026-09-07', 'a', 1, 'Khá', 1)];
    const prevRecords = [rec('2026-08-31', 'a', 1, 'Khá', 3), rec('2026-09-01', 'a', 1, 'Khá', 3)];
    const out = summarizeWeek({ days, students, groups, records, prevRecords });
    assert.equal(out.students.find(x => x.id === 'a').trend, 'better');
    assert.equal(out.groups.find(g => g.id === 1).trend, 'better');
    assert.equal(out.students.find(x => x.id === 'b').trend, null);
});

test('đếm số ngày học của tuần và báo tuần chưa có dữ liệu', () => {
    const out = summarizeWeek({ days, students, groups, records: [] });
    assert.equal(out.schoolDayCount, 4);
    assert.equal(out.hasData, false);
    assert.ok(out.groups.every(g => g.position === null));
});
