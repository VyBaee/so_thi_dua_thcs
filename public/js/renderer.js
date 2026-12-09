import { evaluateMember, findInvalidScores, describeInvalidScores, countOf, isSingleCriterion, MAX_COUNT } from './evaluator.js';
import { rosterStatus } from './config.js';

export function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

const STAT_PILL_CLASSES = {
    'Tốt': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'Tốt nhắc nhở': 'bg-teal-50 text-teal-700 border-teal-200',
    'Khá': 'bg-blue-50 text-blue-700 border-blue-200',
    'Khá nhắc nhở': 'bg-amber-50 text-amber-800 border-amber-200',
    'Trung bình': 'bg-orange-50 text-orange-700 border-orange-200',
    'Yếu': 'bg-rose-50 text-rose-700 border-rose-200',
    'Kém': 'bg-red-100 text-red-800 border-red-300'
};

const NUMBER_INPUT_CLASS = 'w-24 sm:w-28 h-9 px-2 text-center text-xs sm:text-sm rounded-lg border focus:outline-none focus:ring-2 focus:ring-navy-800 transition';

const MARK_STYLES = {
    minus: { fill: 'bg-rose-50/90', accent: 'accent-rose-600', number: 'text-rose-700', button: 'border-rose-300 text-rose-700 hover:bg-rose-50' },
    plus: { fill: 'bg-emerald-50/90', accent: 'accent-emerald-600', number: 'text-emerald-700', button: 'border-emerald-300 text-emerald-700 hover:bg-emerald-50' }
};

const markCellClass = (type, n) =>
    `border-b border-r border-slate-200 p-0 text-center transition ${n > 0 ? MARK_STYLES[type].fill : 'hover:bg-slate-50'}`;

// Ruột của một ô chấm: ô tích (đề mục "Giúp đỡ bạn tiến bộ") hoặc ô đếm số lần [-] n [+]
function markCellInner(type, member, mIdx, item) {
    const n = countOf((type === 'minus' ? member.minusChecked : member.plusChecked)?.[item.id]);
    const ids = `data-member-idx="${mIdx}" data-type="${type}" data-criterion-id="${item.id}"`;
    const style = MARK_STYLES[type];

    if (isSingleCriterion(type, item)) {
        return `
            <label class="w-full h-11 flex items-center justify-center cursor-pointer select-none">
                <input type="checkbox" ${n > 0 ? 'checked' : ''} data-action="toggle-check" ${ids}
                    class="custom-checkbox ${style.accent} border-slate-300">
            </label>`;
    }
    const btn = (action, label, disabled, title) =>
        `<button type="button" data-action="${action}" data-count ${ids} ${disabled ? 'disabled' : ''} title="${title}"
            class="w-7 h-7 rounded-md border bg-white text-base font-bold leading-none cursor-pointer disabled:opacity-30 disabled:cursor-default ${style.button}">${label}</button>`;
    return `
        <div class="h-11 flex items-center justify-center gap-1 select-none">
            ${btn('count-sub', '−', n === 0, 'Giảm 1 lần')}
            <span class="w-5 text-center text-sm font-bold ${n > 0 ? style.number : 'text-slate-300'}">${n}</span>
            ${btn('count-add', '+', n >= MAX_COUNT, n >= MAX_COUNT ? `Tối đa ${MAX_COUNT} lần` : 'Thêm 1 lần')}
        </div>`;
}

function markCellHtml(type, member, mIdx, item) {
    const n = countOf((type === 'minus' ? member.minusChecked : member.plusChecked)?.[item.id]);
    return `<td data-mark-cell data-member-idx="${mIdx}" data-type="${type}" data-criterion-id="${item.id}" class="${markCellClass(type, n)}">${markCellInner(type, member, mIdx, item)}</td>`;
}

// Thống kê nhanh xếp loại
function renderStats(evaluations) {
    const rankCounts = {};
    evaluations.forEach(ev => {
        rankCounts[ev.rank] = (rankCounts[ev.rank] || 0) + 1;
    });

    document.getElementById('groupStatsSummary').innerHTML = Object.entries(rankCounts).map(([rankName, count]) =>
        `<span class="px-2 py-0.5 rounded border font-semibold ${STAT_PILL_CLASSES[rankName]}">${rankName}: ${count}</span>`
    ).join('');
}

function rankBadgeHtml(ev) {
    return `<span class="inline-block px-2.5 py-1 rounded-md text-xs sm:text-sm font-bold border shadow-2xs whitespace-nowrap ${ev.badgeClass}">${ev.rank}</span>`;
}

// Màu ô nhập và dòng gợi ý bên dưới ô ghi số
function numberFeedback(rawInput, ev) {
    const invalid = findInvalidScores(rawInput);
    if (invalid.length) {
        return {
            inputClass: 'border-red-600 bg-red-50 text-red-900 font-semibold',
            hintClass: 'font-bold text-red-700',
            hint: `Lỗi: ${describeInvalidScores(invalid)}`
        };
    }
    if (ev.parsedScores.length === 0) {
        return { inputClass: 'border-slate-300 bg-white text-slate-800', hintClass: 'text-slate-400', hint: 'Cách nhau dấu phẩy' };
    }

    const read = `(điểm ${ev.parsedScores.join('; ')})`;
    if (ev.numberNetDelta > 0) {
        return { inputClass: 'border-rose-400 bg-rose-50 text-rose-900 font-semibold', hintClass: 'font-semibold text-rose-700', hint: `+${ev.numberNetDelta} lỗi ${read}` };
    }
    if (ev.numberNetDelta < 0) {
        return { inputClass: 'border-emerald-400 bg-emerald-50 text-emerald-900 font-semibold', hintClass: 'font-semibold text-emerald-700', hint: `Gỡ ${Math.abs(ev.numberNetDelta)} lỗi ${read}` };
    }
    return { inputClass: 'border-blue-400 bg-blue-50/60 text-navy-900 font-semibold', hintClass: 'font-medium text-navy-800', hint: `Hòa 0đ ${read}` };
}

function numberHintHtml(feedback) {
    return `<span class="block max-w-[130px] text-[10px] leading-tight ${feedback.hintClass}">${escapeHtml(feedback.hint)}</span>`;
}

// Sau khi tích ô hoặc gõ điểm: chỉ cập nhật cột đó và phần thống kê
export function updateMemberColumn(appState, memberIdx) {
    if (!rosterStatus.ready) return;
    const table = document.getElementById('matrixTable');
    const members = appState.groups[appState.activeGroupIndex].members;
    const evaluations = members.map(m => evaluateMember(m, appState.criteria));
    const ev = evaluations[memberIdx];

    table.querySelectorAll(`td[data-mark-cell][data-member-idx="${memberIdx}"]`).forEach(cell => {
        const { type, criterionId } = cell.dataset;
        const item = appState.criteria[type].find(c => String(c.id) === criterionId);
        if (!item) return;
        const n = countOf((type === 'minus' ? members[memberIdx].minusChecked : members[memberIdx].plusChecked)?.[item.id]);
        cell.className = markCellClass(type, n);
        if (!isSingleCriterion(type, item)) cell.innerHTML = markCellInner(type, members[memberIdx], memberIdx, item);
    });

    const input = table.querySelector(`input[data-action="update-number"][data-member-idx="${memberIdx}"]`);
    const feedback = numberFeedback(members[memberIdx].scoreNumber, ev);
    input.className = `${NUMBER_INPUT_CLASS} ${feedback.inputClass}`;
    table.querySelector(`[data-hint-idx="${memberIdx}"]`).innerHTML = numberHintHtml(feedback);

    table.querySelector(`[data-rank-idx="${memberIdx}"]`).innerHTML = rankBadgeHtml(ev);
    renderStats(evaluations);
}

export function renderActiveGroupMatrix(appState) {
    // Chưa tải được danh sách thật thì không vẽ bảng chấm
    if (!rosterStatus.ready) return;

    const group = appState.groups[appState.activeGroupIndex];
    const criteria = appState.criteria;
    const members = group.members;

    // Cập nhật thanh thông tin phía trên bảng
    document.getElementById('activeGroupBadge').textContent = group.name;
    document.getElementById('memberCountDisplay').textContent = members.length;

    // Tính toán xếp loại cho tất cả thành viên trong tổ
    const evaluations = members.map(m => evaluateMember(m, criteria));

    // Thống kê nhanh xếp loại
    // const rankCounts = {};
    // evaluations.forEach(ev => {
    //     rankCounts[ev.rank] = (rankCounts[ev.rank] || 0) + 1;
    // });

    // const statsHtml = Object.entries(rankCounts).map(([rankName, count]) => {
    //     let pillClass = 'bg-slate-100 text-slate-700 border-slate-200';
    //     if (rankName === 'Tốt') pillClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
    //     else if (rankName === 'Tốt nhắc nhở') pillClass = 'bg-teal-50 text-teal-700 border-teal-200';
    //     else if (rankName === 'Khá') pillClass = 'bg-blue-50 text-blue-700 border-blue-200';
    //     else if (rankName === 'Khá nhắc nhở') pillClass = 'bg-amber-50 text-amber-800 border-amber-200';
    //     else if (rankName === 'Trung bình') pillClass = 'bg-orange-50 text-orange-700 border-orange-200';
    //     else if (rankName === 'Yếu') pillClass = 'bg-rose-50 text-rose-700 border-rose-200';
    //     else if (rankName === 'Kém') pillClass = 'bg-red-100 text-red-800 border-red-300';

    //     return `<span class="px-2 py-0.5 rounded border font-semibold ${pillClass}">${rankName}: ${count}</span>`;
    // }).join('');
    // document.getElementById('groupStatsSummary').innerHTML = statsHtml;

    renderStats(evaluations);

    const table = document.getElementById('matrixTable');

    // 1. HÀNG TRÊN CÙNG (THEAD): Tiêu đề đề mục & Tên các thành viên
    const memberHeadersHtml = members.map((m, mIdx) => `
        <th class="bg-navy-900 text-white border-b border-r border-navy-800 px-2 py-2.5 text-center min-w-[115px] sm:min-w-[130px] align-middle group/col">
            <div class="flex flex-col items-center gap-1">
                <div class="flex items-center justify-center gap-1 w-full">
                    <span class="text-[10px] text-emerald-300 font-semibold">#${mIdx + 1}</span>
                    <span class="text-xs sm:text-sm font-bold text-white truncate max-w-[105px]" title="${escapeHtml(m.name)}">
                        ${escapeHtml(m.name)}
                    </span>
                </div>
            </div>
        </th>
    `).join('');

    const theadHtml = `
        <thead>
            <tr>
                <th class="sticky-header-corner bg-navy-900 text-white border-b border-r border-navy-800 px-3 sm:px-4 py-3 text-left min-w-[185px] sm:min-w-[260px] shadow-[2px_0_5px_-2px_rgba(0,0,0,0.3)]">
                    <div class="flex items-center justify-between">
                        <span class="text-xs sm:text-sm font-bold uppercase tracking-wider text-emerald-300">Đề mục thi đua</span>
                        <span class="text-[10px] text-slate-300 font-normal hidden sm:inline">Thành viên →</span>
                    </div>
                </th>
                ${memberHeadersHtml}
            </tr>
        </thead>
    `;

    // 2. NHÓM 1: ĐIỂM TRỪ
    const minusSectionHeader = `
        <tr class="bg-rose-100/80 border-b border-rose-200">
            <td class="sticky-col bg-rose-100 px-3 sm:px-4 py-1.5 border-r border-rose-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-rose-900 uppercase tracking-wider flex items-center gap-1.5">
                        <span class="w-2 h-2 rounded-full bg-rose-600"></span>
                        Nhóm 1: Điểm trừ (+1 lỗi)
                    </span>
                    <button type="button" data-action="add-criterion" data-type="minus" class="text-[11px] font-semibold bg-white hover:bg-rose-50 text-rose-700 border border-rose-300 px-2 py-0.5 rounded cursor-pointer">
                        + Mục
                    </button>
                </div>
            </td>
            <td colspan="${Math.max(1, members.length)}" class="bg-rose-50/40 px-3 py-1.5 text-[11px] text-rose-700 italic">
                Bấm + ở ô của thành viên vi phạm, mỗi lần vi phạm là một lần bấm (bấm − nếu nhầm)
            </td>
        </tr>
    `;

    const minusRowsHtml = criteria.minus.map((item, cIdx) => {
        const cellsHtml = members.map((m, mIdx) => markCellHtml('minus', m, mIdx, item)).join('');

        return `
            <tr class="group/row">
                <td class="sticky-col bg-white group-hover/row:bg-slate-50 border-b border-r border-slate-200 px-3 sm:px-4 py-2 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                    <div class="flex items-center justify-between gap-1.5">
                        <span class="text-xs sm:text-sm text-slate-800 font-medium leading-snug">${escapeHtml(item.label)}${item.old ? ' <em class="text-[11px] font-normal text-slate-400">(đề mục cũ)</em>' : ''}</span>
                        <div class="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition">
                            ${item.old ? '' : `<button type="button" data-action="edit-criterion" data-type="minus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-navy-800 p-1 rounded cursor-pointer" title="Sửa tên đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>`}
                            ${!item.old && criteria.minus.filter(c => !c.old).length > 1 ? `
                            <button type="button" data-action="remove-criterion" data-type="minus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer" title="Xóa đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>` : ''}
                        </div>
                    </div>
                </td>
                ${cellsHtml}
            </tr>
        `;
    }).join('');

    // 3. NHÓM 2: ĐIỂM CỘNG
    const plusSectionHeader = `
        <tr class="bg-emerald-100/80 border-b border-emerald-200">
            <td class="sticky-col bg-emerald-100 px-3 sm:px-4 py-1.5 border-r border-emerald-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                <div class="flex items-center justify-between gap-2">
                    <span class="text-xs font-bold text-emerald-900 uppercase tracking-wider flex items-center gap-1.5">
                        <span class="w-2 h-2 rounded-full bg-emerald-600"></span>
                        Nhóm 2: Điểm cộng (-1 lỗi)
                    </span>
                    <button type="button" data-action="add-criterion" data-type="plus" class="text-[11px] font-semibold bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 px-2 py-0.5 rounded cursor-pointer">
                        + Mục
                    </button>
                </div>
            </td>
            <td colspan="${Math.max(1, members.length)}" class="bg-emerald-50/40 px-3 py-1.5 text-[11px] text-emerald-800 italic">
                Bấm + mỗi lần có thành tích để cộng điểm hoặc gỡ điểm lỗi (\"Giúp đỡ bạn tiến bộ\" chỉ tích một lần)
            </td>
        </tr>
    `;

    const plusRowsHtml = criteria.plus.map((item, cIdx) => {
        const cellsHtml = members.map((m, mIdx) => markCellHtml('plus', m, mIdx, item)).join('');

        return `
            <tr class="group/row">
                <td class="sticky-col bg-white group-hover/row:bg-slate-50 border-b border-r border-slate-200 px-3 sm:px-4 py-2 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                    <div class="flex items-center justify-between gap-1.5">
                        <span class="text-xs sm:text-sm text-slate-800 font-medium leading-snug">${escapeHtml(item.label)}${item.old ? ' <em class="text-[11px] font-normal text-slate-400">(đề mục cũ)</em>' : ''}</span>
                        <div class="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition">
                            ${item.old ? '' : `<button type="button" data-action="edit-criterion" data-type="plus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-navy-800 p-1 rounded cursor-pointer" title="Sửa tên đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>`}
                            ${!item.old && criteria.plus.filter(c => !c.old).length > 1 ? `
                            <button type="button" data-action="remove-criterion" data-type="plus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-rose-600 p-1 rounded cursor-pointer" title="Xóa đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" /></svg>
                            </button>` : ''}
                        </div>
                    </div>
                </td>
                ${cellsHtml}
            </tr>
        `;
    }).join('');

    // 4. NHÓM 3: DÒNG GHI SỐ (0 - 10, NHẬP NHIỀU ĐIỂM)
    const numberSectionHeader = `
        <tr class="bg-blue-100/80 border-b border-blue-200">
            <td class="sticky-col bg-blue-100 px-3 sm:px-4 py-1.5 border-r border-blue-200 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                <span class="text-xs font-bold text-navy-900 uppercase tracking-wider flex items-center gap-1.5">
                    <span class="w-2 h-2 rounded-full bg-navy-800"></span>
                    Nhóm 3: Dòng ghi số (0 - 10)
                </span>
            </td>
            <td colspan="${Math.max(1, members.length)}" class="bg-blue-50/40 px-3 py-1.5 text-[11px] text-navy-800 italic">
                Chỉ nhập số nguyên 0–10, nhiều điểm cách nhau dấu phẩy (VD: 8, 4, 10). Lưu ý: “8,5” là hai điểm 8 và 5. Từ 6→10 cộng 1→5; từ 4→0 trừ 1→5; điểm 5 giữ nguyên.
            </td>
        </tr>
    `;

    const numberCellsHtml = members.map((m, mIdx) => {
        const rawStr = m.scoreNumber !== undefined && m.scoreNumber !== null ? String(m.scoreNumber) : '';
        // const ev = evaluations[mIdx];
        // const hasScores = ev.parsedScores.length > 0;

        // let inputBorder = 'border-slate-300 bg-white text-slate-800';
        // let hintHtml = '<span class="text-[10px] text-slate-400">Cách nhau dấu phẩy</span>';

        // if (hasScores) {
        //     if (ev.numberNetDelta > 0) {
        //         inputBorder = 'border-rose-400 bg-rose-50 text-rose-900 font-semibold';
        //         hintHtml = `<span class="text-[10px] font-semibold text-rose-700">+${ev.numberNetDelta} lỗi (điểm ${ev.parsedScores.join('; ')})</span>`;
        //     } else if (ev.numberNetDelta < 0) {
        //         inputBorder = 'border-emerald-400 bg-emerald-50 text-emerald-900 font-semibold';
        //         hintHtml = `<span class="text-[10px] font-semibold text-emerald-700">Gỡ ${Math.abs(ev.numberNetDelta)} lỗi (điểm ${ev.parsedScores.join('; ')})</span>`;
        //     } else {
        //         inputBorder = 'border-blue-400 bg-blue-50/60 text-navy-900 font-semibold';
        //         hintHtml = `<span class="text-[10px] font-medium text-navy-800">Hòa 0đ (điểm ${ev.parsedScores.join('; ')})</span>`;
        //     }
        // }

        // const invalid = findInvalidScores(rawStr);
        // if (invalid.length) {
        //     inputBorder = 'border-red-600 bg-red-50 text-red-900 font-semibold';
        //     hintHtml = `<span class="block max-w-[130px] text-[10px] leading-tight font-bold text-red-700">Lỗi: ${escapeHtml(describeInvalidScores(invalid))}</span>`;
        // }

        const feedback = numberFeedback(rawStr, evaluations[mIdx]);

        return `
            <td class="border-b border-r border-slate-200 p-2 text-center bg-slate-50/30 align-middle">
                <div class="flex flex-col items-center justify-center gap-1">
                    <input type="text"
                        inputmode="decimal"
                        placeholder="VD: 8, 4, 5"
                        value="${escapeHtml(rawStr)}"
                        data-action="update-number"
                        data-member-idx="${mIdx}"
                        class="${NUMBER_INPUT_CLASS} ${feedback.inputClass}">
                    <div data-hint-idx="${mIdx}">${numberHintHtml(feedback)}</div>
                </div>
            </td>
        `;
    }).join('');

    const numberRowHtml = `
        <tr class="group/row">
            <td class="sticky-col bg-white border-b border-r border-slate-200 px-3 sm:px-4 py-2.5 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                <div class="flex items-center justify-between gap-1.5">
                    <span class="text-xs sm:text-sm text-navy-900 font-semibold leading-snug">${escapeHtml(criteria.numberLabel)}</span>
                    <button type="button" data-action="edit-number-label" class="text-slate-400 hover:text-navy-800 p-1 rounded opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition cursor-pointer" title="Sửa tên dòng ghi số">
                        <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                    </button>
                </div>
            </td>
            ${numberCellsHtml}
        </tr>
    `;

    // 5. DÒNG CUỐI CÙNG (TFOOT): TỰ ĐỘNG HIỂN THỊ XẾP LOẠI CHỮ
    const rankCellsHtml = evaluations.map((ev, mIdx) => `
        <td data-rank-idx="${mIdx}" class="bg-slate-100 border-t-2 border-t-navy-900 border-r border-slate-200 px-2 py-3 text-center">
            ${rankBadgeHtml(ev)}
        </td>
    `).join('');

    const tfootHtml = `
        <tfoot>
            <tr>
                <td class="sticky-col bg-slate-100 border-t-2 border-t-navy-900 border-r border-slate-300 px-3 sm:px-4 py-3 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.1)]">
                    <span class="text-xs sm:text-sm font-bold text-navy-900 uppercase tracking-wider">Xếp loại thi đua</span>
                </td>
                ${rankCellsHtml}
            </tr>
        </tfoot>
    `;

    table.innerHTML = `
        ${theadHtml}
        <tbody>
            ${minusSectionHeader}
            ${minusRowsHtml}
            ${plusSectionHeader}
            ${plusRowsHtml}
            ${numberSectionHeader}
            ${numberRowHtml}
        </tbody>
        ${tfootHtml}
    `;
}