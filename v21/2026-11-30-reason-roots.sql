-- V2.1 only. Store administrator corrections separately from score records.
-- Existing scores, reasons, in-progress forms and all V1.9 objects are untouched.
begin;

create table if not exists public.reason_root_overrides_v21 (
  score_id uuid not null references public.scores_v21(id) on delete cascade,
  dim_index integer not null check (dim_index between 0 and 7),
  root text not null check (root in ('课程','级别','识别','教学','产品','待查')),
  reason_text text not null,
  set_by uuid not null references auth.users(id),
  set_at timestamptz not null default now(),
  primary key (score_id, dim_index)
);

alter table public.reason_root_overrides_v21 enable row level security;
revoke all on public.reason_root_overrides_v21 from public, anon;
grant select on public.reason_root_overrides_v21 to authenticated;
drop policy if exists reason_root_admin_read_v21 on public.reason_root_overrides_v21;
create policy reason_root_admin_read_v21 on public.reason_root_overrides_v21
  for select to authenticated using (public.is_admin());

create or replace function public.set_reason_root_v21(p_score uuid, p_dim integer, p_root text)
returns void language plpgsql security definer set search_path = public as $$
declare v_score public.scores_v21;
begin
  if not public.is_admin() then raise exception '只有管理员可以更正原因归因'; end if;
  if p_dim is null or p_dim not between 0 and 7 or
     (p_root is not null and p_root not in ('课程','级别','识别','教学','产品','待查')) then
    raise exception '维度或归因无效';
  end if;
  select * into v_score from public.scores_v21 where id = p_score;
  if not found or v_score.rubric <> 'V2.1' or
     nullif(btrim(coalesce(v_score.reasons[p_dim+1],'')),'') is null then
    raise exception '找不到此 V2.1 维度的原因';
  end if;
  if p_root is null then
    delete from public.reason_root_overrides_v21 where score_id=p_score and dim_index=p_dim;
    return;
  end if;
  insert into public.reason_root_overrides_v21(score_id,dim_index,root,reason_text,set_by,set_at)
  values(p_score,p_dim,p_root,v_score.reasons[p_dim+1],auth.uid(),now())
  on conflict(score_id,dim_index) do update
  set root=excluded.root, reason_text=excluded.reason_text, set_by=excluded.set_by, set_at=excluded.set_at;
end $$;

revoke all on function public.set_reason_root_v21(uuid,integer,text) from public, anon;
grant execute on function public.set_reason_root_v21(uuid,integer,text) to authenticated;

commit;
