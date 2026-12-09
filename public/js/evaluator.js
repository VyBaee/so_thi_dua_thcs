// Hiện chỉ nhận điểm nguyên: trả về các điểm lẻ (VD: 8.5) trong chuỗi nhập
// export function findDecimalScores(rawInput) {
//     return String(rawInput || '').split(',')
//         .map(token => token.trim())
//         .filter(token => Number.isFinite(Number(token)) && token !== '' && !Number.isInteger(Number(token)));
// }

// Tách chuỗi điểm cách nhau bởi dấu phẩy (0-10)
// export function parseCommaScores(rawInput) {
//     if (!rawInput || String(rawInput).trim() === '') {
//         return { parsedScores: [], netDelta: 0, hasPenaltyScore: false };
//     }

//     const parsedScores = [];
//     let netDelta = 0;
//     let hasPenaltyScore = false;

//     String(rawInput).split(',').forEach(token => {
//         const cleaned = token.trim();
//         if (cleaned === '') return;
//         const n = Number(cleaned);
//         if (Number.isInteger(n) && n >= 0 && n <= 10) {
//             parsedScores.push(n);
//             if (n <= 4) {
//                 netDelta += (5 - n);
//                 hasPenaltyScore = true;
//             } else if (n >= 6) {
//                 netDelta -= (n - 5);
//             }
//         }
//     });

//     return { parsedScores, netDelta, hasPenaltyScore };
// }

const VALID_SCORE = /^(10|0?\d)$/; // số nguyên 0-10

function splitTokens(rawInput) {
    return String(rawInput ?? '').split(',').map(token => token.trim()).filter(token => token !== '');
}

function invalidReason(token) {
    if (/^-?\d+\.\d+$/.test(token)) return 'điểm lẻ';
    if (/^-?\d+$/.test(token)) return 'ngoài thang 0-10';
    if (/^[\d\s]+$/.test(token)) return 'thiếu dấu phẩy';
    return 'không phải điểm';
}

// Những phần nhập sai, kèm lý do
export function findInvalidScores(rawInput) {
    return splitTokens(rawInput)
        .filter(token => !VALID_SCORE.test(token))
        .map(token => ({ token, reason: invalidReason(token) }));
}

export function describeInvalidScores(invalid) {
    return invalid.map(i => `"${i.token}" (${i.reason})`).join(', ');
}

// Tách chuỗi điểm cách nhau bởi dấu phẩy (0-10)
export function parseCommaScores(rawInput) {
    const parsedScores = splitTokens(rawInput).filter(token => VALID_SCORE.test(token)).map(Number);
    let netDelta = 0;
    let hasPenaltyScore = false;

    parsedScores.forEach(n => {
        if (n <= 4) {
            netDelta += (5 - n);
            hasPenaltyScore = true;
        } else if (n >= 6) {
            netDelta -= (n - 5);
        }
    });

    return { parsedScores, netDelta, hasPenaltyScore };
}

// Thang xếp loại: dùng cho cả điểm trừ của một ngày lẫn tổng điểm trừ của một tuần
export function rankFromScore(finalScore, hasAnyPenalty) {
    let rank = 'Kém';
    let badgeClass = 'bg-red-800 text-white border-red-950';

    if (finalScore === 0 && !hasAnyPenalty) {
        rank = 'Tốt'; badgeClass = 'bg-emerald-600 text-white border-emerald-700';
    } else if (finalScore === 0 && hasAnyPenalty) {
        rank = 'Tốt nhắc nhở'; badgeClass = 'bg-teal-600 text-white border-teal-700';
    } else if (finalScore <= 3) {
        rank = 'Khá'; badgeClass = 'bg-blue-600 text-white border-blue-700';
    } else if (finalScore === 4) {
        rank = 'Khá nhắc nhở'; badgeClass = 'bg-amber-400 text-amber-950 border-amber-500';
    } else if (finalScore <= 6) {
        rank = 'Trung bình'; badgeClass = 'bg-orange-500 text-white border-orange-600';
    } else if (finalScore <= 8) {
        rank = 'Yếu'; badgeClass = 'bg-rose-600 text-white border-rose-700';
    }
    return { rank, badgeClass };
}

// Mỗi ô (đề mục x học sinh) là số lần, tối đa MAX_COUNT. Bản cũ lưu true/false: true tính là 1 lần.
export const MAX_COUNT = 9;
export const SINGLE_PLUS_LABEL = 'Giúp đỡ bạn tiến bộ'; // đề mục cộng này luôn chỉ là ô tích (0 hoặc 1 lần)

export function countOf(value) {
    if (value === true) return 1;
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? Math.min(n, MAX_COUNT) : 0;
}

export function isSingleCriterion(type, criterion) {
    return type === 'plus' && String(criterion?.label || '').trim().toLowerCase() === SINGLE_PLUS_LABEL.toLowerCase();
}

const totalCount = (list, marks) => list.reduce((sum, c) => sum + countOf(marks?.[c.id]), 0);

// Tính xếp loại chữ cho từng thành viên
export function evaluateMember(member, criteria) {
    const minusCount = totalCount(criteria.minus, member.minusChecked);
    const plusCount = totalCount(criteria.plus, member.plusChecked);
    const { parsedScores, netDelta, hasPenaltyScore } = parseCommaScores(member.scoreNumber);

    const finalScore = Math.max(0, minusCount - plusCount + netDelta);
    const hasAnyPenalty = minusCount > 0 || hasPenaltyScore;

    const { rank, badgeClass } = rankFromScore(finalScore, hasAnyPenalty);

    return { rank, badgeClass, finalScore, parsedScores, numberNetDelta: netDelta };
}