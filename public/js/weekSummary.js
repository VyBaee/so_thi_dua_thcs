// Tổng kết một tuần từ các bản chấm theo ngày. Hàm thuần túy: dùng được ở trình duyệt lẫn khi kiểm thử.
//
// Quy tắc:
// - Điểm trừ tuần của học sinh = cộng điểm trừ của các ngày đã chấm trong tuần.
// - Xếp loại tuần = áp thang xếp loại của ngày (evaluator.rankFromScore) vào tổng đó.
// - Xếp hạng tổ = điểm trừ trung bình trên mỗi lượt chấm (học sinh x ngày), thấp hơn là tốt hơn.
// - So với tuần trước cũng theo điểm trừ trung bình trên mỗi lượt chấm, vì hai tuần có thể chấm số ngày khác nhau.
import { rankFromScore } from './evaluator.js';

export const NOT_GRADED = 'Chưa chấm';

const round2 = n => Math.round(n * 100) / 100;

function average(total, count) {
    return count > 0 ? round2(total / count) : null;
}

// 'better' = điểm trừ giảm so với tuần trước
export function compareTrend(current, previous) {
    if (current === null || previous === null || current === undefined || previous === undefined) return null;
    if (current < previous) return 'better';
    if (current > previous) return 'worse';
    return 'same';
}

function sumRecords(records) {
    return {
        count: records.length,
        total: records.reduce((sum, r) => sum + r.penalty, 0)
    };
}

function groupByKey(items, keyOf) {
    const map = new Map();
    for (const item of items) {
        const key = keyOf(item);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(item);
    }
    return map;
}

// Xếp hạng có đồng hạng: 1, 1, 3
function assignPositions(list) {
    let previousAvg;
    let previousPosition = 0;
    list.forEach((item, index) => {
        if (item.avg === null) {
            item.position = null;
            return;
        }
        item.position = item.avg === previousAvg ? previousPosition : index + 1;
        previousAvg = item.avg;
        previousPosition = item.position;
    });
}

// days: [{ date, schoolDay }], students: [{ id, name, groupId, active }], groups: [{ id, name }]
// records / prevRecords: [{ date, studentId, groupId, rank, penalty }]
export function summarizeWeek({ days, students, groups, records, prevRecords = [] }) {
    const groupName = new Map(groups.map(g => [g.id, g.name]));
    const byStudent = groupByKey(records, r => r.studentId);
    const prevByStudent = groupByKey(prevRecords, r => r.studentId);

    const rows = [];
    for (const student of students) {
        const own = byStudent.get(student.id) || [];
        if (!student.active && own.length === 0) continue; // học sinh đã nghỉ và không có bản chấm trong tuần

        const sorted = [...own].sort((a, b) => a.date.localeCompare(b.date));
        const latest = sorted[sorted.length - 1];
        const groupId = latest ? latest.groupId : student.groupId;
        const cells = {};
        for (const day of days) cells[day.date] = null;
        for (const r of sorted) {
            cells[r.date] = { rank: r.rank, penalty: r.penalty, badgeClass: rankFromScore(r.penalty, r.rank !== 'Tốt').badgeClass };
        }

        const { count, total } = sumRecords(sorted);
        const prev = sumRecords(prevByStudent.get(student.id) || []);
        const avg = average(total, count);

        let rank = NOT_GRADED;
        let badgeClass = '';
        if (count > 0) {
            const hasAnyPenalty = sorted.some(r => r.rank !== 'Tốt');
            ({ rank, badgeClass } = rankFromScore(total, hasAnyPenalty));
        }

        rows.push({
            id: student.id,
            name: student.name,
            groupId,
            groupName: groupName.get(groupId) || '',
            cells,
            gradedDays: count,
            total: count > 0 ? total : null,
            avg,
            rank,
            badgeClass,
            trend: compareTrend(avg, average(prev.total, prev.count))
        });
    }

    // Tổ tính theo tổ lúc chấm (group_id của bản chấm), không phải tổ hiện tại của học sinh
    const byGroup = groupByKey(records, r => r.groupId);
    const prevByGroup = groupByKey(prevRecords, r => r.groupId);
    const groupRows = groups.map(g => {
        const { count, total } = sumRecords(byGroup.get(g.id) || []);
        const prev = sumRecords(prevByGroup.get(g.id) || []);
        const avg = average(total, count);
        return {
            id: g.id,
            name: g.name,
            studentCount: rows.filter(r => r.groupId === g.id).length,
            gradedCount: count,
            total,
            avg,
            position: null,
            trend: compareTrend(avg, average(prev.total, prev.count))
        };
    });
    const ranked = groupRows
        .filter(g => g.avg !== null)
        .sort((a, b) => a.avg - b.avg || a.id - b.id);
    assignPositions(ranked);

    return {
        days,
        schoolDayCount: days.filter(d => d.schoolDay).length,
        students: rows,
        groups: [...ranked, ...groupRows.filter(g => g.avg === null)],
        hasData: records.length > 0
    };
}
