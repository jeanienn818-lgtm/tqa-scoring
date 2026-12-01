-- V2.1 weekly assignments. New objects only; existing scores and V1.9 stay untouched.
begin;

create table if not exists public.weekly_batches_v21 (
  id uuid primary key default gen_random_uuid(),
  assigned_on date not null,
  due_on date not null check (due_on > assigned_on),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);

create table if not exists public.weekly_tasks_v21 (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.weekly_batches_v21(id),
  assigned_to uuid not null references auth.users(id),
  class_id text not null,
  lesson text not null,
  type text not null check (type in ('体验课','正式课')),
  level text not null check (level ~ '^Lv[1-8]$'),
  teacher text,
  country text,
  done text not null check (done in ('完课','未完课')),
  completion_date date,
  course_version text,
  camera text,
  url text not null,
  source_row integer,
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  check (done <> '完课' or completion_date is not null)
);
create unique index if not exists weekly_task_once_v21
  on public.weekly_tasks_v21(batch_id, assigned_to, class_id) where cancelled_at is null;
create index if not exists weekly_tasks_assignee_v21 on public.weekly_tasks_v21(assigned_to, created_at desc);
create index if not exists weekly_tasks_batch_v21 on public.weekly_tasks_v21(batch_id);

alter table public.weekly_batches_v21 enable row level security;
alter table public.weekly_tasks_v21 enable row level security;
revoke all on public.weekly_batches_v21, public.weekly_tasks_v21 from public, anon;
revoke all on public.weekly_batches_v21, public.weekly_tasks_v21 from authenticated;
grant select on public.weekly_batches_v21, public.weekly_tasks_v21 to authenticated;

drop policy if exists weekly_batch_admin_v21 on public.weekly_batches_v21;
create policy weekly_batch_admin_v21 on public.weekly_batches_v21 for select to authenticated
  using (public.is_admin() or exists (
    select 1 from public.weekly_tasks_v21 t where t.batch_id = weekly_batches_v21.id and t.assigned_to = (select auth.uid())
      and t.cancelled_at is null and public.is_member()));
drop policy if exists weekly_task_read_v21 on public.weekly_tasks_v21;
create policy weekly_task_read_v21 on public.weekly_tasks_v21 for select to authenticated
  using (public.is_admin() or (assigned_to = (select auth.uid()) and public.is_member()));

-- Publication is one transaction. A failed validation leaves no partial batch.
create or replace function public.publish_weekly_tasks_v21(p_assigned_on date, p_due_on date, p_tasks jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  b uuid;
  item jsonb;
  who uuid;
  cls text;
  n integer := 0;
begin
  if not public.is_admin() then raise exception 'Only an administrator may publish weekly tasks'; end if;
  if p_assigned_on is null or p_due_on is null or p_due_on <= p_assigned_on then
    raise exception 'Invalid assignment or due date';
  end if;
  if coalesce(jsonb_typeof(p_tasks),'') <> 'array' then
    raise exception 'Assignments must be a list';
  end if;
  if jsonb_array_length(p_tasks) < 1 or jsonb_array_length(p_tasks) > 500 then
    raise exception 'The assignment must contain 1 to 500 rows';
  end if;
  insert into weekly_batches_v21(assigned_on,due_on,created_by)
    values(p_assigned_on,p_due_on,auth.uid()) returning id into b;
  for item in select value from jsonb_array_elements(p_tasks) loop
    who := (item->>'assigned_to')::uuid;
    cls := nullif(trim(item->>'class_id'),'');
    if who is null or cls is null or nullif(trim(item->>'lesson'),'') is null
       or nullif(trim(item->>'url'),'') is null or (item->>'url') !~* '^https?://' then
      raise exception 'Missing assignee, Class ID, Lesson ID or replay link';
    end if;
    if not exists(select 1 from members where user_id = who and active and compare_role = 'regular') then
      raise exception 'Assignee is not an active regular scorer';
    end if;
    if exists(select 1 from scores_v21 where user_id = who and class_id = cls and rubric = 'V2.1') then
      raise exception 'Assignee has already scored Class %', cls;
    end if;
    if exists(select 1 from weekly_tasks_v21 t where t.assigned_to = who and t.class_id = cls
      and t.cancelled_at is null and not exists(
        select 1 from scores_v21 s where s.user_id = who and s.class_id = cls and s.rubric = 'V2.1')) then
      raise exception 'Assignee already has an open assignment for Class %', cls;
    end if;
    insert into weekly_tasks_v21(batch_id,assigned_to,class_id,lesson,type,level,teacher,country,
      done,completion_date,course_version,camera,url,source_row)
    values(b,who,cls,trim(item->>'lesson'),item->>'type',item->>'level',
      nullif(trim(item->>'teacher'),''),nullif(trim(item->>'country'),''),item->>'done',
      nullif(item->>'completion_date','')::date,nullif(trim(item->>'course_version'),''),
      nullif(trim(item->>'camera'),''),item->>'url',nullif(item->>'source_row','')::integer);
    n := n+1;
  end loop;
  return jsonb_build_object('batch_id',b,'count',n);
end $$;
revoke all on function public.publish_weekly_tasks_v21(date,date,jsonb) from public, anon;
grant execute on function public.publish_weekly_tasks_v21(date,date,jsonb) to authenticated;

-- Only unused tasks may be withdrawn; a saved score remains untouched.
create or replace function public.cancel_weekly_task_v21(p_task uuid)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare t weekly_tasks_v21;
begin
  if not public.is_admin() then raise exception 'Only an administrator may cancel weekly tasks'; end if;
  select * into t from weekly_tasks_v21 where id = p_task and cancelled_at is null for update;
  if not found then raise exception 'Assignment not found'; end if;
  if exists(select 1 from scores_v21 where user_id = t.assigned_to and class_id = t.class_id and rubric = 'V2.1') then
    raise exception 'This assignment already has a saved score';
  end if;
  update weekly_tasks_v21 set cancelled_at = now() where id = p_task;
end $$;
revoke all on function public.cancel_weekly_task_v21(uuid) from public, anon;
grant execute on function public.cancel_weekly_task_v21(uuid) to authenticated;

commit;
