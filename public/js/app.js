import { loadState, syncRosterFromServer } from './config.js';
import { renderActiveGroupMatrix } from './renderer.js';
import { bindGlobalActions } from './actions.js';

export let appState = loadState();

window.addEventListener('DOMContentLoaded', async () => {
    bindGlobalActions(appState);
    renderActiveGroupMatrix(appState);

    // Đồng bộ sĩ số & tên học sinh thực tế từ Supabase
    await syncRosterFromServer(appState);
    renderActiveGroupMatrix(appState);
});