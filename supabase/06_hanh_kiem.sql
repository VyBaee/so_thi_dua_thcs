-- Hạnh kiểm học kỳ / cả năm do giáo viên chốt. Gợi ý được tính lại từ các bản chấm mỗi lần mở trang,
-- nên ở đây chỉ lưu kết quả đã chốt. Chạy được nhiều lần.
begin;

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

commit;
