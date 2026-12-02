const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_STUDENTS = 500;

const isIntegerIn = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;

// Trả về mảng đã làm sạch, hoặc null nếu dữ liệu không hợp lệ
function parseRosterUpdates(updates) {
    if (!Array.isArray(updates) || updates.length === 0 || updates.length > MAX_STUDENTS) return null;

    const seen = new Set();
    const rows = [];
    for (const item of updates) {
        const id = String(item?.id ?? '').toLowerCase();
        if (!UUID_REGEX.test(id) || seen.has(id)) return null;
        if (!isIntegerIn(item.group_id, 1, 9999) || !isIntegerIn(item.position, 1, MAX_STUDENTS)) return null;
        seen.add(id);
        rows.push({ id, group_id: item.group_id, position: item.position });
    }
    return rows;
}

module.exports = { parseRosterUpdates };