-- V2.1 multi-entry reason support. Existing scores and V1.9 objects are untouched.
-- The entries themselves use the existing scores_v21.reason_evidence JSONB column.
begin;

create table if not exists public.reason_entry_root_overrides_v21 (
  score_id uuid not null references public.scores_v21(id) on delete cascade,
  dim_index integer not null check (dim_index between 0 and 7),
  entry_id text not null check (length(entry_id) between 1 and 100),
  root text not null check (root in ('课程','级别','识别','教学','产品','待查')),
  reason_text text not null,
  set_by uuid not null references auth.users(id),
  set_at timestamptz not null default now(),
  primary key (score_id, dim_index, entry_id)
);
alter table public.reason_entry_root_overrides_v21 enable row level security;
revoke all on public.reason_entry_root_overrides_v21 from public, anon;
grant select on public.reason_entry_root_overrides_v21 to authenticated;
drop policy if exists reason_entry_root_admin_read_v21 on public.reason_entry_root_overrides_v21;
create policy reason_entry_root_admin_read_v21 on public.reason_entry_root_overrides_v21
  for select to authenticated using (public.is_admin());

create or replace function public.set_reason_entry_root_v21(
  p_score uuid, p_dim integer, p_entry text, p_root text
) returns void language plpgsql security definer set search_path = public as $$
declare v_score public.scores_v21; v_text text;
begin
  if not public.is_admin() then raise exception '只有管理员可以更正原因归因'; end if;
  if p_dim is null or p_dim not between 0 and 7 or
     p_entry is null or length(p_entry) not between 1 and 100 or
     (p_root is not null and p_root not in ('课程','级别','识别','教学','产品','待查')) then
    raise exception '维度、条目或归因无效';
  end if;
  select * into v_score from public.scores_v21 where id = p_score;
  if not found or v_score.rubric <> 'V2.1' then raise exception '找不到 V2.1 记录'; end if;
  select elem->>'text' into v_text
    from jsonb_array_elements(coalesce(v_score.reason_evidence -> (p_dim::text) -> 'entries','[]'::jsonb)) elem
    where elem->>'id' = p_entry limit 1;
  if nullif(btrim(coalesce(v_text,'')),'') is null then raise exception '找不到此维度的原因条目'; end if;
  if p_root is null then
    delete from public.reason_entry_root_overrides_v21
      where score_id=p_score and dim_index=p_dim and entry_id=p_entry;
    return;
  end if;
  insert into public.reason_entry_root_overrides_v21(score_id,dim_index,entry_id,root,reason_text,set_by,set_at)
  values(p_score,p_dim,p_entry,p_root,v_text,auth.uid(),now())
  on conflict(score_id,dim_index,entry_id) do update
    set root=excluded.root, reason_text=excluded.reason_text,
        set_by=excluded.set_by, set_at=excluded.set_at;
end $$;
revoke all on function public.set_reason_entry_root_v21(uuid,integer,text,text) from public, anon;
grant execute on function public.set_reason_entry_root_v21(uuid,integer,text,text) to authenticated;

commit;
