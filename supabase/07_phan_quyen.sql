-- Phân quyền: thêm vai trò phụ huynh (parent) và tổ trưởng (mỗi tổ tối đa một học sinh). Chạy được nhiều lần.
begin;

-- Bỏ ràng buộc vai trò cũ (tên có thể khác nhau giữa các database) rồi đặt lại với đủ bốn vai trò
do $$
declare c record;
begin
    for c in
        select conname from pg_constraint
        where conrelid = 'public.profiles'::regclass and contype = 'c'
          and pg_get_constraintdef(oid) ilike '%role%'
    loop
        execute format('alter table public.profiles drop constraint %I', c.conname);
    end loop;
end $$;

alter table public.profiles
    add constraint profiles_role_check check (role in ('admin', 'teacher', 'student', 'parent'));

-- Tổ trưởng: một cột trên bảng tổ nên mỗi tổ chỉ có một người. Học sinh chuyển tổ hoặc bị xóa thì hết là tổ trưởng.
alter table public.groups
    add column if not exists leader_student_id uuid references public.students(id) on delete set null;

commit;
