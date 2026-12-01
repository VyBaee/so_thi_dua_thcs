import { showToast, openTextPromptModal } from './actions.js';
import { escapeHtml } from './renderer.js';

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

async function fetchRoster() {
    try {
        const res = await fetch('/api/roster');
        const data = await res.json();
        if (!data.success) throw new Error(data.message);
        rosterGroups = data.groups;
        renderRosterBoard();
    } catch (err) {
        document.getElementById('rosterBoard').innerHTML = `
            <div class="col-span-full bg-rose-50 border border-rose-200 text-rose-700 p-4 rounded-xl text-sm text-center">
                Lỗi tải dữ liệu từ Supabase: ${escapeHtml(err.message)}
            </div>
        `;
    }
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
        try {
            const res = await fetch(`/api/roster/students/${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ full_name: newName })
            });
            const data = await res.json().catch(() => null);
            if (!res.ok || !data?.success) {
                showToast(data?.message || 'Không thể đổi tên học sinh.', '⚠️');
                return;
            }
            student.full_name = data.student.full_name;
            card.querySelector('.student-name').textContent = student.full_name;
            const leaveBtn = card.querySelector('button[data-deactivate-id]');
            if (leaveBtn) leaveBtn.dataset.studentName = student.full_name;
            showToast(data.message, '✅');
        } catch (err) {
            showToast('Không thể kết nối server để đổi tên.', '⚠️');
        }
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
    btn.disabled = true;

    try {
        const res = await fetch('/api/roster/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ updates })
        });
        const data = await res.json();
        if (data.success) {
            markUnsaved(false);
            showToast(data.message, '✅');
        } else {
            showToast(data.message || 'Lỗi lưu dữ liệu.', '⚠️');
        }
    } catch (err) {
        showToast('Không thể kết nối server để lưu.', '⚠️');
    } finally {
        btn.disabled = false;
    }
}

window.addEventListener('DOMContentLoaded', () => {
    fetchRoster();

    document.getElementById('btnSaveRoster').addEventListener('click', saveRosterToSupabase);

    // Modal thêm học sinh mới chuyển đến
    const addModal = document.getElementById('addStudentModal');
    document.getElementById('btnOpenAddStudent').addEventListener('click', () => {
        document.getElementById('newStudentName').value = '';
        addModal.classList.remove('hidden');
        addModal.classList.add('flex');
        document.getElementById('newStudentName').focus();
    });

    document.getElementById('btnCancelAddStudent').addEventListener('click', () => {
        addModal.classList.add('hidden');
        addModal.classList.remove('flex');
    });

    document.getElementById('btnConfirmAddStudent').addEventListener('click', async () => {
        const fullName = document.getElementById('newStudentName').value.trim();
        const groupId = document.getElementById('newStudentGroup').value;
        if (!fullName) return;

        const res = await fetch('/api/roster/students', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ full_name: fullName, group_id: groupId })
        });
        const data = await res.json();
        if (data.success) {
            addModal.classList.add('hidden');
            addModal.classList.remove('flex');
            showToast(data.message, '👤');
            await fetchRoster();
        } else {
            showToast(data.message || 'Lỗi thêm học sinh.', '⚠️');
        }
    });

    // Đổi tên & đánh dấu học sinh chuyển đi
    document.getElementById('rosterBoard').addEventListener('click', async (e) => {
        const renameBtn = e.target.closest('button[data-rename-id]');
        if (renameBtn) {
            renameStudent(renameBtn.dataset.renameId, renameBtn.closest('.student-card'));
            return;
        }

        const btn = e.target.closest('button[data-deactivate-id]');
        if (!btn) return;

        const id = btn.dataset.deactivateId;
        const name = btn.dataset.studentName;
        const res = await fetch(`/api/roster/students/${id}/deactivate`, { method: 'PATCH' });
        const data = await res.json();
        if (data.success) {
            showToast(`Đã chuyển "${name}" sang trạng thái chuyển đi.`, '📤');
            await fetchRoster();
        }
    });
});