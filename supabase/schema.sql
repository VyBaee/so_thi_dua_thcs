-- Cấu trúc database đầy đủ để dựng dự án Supabase MỚI.
-- Chạy file này trước, sau đó chạy 03_save_roster_function.sql.
-- Không cần chạy 01, 02 và 04 (đã gộp sẵn vào đây). Không chạy trên database đang dùng.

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
    role       text not null check (role in ('admin', 'teacher', 'student', 'parent')),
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

-- Bộ tiêu chí chấm điểm dùng chung (xem chú thích đầy đủ trong 04_tieu_chi.sql)
create table if not exists public.criteria (
    id         uuid primary key default gen_random_uuid(),
    kind       text not null check (kind in ('minus', 'plus', 'number')),
    label      text not null check (char_length(btrim(label)) between 1 and 200),
    position   integer not null default 0,
    is_active  boolean not null default true,
    created_at timestamptz not null default now()
);
create unique index if not exists criteria_one_number
    on public.criteria (kind) where kind = 'number';
create unique index if not exists criteria_unique_active_label
    on public.criteria (kind, lower(label)) where is_active and kind in ('minus', 'plus');

-- Server dùng service role key nên không bị RLS chặn.
-- Không tạo policy nào: anon key và người dùng đăng nhập không truy cập trực tiếp được.
alter table public.groups      enable row level security;
alter table public.students    enable row level security;
alter table public.profiles    enable row level security;
alter table public.evaluations enable row level security;
alter table public.criteria    enable row level security;

-- 4 tổ mặc định
insert into public.groups (id, name) values
    (1, 'Tổ 1'), (2, 'Tổ 2'), (3, 'Tổ 3'), (4, 'Tổ 4')
on conflict (id) do nothing;

-- Bộ đề mục mặc định, chỉ thêm khi bảng còn trống
insert into public.criteria (kind, label, position)
select seed.kind, seed.label, seed.position
from (values
    ('minus',  'Đi học muộn', 1),
    ('minus',  'Quên khăn quàng / đồng phục', 2),
    ('minus',  'Không thuộc bài / thiếu bài tập', 3),
    ('minus',  'Mất trật tự / nói chuyện riêng', 4),
    ('minus',  'Vi phạm vệ sinh / trực nhật', 5),
    ('plus',   'Phát biểu xây dựng bài', 1),
    ('plus',   'Đạt điểm giỏi (9 - 10)', 2),
    ('plus',   'Nhặt được của rơi / việc tốt', 3),
    ('plus',   'Giúp đỡ bạn tiến bộ', 4),
    ('number', 'Điểm kiểm tra / Đánh giá (0-10, cách nhau dấu phẩy)', 0)
) as seed(kind, label, position)
where not exists (select 1 from public.criteria);

-- ===== Lịch năm học (cũng có ở 05_lich_nam_hoc.sql) =====
create table if not exists public.school_years (
    id         uuid primary key default gen_random_uuid(),
    name       text not null unique check (char_length(btrim(name)) between 1 and 50),
    hk1_start  date not null,
    hk2_start  date,
    created_at timestamptz not null default now(),
    check (hk2_start is null or hk2_start > hk1_start)
);

-- off = ngày trong tuần được nghỉ; makeup = thứ 7 / chủ nhật học bù
create table if not exists public.calendar_days (
    day  date primary key,
    kind text not null check (kind in ('off', 'makeup')),
    check (
        (kind = 'off'    and extract(isodow from day) between 1 and 5) or
        (kind = 'makeup' and extract(isodow from day) between 6 and 7)
    )
);

alter table public.school_years  enable row level security;
alter table public.calendar_days enable row level security;

-- Các ngày đã có bản chấm, để trang Lịch năm học gợi ý tuần nào chưa chấm
-- (PostgREST giới hạn số dòng trả về nên không thể lấy từng dòng của bảng evaluations)
create or replace function public.graded_dates(d_from date, d_to date)
returns setof date
language sql
stable
security invoker
set search_path = ''
as $$
    select distinct e.eval_date
    from public.evaluations e
    where e.eval_date between d_from and d_to
    order by 1
$$;

revoke all on function public.graded_dates(date, date) from public, anon, authenticated;
grant execute on function public.graded_dates(date, date) to service_role;

-- ===== Hạnh kiểm đã chốt (cũng có ở 06_hanh_kiem.sql) =====
create table if not exists public.conduct_results (
    id             uuid primary key default gen_random_uuid(),
    school_year_id uuid not null references public.school_years(id) on delete cascade,
    student_id     uuid not null references public.students(id) on delete cascade,
    period         text not null check (period in ('hk1', 'hk2', 'year')),
    final_rank     text not null check (final_rank in
        ('Tốt', 'Tốt nhắc nhở', 'Khá', 'Khá nhắc nhở', 'Trung bình', 'Yếu', 'Kém')),
    note           text check (note is null or char_length(note) <= 200),
    confirmed_by   uuid references public.profiles(id) on delete set null,
    confirmed_at   timestamptz not null default now(),
    unique (school_year_id, student_id, period)
);

alter table public.conduct_results enable row level security;

-- ===== Tổ trưởng (cũng có ở 07_phan_quyen.sql) =====
alter table public.groups
    add column if not exists leader_student_id uuid references public.students(id) on delete set null;

-- ===== Bắt buộc đổi mật khẩu lần đầu (cũng có ở 08_doi_mat_khau.sql) =====
alter table public.profiles
    add column if not exists must_change_password boolean not null default false;
