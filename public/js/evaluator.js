// Hiện chỉ nhận điểm nguyên: trả về các điểm lẻ (VD: 8.5) trong chuỗi nhập
export function findDecimalScores(rawInput) {
    return String(rawInput || '').split(',')
        .map(token => token.trim())
        .filter(token => Number.isFinite(Number(token)) && token !== '' && !Number.isInteger(Number(token)));
}

// Tách chuỗi điểm cách nhau bởi dấu phẩy (0-10)
export function parseCommaScores(rawInput) {
    if (!rawInput || String(rawInput).trim() === '') {
        return { parsedScores: [], netDelta: 0, hasPenaltyScore: false };
    }

    const parsedScores = [];
    let netDelta = 0;
    let hasPenaltyScore = false;

    String(rawInput).split(',').forEach(token => {
        const cleaned = token.trim();
        if (cleaned === '') return;
        const n = Number(cleaned);
        if (Number.isInteger(n) && n >= 0 && n <= 10) {
            parsedScores.push(n);
            if (n <= 4) {
                netDelta += (5 - n);
                hasPenaltyScore = true;
            } else if (n >= 6) {
                netDelta -= (n - 5);
            }
        }
    });

    return { parsedScores, netDelta, hasPenaltyScore };
}

// Tính xếp loại chữ cho từng thành viên
export function evaluateMember(member, criteria) {
    const minusCount = criteria.minus.filter(c => member.minusChecked?.[c.id]).length;
    const plusCount = criteria.plus.filter(c => member.plusChecked?.[c.id]).length;
    const { parsedScores, netDelta, hasPenaltyScore } = parseCommaScores(member.scoreNumber);

    const finalScore = Math.max(0, minusCount - plusCount + netDelta);
    const hasAnyPenalty = minusCount > 0 || hasPenaltyScore;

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

    return { rank, badgeClass, finalScore, parsedScores, numberNetDelta: netDelta };
}