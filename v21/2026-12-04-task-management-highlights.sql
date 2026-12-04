-- TQA V2.1 / draft migration. Run in a staging copy first.
-- Additive only: does not alter existing scores' values, rubrics, or review tasks.
begin;

create table if not exists public.task_batches_v21 (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('weekly','extra')),
  label text not null check (length(btrim(label)) between 1 and 120),
  created_by uuid references auth.users(id) on delete set null,
  published_at timestamptz not null default clock_timestamp(),
  closed_at timestamptz
);
create table if not exists public.scoring_tasks_v21 (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.task_batches_v21(id),
  assigned_to uuid not null references auth.users(id),
  class_id text not null check (class_id = btrim(class_id) and class_id <> ''),
  course jsonb not null check (jsonb_typeof(course) = 'object'),
  status text not null default 'pending' check (status in ('pending','started','done','expired','cancelled')),
  assigned_at timestamptz not null default clock_timestamp(),
  expires_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  closed_at timestamptz,
  score_id uuid references public.scores_v21(id) on delete set null,
  replaces_task uuid references public.scoring_tasks_v21(id),
  check ((status = 'done') = (score_id is not null))
);
create unique index if not exists task_batches_v21_weekly_active on public.task_batches_v21(kind) where kind='weekly' and closed_at is null;
create index if not exists scoring_tasks_v21_assignee on public.scoring_tasks_v21(assigned_to, class_id, assigned_at desc);
create index if not exists scoring_tasks_v21_batch on public.scoring_tasks_v21(batch_id);
create unique index if not exists scoring_tasks_v21_active_class on public.scoring_tasks_v21(class_id) where status in ('pending','started');
create unique index if not exists scoring_tasks_v21_score on public.scoring_tasks_v21(score_id) where score_id is not null;
alter table public.task_batches_v21 enable row level security;
alter table public.scoring_tasks_v21 enable row level security;
-- No direct browser writes: all mutation functions below explicitly authorize callers.
revoke all on public.task_batches_v21, public.scoring_tasks_v21 from public, anon, authenticated;

-- One short transaction-level lock coordinates publication, expiry, reassignment,
-- and score submission. PostgreSQL server time (not the browser) is authoritative.
create or replace function public.tqa_task_lock_v21() returns void
language sql set search_path = pg_catalog as $$ select pg_advisory_xact_lock(21421204::bigint) $$;
create or replace function public.tqa_task_expire_v21(p_now timestamptz) returns void
language sql set search_path = public, pg_temp as $$
  update scoring_tasks_v21 set status='expired', closed_at=p_now
  where status in ('pending','started') and expires_at is not null and expires_at <= p_now;
$$;
create or replace function public.tqa_task_target_v21(p_user uuid) returns boolean
language sql stable set search_path=public,pg_temp as $$
  select exists(select 1 from members where user_id=p_user and active and compare_role='regular');
$$;
create or replace function public.tqa_task_status_v21(p_status text,p_expires timestamptz,p_now timestamptz) returns text
language sql immutable set search_path=pg_catalog as $$
  select case when p_status in ('pending','started') and p_expires is not null and p_expires<=p_now then 'expired' else p_status end;
$$;

-- Keep all course metadata in a JSON snapshot, but require canonical values used by the existing form.
create or replace function public.tqa_task_validate_course_v21(p_course jsonb) returns void
language plpgsql set search_path=public,pg_temp as $$
begin
  if jsonb_typeof(p_course) is distinct from 'object' or
     coalesce(btrim(p_course->>'class_id'),'') !~ '^[1-9][0-9]*$' or
     coalesce(btrim(p_course->>'lesson'),'') !~ '^[0-9]+$' or
     coalesce(p_course->>'type','') not in ('体验课','正式课') or
     coalesce(p_course->>'level','') !~ '^Lv[1-8]$' or
     coalesce(p_course->>'done','') <> '完课' or
     coalesce(p_course->>'completion_date','') !~ '^\d{4}-\d{2}-\d{2}$' or
     coalesce(p_course->>'url','') !~* '^https?://' or
     coalesce(p_course->>'camera','') not in ('开','未开') then
    raise exception 'Invalid task course fields / 课程必填字段或格式不正确';
  end if;
  perform (p_course->>'completion_date')::date;
end $$;

-- Admin preflight and publish share validation. No partial batches, no automatic
-- expiry on preview or failed import. Weekly replacement is global, not per-user.
create or replace function public.tqa_task_validate_batch_v21(p_kind text,p_label text,p_due timestamptz,p_rows jsonb,p_now timestamptz) returns integer
language plpgsql set search_path=public,pg_temp as $$
declare r jsonb; c jsonb; u uuid; cls text; seen text[]:=array[]::text[]; n integer:=0;
begin
  if p_kind is null or p_kind not in ('weekly','extra') or p_label is null or length(btrim(p_label)) not between 1 and 120 then raise exception 'Invalid batch type or label'; end if;
  if p_kind='weekly' and p_due is not null then raise exception 'Weekly batches expire only on next publication'; end if;
  if p_kind='extra' and (p_due is null or p_due<=p_now) then raise exception 'Extra batch deadline must be in the future'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then raise exception 'Select 1–2000 courses'; end if;
  for r in select value from jsonb_array_elements(p_rows) loop
    u:=(r->>'assigned_to')::uuid; c:=r->'course'; cls:=btrim(c->>'class_id');
    perform tqa_task_validate_course_v21(c);
    if not tqa_task_target_v21(u) then raise exception 'Reviewer is not an active regular scorer (Class %)',cls; end if;
    if cls=any(seen) then raise exception 'Duplicate Class ID in import: %',cls; end if;
    seen:=array_append(seen,cls);
    if exists(select 1 from scores_v21 where user_id=u and btrim(class_id)=cls and rubric='V2.1') then raise exception 'Reviewer has already scored Class %',cls; end if;
    if exists(select 1 from scoring_tasks_v21 t join task_batches_v21 b on b.id=t.batch_id where t.class_id=cls and tqa_task_status_v21(t.status,t.expires_at,p_now) in ('pending','started') and not(p_kind='weekly' and b.kind='weekly')) then raise exception 'Active assignment already exists for Class %',cls; end if;
    n:=n+1;
  end loop;
  return n;
end $$;

create or replace function public.preview_scoring_batch_v21(p_kind text,p_label text,p_due timestamptz,p_rows jsonb) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ts timestamptz:=clock_timestamp(); n integer; old_count integer:=0; current_batch uuid;
begin
  if auth.uid() is null or not coalesce(is_admin(),false) then raise exception 'permission denied'; end if;
  n:=tqa_task_validate_batch_v21(p_kind,p_label,p_due,p_rows,ts);
  if p_kind='weekly' then
    select id into current_batch from task_batches_v21 where kind='weekly' and closed_at is null;
    select count(*) into old_count from scoring_tasks_v21 t join task_batches_v21 b on b.id=t.batch_id where b.kind='weekly' and t.status in ('pending','started');
  end if;
  return jsonb_build_object('count',n,'weekly_expiring',old_count,'current_weekly_batch',current_batch);
end $$;
create or replace function public.publish_scoring_batch_v21(p_kind text,p_label text,p_due timestamptz,p_rows jsonb,p_expected_weekly uuid default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ts timestamptz; n integer; expired integer:=0; bid uuid; r jsonb; current_batch uuid;
begin
  if auth.uid() is null or not coalesce(is_admin(),false) then raise exception 'permission denied'; end if;
  perform tqa_task_lock_v21(); ts:=clock_timestamp();
  n:=tqa_task_validate_batch_v21(p_kind,p_label,p_due,p_rows,ts);
  if p_kind='weekly' then
    select id into current_batch from task_batches_v21 where kind='weekly' and closed_at is null;
    if current_batch is distinct from p_expected_weekly then raise exception 'Weekly batch changed; preview again'; end if;
  end if;
  perform tqa_task_expire_v21(ts);
  if p_kind='weekly' then
    update scoring_tasks_v21 t set status='expired',closed_at=ts
    from task_batches_v21 b where b.id=t.batch_id and b.kind='weekly' and t.status in ('pending','started');
    get diagnostics expired=row_count;
    update task_batches_v21 set closed_at=ts where kind='weekly' and closed_at is null;
  end if;
  insert into task_batches_v21(kind,label,created_by,published_at) values(p_kind,btrim(p_label),auth.uid(),ts) returning id into bid;
  for r in select value from jsonb_array_elements(p_rows) loop
    insert into scoring_tasks_v21(batch_id,assigned_to,class_id,course,expires_at,assigned_at)
    values(bid,(r->>'assigned_to')::uuid,btrim(r->'course'->>'class_id'),r->'course',p_due,ts);
  end loop;
  return jsonb_build_object('batch_id',bid,'count',n,'weekly_expired',expired);
end $$;

-- Ordinary scorers see only their own rows. Admins see all, including expired.
create or replace function public.list_scoring_tasks_v21() returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare ts timestamptz:=clock_timestamp(); out_rows jsonb;
begin
  if auth.uid() is null or not coalesce(is_member(),false) then raise exception 'permission denied'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.assigned_at desc,x.class_id),'[]'::jsonb) into out_rows from (
    select t.id,t.batch_id,t.assigned_to,t.class_id,t.course,t.assigned_at,t.expires_at,t.started_at,t.completed_at,t.closed_at,t.score_id,t.replaces_task,
      tqa_task_status_v21(t.status,t.expires_at,ts) status,b.kind,b.label,b.published_at,
      coalesce(nullif(m.name,''),m.email,'—') reviewer
    from scoring_tasks_v21 t join task_batches_v21 b on b.id=t.batch_id
    left join members m on m.user_id=t.assigned_to
    where t.assigned_to=auth.uid() or is_admin()
  ) x;
  return jsonb_build_object('server_now',ts,'tasks',out_rows);
end $$;
create or replace function public.start_scoring_task_v21(p_id uuid) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare t scoring_tasks_v21%rowtype; ts timestamptz;
begin
  if auth.uid() is null or not coalesce(is_member(),false) then raise exception 'permission denied'; end if;
  perform tqa_task_lock_v21(); ts:=clock_timestamp();
  select * into t from scoring_tasks_v21 where id=p_id and assigned_to=auth.uid() for update;
  if not found then raise exception 'Task not assigned to this reviewer'; end if;
  if tqa_task_status_v21(t.status,t.expires_at,ts) not in ('pending','started') then raise exception 'Task is no longer active / 任务已失效或结束'; end if;
  if not tqa_task_target_v21(auth.uid()) then raise exception 'Reviewer is not active'; end if;
  update scoring_tasks_v21 set status='started',started_at=coalesce(started_at,ts) where id=p_id returning * into t;
  return to_jsonb(t);
end $$;

create or replace function public.manage_scoring_task_v21(p_id uuid,p_action text,p_assignee uuid default null,p_due timestamptz default null) returns jsonb
language plpgsql security definer set search_path=public,pg_temp as $$
declare t scoring_tasks_v21%rowtype; b task_batches_v21%rowtype; ts timestamptz; nid uuid;
begin
  if auth.uid() is null or not coalesce(is_admin(),false) then raise exception 'permission denied'; end if;
  perform tqa_task_lock_v21(); ts:=clock_timestamp(); perform tqa_task_expire_v21(ts);
  select * into t from scoring_tasks_v21 where id=p_id for update;
  if not found then raise exception 'Task not found'; end if;
  select * into b from task_batches_v21 where id=t.batch_id;
  if t.status not in ('pending','started') then raise exception 'Task is not active; publish a new task to reauthorize'; end if;
  if p_action='cancel' then
    update scoring_tasks_v21 set status='cancelled',closed_at=ts where id=p_id;
  elsif p_action='deadline' then
    if b.kind<>'extra' or p_due is null or p_due<=ts then raise exception 'Only active extra tasks can have a future deadline'; end if;
    update scoring_tasks_v21 set expires_at=p_due where id=p_id;
  elsif p_action='reassign' then
    if p_assignee=t.assigned_to or not tqa_task_target_v21(p_assignee) then raise exception 'Select another active regular scorer'; end if;
    if exists(select 1 from scores_v21 where user_id=p_assignee and btrim(class_id)=t.class_id and rubric='V2.1') then raise exception 'New reviewer has already scored this class'; end if;
    update scoring_tasks_v21 set status='cancelled',closed_at=ts where id=p_id;
    insert into scoring_tasks_v21(batch_id,assigned_to,class_id,course,expires_at,replaces_task,assigned_at)
    values(t.batch_id,p_assignee,t.class_id,t.course,t.expires_at,t.id,ts) returning id into nid;
  else raise exception 'Unknown action'; end if;
  return jsonb_build_object('ok',true,'new_task_id',nid);
end $$;

-- Highlights are independent from rubric and the legacy hl field.
create or replace function public.tqa_video_seconds_v21(v text) returns integer
language plpgsql immutable strict set search_path=pg_catalog as $$
declare a text[]; n integer;
begin
  if v !~ '^(\d{1,2}:)?\d{1,2}:[0-5]\d$' then return null; end if;
  a:=string_to_array(v,':'); n:=cardinality(a);
  if n=2 then return a[1]::integer*60+a[2]::integer; end if;
  if a[2]::integer>=60 then return null; end if;
  return a[1]::integer*3600+a[2]::integer*60+a[3]::integer;
end $$;
create or replace function public.tqa_highlights_valid_v21(v jsonb) returns boolean
language plpgsql immutable set search_path=public,pg_temp as $$
declare x jsonb; a integer; b integer;
begin
  if jsonb_typeof(v) is distinct from 'array' then return false; end if;
  if jsonb_array_length(v)>100 then return false; end if;
  for x in select value from jsonb_array_elements(v) loop
    if jsonb_typeof(x) is distinct from 'object' or jsonb_typeof(x->'start') is distinct from 'string' or jsonb_typeof(x->'end') is distinct from 'string' or jsonb_typeof(x->'text') is distinct from 'string' then return false; end if;
    a:=tqa_video_seconds_v21(x->>'start'); b:=tqa_video_seconds_v21(x->>'end');
    if a is null or b is null or b<=a or length(btrim(x->>'text')) not between 1 and 2000 then return false; end if;
  end loop;
  return true;
end $$;
alter table public.scores_v21 add column if not exists lesson_type_v21 text;
alter table public.scores_v21 add column if not exists highlights_v21 jsonb not null default '[]'::jsonb;
do $$ begin
  if not exists(select 1 from pg_constraint where conrelid='public.scores_v21'::regclass and conname='scores_v21_highlights_valid') then
    alter table public.scores_v21 add constraint scores_v21_highlights_valid check(public.tqa_highlights_valid_v21(highlights_v21)) not valid;
  end if;
end $$;

-- Critical guard applies to existing direct score inserts too, including old UI.
-- A matching expired or revoked assignment blocks fresh scoring, even when the
-- class is typed manually. Completed scores remain editable with the same Class ID.
create or replace function public.guard_scoring_task_v21() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare t scoring_tasks_v21%rowtype; ts timestamptz; target text;
begin
  if tg_op='UPDATE' then
    if exists(select 1 from scoring_tasks_v21 where score_id=old.id) and
       (new.class_id is distinct from old.class_id or new.user_id is distinct from old.user_id or new.rubric is distinct from old.rubric) then
      raise exception 'Cannot change the identity of a completed assigned score';
    end if;
    if new.class_id is not distinct from old.class_id and new.user_id is not distinct from old.user_id and new.rubric is not distinct from old.rubric then return new; end if;
  end if;
  if new.rubric<>'V2.1' or new.user_id is null then return new; end if;
  perform tqa_task_lock_v21(); ts:=clock_timestamp(); target:=btrim(new.class_id);
  if target ~ '^[0-9]+$' then target:=ltrim(target,'0'); end if;
  select * into t from scoring_tasks_v21 where assigned_to=new.user_id and class_id=target
  order by (tqa_task_status_v21(status,expires_at,ts) in ('pending','started')) desc,assigned_at desc,id desc limit 1 for update;
  if not found then
    -- An assigned class cannot be scored by a different regular reviewer via the manual form.
    -- Non-regular roles, including expert review, keep the original scoring path.
    if tqa_task_target_v21(new.user_id) and exists(select 1 from scoring_tasks_v21 where class_id=target) then
      raise exception 'This class is assigned to another reviewer / 此课程未分配给当前打分者';
    end if;
    return new;
  end if;
  if tqa_task_status_v21(t.status,t.expires_at,ts) not in ('pending','started') then raise exception 'Assignment expired, cancelled or completed / 任务已失效、撤销或完成'; end if;
  if not tqa_task_target_v21(new.user_id) or new.source<>'web' then raise exception 'Reviewer is not active or score is not a web score'; end if;
  new.class_id:=target;
  new.lesson_type_v21:=t.course->>'lesson_type';
  if new.s is null or cardinality(new.s)<>8 or exists(select 1 from unnest(new.s) as v where v is null or v<1 or v>10) or new.total is null then raise exception 'Complete all eight scores before submitting assigned task'; end if;
  return new;
end $$;
create or replace function public.complete_scoring_task_v21() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare ts timestamptz;
begin
  if tg_op='UPDATE' then
    if new.class_id is not distinct from old.class_id and new.user_id is not distinct from old.user_id and new.rubric is not distinct from old.rubric then return new; end if;
  end if;
  if new.rubric<>'V2.1' or new.source<>'web' or new.user_id is null then return new; end if;
  -- The BEFORE guard already checked effective expiry under the same lock.
  -- A second clock check here rolls back the save if deadline passed meanwhile.
  ts:=clock_timestamp();
  if exists(select 1 from scoring_tasks_v21 where assigned_to=new.user_id and class_id=btrim(new.class_id) and status in ('pending','started') and expires_at is not null and expires_at<=ts) then raise exception 'Assignment expired / 任务已失效'; end if;
  update scoring_tasks_v21 set status='done',score_id=new.id,completed_at=ts,started_at=coalesce(started_at,ts)
  where assigned_to=new.user_id and class_id=btrim(new.class_id) and status in ('pending','started');
  return new;
end $$;
-- Preserve task history when a score is deleted; reopen only if the original
-- batch is still active and a newer assignment has not been made.
create or replace function public.delete_scoring_task_score_v21() returns trigger
language plpgsql security definer set search_path=public,pg_temp as $$
declare t scoring_tasks_v21%rowtype; ts timestamptz; still_active boolean;
begin
  perform tqa_task_lock_v21(); ts:=clock_timestamp();
  select * into t from scoring_tasks_v21 where score_id=old.id for update;
  if not found then return old; end if;
  perform tqa_task_expire_v21(ts);
  still_active:=(t.expires_at is null or t.expires_at>ts) and exists(select 1 from task_batches_v21 where id=t.batch_id and closed_at is null)
    and not exists(select 1 from scoring_tasks_v21 where class_id=t.class_id and id<>t.id and status in ('pending','started'));
  update scoring_tasks_v21 set score_id=null,status=case when still_active then 'pending' else 'expired' end,completed_at=null,closed_at=case when still_active then null else ts end where id=t.id;
  return old;
end $$;
drop trigger if exists scoring_task_guard_v21 on public.scores_v21;
create trigger scoring_task_guard_v21 before insert or update on public.scores_v21 for each row execute function public.guard_scoring_task_v21();
drop trigger if exists scoring_task_complete_v21 on public.scores_v21;
create trigger scoring_task_complete_v21 after insert or update on public.scores_v21 for each row execute function public.complete_scoring_task_v21();
drop trigger if exists scoring_task_delete_v21 on public.scores_v21;
create trigger scoring_task_delete_v21 before delete on public.scores_v21 for each row execute function public.delete_scoring_task_score_v21();

revoke all on function public.tqa_task_lock_v21(),public.tqa_task_expire_v21(timestamptz),public.tqa_task_target_v21(uuid),public.tqa_task_status_v21(text,timestamptz,timestamptz),public.tqa_task_validate_course_v21(jsonb),public.tqa_task_validate_batch_v21(text,text,timestamptz,jsonb,timestamptz),public.guard_scoring_task_v21(),public.complete_scoring_task_v21(),public.delete_scoring_task_score_v21() from public,anon,authenticated;
revoke all on function public.preview_scoring_batch_v21(text,text,timestamptz,jsonb),public.publish_scoring_batch_v21(text,text,timestamptz,jsonb,uuid),public.list_scoring_tasks_v21(),public.start_scoring_task_v21(uuid),public.manage_scoring_task_v21(uuid,text,uuid,timestamptz) from public,anon,authenticated;
grant execute on function public.preview_scoring_batch_v21(text,text,timestamptz,jsonb),public.publish_scoring_batch_v21(text,text,timestamptz,jsonb,uuid),public.list_scoring_tasks_v21(),public.start_scoring_task_v21(uuid),public.manage_scoring_task_v21(uuid,text,uuid,timestamptz) to authenticated;
commit;
