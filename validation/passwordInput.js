const MIN_LENGTH = 8;
const MAX_LENGTH = 72; // giới hạn của bcrypt mà Supabase dùng

// { password } hoặc { error }
function parseNewPassword(value, email = '') {
    if (typeof value !== 'string') return { error: 'Hãy nhập mật khẩu mới.' };
    if (value.length < MIN_LENGTH) return { error: `Mật khẩu phải có ít nhất ${MIN_LENGTH} ký tự.` };
    if (value.length > MAX_LENGTH) return { error: `Mật khẩu tối đa ${MAX_LENGTH} ký tự.` };
    if (value.trim().length === 0) return { error: 'Mật khẩu không được chỉ có dấu cách.' };
    if (/^(.)\1+$/.test(value)) return { error: 'Mật khẩu quá dễ đoán (chỉ lặp một ký tự).' };

    const lower = value.toLowerCase();
    const account = String(email).toLowerCase();
    if (account && (lower === account || lower === account.split('@')[0])) {
        return { error: 'Mật khẩu không được trùng với tên đăng nhập.' };
    }
    return { password: value };
}

module.exports = { MIN_LENGTH, MAX_LENGTH, parseNewPassword };
