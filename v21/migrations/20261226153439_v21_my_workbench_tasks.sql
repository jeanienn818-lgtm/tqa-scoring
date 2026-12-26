-- New read-only endpoint for the administrator's own scoring tab.
-- Derive the owner from the session. Never accept a target user from the client.
set local lock_timeout = '400ms';
create function tqa_personal_v21.my_workbench_tasks()
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, pg_temp as $body$
declare
  actor uuid := auth.uid();
  ts timestamptz := statement_timestamp();
  items jsonb;
begin
  if actor is null or not exists (
    select 1 from public.members m where m.user_id=actor and m.active and m.is_admin
  ) then
    raise exception '当前账号无管理员工作台权限' using errcode='42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.assigned_at desc,x.class_id),'[]'::jsonb)
  into items from (
    select t.id,t.assigned_to,t.class_id,t.course,t.assigned_at,t.expires_at,t.score_id,
      public.tqa_task_status_v21(t.status,t.expires_at,ts) as status,
      b.kind,b.label,b.published_at,
      (t.status='done' and t.closed_at is null and b.closed_at is null
        and (b.kind='weekly' or (b.kind='extra' and t.expires_at is not null and t.expires_at>ts))) as can_edit
    from public.scoring_tasks_v21 t
    join public.task_batches_v21 b on b.id=t.batch_id
    where t.assigned_to=actor
  ) as x;
  return jsonb_build_object('owner',actor,'tasks',items);
end $body$;
revoke all on function tqa_personal_v21.my_workbench_tasks() from public,anon,authenticated;
grant execute on function tqa_personal_v21.my_workbench_tasks() to authenticated;

create function public.my_workbench_tasks_v21()
returns jsonb language sql stable security invoker
set search_path = pg_catalog, pg_temp as $$
  select tqa_personal_v21.my_workbench_tasks()
$$;
revoke all on function public.my_workbench_tasks_v21() from public,anon,authenticated;
grant execute on function public.my_workbench_tasks_v21() to authenticated;
notify pgrst,'reload schema';
