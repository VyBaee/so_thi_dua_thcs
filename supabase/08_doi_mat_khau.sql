-- Bắt buộc đổi mật khẩu ở lần đăng nhập đầu sau khi tạo tài khoản hoặc đặt lại mật khẩu. Chạy được nhiều lần.
alter table public.profiles
    add column if not exists must_change_password boolean not null default false;
