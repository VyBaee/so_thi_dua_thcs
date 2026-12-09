import { persistState } from './config.js';
import { apiFetch } from './api.js';
import { renderActiveGroupMatrix, updateMemberColumn, escapeHtml } from './renderer.js';
import { countOf, MAX_COUNT } from './evaluator.js';
import { saveCurrentGroupToDB, exportCurrentGroupExcel } from './exporter.js';
import { openSheet, sheetEdited } from './sheet.js';

let toastTimer = null;

export function showToast(msg, icon = '✅') {
    const box = document.getElementById('toastBox');
    document.getElementById('toastMessage').textContent = msg;
    document.getElementById('toastIcon').textContent = icon;

    box.classList.remove('translate-y-20', 'opacity-0');
    box.classList.add('translate-y-0', 'opacity-100');

    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        box.classList.add('translate-y-20', 'opacity-0');
        box.classList.remove('translate-y-0', 'opacity-100');
    }, 2800);
}

export function openTextPromptModal(title, initialValue, onConfirm, placeholder = '') {
    const existing = document.getElementById('customPromptModal');
    if (existing) existing.remove();

    const modal = document.createElement('div');
    modal.id = 'customPromptModal';
    modal.className = 'fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4';
    modal.innerHTML = `
        <div class="bg-white rounded-xl max-w-sm w-full p-4 shadow-xl border border-slate-200">
            <h4 class="text-sm font-bold text-navy-900 mb-2">${escapeHtml(title)}</h4>
            <input type="text" id="customPromptInput" value="${escapeHtml(initialValue)}" placeholder="${escapeHtml(placeholder)}" class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-navy-800 mb-3">
            <div class="flex justify-end gap-2">
                <button type="button" id="promptCancelBtn" class="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer">Hủy</button>
                <button type="button" id="promptOkBtn" class="px-3.5 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg cursor-pointer">Lưu lại</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    const input = document.getElementById('customPromptInput');
    input.focus();
    input.select();

    const submit = () => {
        const val = input.value.trim();
        if (val) onConfirm(val);
        modal.remove();
    };

    document.getElementById('promptCancelBtn').onclick = () => modal.remove();
    document.getElementById('promptOkBtn').onclick = submit;
    input.onkeydown = (e) => {
        if (e.key === 'Enter') submit();
        if (e.key === 'Escape') modal.remove();
    };
}

// Gọi API bộ đề mục; luôn báo lỗi cho người dùng. Trả về dữ liệu khi thành công, ngược lại null.
async function criteriaApi(url, method, body, failMessage) {
    try {
        const { res, data } = await apiFetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        if (res.ok && data?.success) return data;
        showToast(data?.message || failMessage, '⚠️');
    } catch (err) {
        showToast(`${failMessage} Hãy kiểm tra kết nối.`, '⚠️');
    }
    return null;
}

export function bindGlobalActions(appState) {
    const dateInput = document.getElementById('recordDate');
    const noteInput = document.getElementById('recordNote');
    const selDesktop = document.getElementById('groupSelectorDesktop');
    // const selMobile = document.getElementById('groupSelectorMobile');
    const matrixTable = document.getElementById('matrixTable');

    // Khởi tạo giá trị ban đầu cho thanh điều khiển
    dateInput.value = appState.date;
    selDesktop.value = String(appState.activeGroupIndex);
    // selMobile.value = String(appState.activeGroupIndex);

    // Đổi ngày & ghi chú
    dateInput.addEventListener('change', (e) => {
        appState.date = e.target.value;
        if (appState.rosterLoaded) openSheet(appState);
    });

    noteInput.addEventListener('input', (e) => {
        appState.note = e.target.value;
        sheetEdited(appState);
    });

    // Chuyển đổi Tổ qua Dropdown
    const handleSwitchGroup = (indexStr) => {
        const idx = parseInt(indexStr, 10);
        if (isNaN(idx) || idx < 0 || idx > 3) return;
        appState.activeGroupIndex = idx;
        selDesktop.value = String(idx);
        // selMobile.value = String(idx);
        persistState(appState);
        if (appState.rosterLoaded) openSheet(appState);
    };

    selDesktop.addEventListener('change', (e) => handleSwitchGroup(e.target.value));
    // selMobile.addEventListener('change', (e) => handleSwitchGroup(e.target.value));

    // Các nút trên Header
    document.getElementById('btnSaveGroup').addEventListener('click', () => saveCurrentGroupToDB(appState));
    document.getElementById('btnExportExcel').addEventListener('click', () => exportCurrentGroupExcel(appState));
    document.getElementById('btnResetGroup').addEventListener('click', () => {
        const group = appState.groups[appState.activeGroupIndex];
        document.getElementById('resetGroupName').textContent = group.name;
        const modal = document.getElementById('resetModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    });

    // Sự kiện Modal Làm mới bảng
    const closeResetModal = () => {
        const modal = document.getElementById('resetModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };
    document.getElementById('btnCancelReset').addEventListener('click', closeResetModal);
    document.getElementById('btnConfirmReset').addEventListener('click', () => {
        const group = appState.groups[appState.activeGroupIndex];
        group.members.forEach(m => {
            m.minusChecked = {};
            m.plusChecked = {};
            m.scoreNumber = '';
        });
        closeResetModal();
        sheetEdited(appState);
        renderActiveGroupMatrix(appState);
        showToast(`Đã làm mới bảng chấm của ${group.name}!`, '🔄');
    });

    // Event Delegation cho toàn bộ thao tác bên trong Bảng Ma Trận
    matrixTable.addEventListener('change', (e) => {
        const target = e.target;
        if (target.dataset.action === 'toggle-check') {
            const memberIdx = parseInt(target.dataset.memberIdx, 10);
            const type = target.dataset.type;
            const criterionId = target.dataset.criterionId;
            const group = appState.groups[appState.activeGroupIndex];
            const member = group.members[memberIdx];
            if (!member) return;

            const key = type === 'minus' ? 'minusChecked' : 'plusChecked';
            if (!member[key]) member[key] = {};
            member[key][criterionId] = target.checked ? 1 : 0;
            sheetEdited(appState);
            updateMemberColumn(appState, memberIdx);
        }
    });

    // Ô đếm số lần: nút + và − (tối đa MAX_COUNT lần mỗi ô)
    matrixTable.addEventListener('click', (e) => {
        const button = e.target.closest('button[data-count]');
        if (!button || button.disabled) return;
        const memberIdx = parseInt(button.dataset.memberIdx, 10);
        const group = appState.groups[appState.activeGroupIndex];
        const member = group.members[memberIdx];
        if (!member) return;

        const key = button.dataset.type === 'minus' ? 'minusChecked' : 'plusChecked';
        if (!member[key]) member[key] = {};
        const next = countOf(member[key][button.dataset.criterionId]) + (button.dataset.action === 'count-add' ? 1 : -1);
        member[key][button.dataset.criterionId] = Math.max(0, Math.min(MAX_COUNT, next));
        sheetEdited(appState);
        updateMemberColumn(appState, memberIdx);
    });

    matrixTable.addEventListener('input', (e) => {
        const target = e.target;
        if (target.dataset.action === 'update-number') {
            const memberIdx = parseInt(target.dataset.memberIdx, 10);
            const group = appState.groups[appState.activeGroupIndex];
            const member = group.members[memberIdx];
            if (!member) return;

            member.scoreNumber = target.value;
            sheetEdited(appState);
            updateMemberColumn(appState, memberIdx);
        }
    });

    matrixTable.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;

        const action = btn.dataset.action;
        const type = btn.dataset.type;
        const cIdx = parseInt(btn.dataset.cIdx, 10);
        const list = type ? appState.criteria[type] : null;

        // Mọi thay đổi đề mục lưu lên server dùng chung; chỉ sửa trên màn hình khi server đã xác nhận
        if (action === 'add-criterion') {
            const title = type === 'minus' ? 'Thêm đề mục Điểm trừ' : 'Thêm đề mục Điểm cộng';
            const placeholder = type === 'minus' ? 'VD: Không làm trực nhật' : 'VD: Xung phong chữa bài';
            openTextPromptModal(title, '', async (label) => {
                const data = await criteriaApi('/api/criteria', 'POST', { type, label }, 'Không thể thêm đề mục.');
                if (!data) return;

                sheetEdited(appState); // lưu nháp trước khi dựng lại bảng
                const current = appState.criteria[type];
                const firstOld = current.findIndex(c => c.old);
                current.splice(firstOld === -1 ? current.length : firstOld, 0, data.criterion); // trước các đề mục cũ
                await openSheet(appState);
                showToast('Đã thêm đề mục mới!', '📝');
            }, placeholder);
        } else if (action === 'edit-criterion') {
            const criterion = list?.[cIdx];
            if (!criterion || criterion.old) return;
            openTextPromptModal('Sửa tên đề mục', criterion.label, async (newLabel) => {
                const data = await criteriaApi(`/api/criteria/${criterion.id}`, 'PATCH', { label: newLabel }, 'Không thể sửa tên đề mục.');
                if (!data) return;

                // Dấu chấm đi theo đề mục sang tên mới; bản chấm của các ngày cũ vẫn giữ tên cũ
                criterion.label = data.criterion.label;
                sheetEdited(appState);
                await openSheet(appState);
                showToast('Đã đổi tên đề mục.', '✅');
            });
        } else if (action === 'remove-criterion') {
            const criterion = list?.[cIdx];
            if (!criterion || criterion.old) return;
            if (!window.confirm(`Ẩn đề mục "${criterion.label}" khỏi bảng chấm của mọi người?\n\nĐiểm đã chấm trước đây vẫn được giữ nguyên.`)) return;

            const data = await criteriaApi(`/api/criteria/${criterion.id}`, 'DELETE', null, 'Không thể xóa đề mục.');
            if (!data) return;

            sheetEdited(appState); // lưu nháp (còn dấu chấm ở đề mục này) trước khi bỏ đề mục
            appState.criteria[type] = appState.criteria[type].filter(c => c.id !== criterion.id);
            await openSheet(appState);
            showToast('Đã ẩn đề mục. Bản chấm cũ vẫn được giữ.', '🗑️');
        } else if (action === 'edit-number-label') {
            openTextPromptModal('Sửa tên dòng ghi số', appState.criteria.numberLabel, async (newLabel) => {
                const data = await criteriaApi('/api/criteria/number-label', 'PATCH', { label: newLabel }, 'Không thể sửa tên dòng ghi số.');
                if (!data) return;

                appState.criteria.numberLabel = data.numberLabel;
                renderActiveGroupMatrix(appState);
            });
        }
    });
}
