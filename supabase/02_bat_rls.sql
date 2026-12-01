-- Bật Row Level Security. Server dùng service role key nên không bị RLS chặn;
-- anon key và người dùng đăng nhập không đọc/ghi trực tiếp được nếu không có policy.
-- Ứng dụng này không cần policy nào.
-- Lưu ý: policy đã có từ trước vẫn còn hiệu lực. Xem mục "policy" trong
-- 00_kiem_tra.sql. Nếu có ứng dụng khác truy cập trực tiếp các bảng này,
-- ứng dụng đó sẽ bị chặn sau khi bật.
begin;
alter table public.groups enable row level security;
alter table public.students enable row level security;
alter table public.evaluations enable row level security;
alter table public.profiles enable row level security;
commit;
