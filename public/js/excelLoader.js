// Tải thư viện ExcelJS (CDN) và đưa file .xlsx xuống máy. Dùng chung cho trang chấm và trang tổng kết.
const EXCELJS_URL = 'https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
let exceljsPromise = null;

// Chỉ tải thư viện Excel khi lần đầu bấm xuất, để trang chấm không chậm đi
export function loadExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (!exceljsPromise) {
        exceljsPromise = new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = EXCELJS_URL;
            script.async = true;
            script.onload = () => (window.ExcelJS
                ? resolve(window.ExcelJS)
                : reject(new Error('Thư viện Excel không khởi động được.')));
            script.onerror = () => {
                exceljsPromise = null; // cho phép thử lại
                script.remove();
                reject(new Error('Không tải được thư viện xuất Excel. Hãy kiểm tra kết nối mạng.'));
            };
            document.head.appendChild(script);
        });
    }
    return exceljsPromise;
}

export async function downloadWorkbook(workbook, fileName) {
    const buffer = await workbook.xlsx.writeBuffer();
    const url = URL.createObjectURL(new Blob([buffer], { type: XLSX_MIME }));
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
}
