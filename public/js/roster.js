import { showToast, openTextPromptModal } from './actions.js';
import { escapeHtml } from './renderer.js';
import { apiFetch } from './api.js';

let rosterGroups = [];
let hasUnsavedChanges = false;

function markUnsaved(flag = true) {
    hasUnsavedChanges = flag;
    const badge = document.getElementById('unsavedBadge');
    if (flag) {
        badge.classList.remove('hidden');
    } else {
        badge.classList.add('hidden');
    }
}

// Gọi API và luôn báo lỗi cho người dùng. Trả về dữ liệu khi thành công, ngược lại null.
async function callRosterApi(url, { method = 'GET', body } = {}, fallbackMessage) {
    try {
        const { res, data } = await apiFetch(url, {
            method,
            headers: body ? { 'Content-Type': 'application/json' } : undefined,
            body: body ? JSON.stringify(body) : undefined
        });
        if (res.ok && data?.success) return data;
        showToast(data?.message || fallbackMessage, '⚠️');
    } catch (err) {
        showToast(`${fallbackMessage} Hãy kiểm tra kết nối.`, '⚠️');
    }
    return null;
}

// Thêm/chuyển đi/khôi phục sẽ tải lại bảng, nên phải lưu thao tác kéo thả trước
function blockedByUnsavedChanges() {
    if (!hasUnsavedChanges) return false;
    showToast('Hãy bấm "Lưu danh sách vào DB" trước, để không mất thao tác kéo thả.', '⚠️');
    return true;
}

// Thanh hoàn tác 10 giây sau khi chuyển học sinh đi
const UNDO_SECONDS = 10;
let undoTimer = null;

function hideUndoBar() {
    clearInterval(undoTimer);
    undoTimer = null;
    const bar = document.getElementById('undoBar');
    bar.classList.add('hidden');
    bar.classList.remove('flex');
}

function showUndoBar(studentId, name) {
    hideUndoBar();
    const bar = document.getElementById('undoBar');
    const secondsEl = document.getElementById('undoSeconds');
    let left = UNDO_SECONDS;

    bar.dataset.studentId = studentId;
    document.getElementById('undoText').textContent = `Đã chuyển "${name}" đi.`;
    secondsEl.textContent = left;
    bar.classList.remove('hidden');
    bar.classList.add('flex');

    undoTimer = setInterval(() => {
        left -= 1;
        if (left <= 0) hideUndoBar();
        else secondsEl.textContent = left;
    }, 1000);
}

async function fetchInactive() {
    const data = await callRosterApi('/api/roster/inactive', {}, 'Không tải được danh sách đã chuyển đi.');
    if (!data) return;

    const groupName = id => rosterGroups.find(g => g.id === id)?.name || 'chưa có tổ';
    document.getElementById('inactiveSection').classList.toggle('hidden', data.students.length === 0);
    document.getElementById('inactiveCount').textContent = data.students.length;
    document.getElementById('inactiveList').innerHTML = data.students.map(st => `
        <li class="flex items-center justify-between gap-2 py-2">
            <span class="text-sm text-slate-700 truncate">${escapeHtml(st.full_name)}
                <span class="text-xs text-slate-400">(${escapeHtml(groupName(st.group_id))}${st.eval_count ? ` · ${st.eval_count} bản chấm` : ''})</span>
            </span>
            <div class="flex items-center gap-2 shrink-0">
                ${st.group_id ? `<button type="button" data-restore-id="${st.id}" class="text-xs font-semibold text-emerald-700 border border-emerald-300 hover:bg-emerald-50 px-2.5 py-1 rounded cursor-pointer">Khôi phục</button>` : ''}
                <button type="button" data-delete-id="${st.id}" data-student-name="${escapeHtml(st.full_name)}" data-eval-count="${st.eval_count}" class="text-xs font-semibold text-rose-700 border border-rose-300 hover:bg-rose-50 px-2.5 py-1 rounded cursor-pointer">Xóa vĩnh viễn</button>
            </div>
        </li>
    `).join('');
}

async function fetchRoster() {
    try {
        const { res, data } = await apiFetch('/api/roster');
        if (!res.ok || !data?.success) throw new Error(data?.message || 'Máy chủ không phản hồi đúng.');
        rosterGroups = data.groups;
        renderRosterBoard();
    } catch (err) {
        document.getElementById('rosterBoard').innerHTML = `
            <div class="col-span-full bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-sm text-center">
                Lỗi tải dữ liệu từ Supabase: ${escapeHtml(err.message)}
            </div>
        `;
        return;
    }
    await fetchInactive();
}

function renderRosterBoard() {
    const board = document.getElementById('rosterBoard');
    board.innerHTML = rosterGroups.map(group => `
        <div class="bg-white rounded-xl border border-slate-300 shadow-xs flex flex-col overflow-hidden">
            <div class="bg-navy-900 text-white px-4 py-3 flex items-center justify-between">
                <h3 class="font-bold text-sm sm:text-base">${escapeHtml(group.name)}</h3>
                <span id="count_group_${group.id}" class="bg-emerald-600 text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                    ${group.students.length} HS
                </span>
            </div>

            <div class="p-2.5 bg-slate-50/70 min-h-[260px] space-y-2 roster-dropzone" data-group-id="${group.id}">
                ${group.students.map((st, idx) => `
                    <div class="student-card bg-white hover:bg-emerald-50/40 border border-slate-200 rounded-lg px-3 py-2.5 shadow-2xs flex items-center justify-between gap-2 cursor-grab active:cursor-grabbing select-none transition" data-student-id="${st.id}">
                        <div class="flex items-center gap-2 min-w-0">
                            <span class="text-slate-400 text-xs font-mono shrink-0">⋮⋮</span>
                            <span class="student-order text-xs font-bold text-navy-800 shrink-0">${idx + 1}.</span>
                            <span class="student-name text-xs sm:text-sm font-medium text-slate-800 truncate">${escapeHtml(st.full_name)}</span>
                        </div>
                        <div class="flex items-center shrink-0">
                        <button type="button" data-rename-id="${st.id}" class="text-[11px] text-slate-400 hover:text-navy-800 px-1.5 py-0.5 rounded transition cursor-pointer" title="Đổi tên học sinh">
                            Sửa tên
                        </button>
                        <button type="button" data-deactivate-id="${st.id}" data-student-name="${escapeHtml(st.full_name)}" class="text-[11px] text-slate-400 hover:text-rose-600 px-1.5 py-0.5 rounded transition shrink-0 cursor-pointer" title="Đánh dấu học sinh chuyển đi">
                            Chuyển đi
                        </button>
                        </div>
                    </div>
                `).join('')}
            </div>
        </div>
    `).join('');

    // Khởi tạo SortableJS cho từng cột tổ (cho phép kéo thả chéo giữa 4 tổ)
    document.querySelectorAll('.roster-dropzone').forEach(zone => {
        new Sortable(zone, {
            group: 'shared-class-groups',
            animation: 150,
            ghostClass: 'opacity-40',
            // Trên cảm ứng phải giữ 200ms mới kéo, để vuốt cuộn trang không kéo nhầm
            delay: 200,
            delayOnTouchOnly: true,
            touchStartThreshold: 5,
            // Bấm vào nút "Sửa tên" / "Chuyển đi" không bắt đầu kéo, và nút vẫn bấm được
            filter: 'button',
            preventOnFilter: false,
            onEnd: () => {
                recalculateOrderBadges();
                markUnsaved(true);
            }
        });
    });
}

// Cập nhật tên tại chỗ, không vẽ lại bảng để giữ thao tác kéo thả chưa lưu
function renameStudent(id, card) {
    const student = rosterGroups.flatMap(g => g.students).find(s => String(s.id) === id);
    if (!student) return;

    openTextPromptModal('Đổi tên học sinh', student.full_name, async (newName) => {
        const data = await callRosterApi(`/api/roster/students/${id}`,
            { method: 'PATCH', body: { full_name: newName } }, 'Không thể đổi tên học sinh.');
        if (!data) return;

        student.full_name = data.student.full_name;
        card.querySelector('.student-name').textContent = student.full_name;
        const leaveBtn = card.querySelector('button[data-deactivate-id]');
        if (leaveBtn) leaveBtn.dataset.studentName = student.full_name;
        showToast(data.message, '✅');
    });
}

function recalculateOrderBadges() {
    document.querySelectorAll('.roster-dropzone').forEach(zone => {
        const groupId = zone.dataset.groupId;
        const cards = zone.querySelectorAll('.student-card');
        const countBadge = document.getElementById(`count_group_${groupId}`);
        if (countBadge) countBadge.textContent = `${cards.length} HS`;

        cards.forEach((card, idx) => {
            const orderSpan = card.querySelector('.student-order');
            if (orderSpan) orderSpan.textContent = `${idx + 1}.`;
        });
    });
}

async function saveRosterToSupabase() {
    const updates = [];
    document.querySelectorAll('.roster-dropzone').forEach(zone => {
        const groupId = Number(zone.dataset.groupId);
        const cards = zone.querySelectorAll('.student-card');
        cards.forEach((card, positionIdx) => {
            updates.push({
                id: card.dataset.studentId,
                group_id: groupId,
                position: positionIdx + 1
            });
        });
    });

    const btn = document.getElementById('btnSaveRoster');
    const board = document.getElementById('rosterBoard');
    btn.disabled = true;
    board.inert = true; // không cho kéo thả trong lúc đang lưu

    const data = await callRosterApi('/api/roster/save', { method: 'POST', body: { updates } }, 'Không thể lưu danh sách.');
    if (data) {
        markUnsaved(false);
        showToast(data.message, '✅');
    }
    btn.disabled = false;
    board.inert = false;
}

window.addEventListener('beforeunload', (e) => {
    if (!hasUnsavedChanges) return;
    e.preventDefault();
    e.returnValue = '';
});

window.addEventListener('DOMContentLoaded', () => {
    fetchRoster();

    document.getElementById('btnSaveRoster').addEventListener('click', saveRosterToSupabase);

    // Modal thêm học sinh mới chuyển đến
    const addModal = document.getElementById('addStudentModal');
    const closeAddModal = () => {
        addModal.classList.add('hidden');
        addModal.classList.remove('flex');
    };

    document.getElementById('btnOpenAddStudent').addEventListener('click', () => {
        if (blockedByUnsavedChanges()) return;
        document.getElementById('newStudentName').value = '';
        addModal.classList.remove('hidden');
        addModal.classList.add('flex');
        document.getElementById('newStudentName').focus();
    });

    document.getElementById('btnCancelAddStudent').addEventListener('click', closeAddModal);

    const confirmAddBtn = document.getElementById('btnConfirmAddStudent');
    confirmAddBtn.addEventListener('click', async () => {
        const fullName = document.getElementById('newStudentName').value.trim();
        const groupId = document.getElementById('newStudentGroup').value;
        if (!fullName || blockedByUnsavedChanges()) return;

        confirmAddBtn.disabled = true; // tránh bấm đúp tạo hai học sinh
        const data = await callRosterApi('/api/roster/students',
            { method: 'POST', body: { full_name: fullName, group_id: groupId } }, 'Không thể thêm học sinh.');
        confirmAddBtn.disabled = false;
        if (!data) return;

        closeAddModal();
        showToast(data.message, '👤');
        await fetchRoster();
    });

    // Đổi tên & đánh dấu học sinh chuyển đi
    document.getElementById('rosterBoard').addEventListener('click', async (e) => {
        const renameBtn = e.target.closest('button[data-rename-id]');
        if (renameBtn) {
            renameStudent(renameBtn.dataset.renameId, renameBtn.closest('.student-card'));
            return;
        }

        const btn = e.target.closest('button[data-deactivate-id]');
        if (!btn || blockedByUnsavedChanges()) return;

        const { deactivateId, studentName } = btn.dataset;

        btn.disabled = true;
        const data = await callRosterApi(`/api/roster/students/${deactivateId}/deactivate`,
            { method: 'PATCH' }, 'Không thể chuyển học sinh đi.');
        if (!data) {
            btn.disabled = false;
            return;
        }
        await fetchRoster();
        showUndoBar(deactivateId, studentName);
    });

    // Khôi phục học sinh đã chuyển đi
        document.getElementById('inactiveList').addEventListener('click', async (e) => {
        const restoreBtn = e.target.closest('button[data-restore-id]');
        const deleteBtn = e.target.closest('button[data-delete-id]');
        if ((!restoreBtn && !deleteBtn) || blockedByUnsavedChanges()) return;

        if (restoreBtn) {
            restoreBtn.disabled = true;
            const data = await callRosterApi(`/api/roster/students/${restoreBtn.dataset.restoreId}/reactivate`,
                { method: 'PATCH' }, 'Không thể khôi phục học sinh.');
            if (!data) {
                restoreBtn.disabled = false;
                return;
            }
            showToast(data.message, '✅');
            await fetchRoster();
            return;
        }

        const { deleteId, studentName, evalCount } = deleteBtn.dataset;
        const lost = Number(evalCount) > 0
            ? `Toàn bộ ${evalCount} bản chấm điểm của em này sẽ bị xóa theo.`
            : 'Em này chưa có bản chấm điểm nào.';
        if (!window.confirm(`XÓA VĨNH VIỄN "${studentName}"?\n\n${lost}\nKhông thể khôi phục sau khi xóa.`)) return;

        deleteBtn.disabled = true;
        const data = await callRosterApi(`/api/roster/students/${deleteId}`,
            { method: 'DELETE' }, 'Không thể xóa học sinh.');
        if (!data) {
            deleteBtn.disabled = false;
            return;
        }
        showToast(data.message, '🗑️');
        await fetchInactive();
    });

    // Hoàn tác việc vừa chuyển đi (trong 10 giây)
    document.getElementById('btnUndo').addEventListener('click', async () => {
        if (blockedByUnsavedChanges()) return; // thanh vẫn giữ, bạn lưu xong rồi bấm tiếp
        const bar = document.getElementById('undoBar');
        const id = bar.dataset.studentId;
        hideUndoBar();

        const data = await callRosterApi(`/api/roster/students/${id}/reactivate`,
            { method: 'PATCH' }, 'Không thể hoàn tác.');
        if (!data) return;
        showToast('Đã hoàn tác, học sinh quay lại tổ cũ.', '↩️');
        await fetchRoster();
    });
});