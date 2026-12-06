// Dựng file Excel hạnh kiểm học kỳ / cả năm. ExcelJS được truyền từ ngoài.
import { NOT_GRADED } from './periodSummary.js';

const SIDE = { style: 'thin', color: { argb: 'FF94A3B8' } };
const BORDERS = { top: SIDE, left: SIDE, bottom: SIDE, right: SIDE };
const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const HEADER = 'FFE2E8F0';
const RANK_COLORS = {
    'Tốt': ['FF059669', 'FFFFFFFF'],
    'Tốt nhắc nhở': ['FF0D9488', 'FFFFFFFF'],
    'Khá': ['FF2563EB', 'FFFFFFFF'],
    'Khá nhắc nhở': ['FFFBBF24', 'FF451A03'],
    'Trung bình': ['FFF97316', 'FFFFFFFF'],
    'Yếu': ['FFE11D48', 'FFFFFFFF'],
    'Kém': ['FF991B1B', 'FFFFFFFF']
};

function style(cell, { bold = false, align = 'center', fill = null, color = null } = {}) {
    cell.font = { bold, size: 11, ...(color ? { color: { argb: color } } : {}) };
    cell.alignment = { horizontal: align, vertical: 'middle', wrapText: true };
    cell.border = BORDERS;
    if (fill) cell.fill = solid(fill);
}

// finals: Map(studentId -> { finalRank, note })
export function buildConductWorkbook(ExcelJS, { title, summary, finals }) {
    const { columns, students } = summary;
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sổ thi đua THCS';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Hạnh kiểm', {
        views: [{ showGridLines: false }],
        pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0, horizontalCentered: true }
    });

    // Cột: Học sinh | Tổ | các cột tuần/học kỳ | Số ngày chấm | Tổng điểm trừ | Gợi ý | Hạnh kiểm chốt | Ghi chú
    const lastCol = 2 + columns.length + 5;
    sheet.getColumn(1).width = 26;
    sheet.getColumn(2).width = 10;
    columns.forEach((_, i) => { sheet.getColumn(3 + i).width = columns.length > 4 ? 5.5 : 10; });
    [10, 10, 15, 16, 28].forEach((w, i) => { sheet.getColumn(3 + columns.length + i).width = w; });

    const heading = sheet.getCell(1, 1);
    heading.value = `HẠNH KIỂM - ${title.toUpperCase()}`;
    heading.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
    heading.fill = solid('FF0F2542');
    heading.alignment = { horizontal: 'center', vertical: 'middle' };
    sheet.mergeCells(1, 1, 1, lastCol);
    sheet.getRow(1).height = 32;

    const headerRow = 3;
    const headers = ['Học sinh', 'Tổ', ...columns.map(c => c.label), 'Số ngày chấm', 'Tổng điểm trừ', 'Gợi ý', 'Hạnh kiểm chốt', 'Ghi chú'];
    headers.forEach((text, i) => {
        const cell = sheet.getCell(headerRow, i + 1);
        cell.value = text;
        style(cell, { bold: true, fill: HEADER });
    });
    sheet.getRow(headerRow).height = 34;

    students.forEach((s, index) => {
        const row = headerRow + 1 + index;
        const final = finals.get(s.id);
        sheet.getCell(row, 1).value = s.name;
        sheet.getCell(row, 2).value = s.groupName;
        style(sheet.getCell(row, 1), { align: 'left' });
        style(sheet.getCell(row, 2), { align: 'left' });
        s.cells.forEach((value, i) => {
            const cell = sheet.getCell(row, 3 + i);
            cell.value = value === null ? '' : value;
            style(cell);
        });
        const base = 3 + columns.length;
        sheet.getCell(row, base).value = s.gradedDays;
        sheet.getCell(row, base + 1).value = s.total ?? '';
        sheet.getCell(row, base + 2).value = s.suggested;
        sheet.getCell(row, base + 3).value = final?.finalRank || '';
        sheet.getCell(row, base + 4).value = final?.note || '';
        [0, 1].forEach(k => style(sheet.getCell(row, base + k)));
        style(sheet.getCell(row, base + 2), { bold: true });
        style(sheet.getCell(row, base + 4), { align: 'left' });

        const suggestedColors = s.suggested === NOT_GRADED ? null : RANK_COLORS[s.suggested];
        if (suggestedColors) style(sheet.getCell(row, base + 2), { bold: true, fill: suggestedColors[0], color: suggestedColors[1] });
        const finalColors = final?.finalRank ? RANK_COLORS[final.finalRank] : null;
        style(sheet.getCell(row, base + 3), { bold: true, fill: finalColors?.[0] || null, color: finalColors?.[1] || null });
    });

    sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: headerRow, showGridLines: false }];
    return workbook;
}
