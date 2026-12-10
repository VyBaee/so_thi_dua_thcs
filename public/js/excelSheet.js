// Dựng file Excel (.xlsx) đã định dạng sẵn cho bảng chấm của một tổ.
// ExcelJS được truyền vào từ ngoài, nên dùng được cả ở trình duyệt (tải bằng CDN) lẫn trong kiểm thử.
import { evaluateMember, countOf, isSingleCriterion } from './evaluator.js';

const LABEL_WIDTH = 46;
const MIN_NAME_WIDTH = 14;
const MAX_NAME_WIDTH = 26;

const BORDER_SIDE = { style: 'thin', color: { argb: 'FF94A3B8' } };
const BORDERS = { top: BORDER_SIDE, left: BORDER_SIDE, bottom: BORDER_SIDE, right: BORDER_SIDE };

const solid = argb => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });

const COLORS = {
    title: 'FF0F2542',
    header: 'FFE2E8F0',
    minusBand: 'FFFFE4E6',
    minusMark: 'FFFECDD3',
    plusBand: 'FFD1FAE5',
    plusMark: 'FFA7F3D0',
    numberBand: 'FFDBEAFE'
};

// Màu xếp loại giống nhãn trên màn hình chấm: [màu nền, màu chữ]
const RANK_COLORS = {
    'Tốt': ['FF059669', 'FFFFFFFF'],
    'Tốt nhắc nhở': ['FF0D9488', 'FFFFFFFF'],
    'Khá': ['FF2563EB', 'FFFFFFFF'],
    'Khá nhắc nhở': ['FFFBBF24', 'FF451A03'],
    'Trung bình': ['FFF97316', 'FFFFFFFF'],
    'Yếu': ['FFE11D48', 'FFFFFFFF'],
    'Kém': ['FF991B1B', 'FFFFFFFF']
};

// 2026-12-02 -> 02/12/2026
export function formatDateVN(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
    return match ? `${match[3]}/${match[2]}/${match[1]}` : String(iso ?? '');
}

// Tên trang tính tối đa 31 ký tự và không chứa \ / * ? : [ ]
export function sheetNameFor(groupName, date) {
    return `${groupName} - ${date}`.replace(/[\\/*?:[\]]/g, '').slice(0, 31);
}

function nameWidth(name) {
    return Math.min(MAX_NAME_WIDTH, Math.max(MIN_NAME_WIDTH, String(name).length + 4));
}

export function buildGroupWorkbook(ExcelJS, { group, criteria, date, note }) {
    const members = group.members;
    const lastCol = 1 + members.length;

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sổ thi đua THCS';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet(sheetNameFor(group.name, date), {
        views: [{ showGridLines: false }],
        pageSetup: {
            paperSize: 9, // A4
            orientation: 'landscape',
            fitToPage: true,
            fitToWidth: 1,
            fitToHeight: 0,
            horizontalCentered: true,
            margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.3, footer: 0.3 }
        }
    });

    sheet.getColumn(1).width = LABEL_WIDTH;
    members.forEach((m, i) => { sheet.getColumn(i + 2).width = nameWidth(m.name); });
    const totalWidth = LABEL_WIDTH + members.reduce((sum, m) => sum + nameWidth(m.name), 0);

    const mergeRow = (row) => {
        if (lastCol > 1) sheet.mergeCells(row, 1, row, lastCol);
    };

    let row = 1;

    // Tiêu đề
    const title = sheet.getCell(row, 1);
    title.value = `SỔ CHẤM THI ĐUA - ${group.name.toUpperCase()}`;
    title.font = { bold: true, size: 16, color: { argb: 'FFFFFFFF' } };
    title.fill = solid(COLORS.title);
    title.alignment = { horizontal: 'center', vertical: 'middle' };
    mergeRow(row);
    sheet.getRow(row).height = 32;
    row += 1;

    // Ngày và ghi chú
    const dateCell = sheet.getCell(row, 1);
    dateCell.value = `Ngày: ${formatDateVN(date)}`;
    dateCell.font = { bold: true, size: 12 };
    dateCell.alignment = { horizontal: 'left', vertical: 'middle' };
    mergeRow(row);
    sheet.getRow(row).height = 22;
    row += 1;

    if (note) {
        const noteCell = sheet.getCell(row, 1);
        noteCell.value = `Ghi chú: ${note}`;
        noteCell.font = { italic: true, size: 11 };
        noteCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
        mergeRow(row);
        // Ô gộp không tự giãn dòng, nên ước lượng số dòng theo độ rộng bảng
        sheet.getRow(row).height = 18 * Math.max(1, Math.ceil((note.length + 9) / totalWidth));
        row += 1;
    }

    row += 1; // dòng trống

    // Dòng tên học sinh
    const headerRow = row;
    const headerLabel = sheet.getCell(row, 1);
    headerLabel.value = 'Đề mục thi đua';
    members.forEach((m, i) => { sheet.getCell(row, i + 2).value = m.name; });
    for (let c = 1; c <= lastCol; c++) {
        const cell = sheet.getCell(row, c);
        cell.font = { bold: true, size: 11 };
        cell.fill = solid(COLORS.header);
        cell.alignment = { horizontal: c === 1 ? 'left' : 'center', vertical: 'middle', wrapText: true };
        cell.border = BORDERS;
    }
    sheet.getRow(row).height = 34;
    row += 1;

    // Dải tiêu đề của từng nhóm
    const addBand = (text, color) => {
        const cell = sheet.getCell(row, 1);
        cell.value = text;
        cell.font = { bold: true, size: 11 };
        cell.alignment = { horizontal: 'left', vertical: 'middle' };
        for (let c = 1; c <= lastCol; c++) {
            sheet.getCell(row, c).fill = solid(color);
            sheet.getCell(row, c).border = BORDERS;
        }
        mergeRow(row);
        sheet.getRow(row).height = 22;
        row += 1;
    };

    // Một dòng đề mục: nhãn ở cột A, dấu X ở cột của học sinh có tích
    const addCriteriaRows = (items, checkedKey, markColor) => {
        items.forEach(item => {
            const labelCell = sheet.getCell(row, 1);
            labelCell.value = item.label;
            labelCell.font = { size: 11 };
            labelCell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
            labelCell.border = BORDERS;

            members.forEach((m, i) => {
                const cell = sheet.getCell(row, i + 2);
                const n = countOf(m[checkedKey]?.[item.id]);
                const checked = n > 0;
                const single = isSingleCriterion(checkedKey === 'minusChecked' ? 'minus' : 'plus', item);
                cell.value = !checked ? '' : single ? 'X' : n; // đề mục đếm số lần ghi số lần
                cell.font = { bold: true, size: 12 };
                cell.alignment = { horizontal: 'center', vertical: 'middle' };
                cell.border = BORDERS;
                if (checked) cell.fill = solid(markColor);
            });
            row += 1;
        });
    };

    addBand('NHÓM 1: ĐIỂM TRỪ', COLORS.minusBand);
    addCriteriaRows(criteria.minus, 'minusChecked', COLORS.minusMark);

    addBand('NHÓM 2: ĐIỂM CỘNG', COLORS.plusBand);
    addCriteriaRows(criteria.plus, 'plusChecked', COLORS.plusMark);

    addBand('NHÓM 3: DÒNG GHI SỐ (0-10)', COLORS.numberBand);
    const numberLabel = sheet.getCell(row, 1);
    numberLabel.value = criteria.numberLabel;
    numberLabel.font = { size: 11 };
    numberLabel.alignment = { horizontal: 'left', vertical: 'middle', wrapText: true };
    numberLabel.border = BORDERS;
    members.forEach((m, i) => {
        const cell = sheet.getCell(row, i + 2);
        cell.value = String(m.scoreNumber ?? '').trim(); // luôn là chữ, để "8, 4" không bị Excel đổi thành số
        cell.numFmt = '@';
        cell.font = { size: 11 };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = BORDERS;
    });
    row += 2; // chừa một dòng trống

    // Xếp loại
    const rankLabel = sheet.getCell(row, 1);
    rankLabel.value = 'XẾP LOẠI THI ĐUA';
    rankLabel.font = { bold: true, size: 12 };
    rankLabel.fill = solid(COLORS.header);
    rankLabel.alignment = { horizontal: 'left', vertical: 'middle' };
    rankLabel.border = BORDERS;
    members.forEach((m, i) => {
        const rank = evaluateMember(m, criteria).rank;
        const [fill, text] = RANK_COLORS[rank] || RANK_COLORS['Kém'];
        const cell = sheet.getCell(row, i + 2);
        cell.value = rank;
        cell.font = { bold: true, size: 11, color: { argb: text } };
        cell.fill = solid(fill);
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = BORDERS;
    });
    sheet.getRow(row).height = 28;

    // Giữ cố định dòng tên học sinh và cột đề mục khi cuộn
    sheet.views = [{ state: 'frozen', xSplit: 1, ySplit: headerRow, showGridLines: false }];

    return workbook;
}
