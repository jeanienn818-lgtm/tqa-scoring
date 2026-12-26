-- Personal study has no dependency on writes to any scoring, task or reporting table.
set local lock_timeout='400ms';
create schema tqa_personal_v21;
revoke all on schema tqa_personal_v21 from public,anon,authenticated;
grant usage on schema tqa_personal_v21 to authenticated;

create table tqa_personal_v21.records (
 owner_id uuid not null references auth.users(id) on delete cascade,
 class_id text not null,
 submitted_at timestamptz not null default now(),
 course jsonb not null, own_score jsonb not null, notes jsonb not null,
 images jsonb not null, total numeric not null check(total between 10 and 100),
 primary key(owner_id,class_id)
);
alter table tqa_personal_v21.records enable row level security;
revoke all on tqa_personal_v21.records from public,anon,authenticated;
create policy owner_read on tqa_personal_v21.records for select to authenticated
 using (owner_id=(select auth.uid()) and exists(
  select 1 from public.members m where m.user_id=(select auth.uid()) and m.active and (m.is_admin or m.compare_role='expert')
 ));

-- Only completed scorer submissions. Select replay and course fields explicitly.
create view tqa_personal_v21.sources with (security_invoker=true) as
 select btrim(s.class_id) as cid,s.id,s.created_at,s.rubric,s.user_id,
   coalesce(nullif(btrim(m.name),''),'—') as scorer,
   s.s,s.total,s.reason_evidence,s.reasons,
   jsonb_build_object('class_id',btrim(s.class_id),'lesson',s.lesson,'type',s.type,
    'level',s.level,'teacher',s.teacher,'country',s.country,'camera',s.camera,
    'done',s.done,'completion_date',s.completion_date,'course_version',s.course_version,
    'lesson_type',s.lesson_type_v21,'url',case when btrim(s.url)~*'^https?://' then btrim(s.url) else '' end) course
 from public.scores_v21 s left join public.members m on m.user_id=s.user_id
 where nullif(btrim(s.class_id),'') is not null and cardinality(s.s)=8 and s.total is not null
   and array_position(s.s,null::smallint) is null
   and (coalesce(s.import_role,m.compare_role)='regular'
     or (s.import_role is null and m.is_admin and coalesce(m.compare_role,'none')<>'expert'));
revoke all on tqa_personal_v21.sources from public,anon,authenticated;

-- Same validation as V2.1 observations, independent of the task publisher.
create function tqa_personal_v21.validate(p_score jsonb,p_issues jsonb,p_pictures jsonb)
 returns numeric language plpgsql security invoker set search_path=pg_catalog,pg_temp as $validate$
declare
 ev jsonb:=p_score->'reason_evidence';
 rec jsonb; it jsonb; nt jsonb;
 v int; k int; a int; z int; n int; cnt int:=0; ids uuid[]:='{}'; nid uuid;
 sum_points numeric:=0;
begin
 if p_score->>'rubric' is distinct from 'V2.1' or jsonb_typeof(p_score->'s') is distinct from 'array'
   or jsonb_array_length(p_score->'s')<>8 or (p_score->>'date')::date is null
   or exists(select 1 from jsonb_array_elements(p_score->'s') x
     where jsonb_typeof(x)<>'number' or x::text !~ '^([1-9]|10)$')
   or length(p_score->>'scorer_note_v21')>2000 or length(p_score->>'sugg')>2000
   or public.tqa_highlights_valid_v21(p_score->'highlights_v21') is not true
 then raise exception '请核对课程、8 维分数和看课记录'; end if;
 if ev->>'_desk' is distinct from '1' or jsonb_typeof(p_issues) is distinct from 'array'
    or jsonb_typeof(p_pictures) is distinct from 'array' or jsonb_typeof(ev->'_notes') is distinct from 'array'
    or jsonb_typeof(p_score->'highlights_v21') is distinct from 'array'
 then raise exception '看课记录格式不正确'; end if;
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
     if coalesce(length(btrim(rec->>'description')),0) not between 1 and 500
        or coalesce(rec->>'root','') not in ('课程','级别','识别','教学','产品','待查')
        or a is null or z is null or a>=z or rec->>'time' is distinct from ((rec->>'start')||'–'||(rec->>'end'))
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

 if exists(select 1 from jsonb_array_elements(p_pictures) x
   where coalesce(length(x->>'jpeg'),0) not between 8 and 540000 or left(x->>'jpeg',4)<>'/9j/'
     or (x->>'jpeg') ~ '[^A-Za-z0-9+/=]' or coalesce((x->>'pos')::int,-1) not between 0 and 19)
 then raise exception '请核对截图格式'; end if;
 for k in 0..7 loop
   sum_points:=sum_points+(p_score->'s'->>k)::int*(case when k in (1,2,4,7) then 1.5 else 1 end);
 end loop;
 return sum_points;
end $validate$;
revoke all on function tqa_personal_v21.validate(jsonb,jsonb,jsonb) from public,anon,authenticated;

-- Narrow, authenticated projection across scorer records. No input may set the owner.
create function tqa_personal_v21.run(p_action text,p_class text,p_form jsonb)
 returns jsonb language plpgsql security definer set search_path=pg_catalog,pg_temp as $run$
declare
 actor uuid:=auth.uid(); admin boolean; cls text:=btrim(p_class);
 result jsonb; lesson jsonb; refs jsonb; mine jsonb; points numeric; waiting boolean;
begin
 select m.is_admin into admin from public.members m where m.user_id=actor
   and m.active and (m.is_admin or m.compare_role='expert');
 if actor is null or not found then raise exception '当前账号无自主看课权限' using errcode='42501'; end if;
 if p_action='catalog' then
   with choices as (
     select distinct on (s.cid) s.cid,s.course,s.rubric,s.created_at
     from tqa_personal_v21.sources s
     order by s.cid,(s.course->>'url'<>'') desc,(s.rubric='V2.1') desc,s.created_at desc,s.id
   )
   select coalesce(jsonb_agg(c.course||jsonb_build_object('rubric',c.rubric,'saved',p.owner_id is not null)
    order by c.created_at desc,c.cid),'[]'::jsonb) into result
   from choices c left join tqa_personal_v21.records p on p.owner_id=actor and p.class_id=c.cid;
   return result;
 elsif p_action='mine' then
   select coalesce(jsonb_agg(p.course||jsonb_build_object('total',p.total,'submitted',p.submitted_at,
     'date',p.own_score->>'date') order by p.submitted_at desc,p.class_id),'[]'::jsonb) into result
   from tqa_personal_v21.records p where p.owner_id=actor;
   return result;
 end if;
 if coalesce(cls,'')='' then raise exception '请先选择课程'; end if;
 if p_action='submit' then
   select s.course into lesson from tqa_personal_v21.sources s where s.cid=cls
     order by (s.course->>'url'<>'') desc,(s.rubric='V2.1') desc,s.created_at desc,s.id limit 1;
   if lesson is null or p_form->'score'->>'class_id' is distinct from cls
    or (p_form->'score'->>'lesson',p_form->'score'->>'url') is distinct from
       (coalesce(lesson->>'lesson',''),lesson->>'url')
   then raise exception '课程已变化，请重新选课'; end if;
   mine:=p_form->'score';
   points:=tqa_personal_v21.validate(mine,p_form->'issues',p_form->'pictures');
   insert into tqa_personal_v21.records(owner_id,class_id,course,own_score,notes,images,total)
      values(actor,cls,lesson,jsonb_build_object('s',mine->'s','rubric','V2.1','total',points,'date',mine->>'date',
      'reason_evidence',mine->'reason_evidence','highlights_v21',mine->'highlights_v21',
      'scorer_note_v21',mine->>'scorer_note_v21','sugg',mine->>'sugg'),p_form->'issues',p_form->'pictures',points)
      on conflict(owner_id,class_id) do nothing;
   if not found then raise exception '该课已完成自主看课，请查看我的记录' using errcode='23505'; end if;
   return jsonb_build_object('saved',true,'total',points);
 elsif p_action='images' then
   select p.images into result from tqa_personal_v21.records p where p.owner_id=actor and p.class_id=cls;
   return coalesce(result,'[]'::jsonb);
 elsif p_action='detail' then
   -- Check for a committed, immutable personal score before reading any peer data.
   select jsonb_build_object('course',p.course,'mine',p.own_score,'issues',p.notes,'submitted',p.submitted_at)
     into result from tqa_personal_v21.records p where p.owner_id=actor and p.class_id=cls;
   if result is null then raise exception '请先提交本人的自主评分' using errcode='42501'; end if;
   waiting:=not coalesce(admin,false) and exists(
    select 1 from public.review_tasks_v21 t where btrim(t.class_id)=cls
      and (t.assigned_to is null or t.assigned_to=actor) and t.status='open');
   if not waiting then
     select coalesce(jsonb_agg(jsonb_build_object('name',s.scorer,'s',s.s,'total',s.total,
       'rubric',s.rubric,'reasons',s.reasons,'reason_evidence',
       (select coalesce(jsonb_object_agg(d::text,s.reason_evidence->(d::text)),'{}'::jsonb)
         from generate_series(0,7) d where s.reason_evidence ? d::text))
       order by s.created_at,s.id),'[]'::jsonb) into refs
      from tqa_personal_v21.sources s where s.cid=cls and s.user_id is distinct from actor;
   end if;
   return result||jsonb_build_object('waiting',waiting,'originals',coalesce(refs,'[]'::jsonb));
 end if;
 raise exception '操作无效';
end $run$;
revoke all on function tqa_personal_v21.run(text,text,jsonb) from public,anon,authenticated;
grant execute on function tqa_personal_v21.run(text,text,jsonb) to authenticated;

create function public.personal_study_v21(p_action text,p_class text default null,p_form jsonb default null)
 returns jsonb language sql security invoker set search_path=pg_catalog,pg_temp as $$
 select tqa_personal_v21.run(p_action,p_class,p_form)
$$;
revoke all on function public.personal_study_v21(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.personal_study_v21(text,text,jsonb) to authenticated;
notify pgrst,'reload schema';
