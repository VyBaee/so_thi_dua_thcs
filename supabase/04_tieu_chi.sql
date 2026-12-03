-- D1: bộ tiêu chí chấm điểm dùng chung, lưu trong database (thay cho localStorage của từng máy).
-- kind: 'minus' (điểm trừ), 'plus' (điểm cộng), 'number' (tên dòng ghi số; chỉ có đúng một dòng).
-- Tiêu chí bị xóa chỉ được ẩn (is_active = false). Lịch sử không phụ thuộc bảng này,
-- vì mỗi bản chấm trong evaluations đã lưu sẵn TÊN đề mục tại thời điểm chấm.
-- Chạy được nhiều lần: không tạo lại, không nhân đôi dữ liệu mẫu.
begin;

create table if not exists public.criteria (
    id         uuid primary key default gen_random_uuid(),
    kind       text not null check (kind in ('minus', 'plus', 'number')),
    label      text not null check (char_length(btrim(label)) between 1 and 200),
    position   integer not null default 0,
    is_active  boolean not null default true,
    created_at timestamptz not null default now()
);

-- Chỉ một dòng ghi số
create unique index if not exists criteria_one_number
    on public.criteria (kind) where kind = 'number';

-- Không trùng tên giữa các đề mục đang dùng cùng loại (không phân biệt hoa thường)
create unique index if not exists criteria_unique_active_label
    on public.criteria (kind, lower(label)) where is_active and kind in ('minus', 'plus');

alter table public.criteria enable row level security;

-- Bộ mặc định, chỉ thêm khi bảng còn trống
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

commit;
