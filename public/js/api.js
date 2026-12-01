// Gọi API; hết phiên thì chuyển về trang đăng nhập (bản nháp vẫn nằm trong localStorage)
export async function apiFetch(url, options) {
    const res = await fetch(url, options);
    if (res.status === 401) {
        window.location.assign('/login?expired=1');
        throw new Error('Phiên đăng nhập đã hết hạn.');
    }
    const data = await res.json().catch(() => null);
    return { res, data };
}
