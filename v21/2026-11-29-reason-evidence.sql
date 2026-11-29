-- V2.1 only. Add structured evidence without changing existing scores or V1.9.
begin;

alter table public.scores_v21
  add column if not exists reason_evidence jsonb not null default '{}'::jsonb;

-- Keep the existing review permission gate. Include the evidence fields in
-- the comparison shown to an expert only after that expert finishes scoring.
create or replace function public.review_compare_v21(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare t review_tasks_v21; r jsonb;
begin
  select * into t from review_tasks_v21 where id = p_id;
  if not found then raise exception '任务不存在'; end if;
  if not (public.is_admin() or (public.is_expert_v21() and t.status = 'done' and (t.assigned_to is null or t.assigned_to = auth.uid()))) then
    raise exception '完成打分后才能查看对比';
  end if;
  select jsonb_agg(jsonb_build_object('id', s.id, 'updated_at', s.updated_at,
    'who', coalesce(nullif(m.name,''), split_part(m.email,'@',1)),
    's', s.s, 'total', s.total, 'hl', s.hl, 'issues', s.issues,
    'sugg', s.sugg, 'reasons', s.reasons, 'reason_evidence', s.reason_evidence,
    'issue_list', (select coalesce(jsonb_agg(jsonb_build_object(
      'time', i.time, 'description', i.description, 'root', i.root,
      'priority', i.priority) order by i.pos, i.created_at), '[]'::jsonb)
      from issues_v21 i where i.score_id = s.id)) order by s.created_at) into r
    from scores_v21 s join members m on m.user_id = s.user_id and m.compare_role = 'regular'
    where s.class_id = t.class_id and s.rubric = 'V2.1';
  return coalesce(r, '[]'::jsonb);
end $$;

commit;
