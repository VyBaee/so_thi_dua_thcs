const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_LABEL = 200; // bằng giới hạn tên đề mục trong validation/evaluationInput.js
const TYPES = ['minus', 'plus'];

function parseCriterionLabel(value) {
    const label = typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '';
    return label && label.length <= MAX_LABEL ? label : null;
}

function parseCriterionType(value) {
    return TYPES.includes(value) ? value : null;
}

const isUuid = value => typeof value === 'string' && UUID_REGEX.test(value);

module.exports = { parseCriterionLabel, parseCriterionType, isUuid, MAX_LABEL, TYPES };
