// Bản nháp chấm điểm, tách theo tài khoản + ngày + tổ.
// Chỉ lưu học sinh có thay đổi, theo TÊN đề mục (giống bản ghi trong DB), kèm "base"
// là dấu vết điểm trong DB lúc sửa, để biết nơi khác có sửa điểm em đó hay không.
import { countOf } from './evaluator.js';

const DRAFT_PREFIX = 'thcs_draft_v1';

export function draftKey(userId, date, groupId) {
    return `${DRAFT_PREFIX}:${userId}:${date}:${groupId}`;
}

export function readDraft(key) {
    try {
        const draft = JSON.parse(localStorage.getItem(key));
        return draft?.students ? draft : null;
    } catch (e) {
        return null;
    }
}

// Ghi bản nháp của bảng đang mở. Phần nháp của em không còn trong tổ được giữ lại
// cho tới khi bảng của tổ mới nhận lấy.
export function saveDraft(key, memberIds, edits, note) {
    const members = new Set(memberIds);
    const others = Object.entries(readDraft(key)?.students || {}).filter(([id]) => !members.has(id));
    const students = { ...Object.fromEntries(others), ...edits };

    try {
        if (Object.keys(students).length === 0 && !note) localStorage.removeItem(key);
        else localStorage.setItem(key, JSON.stringify({ students, note }));
    } catch (e) {
        console.error('Lỗi lưu bản nháp:', e);
    }
}

const EMPTY_RECORD = { minusViolations: [], plusAchievements: [], scoreRawInput: '' };

// Chuỗi chuẩn hóa nội dung chấm của một học sinh
export function contentOf(record) {
    const r = record || EMPTY_RECORD;
    return JSON.stringify([[...r.minusViolations].sort(), [...r.plusAchievements].sort(), String(r.scoreRawInput || '').trim()]);
}

// Dấu vết bản ghi trong DB; phân biệt "chưa có bản ghi" với "bản ghi trống"
export function signatureOf(record) {
    return record ? contentOf(record) : 'none';
}

// Ghi chú của bảng: ghi chú phổ biến nhất trong các bản ghi được chấm cho đúng tổ này
export function sheetNoteOf(records, groupId) {
    const counts = new Map();
    records.filter(r => `group_${r.groupId}` === groupId)
        .forEach(r => counts.set(r.note, (counts.get(r.note) || 0) + 1));
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] || '';
}

export function toEntry(member, criteria) {
    // Làm n lần thì tên đề mục lặp n lần (bản ghi cũ mỗi tên một lần vẫn đúng nghĩa 1 lần)
    const labelsOf = (list, marks) => list.flatMap(c => Array(countOf(marks?.[c.id])).fill(c.label));
    return {
        minusViolations: labelsOf(criteria.minus, member.minusChecked),
        plusAchievements: labelsOf(criteria.plus, member.plusChecked),
        scoreRawInput: String(member.scoreNumber || '').trim()
    };
}

// Đề mục "cũ": có trong bản chấm đã lưu hoặc bản nháp nhưng không còn trong bộ đề mục hiện tại
// (đã bị ẩn hoặc đổi tên). Chỉ tồn tại trong bảng đang mở, không bao giờ được lưu vào bộ đề mục.
export function stripOldCriteria(criteria) {
    criteria.minus = criteria.minus.filter(c => !c.old);
    criteria.plus = criteria.plus.filter(c => !c.old);
}

// DB và bản nháp lưu tên đề mục, bảng dùng ID: ghép theo tên. Tên nào bộ đề mục hiện tại
// không còn thì thêm thành đề mục cũ (chỉ cho bảng này) để dấu chấm không bị mất.
export function marksFromRecord(record, criteria) {
    const r = record || EMPTY_RECORD;
    const marks = { minusChecked: {}, plusChecked: {}, scoreNumber: r.scoreRawInput || '' };

    [['minus', r.minusViolations, marks.minusChecked], ['plus', r.plusAchievements, marks.plusChecked]]
        .forEach(([type, labels, target]) => {
            labels.forEach(label => {
                const same = criteria[type].filter(c => c.label === label);
                const unused = same.find(c => !target[c.id]);
                if (unused) {
                    target[unused.id] = 1;
                } else if (same.length) {
                    target[same[0].id] += 1; // tên lặp lại: thêm một lần
                } else {
                    const criterion = { id: `old_${type}_${criteria[type].length}`, label, old: true };
                    criteria[type].push(criterion);
                    target[criterion.id] = 1;
                }
            });
        });

    return marks;
}

// Học sinh vừa chuyển tổ: lấy phần nháp (cùng tài khoản, cùng ngày) từ tổ cũ
export function takeMovedEdits(userId, date, group, allGroups, studentIds) {
    const found = {};
    allGroups.filter(g => g.id !== group.id).forEach(other => {
        const key = draftKey(userId, date, other.id);
        const draft = readDraft(key);
        if (!draft) return;

        const stillThere = new Set(other.members.map(m => m.id));
        const taken = studentIds.filter(id => draft.students[id] && !stillThere.has(id));
        if (taken.length === 0) return;

        taken.forEach(id => {
            found[id] = draft.students[id];
            delete draft.students[id];
        });
        try {
            if (Object.keys(draft.students).length === 0 && !draft.note) localStorage.removeItem(key);
            else localStorage.setItem(key, JSON.stringify(draft));
        } catch (e) {
            console.error('Lỗi lưu bản nháp:', e);
        }
    });
    return found;
}
