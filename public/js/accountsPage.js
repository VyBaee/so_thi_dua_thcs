import { showToast, openTextPromptModal } from './actions.js';
import { apiFetch } from './api.js';
import { escapeHtml } from './renderer.js';
import { buildAccountsWorkbook } from './excelAccounts.js';
import { loadExcelJS, downloadWorkbook } from './excelLoader.js';

const $ = id => document.getElementById(id);
const isAdmin = document.body.dataset.isAdmin === 'true'; // chỉ admin thấy và sửa tài khoản giáo viên

// Mọi tài khoản dùng chung một bảng: giáo viên ('teacher') và học sinh ('student'; có thêm cờ isLeader)
const state = { students: [], teachers: [], groups: [], issued: [], busy: new Set() };

const ROLES = [
    { value: 'teacher', label: 'Giáo viên' },
    { value: 'leader', label: 'Tổ trưởng' },
    { value: 'student', label: 'Học sinh' },
    { value: 'parent', label: 'Phụ huynh' }
];
const roleOf = row => (row.kind === 'teacher' ? 'teacher' : row.isLeader ? 'leader' : 'student');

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

// Danh sách chung: giáo viên trước, rồi học sinh theo thứ tự tổ
function allRows() {
    return [
        ...state.teachers.map(t => ({
            kind: 'teacher', id: t.id, name: t.name, groupId: null, groupName: '', active: true,
            account: { email: t.email, locked: t.locked }
        })),
        ...state.students.map(s => ({ kind: 'student', ...s }))
    ];
}

function statusOf(row) {
    if (!row.account) return row.active ? { key: 'none', text: 'Chưa có tài khoản', cls: 'text-slate-500' } : { key: 'none', text: 'Đã nghỉ học', cls: 'text-slate-400' };
    return row.account.locked
        ? { key: 'locked', text: 'Đã khóa', cls: 'text-rose-700 font-semibold' }
        : { key: 'active', text: 'Đang hoạt động', cls: 'text-emerald-700 font-semibold' };
}

// ----- Bộ lọc -----

function visibleRows() {
    const term = $('accountSearch').value.trim().toLowerCase();
    const role = $('filterRole').value;
    const group = $('filterGroup').value;
    const status = $('filterStatus').value;
    return allRows().filter(row => {
        if (term && !(row.name.toLowerCase().includes(term) || (row.account?.email || '').toLowerCase().includes(term))) return false;
        if (role !== 'all' && roleOf(row) !== role) return false;
        if (group !== 'all' && String(row.groupId) !== group) return false;
        if (status !== 'all' && statusOf(row).key !== status) return false;
        return true;
    });
}

function clearFilters() {
    $('accountSearch').value = '';
    ['filterRole', 'filterGroup', 'filterStatus'].forEach(id => { $(id).value = 'all'; });
    render();
}

// ----- Hiển thị -----

function roleSelectHtml(row) {
    const current = roleOf(row);
    // Học sinh chỉ đổi qua lại giữa Học sinh và Tổ trưởng; các vai trò còn lại chưa đổi trực tiếp được
    const allowed = row.kind === 'student' && row.active ? ['student', 'leader'] : [];
    const disabled = !allowed.length || state.busy.has(row.id);
    const options = ROLES.map(r =>
        `<option value="${r.value}" ${r.value === current ? 'selected' : ''} ${r.value !== current && !allowed.includes(r.value) ? 'disabled' : ''}>${r.label}</option>`
    ).join('');
    return `<select data-role ${disabled ? 'disabled' : ''} class="border border-slate-300 rounded-lg px-2 py-1 text-sm bg-white cursor-pointer disabled:opacity-60 disabled:cursor-default">${options}</select>`;
}

// Tổ: học sinh đang học đổi được bằng ô chọn; giáo viên và học sinh đã nghỉ chỉ hiển thị
function groupSelectHtml(row) {
    if (row.kind !== 'student' || !row.active) return escapeHtml(row.groupName) || '-';
    const options = state.groups.map(g =>
        `<option value="${g.id}" ${g.id === row.groupId ? 'selected' : ''}>${escapeHtml(g.name)}</option>`
    ).join('');
    return `<select data-group ${state.busy.has(row.id) ? 'disabled' : ''} class="border border-slate-300 rounded-lg px-2 py-1 text-sm bg-white cursor-pointer disabled:opacity-60">${options}</select>`;
}

function actionsHtml(row) {
    const disabled = state.busy.has(row.id) ? 'disabled' : '';
    const btn = (action, label, extra = '') =>
        `<button type="button" data-action="${action}" ${disabled} class="text-xs font-semibold border border-slate-300 hover:bg-slate-50 rounded-lg px-2.5 py-1 cursor-pointer disabled:opacity-50 ${extra}">${label}</button>`;
    if (!row.account) return row.active ? btn('create', 'Tạo tài khoản', 'text-emerald-700 border-emerald-300') : '';
    return `${btn('reset', 'Đặt lại mật khẩu')} ${btn('lock', row.account.locked ? 'Mở khóa' : 'Khóa', row.account.locked ? '' : 'text-rose-700 border-rose-300')}`;
}

function render() {
    const rows = visibleRows();
    const total = state.teachers.length + state.students.length;
    $('accountCount').textContent = `Hiển thị ${rows.length} / ${total}`;

    $('accountRows').innerHTML = rows.map(row => {
        const st = statusOf(row);
        return `
            <tr class="border-t border-slate-200" data-kind="${row.kind}" data-id="${escapeHtml(row.id)}">
                <td class="px-3 py-1.5 font-medium">${escapeHtml(row.name)}</td>
                <td class="px-3 py-1.5 text-slate-600">${groupSelectHtml(row)}</td>
                <td class="px-3 py-1.5 text-slate-700">${row.account ? escapeHtml(row.account.email) : '-'}</td>
                <td class="px-3 py-1.5">${roleSelectHtml(row)}</td>
                <td class="px-3 py-1.5 ${st.cls}">${st.text}</td>
                <td class="px-3 py-1.5 whitespace-nowrap">${actionsHtml(row)}</td>
            </tr>`;
    }).join('') || '<tr><td colspan="6" class="px-3 py-6 text-center text-slate-500">Không có tài khoản nào phù hợp bộ lọc.</td></tr>';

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

function remember(row, result) {
    state.issued = state.issued.filter(r => r.email !== result.email);
    state.issued.push({ name: row.name, groupName: row.groupName || 'Giáo viên', email: result.email, password: result.password });
}

// ----- Tải dữ liệu -----

async function load() {
    try {
        const data = await callApi('/api/accounts', 'GET');
        state.students = data.students;
        state.groups = data.groups;
        if (isAdmin) state.teachers = (await callApi('/api/accounts/teachers', 'GET')).teachers;

        const keep = $('filterGroup').value;
        $('filterGroup').innerHTML = '<option value="all">Tất cả</option>' +
            state.groups.map(g => `<option value="${g.id}">${escapeHtml(g.name)}</option>`).join('');
        $('filterGroup').value = state.groups.some(g => String(g.id) === keep) ? keep : 'all';

        showMessage('');
        render();
    } catch (err) {
        showMessage(`Không tải được danh sách tài khoản: ${err.message}`);
    }
}

// ----- Thao tác -----

async function runFor(row, task) {
    state.busy.add(row.id);
    render();
    try {
        return await task();
    } finally {
        state.busy.delete(row.id);
    }
}

const apiBase = row => (row.kind === 'teacher' ? `/api/accounts/teachers/${row.id}` : `/api/accounts/${row.id}`);

async function createFor(student) {
    const result = await callApi('/api/accounts', 'POST', { studentId: student.id });
    student.account = { email: result.email, locked: false };
    remember(student, result);
}

async function onAction(row, action) {
    try {
        if (action === 'create') {
            await runFor(row, () => createFor(row));
            showToast(`Đã tạo tài khoản cho ${row.name}. Hãy ghi lại mật khẩu ở khung trên.`, '✅');
        } else if (action === 'reset') {
            if (!window.confirm(`Đặt lại mật khẩu cho ${row.name}? Mật khẩu cũ sẽ không dùng được nữa.`)) return;
            const result = await runFor(row, () => callApi(`${apiBase(row)}/reset`, 'POST'));
            remember(row, result);
            showToast(`Đã đặt lại mật khẩu cho ${row.name}.`, '✅');
        } else if (action === 'lock') {
            const locking = !row.account.locked;
            if (locking && !window.confirm(`Khóa tài khoản của ${row.name}? Tài khoản sẽ không đăng nhập được nữa.`)) return;
            await runFor(row, () => callApi(`${apiBase(row)}/lock`, 'POST', { locked: locking }));
            row.account.locked = locking;
            showToast(locking ? `Đã khóa tài khoản của ${row.name}.` : `Đã mở khóa tài khoản của ${row.name}.`, '✅');
        }
    } catch (err) {
        showToast(err.message, '⚠️');
    }
    render();
}

// Đổi vai trò của học sinh bằng ô chọn: Tổ trưởng thì thay người cũ của tổ, Học sinh thì bỏ tổ trưởng
async function onRoleChange(student, value) {
    if (value !== 'leader' && value !== 'student') { render(); return; }
    const becoming = value === 'leader';
    if (becoming === Boolean(student.isLeader)) { render(); return; }
    try {
        await runFor(student, () => callApi('/api/accounts/leader', 'PUT', { groupId: student.groupId, studentId: becoming ? student.id : null }));
        for (const s of state.students) if (s.groupId === student.groupId) s.isLeader = false;
        student.isLeader = becoming;
        showToast(becoming ? `${student.name} là tổ trưởng của ${student.groupName}.` : `Đã bỏ tổ trưởng của ${student.groupName}.`, '✅');
        if (becoming && !student.account) showToast(`${student.name} chưa có tài khoản nên chưa nhập điểm được. Hãy tạo tài khoản cho em.`, 'ℹ️');
    } catch (err) {
        showToast(err.message, '⚠️');
    }
    render();
}

// Chuyển học sinh sang tổ khác ngay trong bảng
async function onGroupChange(student, value) {
    const groupId = Number(value);
    if (groupId === student.groupId) { render(); return; }
    try {
        const result = await runFor(student, () => callApi(`/api/accounts/${student.id}/group`, 'PUT', { groupId }));
        student.groupId = result.groupId;
        student.groupName = result.groupName;
        if (result.wasLeader) student.isLeader = false;
        showToast(`Đã chuyển ${student.name} sang ${result.groupName}.${result.wasLeader ? ' Em không còn là tổ trưởng tổ cũ.' : ''}`, '✅');
    } catch (err) {
        showToast(err.message, '⚠️');
    }
    render();
}

function createTeacher() {
    openTextPromptModal('Thêm giáo viên', '', async fullName => {
        try {
            const result = await callApi('/api/accounts/teachers', 'POST', { fullName });
            remember({ name: fullName, groupName: 'Giáo viên' }, result);
            state.teachers = (await callApi('/api/accounts/teachers', 'GET')).teachers;
            showToast(`Đã tạo tài khoản cho ${fullName}. Hãy ghi lại mật khẩu ở khung trên.`, '✅');
        } catch (err) {
            showToast(err.message, '⚠️');
        }
        render();
    }, 'Họ tên giáo viên, ví dụ: Nguyễn Văn A');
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
        await downloadWorkbook(workbook, 'Tai_khoan.xlsx');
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

function rowFromEvent(event) {
    const tr = event.target.closest('tr[data-id]');
    if (!tr) return null;
    return allRows().find(r => r.kind === tr.dataset.kind && r.id === tr.dataset.id) || null;
}

document.addEventListener('DOMContentLoaded', () => {
    $('accountSearch').addEventListener('input', render);
    ['filterRole', 'filterGroup', 'filterStatus'].forEach(id => $(id).addEventListener('change', render));
    $('btnClearFilters').addEventListener('click', clearFilters);
    $('btnCreateAll').addEventListener('click', createAll);
    if (isAdmin) $('btnCreateTeacher').addEventListener('click', createTeacher);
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

    const body = $('accountRows');
    body.addEventListener('click', event => {
        const button = event.target.closest('[data-action]');
        const row = button && rowFromEvent(event);
        if (row) onAction(row, button.dataset.action);
    });
    body.addEventListener('change', event => {
        const select = event.target.closest('[data-role]');
        const row = select && rowFromEvent(event);
        if (row && row.kind === 'student') onRoleChange(row, select.value);
    });

    body.addEventListener('change', event => {
        const select = event.target.closest('[data-group]');
        const row = select && rowFromEvent(event);
        if (row && row.kind === 'student') onGroupChange(row, select.value);
    });

    window.addEventListener('beforeunload', event => { if (state.issued.length > 0) event.preventDefault(); });
    load();
});
