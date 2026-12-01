import { evaluateMember, findDecimalScores } from './evaluator.js';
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
    const rankCounts = {};
    evaluations.forEach(ev => {
        rankCounts[ev.rank] = (rankCounts[ev.rank] || 0) + 1;
    });

    const statsHtml = Object.entries(rankCounts).map(([rankName, count]) => {
        let pillClass = 'bg-slate-100 text-slate-700 border-slate-200';
        if (rankName === 'Tốt') pillClass = 'bg-emerald-50 text-emerald-700 border-emerald-200';
        else if (rankName === 'Tốt nhắc nhở') pillClass = 'bg-teal-50 text-teal-700 border-teal-200';
        else if (rankName === 'Khá') pillClass = 'bg-blue-50 text-blue-700 border-blue-200';
        else if (rankName === 'Khá nhắc nhở') pillClass = 'bg-amber-50 text-amber-800 border-amber-200';
        else if (rankName === 'Trung bình') pillClass = 'bg-orange-50 text-orange-700 border-orange-200';
        else if (rankName === 'Yếu') pillClass = 'bg-rose-50 text-rose-700 border-rose-200';
        else if (rankName === 'Kém') pillClass = 'bg-red-100 text-red-800 border-red-300';

        return `<span class="px-2 py-0.5 rounded border font-semibold ${pillClass}">${rankName}: ${count}</span>`;
    }).join('');
    document.getElementById('groupStatsSummary').innerHTML = statsHtml;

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
                Tích vào ô tương ứng với thành viên vi phạm
            </td>
        </tr>
    `;

    const minusRowsHtml = criteria.minus.map((item, cIdx) => {
        const cellsHtml = members.map((m, mIdx) => {
            const isChecked = !!(m.minusChecked && m.minusChecked[item.id]);
            return `
                <td class="border-b border-r border-slate-200 p-0 text-center transition ${isChecked ? 'bg-rose-50/90' : 'hover:bg-slate-50'}">
                    <label class="w-full h-11 flex items-center justify-center cursor-pointer select-none">
                        <input type="checkbox"
                            ${isChecked ? 'checked' : ''}
                            data-action="toggle-check"
                            data-member-idx="${mIdx}"
                            data-type="minus"
                            data-criterion-id="${item.id}"
                            class="custom-checkbox accent-rose-600 border-slate-300">
                    </label>
                </td>
            `;
        }).join('');

        return `
            <tr class="group/row">
                <td class="sticky-col bg-white group-hover/row:bg-slate-50 border-b border-r border-slate-200 px-3 sm:px-4 py-2 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                    <div class="flex items-center justify-between gap-1.5">
                        <span class="text-xs sm:text-sm text-slate-800 font-medium leading-snug">${escapeHtml(item.label)}</span>
                        <div class="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition">
                            <button type="button" data-action="edit-criterion" data-type="minus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-navy-800 p-1 rounded cursor-pointer" title="Sửa tên đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>
                            ${criteria.minus.length > 1 ? `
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
                Tích vào ô thành tích để cộng điểm hoặc gỡ điểm lỗi
            </td>
        </tr>
    `;

    const plusRowsHtml = criteria.plus.map((item, cIdx) => {
        const cellsHtml = members.map((m, mIdx) => {
            const isChecked = !!(m.plusChecked && m.plusChecked[item.id]);
            return `
                <td class="border-b border-r border-slate-200 p-0 text-center transition ${isChecked ? 'bg-emerald-50/90' : 'hover:bg-slate-50'}">
                    <label class="w-full h-11 flex items-center justify-center cursor-pointer select-none">
                        <input type="checkbox"
                            ${isChecked ? 'checked' : ''}
                            data-action="toggle-check"
                            data-member-idx="${mIdx}"
                            data-type="plus"
                            data-criterion-id="${item.id}"
                            class="custom-checkbox accent-emerald-600 border-slate-300">
                    </label>
                </td>
            `;
        }).join('');

        return `
            <tr class="group/row">
                <td class="sticky-col bg-white group-hover/row:bg-slate-50 border-b border-r border-slate-200 px-3 sm:px-4 py-2 shadow-[2px_0_5px_-2px_rgba(0,0,0,0.06)]">
                    <div class="flex items-center justify-between gap-1.5">
                        <span class="text-xs sm:text-sm text-slate-800 font-medium leading-snug">${escapeHtml(item.label)}</span>
                        <div class="flex items-center gap-0.5 shrink-0 opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 transition">
                            <button type="button" data-action="edit-criterion" data-type="plus" data-c-idx="${cIdx}" class="text-slate-400 hover:text-navy-800 p-1 rounded cursor-pointer" title="Sửa tên đề mục">
                                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" /></svg>
                            </button>
                            ${criteria.plus.length > 1 ? `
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
                Nhập điểm nguyên, nhiều điểm cách nhau dấu phẩy (VD: 8, 4, 10). Từ 6→10 cộng 1→5; từ 4→0 trừ 1→5; điểm 5 giữ nguyên.
            </td>
        </tr>
    `;

    const numberCellsHtml = members.map((m, mIdx) => {
        const rawStr = m.scoreNumber !== undefined && m.scoreNumber !== null ? String(m.scoreNumber) : '';
        const ev = evaluations[mIdx];
        const hasScores = ev.parsedScores.length > 0;

        let inputBorder = 'border-slate-300 bg-white text-slate-800';
        let hintHtml = '<span class="text-[10px] text-slate-400">Cách nhau dấu phẩy</span>';

        if (hasScores) {
            if (ev.numberNetDelta > 0) {
                inputBorder = 'border-rose-400 bg-rose-50 text-rose-900 font-semibold';
                hintHtml = `<span class="text-[10px] font-semibold text-rose-700">+${ev.numberNetDelta} lỗi (${ev.parsedScores.length} điểm)</span>`;
            } else if (ev.numberNetDelta < 0) {
                inputBorder = 'border-emerald-400 bg-emerald-50 text-emerald-900 font-semibold';
                hintHtml = `<span class="text-[10px] font-semibold text-emerald-700">Gỡ ${Math.abs(ev.numberNetDelta)} lỗi (${ev.parsedScores.length} điểm)</span>`;
            } else {
                inputBorder = 'border-blue-400 bg-blue-50/60 text-navy-900 font-semibold';
                hintHtml = `<span class="text-[10px] font-medium text-navy-800">Hòa 0đ (${ev.parsedScores.length} điểm)</span>`;
            }
        }

        const decimals = findDecimalScores(rawStr);
        if (decimals.length) {
            inputBorder = 'border-red-600 bg-red-50 text-red-900 font-semibold';
            hintHtml = `<span class="text-[10px] font-bold text-red-700">Lỗi: điểm lẻ ${escapeHtml(decimals.join('; '))}. Chỉ nhập điểm nguyên</span>`;
        }

        return `
            <td class="border-b border-r border-slate-200 p-2 text-center bg-slate-50/30 align-middle">
                <div class="flex flex-col items-center justify-center gap-1">
                    <input type="text"
                        inputmode="decimal"
                        placeholder="VD: 8, 4, 5"
                        value="${escapeHtml(rawStr)}"
                        data-action="update-number"
                        data-member-idx="${mIdx}"
                        class="w-24 sm:w-28 h-9 px-2 text-center text-xs sm:text-sm rounded-lg border ${inputBorder} focus:outline-none focus:ring-2 focus:ring-navy-800 transition">
                    ${hintHtml}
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
    const rankCellsHtml = evaluations.map(ev => `
        <td class="bg-slate-100 border-t-2 border-t-navy-900 border-r border-slate-200 px-2 py-3 text-center">
            <span class="inline-block px-2.5 py-1 rounded-md text-xs sm:text-sm font-bold border shadow-2xs whitespace-nowrap ${ev.badgeClass}">
                ${ev.rank}
            </span>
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