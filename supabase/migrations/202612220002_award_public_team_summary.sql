create or replace function public.team_vote(q jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 op text:=coalesce(q->>'op','list'); key text:=q->>'slug'; me text; adm boolean:=coalesce(public.is_noname_admin(),false);
 p team_award.poll; r team_award.roll; snap jsonb; outp jsonb; choice text[]; pool text[]; total int; n int; deadline timestamptz;
begin
 select l.player_id into me from noname_accounts.links l where l.user_id=auth.uid() and l.status='active';
 if op='list' then
 return jsonb_build_object('admin',adm,'me',me,'logged',auth.uid() is not null,
 'polls',coalesce((select jsonb_agg(jsonb_build_object('slug',a.slug,'title',a.title,'season',a.season,'state',case when a.state in ('active','paused','scheduled') and a.ends<=now() then 'closed' else a.state end,'ends',a.ends,'starts',a.starts,'voted',v.voted,
 'count',case when a.state='published' or adm then (select count(*) from team_award.roll rr where rr.slug=a.slug and voted) end,
 'winners',case when a.state='published' then (select jsonb_agg(x) from jsonb_array_elements(a.snapshot->'players') x join team_award.medal m on m.player=x->>'id' and m.slug=a.slug and m.place=1) end) order by a.ends desc nulls last)
 from team_award.poll a left join team_award.roll v on v.slug=a.slug and v.player=me where adm or a.state<>'draft'),'[]'),
 'medals',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('title',a.title,'season',a.season,'name',(select z->>'name' from jsonb_array_elements(a.snapshot->'players') z where z->>'id'=m.player))) from team_award.medal m join team_award.poll a using(slug) where a.state='published'),'[]'),
 'seasons',case when adm then (select jsonb_agg(jsonb_build_object('id',id,'title',title)) from public.seasons where is_published) end);
 end if;
 if op='preview' and adm then return team_award.snapshot(q->>'season'); end if;
 if op not in ('get','vote') and not adm then raise insufficient_privilege;end if;
 if op='create' then
 insert into team_award.poll(slug,title,season,candidates,voters,owner_id) values(key,q->>'title',q->>'season','{}','{}',auth.uid());
 end if;
 if op='get' then select * into p from team_award.poll where slug=key;
 else select * into p from team_award.poll where slug=key for update; end if;
 if not found or (p.state='draft' and not adm) then return jsonb_build_object('state','unavailable');end if;
 if p.state in ('scheduled','active','paused') and p.ends<=clock_timestamp() then p.state:='closed';end if;
 if op in ('save','create','launch') and p.state='draft' then
 snap:=team_award.snapshot(p.season);
 p.minimum:=coalesce((q->>'minimum')::int,1);
 select array_agg(x->>'id' order by x->>'id') into pool from jsonb_array_elements(snap->'players') x where (x->>'games')::int>=p.minimum;
 if key='autumn-2026' then
 if p.minimum<>1 then raise exception 'minimum';end if;
 p.candidates:=pool;
 else p.candidates:=array(select distinct jsonb_array_elements_text(q->'candidates')); end if;
 p.voters:=array(select distinct jsonb_array_elements_text(q->'voters'));
 if pool is null or not (p.candidates <@ pool) or cardinality(p.candidates)<4 or cardinality(p.voters)=0 or
 exists(select from unnest(p.voters) u where not exists(select from public.players where id=u)) then raise exception 'roster';end if;
 p.starts:=(q->>'starts')::timestamptz;p.ends:=(q->>'ends')::timestamptz;
 p.notices:=coalesce((q->>'notices')::boolean,false);p.live:=coalesce((q->>'live')::boolean,false);
 if op='launch' then
 if p.starts is null or p.ends is null or not isfinite(p.ends) or p.ends<=clock_timestamp() then raise exception 'dates';end if;
 if p.ends-p.starts<interval '1 minute' or not isfinite(p.starts) then raise exception 'duration';end if;
 p.state:=case when p.starts>clock_timestamp() then 'scheduled' else 'active' end;
 insert into team_award.roll(slug,player,ordering) select key,u,array(select c from unnest(p.candidates) c order by random(),u) from unnest(p.voters) u;
 p.snapshot:=snap;
 end if;
 update team_award.poll set title=q->>'title',minimum=p.minimum,candidates=p.candidates,voters=p.voters,starts=p.starts,ends=p.ends,
 notices=p.notices,live=p.live,state=p.state,snapshot=p.snapshot,owner_id=auth.uid() where slug=key returning * into p;
 if p.state='active' then perform team_award.notify(p,'start'); end if;
 elsif op='vote' then
 if me is null or p.state<>'active' or p.starts>clock_timestamp() or p.ends<=clock_timestamp() then raise insufficient_privilege;end if;
 if jsonb_typeof(q->'choice') is distinct from 'array' or jsonb_array_length(q->'choice')<>3 then raise exception 'three required';end if;
 choice:=array(select jsonb_array_elements_text(q->'choice'));
 if (select count(distinct x) from unnest(choice) x)<>3 or me=any(choice) or not choice<@p.candidates then raise exception 'invalid';end if;
 update team_award.roll set voted=true where slug=key and player=me and not voted;
 if not found then raise insufficient_privilege;end if;
 insert into team_award.ballot(slug,a,b,c) values(key,choice[1],choice[2],choice[3]);
 return '{"accepted":true}';
 elsif op='publish' and p.state in ('closed','published') then
 if p.state='closed' then
 update team_award.poll set state='published',final=team_award.tally(key) where slug=key returning * into p;
 insert into team_award.medal select key,x->>'player',(x->>'place')::int,(x->>'points')::int from jsonb_array_elements(p.final) x where (x->>'place')::int<=3 on conflict do nothing;
 perform team_award.notify(p,'results'); end if;
 elsif op='cancel' and p.state not in ('cancelled','published') and length(trim(q->>'reason'))>0 then
 update team_award.poll set state='cancelled',reason=left(q->>'reason',400) where slug=key returning * into p;
 elsif op='extend' and p.state in ('active','paused','scheduled') and (q->>'ends')::timestamptz>p.ends and isfinite((q->>'ends')::timestamptz) then
 update team_award.poll set ends=(q->>'ends')::timestamptz where slug=key returning * into p;
 elsif (op='pause' and p.state='active') or (op='resume' and p.state='paused') or (op='close' and p.state in ('active','paused','closed')) then
 update team_award.poll set state=case op when 'pause' then 'paused' when 'resume' then 'active' else 'closed' end,ends=case when op='close' then least(ends,clock_timestamp()) else ends end where slug=key returning * into p;
 elsif op<>'get' then raise exception 'state'; end if;
 select * into r from team_award.roll where slug=key and player=me;
 outp:=jsonb_build_object('slug',key,'state',p.state,'title',p.title,'season',p.season,'starts',p.starts,'ends',p.ends,'me',me,'admin',adm,'logged',auth.uid() is not null,'voted',r.voted,'eligible',r.player is not null,'reason',p.reason);
 if p.state not in ('draft','cancelled') then
 outp:=outp||jsonb_build_object('team',(select jsonb_build_array(count(*),sum((g->'match'->>'home_score')::int),sum(case when (g->'match'->>'home_score')::int>(g->'match'->>'away_score')::int then 3 when g->'match'->>'home_score'=g->'match'->>'away_score' then 1 else 0 end)) from jsonb_array_elements(p.snapshot->'matches') g));
 end if;
 if adm or p.state='published' or (r.player is not null and p.state='active' and not r.voted) then
 outp:=outp||jsonb_build_object('snapshot',coalesce(p.snapshot,team_award.snapshot(p.season)),'candidates',coalesce(r.ordering,p.candidates));end if;
 if adm or p.state='published' then
 select count(*) into n from team_award.roll where slug=key and voted;
 outp:=outp||jsonb_build_object('count',n,'total',cardinality(p.voters),'results',case when p.state='published' then p.final when adm and (p.live or p.state='closed') then team_award.tally(key) end);
 end if;
 if adm then outp:=outp||jsonb_build_object('minimum',p.minimum,'notices',p.notices,'live',p.live,'voters',p.voters,
 'people',(select jsonb_agg(jsonb_build_object('name',z.name,'id',z.id,'linked',exists(select from noname_accounts.links l where l.player_id=z.id and l.status='active'),'voted',coalesce(v.voted,false)) order by z.name) from public.players z left join team_award.roll v on v.slug=key and v.player=z.id where z.is_active or z.id=any(p.voters) or z.id=any(p.candidates)));end if;
 return outp;
end $$;
