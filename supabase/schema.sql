-- Cấu trúc database đầy đủ để dựng dự án Supabase MỚI.
-- Chạy file này trước, sau đó chạy 03_save_roster_function.sql.
-- Không cần chạy 01 và 02 (đã gộp sẵn vào đây). Không chạy trên database đang dùng.

create table if not exists public.groups (
    id   integer primary key,
    name text not null
);

create table if not exists public.students (
    id         uuid primary key default gen_random_uuid(),
    full_name  text not null,
    group_id   integer references public.groups(id) on delete set null,
    position   integer default 0,
    is_active  boolean default true,
    created_at timestamptz default now()
);

-- Tài khoản đăng nhập: mỗi dòng gắn với một người dùng trong Supabase Auth
create table if not exists public.profiles (
    id         uuid primary key references auth.users(id) on delete cascade,
    email      text not null,
    full_name  text not null,
    role       text not null check (role in ('admin', 'teacher', 'student')),
    student_id uuid references public.students(id) on delete set null
);

-- Mỗi học sinh chỉ có một bản đánh giá mỗi ngày
create table if not exists public.evaluations (
    id            uuid primary key default gen_random_uuid(),
    eval_date     date not null,
    note          text,
    group_id      integer references public.groups(id),
    student_id    uuid references public.students(id) on delete cascade,
    rank          text not null,
    penalty_score integer not null,
    details_json  jsonb,
    created_at    timestamptz default now(),
    unique (eval_date, student_id)
);

-- Server dùng service role key nên không bị RLS chặn.
-- Không tạo policy nào: anon key và người dùng đăng nhập không truy cập trực tiếp được.
alter table public.groups      enable row level security;
alter table public.students    enable row level security;
alter table public.profiles    enable row level security;
alter table public.evaluations enable row level security;

-- 4 tổ mặc định
insert into public.groups (id, name) values
    (1, 'Tổ 1'), (2, 'Tổ 2'), (3, 'Tổ 3'), (4, 'Tổ 4')
on conflict (id) do nothing;