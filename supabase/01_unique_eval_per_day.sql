-- Mỗi học sinh chỉ có một bản đánh giá mỗi ngày: khóa duy nhất (eval_date, student_id)
-- thay cho (eval_date, group_id, student_id).
-- Sao lưu bảng evaluations trước khi chạy. File chạy trong một transaction và
-- tự dừng, không thay đổi gì, nếu dữ liệu hoặc cấu trúc không phù hợp.
begin;

lock table public.evaluations in share row exclusive mode;

do $$
declare
    duplicate_count integer;
    item record;
begin
    select count(*) into duplicate_count from (
        select 1 from public.evaluations
        where student_id is not null and eval_date is not null
        group by eval_date, student_id
        having count(*) > 1
    ) d;

    if duplicate_count > 0 then
        raise exception 'Có % cặp (ngày, học sinh) bị trùng. Xem mục TRUNG_NGAY_HOC_SINH trong 00_kiem_tra.sql, xử lý rồi chạy lại.', duplicate_count;
    end if;

    -- Thêm khóa mới nếu chưa có index duy nhất dùng được cho ON CONFLICT
    if not exists (
        select 1 from pg_index i
        where i.indrelid = 'public.evaluations'::regclass
          and i.indisunique and i.indisvalid and i.indimmediate
          and i.indpred is null and i.indexprs is null
          and (select array_agg(a.attname::text order by a.attname::text)
               from unnest((i.indkey::int2[])[0:i.indnkeyatts - 1]) k
               join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k
              ) = array['eval_date', 'student_id']
    ) then
        alter table public.evaluations
            add constraint evaluations_eval_date_student_id_key unique (eval_date, student_id);
    end if;

    -- Bỏ khóa cũ (eval_date, group_id, student_id), dù là constraint hay index
    for item in
        select ic.relname as index_name, con.conname as constraint_name, i.indisprimary
        from pg_index i
        join pg_class ic on ic.oid = i.indexrelid
        left join pg_constraint con on con.conindid = i.indexrelid and con.conrelid = i.indrelid
        where i.indrelid = 'public.evaluations'::regclass
          and i.indisunique and i.indexprs is null
          and (select array_agg(a.attname::text order by a.attname::text)
               from unnest((i.indkey::int2[])[0:i.indnkeyatts - 1]) k
               join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k
              ) = array['eval_date', 'group_id', 'student_id']
    loop
        if item.indisprimary then
            raise exception 'Khóa chính của evaluations đang là (eval_date, group_id, student_id). Cần xử lý thủ công, hãy gửi kết quả 00_kiem_tra.sql.';
        elsif item.constraint_name is not null then
            execute format('alter table public.evaluations drop constraint %I', item.constraint_name);
        else
            execute format('drop index public.%I', item.index_name);
        end if;
    end loop;
end $$;

commit;
