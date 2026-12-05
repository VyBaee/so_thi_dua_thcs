const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PERIODS = ['hk1', 'hk2', 'year'];
const RANKS = ['Tốt', 'Tốt nhắc nhở', 'Khá', 'Khá nhắc nhở', 'Trung bình', 'Yếu', 'Kém'];
const MAX_ITEMS = 300;
const MAX_NOTE = 200;

const isUuid = value => typeof value === 'string' && UUID_REGEX.test(value);

// { yearId, period } hoặc { error }
function parseConductQuery(query) {
    if (!isUuid(query?.yearId) || !PERIODS.includes(query?.period)) {
        return { error: 'Cần năm học (yearId) và kỳ (hk1, hk2 hoặc year).' };
    }
    return { yearId: query.yearId, period: query.period };
}

// { yearId, period, items: [{ studentId, finalRank|null, note }] } hoặc { error }
// finalRank null (và không có ghi chú) nghĩa là bỏ chốt học sinh đó.
function parseConductSave(body) {
    const head = parseConductQuery(body);
    if (head.error) return head;

    const items = body?.items;
    if (!Array.isArray(items) || items.length === 0 || items.length > MAX_ITEMS) {
        return { error: `Danh sách học sinh phải có từ 1 đến ${MAX_ITEMS} dòng.` };
    }

    const seen = new Set();
    const parsed = [];
    for (const item of items) {
        if (!isUuid(item?.studentId) || seen.has(item.studentId)) return { error: 'Danh sách học sinh không hợp lệ hoặc bị trùng.' };
        seen.add(item.studentId);

        const finalRank = item.finalRank ?? null;
        if (finalRank !== null && !RANKS.includes(finalRank)) return { error: 'Hạnh kiểm không thuộc thang xếp loại.' };

        const note = typeof item.note === 'string' ? item.note.trim() : '';
        if (note.length > MAX_NOTE) return { error: `Ghi chú tối đa ${MAX_NOTE} ký tự.` };

        parsed.push({ studentId: item.studentId, finalRank, note });
    }
    return { yearId: head.yearId, period: head.period, items: parsed };
}

module.exports = { PERIODS, RANKS, isUuid, parseConductQuery, parseConductSave };
