import { persistState } from './config.js';
import { renderActiveGroupMatrix, escapeHtml } from './renderer.js';
import { saveCurrentGroupToDB, exportCurrentGroupCSV, copyPayloadText } from './exporter.js';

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

function openTextPromptModal(title, initialValue, onConfirm, placeholder = '') {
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

export function bindGlobalActions(appState) {
    const dateInput = document.getElementById('recordDate');
    const noteInput = document.getElementById('recordNote');
    const selDesktop = document.getElementById('groupSelectorDesktop');
    const selMobile = document.getElementById('groupSelectorMobile');
    const matrixTable = document.getElementById('matrixTable');

    // Khởi tạo giá trị ban đầu cho thanh điều khiển
    dateInput.value = appState.date || new Date().toISOString().split('T')[0];
    noteInput.value = appState.note || '';
    selDesktop.value = String(appState.activeGroupIndex || 0);
    selMobile.value = String(appState.activeGroupIndex || 0);

    // Đổi ngày & ghi chú
    dateInput.addEventListener('change', (e) => {
        appState.date = e.target.value;
        persistState(appState);
    });

    noteInput.addEventListener('input', (e) => {
        appState.note = e.target.value;
        persistState(appState);
    });

    // Chuyển đổi Tổ qua Dropdown (Desktop & Mobile)
    const handleSwitchGroup = (indexStr) => {
        const idx = parseInt(indexStr, 10);
        if (isNaN(idx) || idx < 0 || idx > 3) return;
        appState.activeGroupIndex = idx;
        selDesktop.value = String(idx);
        selMobile.value = String(idx);
        persistState(appState);
        renderActiveGroupMatrix(appState);
    };

    selDesktop.addEventListener('change', (e) => handleSwitchGroup(e.target.value));
    selMobile.addEventListener('change', (e) => handleSwitchGroup(e.target.value));

    // Các nút trên Header
    document.getElementById('btnSaveGroup').addEventListener('click', () => saveCurrentGroupToDB(appState));
    document.getElementById('btnExportCsv').addEventListener('click', () => exportCurrentGroupCSV(appState));
    document.getElementById('btnResetGroup').addEventListener('click', () => {
        const group = appState.groups[appState.activeGroupIndex];
        document.getElementById('resetGroupName').textContent = group.name;
        const modal = document.getElementById('resetModal');
        modal.classList.remove('hidden');
        modal.classList.add('flex');
    });

    // Nút thêm thành viên
    document.getElementById('btnAddMember').addEventListener('click', () => {
        const group = appState.groups[appState.activeGroupIndex];
        const nextNum = group.members.length + 1;
        openTextPromptModal('Thêm thành viên mới vào ' + group.name, `Học sinh ${nextNum}`, (newName) => {
            group.members.push({
                id: `${group.id}_m_${Date.now()}`,
                name: newName,
                minusChecked: {},
                plusChecked: {},
                scoreNumber: ''
            });
            persistState(appState);
            renderActiveGroupMatrix(appState);
            showToast(`Đã thêm "${newName}" vào ${group.name}!`, '👤');
        });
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
        persistState(appState);
        renderActiveGroupMatrix(appState);
        showToast(`Đã làm mới bảng chấm của ${group.name}!`, '🔄');
    });

    // Sự kiện Modal JSON Payload
    const closePayloadModal = () => {
        const modal = document.getElementById('apiPayloadModal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    };
    document.getElementById('btnClosePayloadTop').addEventListener('click', closePayloadModal);
    document.getElementById('btnClosePayloadBottom').addEventListener('click', closePayloadModal);
    document.getElementById('btnCopyPayload').addEventListener('click', copyPayloadText);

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

            if (type === 'minus') {
                if (!member.minusChecked) member.minusChecked = {};
                member.minusChecked[criterionId] = target.checked;
            } else {
                if (!member.plusChecked) member.plusChecked = {};
                member.plusChecked[criterionId] = target.checked;
            }
            persistState(appState);
            renderActiveGroupMatrix(appState);
        }
    });

    matrixTable.addEventListener('input', (e) => {
        const target = e.target;
        if (target.dataset.action === 'update-number') {
            const memberIdx = parseInt(target.dataset.memberIdx, 10);
            const group = appState.groups[appState.activeGroupIndex];
            const member = group.members[memberIdx];
            if (!member) return;

            // Giữ vị trí con trỏ khi re-render ô input
            const cursorPos = target.selectionStart;
            member.scoreNumber = target.value;
            persistState(appState);
            renderActiveGroupMatrix(appState);

            const newInputs = matrixTable.querySelectorAll('input[data-action="update-number"]');
            if (newInputs[memberIdx]) {
                newInputs[memberIdx].focus();
                newInputs[memberIdx].setSelectionRange(cursorPos, cursorPos);
            }
        }
    });

    matrixTable.addEventListener('click', (e) => {
        const btn = e.target.closest('button[data-action]');
        if (!btn) return;

        const action = btn.dataset.action;
        const group = appState.groups[appState.activeGroupIndex];

        if (action === 'edit-member') {
            const mIdx = parseInt(btn.dataset.memberIdx, 10);
            const member = group.members[mIdx];
            openTextPromptModal('Đổi tên thành viên', member.name, (newName) => {
                member.name = newName;
                persistState(appState);
                renderActiveGroupMatrix(appState);
            });
        } else if (action === 'remove-member') {
            const mIdx = parseInt(btn.dataset.memberIdx, 10);
            if (group.members.length <= 1) return;
            const removed = group.members.splice(mIdx, 1)[0];
            persistState(appState);
            renderActiveGroupMatrix(appState);
            showToast(`Đã xóa "${removed.name}" khỏi ${group.name}.`, '🗑️');
        } else if (action === 'add-criterion') {
            const type = btn.dataset.type;
            const title = type === 'minus' ? 'Thêm đề mục Điểm trừ' : 'Thêm đề mục Điểm cộng';
            const placeholder = type === 'minus' ? 'VD: Không làm trực nhật' : 'VD: Xung phong chữa bài';
            openTextPromptModal(title, '', (label) => {
                const list = type === 'minus' ? appState.criteria.minus : appState.criteria.plus;
                list.push({ id: `${type}_${Date.now()}`, label });
                persistState(appState);
                renderActiveGroupMatrix(appState);
                showToast('Đã thêm đề mục mới!', '📝');
            }, placeholder);
        } else if (action === 'edit-criterion') {
            const type = btn.dataset.type;
            const cIdx = parseInt(btn.dataset.cIdx, 10);
            const list = type === 'minus' ? appState.criteria.minus : appState.criteria.plus;
            openTextPromptModal('Sửa tên đề mục', list[cIdx].label, (newLabel) => {
                list[cIdx].label = newLabel;
                persistState(appState);
                renderActiveGroupMatrix(appState);
            });
        } else if (action === 'remove-criterion') {
            const type = btn.dataset.type;
            const cIdx = parseInt(btn.dataset.cIdx, 10);
            const list = type === 'minus' ? appState.criteria.minus : appState.criteria.plus;
            if (list.length <= 1) return;
            list.splice(cIdx, 1);
            persistState(appState);
            renderActiveGroupMatrix(appState);
        } else if (action === 'edit-number-label') {
            openTextPromptModal('Sửa tên dòng ghi số', appState.criteria.numberLabel, (newLabel) => {
                appState.criteria.numberLabel = newLabel;
                persistState(appState);
                renderActiveGroupMatrix(appState);
            });
        }
    });
}