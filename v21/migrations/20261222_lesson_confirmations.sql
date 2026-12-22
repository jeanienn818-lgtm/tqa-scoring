-- V2.1 admin-only supplement. The original score and assigned task remain authoritative.
create table public.tqa_lesson_confirmations_v21 (
  class_id text not null check (btrim(class_id) <> ''),
  level text not null,
  lesson text not null,
  lesson_type text not null check (
    lesson_type ~ '^[a-z][a-z0-9_]{0,79}$'
    and lesson_type not in ('trial', 'topic', 'onboarding')
  ),
  confirmed_at timestamptz not null default now(),
  confirmed_by uuid default auth.uid(),
  source text not null default 'admin',
  primary key (class_id, level, lesson),
  constraint lesson_confirmation_origin check (
    (source = 'admin' and confirmed_by is not null) or
    (source = 'completion_export' and confirmed_by is null)
  )
);

alter table public.tqa_lesson_confirmations_v21 enable row level security;
revoke all on public.tqa_lesson_confirmations_v21 from public, anon, authenticated;
grant select, insert (class_id, level, lesson, lesson_type)
  on public.tqa_lesson_confirmations_v21 to authenticated;

create policy tqa_admin_read_lesson_confirmations on public.tqa_lesson_confirmations_v21
  for select to authenticated using ((select public.is_admin()));

-- Require an existing unclassified V2.1 formal score. A stale or duplicate
-- submission cannot replace a confirmation or be applied to a different class.
create policy tqa_admin_add_lesson_confirmation on public.tqa_lesson_confirmations_v21
  for insert to authenticated with check (
    (select public.is_admin()) and confirmed_by = (select auth.uid()) and source = 'admin'
    and exists (
      select 1 from public.scores_v21 s
      where s.rubric = 'V2.1' and s.type = '正式课'
        and s.class_id = tqa_lesson_confirmations_v21.class_id
        and coalesce(s.level, '') = tqa_lesson_confirmations_v21.level
        and coalesce(s.lesson, '') = tqa_lesson_confirmations_v21.lesson
        and coalesce(btrim(s.lesson_type_v21), '') in ('', '课型待确认')
    )
  );
