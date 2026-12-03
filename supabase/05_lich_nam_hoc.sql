-- Lịch năm học: ngày bắt đầu hai học kỳ và các ngày nghỉ / học bù.
-- Số tuần (18 và 17) và việc bỏ qua tuần nghỉ cả tuần do ứng dụng tự tính, không lưu ở đây.
-- Chạy được nhiều lần.
begin;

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

commit;
