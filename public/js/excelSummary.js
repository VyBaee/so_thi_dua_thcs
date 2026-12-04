// Dựng file Excel tổng kết tuần. ExcelJS được truyền từ ngoài (trình duyệt tải bằng CDN, kiểm thử truyền bản giả hoặc thật).
import { formatShort, dayName, weekdayIndex } from './calendar.js';
import { NOT_GRADED } from './weekSummary.js';

const SIDE = { style: 'thin', color: { argb: 'FF94A3B8' } };
const BORDERS = { top: SIDE, left: SIDE, bottom: SIDE, right: SIDE };
const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const COLORS = { title: 'FF0F2542', header: 'FFE2E8F0', off: 'FFF1F5F9' };
const RANK_COLORS = {
    'Tốt': ['FF059669', 'FFFFFFFF'],
    'Tốt nhắc nhở': ['FF0D9488', 'FFFFFFFF'],
    'Khá': ['FF2563EB', 'FFFFFFFF'],
    'Khá nhắc nhở': ['FFFBBF24', 'FF451A03'],
    'Trung bình': ['FFF97316', 'FFFFFFFF'],
    'Yếu': ['FFE11D48', 'FFFFFFFF'],
    'Kém': ['FF991B1B', 'FFFFFFFF']
};
export const TREND_TEXT = { better: 'Tiến bộ', worse: 'Giảm', same: 'Bằng tuần trước', null: '-' };

export function trendText(trend) {
    return TREND_TEXT[trend ?? 'null'];
}

const dayHeader = day => `${dayName(weekdayIndex(day.date))}\n${formatShort(day.date)}${day.schoolDay ? '' : '\n(không học)'}`;

function styleCell(cell, { bold = false, align = 'center', fill = null, color = null } = {}) {
    cell.font = { bold, size: 11, ...(color ? { color: { argb: color } } : {}) };
    cell.alignment = { horizontal: align, vertical: 'middle', wrapText: true };
    cell.border = BORDERS;
    if (fill) cell.fill = solid(fill);
}

export function buildWeekWorkbook(ExcelJS, { weekTitle, summary }) {
    const { days, groups, students } = summary;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sổ thi đua THCS';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Tổng kết tuần'.slice(0, 31), {
        views: [{ showGridLines: false }],
        pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true }
    });

    // Cột: Học sinh | Tổ | 7 ngày | Số ngày chấm | Điểm trừ | Xếp loại | So tuần trước
    const lastCol = 2 + days.length + 4;
    sheet.getColumn(1).width = 26;
    sheet.getColumn(2).width = 10;
    days.forEach((_, i) => { sheet.getColumn(3 + i).width = 9; });
    [10, 10, 15, 16].forEach((w, i) => { sheet.getColumn(3 + days.length + i).width = w; });

    let row = 1;
    const title = sheet.getCell(row, 1);
    title.value = `TỔNG KẾT THI ĐUA - ${weekTitle.toUpperCase()}`;
    title.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
    title.fill = solid(COLORS.title);
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.mergeCells(row, 1, row, lastCol);
    sheet.getRow(row).height = 32;
    row += 2;

    // Bảng xếp hạng tổ
    const groupHeaders = ['Tổ', 'Hạng', 'Số lượt chấm', 'Điểm trừ TB / lượt', 'So tuần trước'];
    const groupCols = [1, 2, 3, 5, 7];
    sheet.getCell(row, 1).value = 'XẾP HẠNG CÁC TỔ (điểm trừ trung bình trên mỗi lượt chấm, thấp hơn là tốt hơn)';
    sheet.getCell(row, 1).font = { bold: true, size: 12 };
    sheet.mergeCells(row, 1, row, lastCol);
    row += 1;
    groupHeaders.forEach((text, i) => {
        sheet.getCell(row, groupCols[i]).value = text;
        styleCell(sheet.getCell(row, groupCols[i]), { bold: true, fill: COLORS.header });
    });
    sheet.mergeCells(row, 3, row, 4);
    sheet.mergeCells(row, 5, row, 6);
    sheet.mergeCells(row, 7, row, 8);
    sheet.getRow(row).height = 30;
    row += 1;
    groups.forEach(g => {
        const values = [g.name, g.position ?? NOT_GRADED, g.gradedCount, g.avg ?? '', trendText(g.trend)];
        values.forEach((v, i) => {
            sheet.getCell(row, groupCols[i]).value = v;
            styleCell(sheet.getCell(row, groupCols[i]), { align: i === 0 ? 'left' : 'center' });
        });
        sheet.mergeCells(row, 3, row, 4);
        sheet.mergeCells(row, 5, row, 6);
        sheet.mergeCells(row, 7, row, 8);
        row += 1;
    });
    row += 1;

    // Bảng học sinh
    const headers = [
        'Học sinh', 'Tổ',
        ...days.map(dayHeader),
        'Số ngày chấm', 'Điểm trừ tuần', 'Xếp loại tuần', 'So tuần trước'
    ];
    headers.forEach((text, i) => {
        const cell = sheet.getCell(row, i + 1);
        cell.value = text;
        const off = i >= 2 && i < 2 + days.length && !days[i - 2].schoolDay;
        styleCell(cell, { bold: true, fill: off ? COLORS.off : COLORS.header });
    });
    sheet.getRow(row).height = 46;
    const headerRow = row;
    row += 1;

    students.forEach(s => {
        const values = [s.name, s.groupName];
        values.forEach((v, i) => {
            sheet.getCell(row, i + 1).value = v;
            styleCell(sheet.getCell(row, i + 1), { align: 'left' });
        });
        days.forEach((day, i) => {
            const cell = sheet.getCell(row, 3 + i);
            const entry = s.cells[day.date];
            cell.value = entry ? entry.penalty : '';
            const [fill, text] = entry ? (RANK_COLORS[entry.rank] || RANK_COLORS['Kém']) : [day.schoolDay ? null : COLORS.off, null];
            styleCell(cell, { bold: Boolean(entry), fill, color: text });
        });
        const base = 3 + days.length;
        sheet.getCell(row, base).value = s.gradedDays;
        sheet.getCell(row, base + 1).value = s.total ?? '';
        sheet.getCell(row, base + 2).value = s.rank;
        sheet.getCell(row, base + 3).value = trendText(s.trend);
        [0, 1, 3].forEach(k => styleCell(sheet.getCell(row, base + k)));
        const [fill, text] = RANK_COLORS[s.rank] || [null, null];
        styleCell(sheet.getCell(row, base + 2), { bold: true, fill, color: text });
        row += 1;
    });

    sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: headerRow, showGridLines: false }];
    return workbook;
}
