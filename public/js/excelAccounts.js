// File Excel danh sách tài khoản vừa cấp, để in và phát cho học sinh. ExcelJS được truyền từ ngoài.
const SIDE = { style: 'thin', color: { argb: 'FF94A3B8' } };
const BORDERS = { top: SIDE, left: SIDE, bottom: SIDE, right: SIDE };

// rows: [{ name, groupName, email, password }]
export function buildAccountsWorkbook(ExcelJS, { rows }) {
    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Sổ thi đua THCS';
    workbook.created = new Date();

    const sheet = workbook.addWorksheet('Tài khoản học sinh', {
        pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    });
    [6, 28, 10, 26, 16].forEach((w, i) => { sheet.getColumn(i + 1).width = w; });

    ['STT', 'Học sinh', 'Tổ', 'Email đăng nhập', 'Mật khẩu tạm'].forEach((text, i) => {
        const cell = sheet.getCell(1, i + 1);
        cell.value = text;
        cell.font = { bold: true, size: 11 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = BORDERS;
    });

    rows.forEach((r, index) => {
        [index + 1, r.name, r.groupName, r.email, r.password].forEach((value, i) => {
            const cell = sheet.getCell(index + 2, i + 1);
            cell.value = value;
            cell.numFmt = '@'; // mật khẩu toàn số hay có chữ e vẫn không bị Excel đổi
            cell.font = { size: 11, ...(i === 4 ? { name: 'Consolas' } : {}) };
            cell.alignment = { horizontal: i === 0 || i === 2 ? 'center' : 'left', vertical: 'middle' };
            cell.border = BORDERS;
        });
    });

    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    return workbook;
}
