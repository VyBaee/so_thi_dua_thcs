import test from 'node:test';
import assert from 'node:assert/strict';
import { marksFromRecord, stripOldCriteria, toEntry } from '../public/js/drafts.js';
import { loadState, syncCriteriaFromServer, DEFAULT_CRITERIA } from '../public/js/config.js';

const uuidA = '00000000-0000-4000-8000-00000000000a';
const uuidB = '00000000-0000-4000-8000-00000000000b';
const uuidP = '00000000-0000-4000-8000-00000000000c';

const makeCriteria = () => ({
    minus: [{ id: uuidA, label: 'Đi học muộn' }, { id: uuidB, label: 'Mất trật tự' }],
    plus: [{ id: uuidP, label: 'Phát biểu' }],
    numberLabel: 'Điểm'
});

test('marksFromRecord: nhãn còn trong bộ đề mục thì đánh dấu đúng ID thật', () => {
    const criteria = makeCriteria();
    const marks = marksFromRecord({ minusViolations: ['Mất trật tự'], plusAchievements: ['Phát biểu'], scoreRawInput: '8' }, criteria);
    assert.deepEqual(marks.minusChecked, { [uuidB]: 1 });
    assert.deepEqual(marks.plusChecked, { [uuidP]: 1 });
    assert.equal(marks.scoreNumber, '8');
    assert.equal(criteria.minus.length, 2); // không thêm gì
});

test('marksFromRecord: nhãn không còn trong bộ đề mục thành đề mục cũ, chỉ cho bảng này', () => {
    const criteria = makeCriteria();
    const marks = marksFromRecord({ minusViolations: ['Nhãn đã bị ẩn'], plusAchievements: [], scoreRawInput: '' }, criteria);
    const old = criteria.minus.find(c => c.old);
    assert.equal(old.label, 'Nhãn đã bị ẩn');
    assert.ok(old.id.startsWith('old_minus_'));
    assert.deepEqual(marks.minusChecked, { [old.id]: 1 });

    // Dấu chấm ở đề mục cũ vẫn được ghi lại khi lưu, nên lịch sử không bị mất
    const entry = toEntry({ ...marks }, criteria);
    assert.deepEqual(entry.minusViolations, ['Nhãn đã bị ẩn']);
});

test('nhiều học sinh cùng một đề mục cũ dùng chung một dòng', () => {
    const criteria = makeCriteria();
    const record = { minusViolations: ['Nhãn cũ'], plusAchievements: [], scoreRawInput: '' };
    const a = marksFromRecord(record, criteria);
    const b = marksFromRecord(record, criteria);
    assert.equal(criteria.minus.filter(c => c.old).length, 1);
    assert.deepEqual(a.minusChecked, b.minusChecked);
});

test('stripOldCriteria: bỏ đề mục cũ, giữ đề mục thật', () => {
    const criteria = makeCriteria();
    marksFromRecord({ minusViolations: ['Cũ 1'], plusAchievements: ['Cũ 2'], scoreRawInput: '' }, criteria);
    stripOldCriteria(criteria);
    assert.deepEqual(criteria.minus.map(c => c.id), [uuidA, uuidB]);
    assert.deepEqual(criteria.plus.map(c => c.id), [uuidP]);
});

test('syncCriteriaFromServer: nhận bộ đề mục từ server', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = async () => ({
        ok: true, status: 200,
        json: async () => ({ success: true, criteria: { ...makeCriteria(), extra: 'bỏ qua' } })
    });
    try {
        const state = { criteria: null };
        await syncCriteriaFromServer(state);
        assert.deepEqual(state.criteria, makeCriteria());
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('syncCriteriaFromServer: server báo lỗi hoặc dữ liệu thiếu thì ném lỗi, không đổi bộ đề mục', async () => {
    const realFetch = globalThis.fetch;
    try {
        for (const reply of [
            { ok: false, status: 500, body: { success: false, message: 'Hỏng rồi' } },
            { ok: true, status: 200, body: { success: true, criteria: { minus: [], plus: [] } } }
        ]) {
            globalThis.fetch = async () => ({ ok: reply.ok, status: reply.status, json: async () => reply.body });
            const state = { criteria: 'giu-nguyen' };
            await assert.rejects(() => syncCriteriaFromServer(state));
            assert.equal(state.criteria, 'giu-nguyen');
        }
    } finally {
        globalThis.fetch = realFetch;
    }
});

test('loadState: không còn lấy bộ đề mục từ localStorage, vẫn nhớ tổ đang chọn', () => {
    const store = {
        thcs_matrix_groups_v2: JSON.stringify({ activeGroupIndex: 2, criteria: { minus: [{ id: 'x', label: 'Cũ' }], plus: [], numberLabel: 'Cũ' } })
    };
    globalThis.localStorage = {
        getItem: key => store[key] ?? null,
        setItem: (key, value) => { store[key] = value; }
    };
    try {
        const state = loadState();
        assert.equal(state.activeGroupIndex, 2);
        assert.deepEqual(state.criteria, DEFAULT_CRITERIA);
    } finally {
        delete globalThis.localStorage;
    }
});

test('làm nhiều lần: tên đề mục lặp trong bản ghi <-> số lần của ô, bản ghi cũ (mỗi tên một lần) vẫn đúng', () => {
    const criteria = makeCriteria();
    const record = { minusViolations: ['Đi học muộn', 'Mất trật tự', 'Đi học muộn', 'Đi học muộn'], plusAchievements: ['Phát biểu', 'Phát biểu'], scoreRawInput: '' };
    const marks = marksFromRecord(record, criteria);
    assert.deepEqual(marks.minusChecked, { [uuidA]: 3, [uuidB]: 1 });
    assert.deepEqual(marks.plusChecked, { [uuidP]: 2 });
    const entry = toEntry(marks, criteria);
    assert.deepEqual([...entry.minusViolations].sort(), ['Mất trật tự', 'Đi học muộn', 'Đi học muộn', 'Đi học muộn'].sort());
    assert.equal(entry.plusAchievements.length, 2);
    assert.deepEqual(toEntry({ minusChecked: { [uuidA]: true, [uuidB]: 0 }, plusChecked: {} }, criteria).minusViolations, ['Đi học muộn']); // true cũ = 1 lần

    // Đề mục cũ bị ẩn mà làm 2 lần: vẫn là một dòng với 2 lần
    const c2 = makeCriteria();
    const m2 = marksFromRecord({ minusViolations: ['Cũ', 'Cũ'], plusAchievements: [], scoreRawInput: '' }, c2);
    assert.equal(c2.minus.filter(c => c.old).length, 1);
    assert.deepEqual(Object.values(m2.minusChecked), [2]);
});
