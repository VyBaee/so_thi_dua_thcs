require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const REQUIRED_ENV = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
const missing = REQUIRED_ENV.filter(name => !process.env[name]);
if (missing.length) {
    throw new Error(`Thiếu biến môi trường: ${missing.join(', ')}. Hãy cấu hình trong file .env rồi khởi động lại.`);
}

// Phía server không lưu và không tự làm mới phiên
const clientOptions = { auth: { persistSession: false, autoRefreshToken: false } };

const supabaseAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, clientOptions);

// Mỗi lần đăng nhập/làm mới dùng một client riêng, tránh lẫn phiên giữa các người dùng
function createAuthClient() {
    return createClient(process.env.SUPABASE_URL, process.env.SUPABASE_ANON_KEY, clientOptions);
}

module.exports = { supabaseAdmin, createAuthClient };
