-- Run once through Supabase migrations, in a single transaction.
set local lock_timeout='5s';
-- Only the active administrator can opt themself into assignment.
-- Existing regular scorer eligibility and all preflight rules remain in place.
do $self_assignment$
declare
  f text := pg_catalog.pg_get_functiondef('public.tqa_task_target_v21(uuid)'::regprocedure);
  before_text constant text := $original$where user_id=p_user and active and compare_role='regular'$original$;
  after_text constant text := $replacement$where user_id=p_user and active and (compare_role='regular' or (is_admin and user_id=auth.uid()))$replacement$;
begin
  if position(before_text in f)>0 then
    execute replace(f,before_text,after_text);
  elsif position(after_text in f)=0 then
    raise exception 'Unexpected task eligibility definition, stop and re-check the current V2.1 migration';
  end if;
end
$self_assignment$;
revoke all on function public.tqa_task_target_v21(uuid) from public,anon,authenticated;

-- Only tracked batches have a row here. The scorer-facing task payload is unchanged.
create table if not exists public.tqa_tracking_batches_v21 (
  batch_id uuid primary key references public.task_batches_v21(id) on delete restrict,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid not null
);
alter table public.tqa_tracking_batches_v21 enable row level security;
revoke all on table public.tqa_tracking_batches_v21 from public,anon,authenticated;
grant select on table public.tqa_tracking_batches_v21 to authenticated;
drop policy if exists tqa_read_tracking_batches_v21 on public.tqa_tracking_batches_v21;
create policy tqa_read_tracking_batches_v21 on public.tqa_tracking_batches_v21
  for select to authenticated using ((select public.is_admin()));

-- Reuse the existing publisher so the advisory lock, weekly rollover, expiry and
-- original concurrency checks all run once, in the transaction holding the marker.
create or replace function public.tqa_publish_plan_v21(
  p_kind text, p_label text, p_due timestamptz, p_rows jsonb,
  p_expected_weekly uuid, p_tracking boolean, p_expected_rev bigint
) returns jsonb
language plpgsql security definer set search_path = pg_catalog, pg_temp
as $publish_plan$
declare
  result jsonb;
  actor uuid := auth.uid();
begin
  if actor is null or public.is_admin() is not true then
    raise exception 'permission denied' using errcode='42501';
  end if;
  if p_tracking is null then
    raise exception 'Explicit tracking selection is required';
  end if;
  -- Serialize the planner's duplicate check with ordinary publishes and score saves.
  -- The underlying publisher takes this same transaction-level lock reentrantly.
  perform public.tqa_task_lock_v21();
  if p_expected_rev is distinct from coalesce((select rev from public.tqa_planning_v21 where id=1 for share),0) then
    raise exception '规划已由其他窗口更新，请刷新核对后再发布。' using errcode='40001';
  end if;
  if exists(select 1 from public.task_batches_v21 b where btrim(b.label)=btrim(p_label)) then
    raise exception '已有同名批次，请先查看下发记录。';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 2000 then
    raise exception '请选择 1 至 2000 节课。';
  end if;
  if exists(
    with requested as (
      select btrim(r.value->'course'->>'class_id') as cls from jsonb_array_elements(p_rows) as r
    )
    select 1 from requested i
    join (
      select t.class_id as cls from public.scoring_tasks_v21 t
      union all
      select ltrim(btrim(s.class_id),'0') from public.scores_v21 s
    ) existing on existing.cls=i.cls
  ) then
    raise exception '已下发或已评分的 Class ID 不可重复分配，请刷新后重新生成草稿。';
  end if;
  result := public.publish_scoring_batch_v21(p_kind,p_label,p_due,p_rows,p_expected_weekly);
  if p_tracking then
    insert into public.tqa_tracking_batches_v21(batch_id,created_by)
    values ((result->>'batch_id')::uuid, actor);
  end if;
  return result;
end
$publish_plan$;
revoke all on function public.tqa_publish_plan_v21(text,text,timestamptz,jsonb,uuid,boolean,bigint) from public,anon,authenticated;
grant execute on function public.tqa_publish_plan_v21(text,text,timestamptz,jsonb,uuid,boolean,bigint) to authenticated;
-- Shared administrator planning state. The row is created only on first save.
create table public.tqa_planning_v21 (
  id smallint primary key check (id=1),
  rev bigint not null check (rev>0),
  payload jsonb not null check (jsonb_typeof(payload)='object'),
  saved_by uuid not null,
  saved_at timestamptz not null default clock_timestamp()
);
create table public.tqa_rating_changes_v21 (
  rev bigint generated always as identity primary key,
  score_id uuid not null,
  old_type text not null check(old_type in ('regular','test','practice')),
  new_type text not null check(new_type in ('regular','test','practice')),
  reason text not null,
  actor uuid not null, changed_at timestamptz not null default clock_timestamp()
);
create index tqa_rating_changes_v21_score on public.tqa_rating_changes_v21(score_id,rev desc);
alter table public.tqa_planning_v21 enable row level security;
alter table public.tqa_rating_changes_v21 enable row level security;
revoke all on public.tqa_planning_v21,public.tqa_rating_changes_v21 from public, anon, authenticated;
revoke all on sequence public.tqa_rating_changes_v21_rev_seq from public, anon, authenticated;
grant select on public.tqa_planning_v21,public.tqa_rating_changes_v21 to authenticated;
create policy tqa_admin_plan_read on public.tqa_planning_v21 for select to authenticated using ((select public.is_admin()));
create policy tqa_admin_mark_read on public.tqa_rating_changes_v21 for select to authenticated using ((select public.is_admin()));
create function public.tqa_save_planning_v21(p_rev bigint,p_payload jsonb)
returns bigint language plpgsql security definer set search_path=pg_catalog,pg_temp as $body$
declare actor uuid:=auth.uid(); n bigint;
begin
 if actor is null or public.is_admin() is not true then raise exception '仅限管理员' using errcode='42501'; end if;
 if jsonb_typeof(p_payload) is distinct from 'object'
    or jsonb_typeof(p_payload->'pool') is distinct from 'array'
    or jsonb_typeof(p_payload->'plans') is distinct from 'array'
    or jsonb_typeof(p_payload->'basket') is distinct from 'array'
    or jsonb_typeof(p_payload->'fixes') is distinct from 'array'
 then raise exception '规划数据格式异常，无法保存。'; end if;
 if p_rev=0 then
   insert into public.tqa_planning_v21(id,rev,payload,saved_by) values(1,1,p_payload,actor)
    on conflict do nothing returning rev into n;
 else
   update public.tqa_planning_v21 set payload=p_payload,rev=rev+1,saved_by=actor,saved_at=clock_timestamp()
    where id=1 and rev=p_rev returning rev into n;
 end if;
 if n is null then raise exception '规划已由其他窗口更新，请刷新后重试。' using errcode='40001'; end if;
 return n;
end $body$;
revoke all on function public.tqa_save_planning_v21(bigint,jsonb) from public,anon,authenticated;
grant execute on function public.tqa_save_planning_v21(bigint,jsonb) to authenticated;

-- Compare and append changes. Trial status on eligible scores remains interoperable with the original RPC.
create function public.tqa_set_rating_type_v21(p_items jsonb,p_type text,p_reason text)
returns int language plpgsql security definer set search_path=pg_catalog,pg_temp as $body$
declare actor uuid:=auth.uid(); rec record; previous text; latest bigint; count_done int:=0; scorer uuid; isreg boolean;
begin
 if actor is null or public.is_admin() is not true then raise exception '仅限管理员' using errcode='42501'; end if;
 if p_type is null or p_type not in ('regular','test','practice') or coalesce(length(trim(p_reason)),0) not between 1 and 350
   or jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items)=0 then raise exception '请核对类型与调整理由。';end if;
 for rec in select * from jsonb_to_recordset(p_items) as t(id uuid,rev bigint,kind text) order by id loop
  select user_id into scorer from public.scores_v21 where id=rec.id and rubric='V2.1' and import_role is null for update;
  if not found or scorer is null then raise exception '仅支持 V2.1 有效评分。';end if;
  select rev,new_type into latest,previous from public.tqa_rating_changes_v21 where score_id=rec.id order by rev desc limit 1;
  if previous is null then
   previous:=case when exists(select 1 from public.scoring_tasks_v21 t join public.tqa_tracking_batches_v21 b using(batch_id) where t.score_id=rec.id) then 'test' else 'regular' end;
  end if;
  if public.is_trial_score_v21(rec.id) then previous:='practice';
  elsif previous='practice' then previous:='regular';end if;
  if coalesce(latest,0) is distinct from rec.rev or previous is distinct from rec.kind then
   raise exception '看课类型已更新，请刷新后再操作。' using errcode='40001';
  end if;
  if previous=p_type then continue; end if;
  select exists(select 1 from public.members where user_id=scorer and compare_role='regular') into isreg;
  if (p_type='practice' or previous='practice') then
    if not isreg then raise exception '试打分仅适用于常规打分者，不能将管理员或专家标为试打。';end if;
    perform public.set_trial_score_v21(rec.id,p_type='practice');
  end if;
  insert into public.tqa_rating_changes_v21(score_id,old_type,new_type,reason,actor)
   values(rec.id,previous,p_type,trim(p_reason),actor);
  count_done:=count_done+1;
 end loop;
 return count_done;
end $body$;
revoke all on function public.tqa_set_rating_type_v21(jsonb,text,text) from public,anon,authenticated;
grant execute on function public.tqa_set_rating_type_v21(jsonb,text,text) to authenticated;
-- TQA V2.1. Apply in a transaction as part of the release. No data rewriting.
-- The existing single-open-week unique index makes closed_at the global
-- weekly boundary. Extra assignments use the server's own expiry clock.
alter table public.scores_v21 add column if not exists scorer_note_v21 text;
create schema tqa_window_1220;
revoke all on schema tqa_window_1220 from public,anon,authenticated;

-- Called only by the two private trigger functions below. No direct browser
-- access to task tables. Serialize with the original publisher's xact lock.
create function tqa_window_1220.in_window(p_id uuid)
returns boolean language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $win$
declare rec record;
begin
  perform public.tqa_task_lock_v21();
  select t.assigned_to, t.status, t.expires_at, t.closed_at as task_closed,
         b.kind, b.closed_at as batch_closed
    into rec
    from public.scoring_tasks_v21 t
    join public.task_batches_v21 b on b.id=t.batch_id
   where t.score_id=p_id for share of t,b;
  if not found then return false; end if; -- standalone or independent expert
  if rec.assigned_to is distinct from auth.uid() or rec.status <> 'done'
     or rec.batch_closed is not null or rec.task_closed is not null
     or (rec.kind='extra' and (rec.expires_at is null or rec.expires_at<=clock_timestamp()))
  then raise exception '该任务已结束或不属于本人，原记录仅供查看。' using errcode='42501'; end if;
  return true;
end $win$;
revoke all on function tqa_window_1220.in_window(uuid) from public,anon,authenticated;

-- Preserve the original insert/completion/expiry triggers. This runs BEFORE
-- scoring_task_delete_v21, so a blocked delete cannot reopen a task.
create function tqa_window_1220.score_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp
as $score_guard$
declare
  actor uuid := auth.uid();
  cls text;
  linked boolean := false;
begin
  if actor is null or not public.is_member() then
    raise exception '无有效成员权限。' using errcode='42501';
  end if;
  if tg_op<>'INSERT' then
    if old.user_id is distinct from actor or old.rubric<>'V2.1' then
      raise exception '只能处理本人的 V2.1 评分。' using errcode='42501';
    end if;
    linked := tqa_window_1220.in_window(old.id);
    if tg_op='DELETE' then
      if linked then raise exception '已下发任务应修改原记录，不能删除。' using errcode='42501'; end if;
      return old;
    end if;
    if (new.id,new.user_id,new.rubric,new.source,new.created_at,new.import_role)
       is distinct from (old.id,old.user_id,old.rubric,old.source,old.created_at,old.import_role)
    then raise exception '评分身份和首次保存时间不可更改。' using errcode='42501'; end if;
    if linked and (new.date,new.class_id,new.lesson,new.type,new.level,new.country,new.course_version,new.url,new.lesson_type_v21)
        is distinct from (old.date,old.class_id,old.lesson,old.type,old.level,old.country,old.course_version,old.url,old.lesson_type_v21)
    then raise exception '不可修改已下发课堂的标识或课程信息。' using errcode='42501'; end if;
  end if;
  if new.user_id is distinct from actor then
    raise exception '仅可保存本人的评分。' using errcode='42501';
  end if;
  if tg_op='INSERT' or new.class_id is distinct from old.class_id then
    perform public.tqa_task_lock_v21();
    cls:=btrim(new.class_id);
    if cls ~ '^[0-9]+$' then cls:=ltrim(cls,'0'); end if;
    -- An expert's independent work is not a substitute for a regular task.
    if not public.is_expert_v21() and exists(
      select 1 from public.scoring_tasks_v21 t where t.class_id=cls
        and t.assigned_to<>actor and t.status in ('pending','started')
        and (t.expires_at is null or t.expires_at>clock_timestamp())
    ) then raise exception '此课程已分配给其他打分者。' using errcode='42501'; end if;
  end if;
  if linked and (new.s is null or array_ndims(new.s)<>1 or cardinality(new.s)<>8 or
    exists(select 1 from unnest(new.s) x where x is null or x not between 1 and 10) or
    new.total is null or new.total not between 10 and 100)
  then raise exception '请完成八个维度的打分。' using errcode='23514'; end if;
  return new;
end $score_guard$;
revoke all on function tqa_window_1220.score_guard() from public,anon,authenticated;
create trigger aa_window_scores_v21 before insert or update or delete on public.scores_v21
for each row execute function tqa_window_1220.score_guard();

-- Issue records share the score's edit window. The existing sync RPC may
-- change only synchronization metadata, even on closed historical records.
create function tqa_window_1220.issue_guard()
returns trigger language plpgsql security definer set search_path=pg_catalog,pg_temp
as $issue_guard$
declare
  actor uuid := auth.uid();
  parent_id uuid;
  owner_id uuid;
begin
  if tg_op='UPDATE' and current_setting('tqa.sync_v21',true)='on'
     and new.synced_by=actor and public.is_syncer_v21()
     and (to_jsonb(new)-array['status','synced_at','synced_by','updated_at'])
         = (to_jsonb(old)-array['status','synced_at','synced_by','updated_at'])
  then return new; end if;
  if tg_op='UPDATE' and (new.id,new.score_id,new.user_id,new.created_at)
     is distinct from (old.id,old.score_id,old.user_id,old.created_at)
  then raise exception '不能更改问题归属。' using errcode='42501'; end if;
  if tg_op='DELETE' then parent_id:=old.score_id; owner_id:=old.user_id;
  else parent_id:=new.score_id; owner_id:=new.user_id; end if;
  if actor is null or owner_id is distinct from actor or not public.is_member() then
    raise exception '只能修改本人的问题记录。' using errcode='42501';
  end if;
  if tg_op='DELETE' and pg_trigger_depth()>1 and not exists(
    select 1 from public.scores_v21 where id=parent_id
  ) then return old; end if; -- standalone score's ON DELETE CASCADE
  perform tqa_window_1220.in_window(parent_id);
  if not exists(select 1 from public.scores_v21 s where s.id=parent_id and s.user_id=actor and s.rubric='V2.1')
  then raise exception '原评分不可编辑。' using errcode='42501'; end if;
  if tg_op='DELETE' then return old; end if;
  return new;
end $issue_guard$;
revoke all on function tqa_window_1220.issue_guard() from public,anon,authenticated;
create trigger aa_window_issues_v21 before insert or update or delete on public.issues_v21
for each row execute function tqa_window_1220.issue_guard();

-- TRUNCATE does not run DELETE triggers or RLS. Keep grants unchanged and
-- prevent browser roles from using it on these two business tables.
create function tqa_window_1220.no_client_truncate()
returns trigger language plpgsql security invoker set search_path=pg_catalog,pg_temp
as $trunc$
begin
  if current_user in ('anon','authenticated') then
    raise exception '业务记录不可整体清空。' using errcode='42501';
  end if;
  return null;
end $trunc$;
revoke all on function tqa_window_1220.no_client_truncate() from public,anon,authenticated;
create trigger aa_truncate_scores_v21 before truncate on public.scores_v21
for each statement execute function tqa_window_1220.no_client_truncate();
create trigger aa_truncate_issues_v21 before truncate on public.issues_v21
for each statement execute function tqa_window_1220.no_client_truncate();

-- Keep the same return type, grants and scope as the original RPC.
create or replace function public.list_scoring_tasks_v21() returns jsonb
language plpgsql security definer set search_path=pg_catalog,pg_temp as $list$
declare ts timestamptz:=clock_timestamp(); out_rows jsonb;
begin
  if auth.uid() is null or not coalesce(public.is_member(),false) then raise exception 'permission denied'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.assigned_at desc,x.class_id),'[]'::jsonb) into out_rows from (
    select t.id,t.batch_id,t.assigned_to,t.class_id,t.course,t.assigned_at,t.expires_at,t.started_at,t.completed_at,t.closed_at,t.score_id,t.replaces_task,
      public.tqa_task_status_v21(t.status,t.expires_at,ts) status,b.kind,b.label,b.published_at,
      coalesce(nullif(m.name,''),m.email,'—') reviewer,
      (t.assigned_to=auth.uid() and t.status='done' and t.closed_at is null and b.closed_at is null
       and (b.kind='weekly' or (b.kind='extra' and t.expires_at is not null and t.expires_at>ts))) can_edit
    from public.scoring_tasks_v21 t join public.task_batches_v21 b on b.id=t.batch_id
    left join public.members m on m.user_id=t.assigned_to
    where t.assigned_to=auth.uid() or public.is_admin()
  ) x;
  return jsonb_build_object('server_now',ts,'tasks',out_rows);
end $list$;

-- One browser request, one database transaction. Runs with the caller's RLS
-- policies. Never trust caller-supplied user IDs or synchronization metadata.
create function public.save_score_bundle_v21(
  p_score_id uuid, p_score jsonb, p_issues jsonb,
  p_expected_updated_at timestamptz default null
) returns jsonb
language plpgsql security invoker set search_path=pg_catalog,pg_temp as $save$
declare
  actor uuid:=auth.uid();
  existing public.scores_v21%rowtype;
  input public.scores_v21%rowtype;
  saved public.scores_v21%rowtype;
  issue_item jsonb;
  issue_id uuid;
  keep uuid[]:='{}';
  issue_pos integer:=0;
  out_issues jsonb;
begin
  if actor is null or not public.is_member() then
    raise exception '无有效成员权限。' using errcode='42501';
  end if;
  if jsonb_typeof(p_score) is distinct from 'object' or jsonb_typeof(p_issues) is distinct from 'array'
     or coalesce(p_score->>'rubric','V2.1')<>'V2.1'
     or coalesce(p_score->>'user_id',actor::text)<>actor::text
  then raise exception '评分或问题格式不正确。' using errcode='22023'; end if;
  -- Same advisory lock and lock order as the existing task publisher.
  perform pg_advisory_xact_lock(21421204::bigint);
  if p_score_id is not null then
    select * into existing from public.scores_v21 s
     where s.id=p_score_id and s.user_id=actor and s.rubric='V2.1' and s.import_role is null
     for update;
    if not found then raise exception '只能修改本人的 V2.1 评分。' using errcode='42501'; end if;
    if p_expected_updated_at is not null and p_expected_updated_at is distinct from existing.updated_at
    then raise exception '评分已在其他页面更新。请刷新后重新核对。' using errcode='40001'; end if;
  end if;
  input:=jsonb_populate_record(existing,p_score);
  if coalesce(btrim(input.class_id),'')='' or coalesce(btrim(input.lesson),'')='' or input.date is null
     or input.s is null or array_ndims(input.s)<>1 or cardinality(input.s)<>8
     or exists(select 1 from unnest(input.s) x where x is null or x not between 1 and 10)
     or char_length(input.scorer_note_v21)>2000
  then raise exception '请检查课程信息、八维评分及备注长度。' using errcode='23514'; end if;
  -- V2.1 dimensions in rubric-v21.js, weighted out of 100.
  input.total:=input.s[1]+1.5*input.s[2]+1.5*input.s[3]+input.s[4]+
               1.5*input.s[5]+input.s[6]+input.s[7]+1.5*input.s[8];
  if p_score_id is null then
    insert into public.scores_v21(
      user_id,source,rubric,date,type,level,lesson,class_id,teacher,country,done,completion_date,
      course_version,camera,url,s,total,issues,sugg,reasons,reason_evidence,highlights_v21,scorer_note_v21
    ) values (
      actor,'web','V2.1',input.date,input.type,input.level,input.lesson,btrim(input.class_id),input.teacher,
      input.country,input.done,input.completion_date,input.course_version,input.camera,input.url,input.s,
      input.total,input.issues,input.sugg,input.reasons,coalesce(input.reason_evidence,'{}'::jsonb),
      coalesce(input.highlights_v21,'[]'::jsonb),input.scorer_note_v21
    ) returning * into saved;
  else
    -- Normalize optional null/empty string pairs to their original form.
    update public.scores_v21 s set
      date=input.date,type=input.type,level=input.level,lesson=input.lesson,class_id=btrim(input.class_id),
      teacher=input.teacher, country=case when coalesce(input.country,'')=coalesce(s.country,'') then s.country else input.country end,
      done=input.done,completion_date=input.completion_date,
      course_version=case when coalesce(input.course_version,'')=coalesce(s.course_version,'') then s.course_version else input.course_version end,
      camera=input.camera,url=case when coalesce(input.url,'')=coalesce(s.url,'') then s.url else input.url end,
      s=input.s,total=input.total,issues=input.issues,sugg=input.sugg,reasons=input.reasons,
      reason_evidence=input.reason_evidence,highlights_v21=input.highlights_v21,scorer_note_v21=input.scorer_note_v21
     where s.id=p_score_id and s.user_id=actor returning s.* into saved;
    if not found then raise exception '本次修改未生效。' using errcode='42501'; end if;
  end if;
  for issue_item in select value from jsonb_array_elements(p_issues) loop
    if jsonb_typeof(issue_item) is distinct from 'object' or
       coalesce(btrim(issue_item->>'description'),'')='' or
       coalesce(issue_item->>'user_id',actor::text)<>actor::text
    then raise exception '问题记录需填写本人观察到的现象。' using errcode='23514'; end if;
    issue_id:=nullif(issue_item->>'id','')::uuid;
    if issue_id is null then
      insert into public.issues_v21(score_id,user_id,time,description,root,priority,pos)
      values(saved.id,actor,nullif(btrim(issue_item->>'time'),''),btrim(issue_item->>'description'),
             issue_item->>'root',coalesce(issue_item->>'priority','P2'),issue_pos)
      returning id into issue_id;
    else
      if issue_id=any(keep) then raise exception '问题记录重复。' using errcode='23514'; end if;
      if not exists(select 1 from public.issues_v21 i where i.id=issue_id and i.score_id=saved.id and i.user_id=actor for update)
      then raise exception '问题记录与本次评分不匹配。' using errcode='42501'; end if;
      update public.issues_v21 i
         set time=nullif(btrim(issue_item->>'time'),''),description=btrim(issue_item->>'description'),
             root=issue_item->>'root',priority=coalesce(issue_item->>'priority','P2'),pos=issue_pos
       where i.id=issue_id and i.score_id=saved.id and i.user_id=actor
         and (i.time,i.description,i.root,i.priority,i.pos) is distinct from
             (nullif(btrim(issue_item->>'time'),''),btrim(issue_item->>'description'),
              issue_item->>'root',coalesce(issue_item->>'priority','P2'),issue_pos);
    end if;
    keep:=array_append(keep,issue_id);
    issue_pos:=issue_pos+1;
  end loop;
  delete from public.issues_v21 i
   where i.score_id=saved.id and i.user_id=actor and not (i.id=any(keep));
  select coalesce(jsonb_agg(to_jsonb(i) order by i.pos,i.created_at),'[]'::jsonb) into out_issues
    from public.issues_v21 i where i.score_id=saved.id and i.user_id=actor;
  if jsonb_array_length(out_issues)<>issue_pos then
    raise exception '问题记录发生变化，本次保存已撤销。' using errcode='40001';
  end if;
  return jsonb_build_object('score',to_jsonb(saved),'issues',out_issues);
end $save$;
revoke all on function public.save_score_bundle_v21(uuid,jsonb,jsonb,timestamptz) from public,anon,authenticated;
grant execute on function public.save_score_bundle_v21(uuid,jsonb,jsonb,timestamptz) to authenticated;
notify pgrst, 'reload schema';
