import test from 'node:test';
import assert from 'node:assert/strict';
import {
    parseCommaScores,
    findInvalidScores,
    describeInvalidScores,
    evaluateMember
} from '../public/js/evaluator.js';

const criteria = {
    minus: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }],
    plus: [{ id: 'p1' }, { id: 'p2' }]
};

test('parseCommaScores: điểm <=4 cộng lỗi, >=6 gỡ lỗi, 5 trung tính', () => {
    assert.deepEqual(parseCommaScores('8, 4, 10'), { parsedScores: [8, 4, 10], netDelta: -7, hasPenaltyScore: true });
    assert.deepEqual(parseCommaScores('5'), { parsedScores: [5], netDelta: 0, hasPenaltyScore: false });
    assert.deepEqual(parseCommaScores('0'), { parsedScores: [0], netDelta: 5, hasPenaltyScore: true });
});

test('parseCommaScores: ô trống hoặc rỗng không có điểm', () => {
    for (const input of ['', '   ', ',,', null, undefined]) {
        assert.deepEqual(parseCommaScores(input), { parsedScores: [], netDelta: 0, hasPenaltyScore: false });
    }
});

test('"8,5" là hai điểm riêng (8 và 5), không phải 8,5', () => {
    assert.deepEqual(parseCommaScores('8,5').parsedScores, [8, 5]);
});

test('findInvalidScores: báo đúng lý do cho từng phần nhập sai', () => {
    assert.deepEqual(findInvalidScores('3.5'), [{ token: '3.5', reason: 'điểm lẻ' }]);
    assert.deepEqual(findInvalidScores('11'), [{ token: '11', reason: 'ngoài thang 0-10' }]);
    assert.deepEqual(findInvalidScores('-1'), [{ token: '-1', reason: 'ngoài thang 0-10' }]);
    assert.deepEqual(findInvalidScores('8 4'), [{ token: '8 4', reason: 'thiếu dấu phẩy' }]);
    assert.deepEqual(findInvalidScores('abc'), [{ token: 'abc', reason: 'không phải điểm' }]);
});

test('findInvalidScores: dữ liệu hợp lệ không báo lỗi', () => {
    assert.deepEqual(findInvalidScores('8, 4, 10, 0, 05'), []);
    assert.deepEqual(findInvalidScores(''), []);
});

test('describeInvalidScores ghép thông báo dễ đọc', () => {
    assert.equal(describeInvalidScores(findInvalidScores('3.5, 11')), '"3.5" (điểm lẻ), "11" (ngoài thang 0-10)');
});

test('evaluateMember: không vi phạm, không điểm thì xếp Tốt', () => {
    const r = evaluateMember({}, criteria);
    assert.equal(r.rank, 'Tốt');
    assert.equal(r.finalScore, 0);
});

test('evaluateMember: có lỗi nhưng được gỡ hết thì Tốt nhắc nhở', () => {
    const r = evaluateMember({ minusChecked: { m1: true }, plusChecked: { p1: true } }, criteria);
    assert.equal(r.rank, 'Tốt nhắc nhở');
    assert.equal(r.finalScore, 0);
});

test('evaluateMember: các mốc xếp loại theo điểm phạt', () => {
    const rankFor = n => evaluateMember(
        { minusChecked: Object.fromEntries(Array.from({ length: n }, (_, i) => [`m${i}`, true])) },
        { minus: Array.from({ length: n }, (_, i) => ({ id: `m${i}` })), plus: [] }
    ).rank;
    assert.equal(rankFor(1), 'Khá');
    assert.equal(rankFor(3), 'Khá');
    assert.equal(rankFor(4), 'Khá nhắc nhở');
    assert.equal(rankFor(5), 'Trung bình');
    assert.equal(rankFor(6), 'Trung bình');
    assert.equal(rankFor(7), 'Yếu');
    assert.equal(rankFor(8), 'Yếu');
    assert.equal(rankFor(9), 'Kém');
});

test('evaluateMember: điểm phạt không bao giờ âm', () => {
    const r = evaluateMember({ plusChecked: { p1: true, p2: true }, scoreNumber: '10' }, criteria);
    assert.equal(r.finalScore, 0);
});

test('evaluateMember: cộng gộp ô tích và ô ghi số', () => {
    const r = evaluateMember({ minusChecked: { m1: true, m2: true }, scoreNumber: '3' }, criteria);
    assert.equal(r.finalScore, 4);
    assert.equal(r.rank, 'Khá nhắc nhở');
    assert.equal(r.numberNetDelta, 2);
});
test('ô đếm số lần: mỗi lần là một điểm, true cũ tính 1 lần, tối đa 9, số lẻ hay âm bị bỏ', async () => {
    const { countOf, MAX_COUNT } = await import('../public/js/evaluator.js');
    assert.deepEqual([true, false, undefined, 0, 3, 9, 15, -2, 1.5, '4'].map(countOf), [1, 0, 0, 0, 3, 9, 9, 0, 0, 4]);
    assert.equal(MAX_COUNT, 9);
    const crit = { minus: [{ id: 'a' }, { id: 'b' }], plus: [{ id: 'p' }] };
    const r = evaluateMember({ minusChecked: { a: 3, b: 2 }, plusChecked: { p: 1 } }, crit); // 5 - 1 = 4 điểm trừ
    assert.deepEqual([r.finalScore, r.rank], [4, 'Khá nhắc nhở']);
});

test('đề mục "Giúp đỡ bạn tiến bộ" luôn là ô tích, đề mục cộng khác thì đếm được', async () => {
    const { isSingleCriterion } = await import('../public/js/evaluator.js');
    assert.equal(isSingleCriterion('plus', { label: ' Giúp đỡ bạn tiến bộ ' }), true);
    assert.equal(isSingleCriterion('plus', { label: 'Phát biểu xây dựng bài' }), false);
    assert.equal(isSingleCriterion('minus', { label: 'Giúp đỡ bạn tiến bộ' }), false);
});
