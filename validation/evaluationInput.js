const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_MEMBERS = 100;
const MAX_CRITERIA = 50;
const MAX_LABELS = 500; // mỗi đề mục có thể lặp nhiều lần (tối đa 9 lần mỗi ô)
const MAX_TEXT = 200;

function isValidDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value >= '2000-01-01';
}

// Nhận 1..4 hoặc 'group_1'..'group_4'
function parseGroupId(value) {
    const match = /^(?:group_)?([1-9]\d{0,3})$/.exec(String(value ?? ''));
    return match ? Number(match[1]) : null;
}

function isText(value) {
    return typeof value === 'string' && value.length <= MAX_TEXT;
}

function isLabelList(value) {
    return Array.isArray(value) && value.length <= MAX_LABELS && value.every(isText);
}

function parseSheetQuery(query) {
    const groupId = parseGroupId(query?.groupId);
    if (!isValidDate(query?.date)) return { error: 'Ngày chấm không hợp lệ.' };
    if (!groupId) return { error: 'Tổ không hợp lệ.' };
    return { date: query.date, groupId };
}

function parseEvaluationRequest(body) {
    const sheet = parseSheetQuery(body);
    if (sheet.error) return sheet;

    const note = body.note ?? '';
    if (!isText(note)) return { error: `Ghi chú tối đa ${MAX_TEXT} ký tự.` };

    if (!Array.isArray(body.members) || body.members.length === 0) {
        return { error: 'Không có học sinh hợp lệ để lưu.' };
    }
    if (body.members.length > MAX_MEMBERS) return { error: 'Số học sinh gửi lên quá nhiều.' };

    const seen = new Set();
    const members = [];
    for (const m of body.members) {
        const studentId = String(m?.memberId ?? '').toLowerCase();
        const scoreRawInput = m?.scoreRawInput ?? '';
        if (!UUID_REGEX.test(studentId) || seen.has(studentId)) {
            return { error: 'Danh sách học sinh không hợp lệ.' };
        }
        if (!isLabelList(m.minusViolations) || !isLabelList(m.plusAchievements)) {
            return { error: 'Danh sách đề mục không hợp lệ (tên đề mục tối đa 200 ký tự).' };
        }
        if (!isText(scoreRawInput)) return { error: `Ô ghi số tối đa ${MAX_TEXT} ký tự.` };

        seen.add(studentId);
        members.push({
            studentId,
            minusViolations: m.minusViolations,
            plusAchievements: m.plusAchievements,
            scoreRawInput: scoreRawInput.trim()
        });
    }

    return { date: sheet.date, groupId: sheet.groupId, note: note.trim(), members };
}

module.exports = { parseEvaluationRequest, parseSheetQuery };
