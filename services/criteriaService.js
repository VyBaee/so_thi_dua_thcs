// Nghiệp vụ bộ tiêu chí. Nhận client database từ ngoài (supabaseAdmin hoặc bản giả khi kiểm thử)
// và trả về { status, body } để route chỉ việc gửi đi.
const { parseCriterionLabel, parseCriterionType, isUuid } = require('../validation/criteriaInput');

const MAX_ACTIVE_PER_TYPE = 50; // bằng số đề mục tối đa mà một bản chấm được gửi lên
const DEFAULT_NUMBER_LABEL = 'Điểm kiểm tra / Đánh giá (0-10, cách nhau dấu phẩy)';
const UNIQUE_VIOLATION = '23505';

const fail = (status, message) => ({ status, body: { success: false, message } });
const ok = (body = {}) => ({ status: 200, body: { success: true, ...body } });

async function activeOfType(db, type) {
    const { data, error } = await db
        .from('criteria')
        .select('id, position')
        .eq('kind', type)
        .eq('is_active', true);
    if (error) throw error;
    return data;
}

async function listCriteria(db) {
    const { data, error } = await db
        .from('criteria')
        .select('id, kind, label, position')
        .eq('is_active', true)
        .order('position', { ascending: true })
        .order('created_at', { ascending: true });
    if (error) throw error;

    const pick = kind => data.filter(c => c.kind === kind).map(c => ({ id: c.id, label: c.label }));
    return ok({
        criteria: {
            minus: pick('minus'),
            plus: pick('plus'),
            numberLabel: data.find(c => c.kind === 'number')?.label || DEFAULT_NUMBER_LABEL
        }
    });
}

async function addCriterion(db, body) {
    const type = parseCriterionType(body?.type);
    const label = parseCriterionLabel(body?.label);
    if (!type || !label) return fail(400, 'Cần loại đề mục (trừ hoặc cộng) và tên từ 1 đến 200 ký tự.');

    const current = await activeOfType(db, type);
    if (current.length >= MAX_ACTIVE_PER_TYPE) {
        return fail(400, `Mỗi nhóm tối đa ${MAX_ACTIVE_PER_TYPE} đề mục.`);
    }
    const position = current.reduce((max, c) => Math.max(max, c.position), 0) + 1;

    const { data, error } = await db
        .from('criteria')
        .insert([{ kind: type, label, position }])
        .select('id, label')
        .single();
    if (error) {
        if (error.code === UNIQUE_VIOLATION) return fail(409, 'Đề mục này đã có trong nhóm.');
        throw error;
    }
    return ok({ criterion: { id: data.id, label: data.label } });
}

async function renameCriterion(db, id, body) {
    const label = parseCriterionLabel(body?.label);
    if (!label) return fail(400, 'Tên đề mục phải có từ 1 đến 200 ký tự.');
    if (!isUuid(id)) return fail(404, 'Không tìm thấy đề mục.');

    const { data, error } = await db
        .from('criteria')
        .update({ label })
        .eq('id', id)
        .eq('is_active', true)
        .in('kind', ['minus', 'plus'])
        .select('id, label');
    if (error) {
        if (error.code === UNIQUE_VIOLATION) return fail(409, 'Đã có đề mục khác trùng tên này.');
        throw error;
    }
    if (!data?.length) return fail(404, 'Không tìm thấy đề mục.');
    return ok({ criterion: { id: data[0].id, label: data[0].label } });
}

// Xóa = ẩn đi. Lịch sử không bị ảnh hưởng vì bản chấm đã lưu sẵn tên đề mục.
async function hideCriterion(db, id) {
    if (!isUuid(id)) return fail(404, 'Không tìm thấy đề mục.');

    const { data: found, error: findError } = await db
        .from('criteria')
        .select('id, kind')
        .eq('id', id)
        .eq('is_active', true)
        .in('kind', ['minus', 'plus']);
    if (findError) throw findError;
    if (!found?.length) return fail(404, 'Không tìm thấy đề mục.');

    const siblings = await activeOfType(db, found[0].kind);
    if (siblings.length <= 1) return fail(409, 'Mỗi nhóm phải còn ít nhất một đề mục.');

    const { error } = await db.from('criteria').update({ is_active: false }).eq('id', id).select('id');
    if (error) throw error;
    return ok();
}

async function setNumberLabel(db, body) {
    const label = parseCriterionLabel(body?.label);
    if (!label) return fail(400, 'Tên dòng ghi số phải có từ 1 đến 200 ký tự.');

    const { data, error } = await db.from('criteria').update({ label }).eq('kind', 'number').select('id');
    if (error) throw error;
    if (!data?.length) {
        const { error: insertError } = await db.from('criteria').insert([{ kind: 'number', label, position: 0 }]);
        if (insertError) throw insertError;
    }
    return ok({ numberLabel: label });
}

module.exports = { listCriteria, addCriterion, renameCriterion, hideCriterion, setNumberLabel };
