-- CHỈ ĐỌC: chạy trong Supabase SQL Editor trước khi chạy 01 và 02.
-- Kết quả gộp trong một bảng để dễ sao chép.
select 'cot' as muc, table_name as bang,
       column_name || ' ' || data_type || case when is_nullable = 'NO' then ' not null' else '' end as chi_tiet
from information_schema.columns
where table_schema = 'public' and table_name in ('groups', 'students', 'evaluations', 'profiles')

union all
select 'rang_buoc', c.relname, con.conname || ': ' || pg_get_constraintdef(con.oid)
from pg_constraint con
join pg_class c on c.oid = con.conrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('groups', 'students', 'evaluations', 'profiles')

union all
select 'index', tablename, indexdef
from pg_indexes
where schemaname = 'public' and tablename in ('groups', 'students', 'evaluations', 'profiles')

union all
select 'rls', c.relname, case when c.relrowsecurity then 'DA BAT' else 'CHUA BAT' end
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname in ('groups', 'students', 'evaluations', 'profiles')

union all
select 'policy', tablename,
       policyname || ' | ' || cmd || ' | roles=' || array_to_string(roles, ',') ||
       ' | using=' || coalesce(qual, '-') || ' | check=' || coalesce(with_check, '-')
from pg_policies
where schemaname = 'public' and tablename in ('groups', 'students', 'evaluations', 'profiles')

union all
select 'TRUNG_NGAY_HOC_SINH', 'evaluations',
       eval_date::text || ' | ' || student_id::text || ' | ' || count(*) || ' ban ghi'
from public.evaluations
group by eval_date, student_id
having count(*) > 1

order by 1, 2, 3;
