-- New scoring workspace. Run as one transaction. No backfill or changes to the legacy save RPC.
set local lock_timeout = '400ms';
alter table public.issues_v21 add column impact_v21 text,
  alter column priority drop not null,
  add constraint issue_impact_v21 check (impact_v21 in ('轻微影响','明显影响','严重影响')) not valid;

-- Fetch JPEGs only for a requested score. Never copy them into the scoring feed or exports.
create table public.observation_pictures_v21 (
  score_id uuid not null references public.scores_v21(id) on delete cascade,
  note_id uuid not null, pos smallint not null check(pos between 0 and 19),
  jpeg text not null check (length(jpeg) between 8 and 540000 and left(jpeg,4)='/9j/'),
  primary key(score_id,note_id,pos)
);
alter table public.observation_pictures_v21 enable row level security;
revoke all on public.observation_pictures_v21 from public,anon,authenticated;
grant select,insert,delete on public.observation_pictures_v21 to authenticated;
create policy pictures_read on public.observation_pictures_v21 for select to authenticated
 using ((select public.is_member()) and exists (
   select 1 from public.scores_v21 s where s.id=score_id and s.rubric='V2.1'
    and (s.user_id=(select auth.uid()) or (select public.is_admin()))));
-- Only the owner, within the transaction updating their editable score.
create policy pictures_create on public.observation_pictures_v21 for insert to authenticated
 with check ((select public.is_member()) and exists (
   select 1 from public.scores_v21 s where s.id=score_id and s.user_id=(select auth.uid())
    and s.updated_at=now() and s.reason_evidence->>'_desk'='1' and s.rubric='V2.1'));
create policy pictures_remove on public.observation_pictures_v21 for delete to authenticated
 using ((select public.is_member()) and exists (
   select 1 from public.scores_v21 s where s.id=score_id and s.user_id=(select auth.uid())
    and s.updated_at=now() and s.reason_evidence->>'_desk'='1' and s.rubric='V2.1'));

create function public.save_observation_v21(p_score_id uuid, p_score jsonb, p_issues jsonb,
 p_expected_updated_at timestamptz, p_pictures jsonb)
 returns jsonb language plpgsql security invoker set search_path=pg_catalog,pg_temp as $fn$
declare
 ev jsonb:=p_score->'reason_evidence';
 rec jsonb; it jsonb; nt jsonb; result jsonb; sid uuid;
 v int; k int; a int; z int; n int; cnt int:=0; ids uuid[]:='{}'; nid uuid;
begin
 if auth.uid() is null or not public.is_member() then raise exception '请先登录'; end if;
 if ev->>'_desk' is distinct from '1' or jsonb_typeof(p_issues) is distinct from 'array'
    or jsonb_typeof(p_pictures) is distinct from 'array' or jsonb_typeof(ev->'_notes') is distinct from 'array'
    or jsonb_typeof(p_score->'highlights_v21') is distinct from 'array'
 then raise exception '看课记录格式不正确'; end if;
 if p_score_id is not null and (p_expected_updated_at is null or not exists(
    select 1 from public.scores_v21 s where s.id=p_score_id and s.user_id=auth.uid()
     and s.rubric='V2.1' and s.reason_evidence->>'_desk'='1'))
 then raise exception '请在原记录中核对评分'; end if;
 if jsonb_array_length(p_pictures)>20 or octet_length(p_pictures::text)>4200000
 then raise exception '截图过多，请减少图片'; end if;
 -- Metadata and separate issue/highlight lists use the same ID and within-kind order.
 if jsonb_array_length(ev->'_notes')<>jsonb_array_length(p_issues)+jsonb_array_length(p_score->'highlights_v21')
 then raise exception '请核对看课记录条数'; end if;
 for nt in select value from jsonb_array_elements(ev->'_notes') loop
   nid:=(nt->>'id')::uuid;
   if nid is null or nid=any(ids) or jsonb_typeof(nt->'dims') is distinct from 'array'
      or exists(select 1 from jsonb_array_elements_text(nt->'dims') x where x is null or x !~ '^[0-7]$')
   then raise exception '请核对记录与维度'; end if;
   ids:=array_append(ids,nid);
   n:=(nt->>'pos')::int;
   if nt->>'kind'='issue' then
     rec:=p_issues->n;
     a:=public.tqa_video_seconds_v21(rec->>'start'); z:=public.tqa_video_seconds_v21(rec->>'end');
     if a is null or z is null or a>=z or rec->>'time' is distinct from ((rec->>'start')||'–'||(rec->>'end'))
        or coalesce(rec->>'impact_v21','') not in ('轻微影响','明显影响','严重影响')
     then raise exception '请检查问题时间与课堂影响程度'; end if;
   elsif nt->>'kind'='spark' then
     rec:=p_score->'highlights_v21'->n;
   else raise exception '记录类别不正确'; end if;
   if n is null or n<0 or rec->>'note_id' is distinct from nid::text then raise exception '看课记录不匹配'; end if;
   select count(*) into k from jsonb_array_elements(p_pictures) x where x->>'note_id'=nid::text;
   if k is distinct from (nt->>'pictures')::int then raise exception '请核对截图'; end if;
   cnt:=cnt+k;
 end loop;
 if cnt<>jsonb_array_length(p_pictures) then raise exception '截图未关联记录'; end if;
 for k in 0..7 loop
   v:=(p_score->'s'->>k)::int;
   rec:=ev->(k::text);
   if jsonb_typeof(rec->'entries') is distinct from 'array' or
      rec->>'kind' is distinct from (case when v<=6 then 'low' when v>=9 then 'high' else 'other' end) or
      (v<=6 and jsonb_array_length(rec->'entries')<1) then raise exception '请为每个 6 分及以下的维度补充原因或引用记录'; end if;
   for it in select value from jsonb_array_elements(rec->'entries') loop
    a:=public.tqa_video_seconds_v21(it->>'start'); z:=public.tqa_video_seconds_v21(it->>'end');
    if a is null or z is null or a>=z or coalesce(btrim(it->>'text'),'')='' then raise exception '请检查原因时间及描述'; end if;
    if it ? 'note_id' then
      select x into nt from jsonb_array_elements(ev->'_notes') x
       where x->>'id'=it->>'note_id' and x->'dims' @> jsonb_build_array(k);
      if nt is null then raise exception '引用的记录不存在'; end if;
      n:=(nt->>'pos')::int;
      rec:=case when nt->>'kind'='issue' then p_issues->n else p_score->'highlights_v21'->n end;
      if (it->>'start',it->>'end',it->>'text') is distinct from
         (rec->>'start',rec->>'end',coalesce(rec->>'description',rec->>'text'))
      then raise exception '引用的记录内容不一致'; end if;
    elsif coalesce(it->>'root','') not in ('课程','级别','识别','教学','产品','待查') then raise exception '请选择原因归因'; end if;
   end loop;
 end loop;
 -- The existing invoker RPC enforces ownership, optimistic locking, task deadlines and weights.
 result:=public.save_score_bundle_v21(p_score_id,p_score,p_issues,p_expected_updated_at);
 sid:=(result->'score'->>'id')::uuid;
 if sid is null then raise exception '评分未保存'; end if;
 update public.issues_v21 i set impact_v21=p_issues->i.pos->>'impact_v21',priority=null
   where i.score_id=sid and i.user_id=auth.uid();
 get diagnostics n=row_count;
 if n<>jsonb_array_length(p_issues) then raise exception '问题条数不一致'; end if;
 if p_score_id is not null then delete from public.observation_pictures_v21 where score_id=sid; end if;
 insert into public.observation_pictures_v21(score_id,note_id,pos,jpeg)
   select sid,(x->>'note_id')::uuid,(x->>'pos')::smallint,x->>'jpeg' from jsonb_array_elements(p_pictures) x;
 return jsonb_build_object('score',result->'score','issues',
   (select coalesce(jsonb_agg(to_jsonb(i) order by i.pos),'[]'::jsonb) from public.issues_v21 i where i.score_id=sid));
end $fn$;
revoke all on function public.save_observation_v21(uuid,jsonb,jsonb,timestamptz,jsonb) from public,anon;
grant execute on function public.save_observation_v21(uuid,jsonb,jsonb,timestamptz,jsonb) to authenticated;

-- Same access and output as the sync queue, plus learning impact. No images in this feed.
create schema tqa_observation_private;
revoke all on schema tqa_observation_private from public,anon,authenticated;
grant usage on schema tqa_observation_private to authenticated;
create function tqa_observation_private.pending() returns jsonb
 language sql stable security definer set search_path=pg_catalog,pg_temp as $$
 select coalesce(jsonb_agg(x.item || jsonb_build_object('impact_v21',i.impact_v21) order by x.seq),'[]'::jsonb)
 from jsonb_array_elements(public.sync_pending_v21()) with ordinality x(item,seq)
 join public.issues_v21 i on i.id=(x.item->>'id')::uuid
 where auth.uid() is not null and public.is_syncer_v21()
$$;
revoke all on function tqa_observation_private.pending() from public,anon;
grant execute on function tqa_observation_private.pending() to authenticated;
create function public.pending_observations_v21() returns jsonb
 language sql stable security invoker set search_path=pg_catalog,pg_temp as $$
 select tqa_observation_private.pending()
$$;
revoke all on function public.pending_observations_v21() from public,anon;
grant execute on function public.pending_observations_v21() to authenticated;
notify pgrst,'reload schema';
