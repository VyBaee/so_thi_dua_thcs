import { showToast } from './actions.js';
import { apiFetch } from './api.js';
import { escapeHtml } from './renderer.js';
import { buildAccountsWorkbook } from './excelAccounts.js';
import { loadExcelJS, downloadWorkbook } from './excelLoader.js';

const $ = id => document.getElementById(id);
const state = { students: [], issued: [], busy: new Set() };

function showMessage(text) {
    const box = $('accountsMessage');
    box.textContent = text || '';
    box.classList.toggle('hidden', !text);
}

async function callApi(url, method, body) {
    const { res, data } = await apiFetch(url, {
        method,
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không phản hồi đúng.');
    return data;
}

function statusOf(s) {
    if (!s.account) return s.active ? { text: 'Chưa có tài khoản', cls: 'text-slate-500' } : { text: 'Đã nghỉ học', cls: 'text-slate-400' };
    return s.account.locked ? { text: 'Đã khóa', cls: 'text-rose-700 font-semibold' } : { text: 'Đang hoạt động', cls: 'text-emerald-700 font-semibold' };
}

function visibleStudents() {
    const term = $('accountSearch').value.trim().toLowerCase();
    const filter = $('accountFilter').value;
    return state.students.filter(s => {
        if (term && !s.name.toLowerCase().includes(term)) return false;
        if (filter === 'none') return !s.account && s.active;
        if (filter === 'locked') return Boolean(s.account?.locked);
        return true;
    });
}

function actionsHtml(s) {
    const disabled = state.busy.has(s.id) ? 'disabled' : '';
    const btn = (action, label, extra = '') =>
        `<button type="button" data-action="${action}" ${disabled} class="text-xs font-semibold border border-slate-300 hover:bg-slate-50 rounded-lg px-2.5 py-1 cursor-pointer disabled:opacity-50 ${extra}">${label}</button>`;
    if (!s.account) return s.active ? btn('create', 'Tạo tài khoản', 'text-emerald-700 border-emerald-300') : '';
    return `${btn('reset', 'Đặt lại mật khẩu')} ${btn('lock', s.account.locked ? 'Mở khóa' : 'Khóa', s.account.locked ? '' : 'text-rose-700 border-rose-300')}`;
}

function render() {
    const rows = visibleStudents();
    $('accountRows').innerHTML = rows.map(s => {
        const st = statusOf(s);
        return `
            <tr class="border-t border-slate-200" data-student="${escapeHtml(s.id)}">
                <td class="px-3 py-1.5 font-medium">${escapeHtml(s.name)}</td>
                <td class="px-3 py-1.5 text-slate-600">${escapeHtml(s.groupName)}</td>
                <td class="px-3 py-1.5 text-slate-700">${s.account ? escapeHtml(s.account.email) : '-'}</td>
                <td class="px-3 py-1.5 ${st.cls}">${st.text}</td>
                <td class="px-3 py-1.5 whitespace-nowrap">${actionsHtml(s)}</td>
            </tr>`;
    }).join('') || '<tr><td colspan="5" class="px-3 py-6 text-center text-slate-500">Không có học sinh nào phù hợp.</td></tr>';

    const missing = state.students.filter(s => !s.account && s.active).length;
    const button = $('btnCreateAll');
    button.disabled = missing === 0 || state.busy.size > 0;
    button.textContent = missing ? `Tạo tài khoản cho ${missing} học sinh chưa có` : 'Tất cả học sinh đã có tài khoản';

    renderIssued();
}

function renderIssued() {
    $('issuedPanel').classList.toggle('hidden', state.issued.length === 0);
    $('issuedRows').innerHTML = state.issued.map((r, i) => `
        <tr class="border-t border-amber-200">
            <td class="px-2 py-1">${escapeHtml(r.name)}</td>
            <td class="px-2 py-1">${escapeHtml(r.groupName)}</td>
            <td class="px-2 py-1">${escapeHtml(r.email)}</td>
            <td class="px-2 py-1 font-mono font-bold">${escapeHtml(r.password)}</td>
            <td class="px-2 py-1"><button type="button" data-copy="${i}" class="text-xs font-semibold border border-amber-500 rounded-lg px-2 py-0.5 cursor-pointer hover:bg-amber-100">Sao chép</button></td>
        </tr>`).join('');
}

function remember(student, result) {
    state.issued = state.issued.filter(r => r.email !== result.email);
    state.issued.push({ name: student.name, groupName: student.groupName, email: result.email, password: result.password });
}

async function load() {
    try {
        const data = await callApi('/api/accounts', 'GET');
        state.students = data.students;
        showMessage('');
        render();
    } catch (err) {
        showMessage(`Không tải được danh sách tài khoản: ${err.message}`);
    }
}

async function runFor(student, task) {
    state.busy.add(student.id);
    render();
    try {
        return await task();
    } finally {
        state.busy.delete(student.id);
    }
}

async function createFor(student) {
    const result = await callApi('/api/accounts', 'POST', { studentId: student.id });
    student.account = { email: result.email, locked: false };
    remember(student, result);
}

async function onAction(student, action) {
    try {
        if (action === 'create') {
            await runFor(student, () => createFor(student));
            showToast(`Đã tạo tài khoản cho ${student.name}. Hãy ghi lại mật khẩu ở khung trên.`, '✅');
        } else if (action === 'reset') {
            if (!window.confirm(`Đặt lại mật khẩu cho ${student.name}? Mật khẩu cũ sẽ không dùng được nữa.`)) return;
            const result = await runFor(student, () => callApi(`/api/accounts/${student.id}/reset`, 'POST'));
            remember(student, result);
            showToast(`Đã đặt lại mật khẩu cho ${student.name}.`, '✅');
        } else if (action === 'lock') {
            const locking = !student.account.locked;
            if (locking && !window.confirm(`Khóa tài khoản của ${student.name}? Em sẽ không đăng nhập được nữa.`)) return;
            await runFor(student, () => callApi(`/api/accounts/${student.id}/lock`, 'POST', { locked: locking }));
            student.account.locked = locking;
            showToast(locking ? `Đã khóa tài khoản của ${student.name}.` : `Đã mở khóa tài khoản của ${student.name}.`, '✅');
        }
    } catch (err) {
        showToast(err.message, '⚠️');
    }
    render();
}

async function createAll() {
    const todo = state.students.filter(s => !s.account && s.active);
    if (todo.length === 0) return;
    if (!window.confirm(`Tạo tài khoản cho ${todo.length} học sinh? Mật khẩu tạm sẽ hiện ở khung phía trên.`)) return;

    let done = 0;
    let stopped = null;
    for (const student of todo) {
        state.busy.add(student.id);
        render();
        try {
            await createFor(student);
            done += 1;
        } catch (err) {
            stopped = `${student.name}: ${err.message}`;
            break;
        } finally {
            state.busy.delete(student.id);
        }
    }
    render();
    showToast(stopped ? `Đã tạo ${done}/${todo.length}. Dừng ở ${stopped}` : `Đã tạo ${done} tài khoản. Hãy tải Excel để phát cho học sinh.`, stopped ? '⚠️' : '✅');
}

async function exportIssued() {
    try {
        const ExcelJS = await loadExcelJS();
        const workbook = buildAccountsWorkbook(ExcelJS, { rows: state.issued });
        await downloadWorkbook(workbook, 'Tai_khoan_hoc_sinh.xlsx');
        showToast('Đã tải danh sách tài khoản.', '📊');
    } catch (err) {
        showToast(`Chưa xuất được Excel: ${err.message}`, '⚠️');
    }
}

async function copyPassword(index) {
    const r = state.issued[index];
    try {
        await navigator.clipboard.writeText(`${r.email} / ${r.password}`);
        showToast('Đã sao chép email và mật khẩu.', '📋');
    } catch (err) {
        showToast('Trình duyệt không cho sao chép. Hãy chọn và copy tay.', '⚠️');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    $('accountSearch').addEventListener('input', render);
    $('accountFilter').addEventListener('change', render);
    $('btnCreateAll').addEventListener('click', createAll);
    $('btnExportIssued').addEventListener('click', exportIssued);
    $('btnClearIssued').addEventListener('click', () => {
        if (window.confirm('Ẩn danh sách mật khẩu? Sau khi ẩn sẽ không xem lại được, chỉ có thể đặt lại mật khẩu.')) {
            state.issued = [];
            renderIssued();
        }
    });
    $('issuedRows').addEventListener('click', event => {
        const button = event.target.closest('[data-copy]');
        if (button) copyPassword(Number(button.dataset.copy));
    });
    $('accountRows').addEventListener('click', event => {
        const button = event.target.closest('[data-action]');
        const row = event.target.closest('tr[data-student]');
        if (!button || !row) return;
        const student = state.students.find(s => s.id === row.dataset.student);
        if (student) onAction(student, button.dataset.action);
    });
    window.addEventListener('beforeunload', event => { if (state.issued.length > 0) event.preventDefault(); });
    load();
});
