-- B4: lưu phân tổ trong MỘT transaction. Một dòng lỗi thì không dòng nào được đổi.
-- Chỉ server (service role) được gọi hàm này.
create or replace function public.save_roster(updates jsonb)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
    expected integer := jsonb_array_length(updates);
    changed integer;
begin
    update public.students s
    set group_id = u.group_id,
        position = u.position
    from jsonb_to_recordset(updates) as u(id uuid, group_id integer, "position" integer)
    where s.id = u.id and s.is_active;

    get diagnostics changed = row_count;

    -- Học sinh đã bị xóa, chuyển đi hoặc bị gửi trùng: hủy toàn bộ
    if changed <> expected then
        raise exception 'ROSTER_CHANGED' using errcode = 'P0001';
    end if;

    return changed;
end;
$$;

revoke all on function public.save_roster(jsonb) from public, anon, authenticated;
grant execute on function public.save_roster(jsonb) to service_role;