// Tổng kết học kỳ / cả năm từ các bản chấm theo ngày. Hàm thuần túy, dùng chung cho trình duyệt và kiểm thử.
import { rankFromScore } from './evaluator.js';

export const PERIOD_LABELS = { hk1: 'Học kỳ I', hk2: 'Học kỳ II', year: 'Cả năm' };
export const NOT_GRADED = 'Chưa chấm';

// QUY TẮC GỢI Ý HẠNH KIỂM: nằm trọn trong hàm này để dễ đổi sau.
// Hiện tại: cộng điểm trừ của mọi ngày đã chấm trong kỳ (cả năm = cả hai học kỳ), rồi áp thang xếp loại của ngày.
// Chưa chấm ngày nào thì không gợi ý (null).
export function suggestConduct({ total, anyPenalty, gradedDays }) {
    if (gradedDays === 0) return null;
    return rankFromScore(total, anyPenalty);
}

function semesterRange(calendar, semester) {
    const weeks = calendar.weeks.filter(w => w.number !== null && w.semester === semester);
    if (weeks.length === 0) return null;
    return { weeks, from: weeks[0].start, to: weeks[weeks.length - 1].end };
}

// Các cột hiển thị và khoảng ngày cần tải cho một kỳ. Trả về null nếu kỳ đó chưa có tuần học nào.
// Học kỳ: mỗi cột là một tuần. Cả năm: mỗi cột là một học kỳ.
export function periodColumns(calendar, period) {
    const hk1 = semesterRange(calendar, 1);
    const hk2 = semesterRange(calendar, 2);

    if (period === 'hk1' || period === 'hk2') {
        const range = period === 'hk1' ? hk1 : hk2;
        if (!range) return null;
        return {
            from: range.from,
            to: range.to,
            columns: range.weeks.map(w => ({ label: `T${w.number}`, from: w.start, to: w.end }))
        };
    }

    const parts = [[hk1, 'HK I'], [hk2, 'HK II']].filter(([range]) => range);
    if (parts.length === 0) return null;
    return {
        from: parts[0][0].from,
        to: parts[parts.length - 1][0].to,
        columns: parts.map(([range, label]) => ({ label, from: range.from, to: range.to }))
    };
}

// columns: [{ label, from, to }], students: [{ id, name, groupId, active }], groups: [{ id, name }]
// records: [{ date, studentId, groupId, rank, penalty }]
export function summarizePeriod({ columns, students, groups, records }) {
    const groupName = new Map(groups.map(g => [g.id, g.name]));
    const byStudent = new Map();
    for (const r of records) {
        if (!byStudent.has(r.studentId)) byStudent.set(r.studentId, []);
        byStudent.get(r.studentId).push(r);
    }

    const rows = [];
    for (const student of students) {
        const own = byStudent.get(student.id) || [];
        if (!student.active && own.length === 0) continue; // đã nghỉ học và không có bản chấm trong kỳ

        const sorted = [...own].sort((a, b) => a.date.localeCompare(b.date));
        const latest = sorted[sorted.length - 1];
        const groupId = latest ? latest.groupId : student.groupId;

        const cells = columns.map(col => {
            const inside = sorted.filter(r => r.date >= col.from && r.date <= col.to);
            return inside.length === 0 ? null : inside.reduce((sum, r) => sum + r.penalty, 0);
        });

        const total = sorted.reduce((sum, r) => sum + r.penalty, 0);
        const anyPenalty = sorted.some(r => r.rank !== 'Tốt');
        const suggested = suggestConduct({ total, anyPenalty, gradedDays: sorted.length });

        rows.push({
            id: student.id,
            name: student.name,
            groupId,
            groupName: groupName.get(groupId) || '',
            cells,
            gradedDays: sorted.length,
            total: sorted.length > 0 ? total : null,
            suggested: suggested ? suggested.rank : NOT_GRADED,
            badgeClass: suggested ? suggested.badgeClass : ''
        });
    }

    return { columns, students: rows, hasData: records.length > 0 };
}
