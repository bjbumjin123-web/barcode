-- 부서 수동 변경 표 (dept_override)
-- Supabase 대시보드 > SQL Editor에서 실행하세요.
-- 목적: 표에서 부서를 직접 바꾼 LOT의 부서를 LOT별로 1행씩 저장합니다.
-- 과거 재고 스냅샷(stock)은 건드리지 않습니다. '자동'으로 되돌리면 이 표의 행이 지워져 원래 분류(창고·비고 기준)로 돌아갑니다.
create table if not exists public.dept_override (
    lot_no text primary key,
    department text not null,
    updated_at text
);

-- 이미 있는 표와 같은 방식으로 anon 키로 읽고/쓰게 합니다.
alter table public.dept_override enable row level security;
do $$
begin
    if not exists (select 1 from pg_policies where tablename = 'dept_override' and policyname = 'dept_override_all_anon') then
        create policy dept_override_all_anon on public.dept_override
            for all to anon using (true) with check (true);
    end if;
end $$;
