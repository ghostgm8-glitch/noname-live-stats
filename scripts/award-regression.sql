begin;
create schema qa360_award;
revoke all on schema qa360_award from public,anon,authenticated;
create table qa360_award.poll(
 slug text primary key check(slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
 title text not null check(length(trim(title)) between 4 and 125),
 season text not null references public.seasons(id),
 state text not null default 'draft' check(state in ('draft','scheduled','active','paused','closed','published','cancelled')),
 starts timestamptz, ends timestamptz, minimum int not null default 1 check(minimum between 1 and 999),
 candidates text[] not null, voters text[] not null,
 live boolean not null default false, notices boolean not null default false,
 owner_id uuid, reason text, snapshot jsonb, final jsonb,
 check(starts is null or ends is null or ends>starts));
create table qa360_award.roll(slug text references qa360_award.poll,player text references public.players,ordering text[] not null, voted boolean not null default false,primary key(slug,player));
create table qa360_award.ballot(slug text not null references qa360_award.poll, id uuid primary key default gen_random_uuid(),a text not null,b text not null,c text not null,check(a<>b and a<>c and b<>c));
create table qa360_award.medal(slug text references qa360_award.poll,player text references public.players,place int check(place between 1 and 3),points int,primary key(slug,player));
create table qa360_award.sent(slug text references qa360_award.poll,kind text,primary key(slug,kind));
alter table qa360_award.poll enable row level security;
alter table qa360_award.roll enable row level security;
alter table qa360_award.ballot enable row level security;
alter table qa360_award.medal enable row level security;
alter table qa360_award.sent enable row level security;
revoke all on all tables in schema qa360_award from public,anon,authenticated;

create function qa360_award.snapshot(s text) returns jsonb language sql stable set search_path='' as $$
with games as (select m.* from public.matches m join public.seasons z on z.id=m.season_id
 where z.is_published and m.is_published and m.status='completed' and m.season_id=s),
roster as (select p.id,p.name,count(distinct g.id) games,max(g.source_payload->'sfl_media'->'portraits'->>p.id) photo
 from games g join public.match_players l on l.match_id=g.id join public.players p on p.id=l.player_id
 where l.position::text in ('att','mid','def','gk') group by p.id,p.name)
select jsonb_build_object('players',coalesce((select jsonb_agg(to_jsonb(r) order by r.name) from roster r),'[]'),
 'matches',coalesce((select jsonb_agg(jsonb_build_object(
 'match',jsonb_build_object('id',g.id,'opponent',g.opponent,'source_match_no',g.source_match_no,'season_id',s,'status',g.status,'is_published',true,'home_score',g.home_score,'away_score',g.away_score,'match_date',g.match_date),
 'lineup',(select coalesce(jsonb_agg(to_jsonb(l)),'[]') from public.match_players l where l.match_id=g.id),
 'stats',(select coalesce(jsonb_agg(to_jsonb(t)),'[]') from public.player_match_stats t where t.match_id=g.id),
 'cards',(select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'match_id',c.match_id,'team',c.team,'player_id',c.player_id,'card_type',c.card_type)),'[]') from public.match_cards c where c.match_id=g.id))
 order by g.source_match_no) from games g),'[]')) $$;

create function qa360_award.tally(key text) returns jsonb language sql stable set search_path='' as $$
with counts as (
 select x.player,count(*) filter(where b.a=x.player)::int f,count(*) filter(where b.b=x.player)::int s,count(*) filter(where b.c=x.player)::int t
 from qa360_award.poll p cross join lateral unnest(p.candidates) x(player) left join qa360_award.ballot b on b.slug=p.slug
 where p.slug=key group by x.player),
 standings as (select *,3*f+2*s+t points from counts),
 ranked as (select *,case when sum(points) over()>0 then rank() over(order by points desc,f desc,s desc) end place from standings)
 select jsonb_agg(to_jsonb(r) order by place,player) from ranked r $$;

create function qa360_award.notify(p qa360_award.poll,k text) returns void language plpgsql set search_path='' as $$
declare recipients uuid[]; cid uuid; msg text;
begin
 if not p.notices or not exists(select from public.app_admins where user_id=p.owner_id) then return;end if;
 insert into qa360_award.sent values(p.slug,k) on conflict do nothing;
 if not found then return;end if;
 select array_agg(distinct l.user_id) into recipients from qa360_award.roll r join noname_accounts.links l on l.player_id=r.player
 where r.slug=p.slug and (k='results' or not r.voted) and l.status='active' and noname_notify.may_receive(l.user_id,'announcement');
 if recipients is null then return;end if;
 msg:=case k when 'start' then case when p.slug='autumn-2026' then 'Кто был лучшим этой осенью? Выбери свою тройку лучших игроков NoName' else 'Выбери свою тройку лучших игроков NoName' end
 when 'reminder' then 'Голосование скоро завершится. Успей сделать свой выбор'
 else 'Команда сделала свой выбор! Узнай лучших игроков NoName' end;
 insert into noname_notify.campaigns(initiator,request_id,audience,title,body,selected_count,eligible_count,inbox_count,only_this_device,push_recipient_count)
 values(p.owner_id,gen_random_uuid(),'selected','Выбор команды',msg,cardinality(recipients),cardinality(recipients),cardinality(recipients),false,cardinality(recipients)) returning id into cid;
 insert into noname_notify.inbox(campaign_id,user_id,category,kind,title,body,route,push_slot)
 select cid,u,'announcement','announcement','Выбор команды',msg,jsonb_build_object('type','message','award',p.slug),'message' from unnest(recipients) u;
 perform noname_notify.enqueue_deliveries(null,cid);
end $$;

create function qa360_award.tick() returns void language plpgsql set search_path='' as $$
declare p qa360_award.poll;
begin
 for p in select * from qa360_award.poll where state in ('active','paused','scheduled') for update skip locked loop
 if p.ends<=clock_timestamp() then update qa360_award.poll set state='closed' where slug=p.slug;
 elsif p.state='scheduled' and p.starts<=clock_timestamp() then
 update qa360_award.poll set state='active' where slug=p.slug returning * into p;
 perform qa360_award.notify(p,'start');
 elsif p.state='active' and p.ends-clock_timestamp()<=least(interval '24 hours',(p.ends-p.starts)/4) then perform qa360_award.notify(p,'reminder'); end if;
 end loop;
end $$;

create function qa360_award.team_vote(q jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 op text:=coalesce(q->>'op','list'); key text:=q->>'slug'; me text; adm boolean:=coalesce(public.is_noname_admin(),false);
 p qa360_award.poll; r qa360_award.roll; snap jsonb; outp jsonb; choice text[]; pool text[]; total int; n int; deadline timestamptz;
begin
 select l.player_id into me from noname_accounts.links l where l.user_id=auth.uid() and l.status='active';
 if op='list' then
 return jsonb_build_object('admin',adm,'me',me,'logged',auth.uid() is not null,
 'polls',coalesce((select jsonb_agg(jsonb_build_object('slug',a.slug,'title',a.title,'season',a.season,'state',case when a.state in ('active','paused','scheduled') and a.ends<=now() then 'closed' else a.state end,'ends',a.ends,'starts',a.starts,'voted',v.voted,
 'count',case when a.state='published' or adm then (select count(*) from qa360_award.roll rr where rr.slug=a.slug and voted) end,
 'winners',case when a.state='published' then (select jsonb_agg(x) from jsonb_array_elements(a.snapshot->'players') x join qa360_award.medal m on m.player=x->>'id' and m.slug=a.slug and m.place=1) end) order by a.ends desc nulls last)
 from qa360_award.poll a left join qa360_award.roll v on v.slug=a.slug and v.player=me where adm or a.state<>'draft'),'[]'),
 'medals',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('title',a.title,'season',a.season)) from qa360_award.medal m join qa360_award.poll a using(slug) where a.state='published'),'[]'),
 'seasons',case when adm then (select jsonb_agg(jsonb_build_object('id',id,'title',title)) from public.seasons where is_published) end);
 end if;
 if op='preview' and adm then return qa360_award.snapshot(q->>'season'); end if;
 if op not in ('get','vote') and not adm then raise insufficient_privilege;end if;
 if op='create' then
 insert into qa360_award.poll(slug,title,season,candidates,voters,owner_id) values(key,q->>'title',q->>'season','{}','{}',auth.uid());
 end if;
 if op='get' then select * into p from qa360_award.poll where slug=key;
 else select * into p from qa360_award.poll where slug=key for update; end if;
 if not found or (p.state='draft' and not adm) then return jsonb_build_object('state','unavailable');end if;
 if p.state in ('scheduled','active','paused') and p.ends<=clock_timestamp() then p.state:='closed';end if;
 if op in ('save','create','launch') and p.state='draft' then
 snap:=qa360_award.snapshot(p.season);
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
 p.state:=case when p.starts>clock_timestamp() then 'scheduled' else 'active' end;
 insert into qa360_award.roll(slug,player,ordering) select key,u,array(select c from unnest(p.candidates) c order by random(),u) from unnest(p.voters) u;
 p.snapshot:=snap;
 end if;
 update qa360_award.poll set title=q->>'title',minimum=p.minimum,candidates=p.candidates,voters=p.voters,starts=p.starts,ends=p.ends,
 notices=p.notices,live=p.live,state=p.state,snapshot=p.snapshot,owner_id=auth.uid() where slug=key returning * into p;
 if p.state='active' then perform qa360_award.notify(p,'start'); end if;
 elsif op='vote' then
 if me is null or p.state<>'active' or p.starts>clock_timestamp() or p.ends<=clock_timestamp() then raise insufficient_privilege;end if;
 if jsonb_typeof(q->'choice') is distinct from 'array' or jsonb_array_length(q->'choice')<>3 then raise exception 'three required';end if;
 choice:=array(select jsonb_array_elements_text(q->'choice'));
 if (select count(distinct x) from unnest(choice) x)<>3 or me=any(choice) or not choice<@p.candidates then raise exception 'invalid';end if;
 update qa360_award.roll set voted=true where slug=key and player=me and not voted;
 if not found then raise insufficient_privilege;end if;
 insert into qa360_award.ballot(slug,a,b,c) values(key,choice[1],choice[2],choice[3]);
 return '{"accepted":true}';
 elsif op='publish' and p.state in ('closed','published') then
 if p.state='closed' then
 update qa360_award.poll set state='published',final=qa360_award.tally(key) where slug=key returning * into p;
 insert into qa360_award.medal select key,x->>'player',(x->>'place')::int,(x->>'points')::int from jsonb_array_elements(p.final) x where (x->>'place')::int<=3 on conflict do nothing;
 perform qa360_award.notify(p,'results'); end if;
 elsif op='cancel' and p.state not in ('cancelled','published') and length(trim(q->>'reason'))>0 then
 update qa360_award.poll set state='cancelled',reason=left(q->>'reason',400) where slug=key returning * into p;
 elsif op='extend' and p.state in ('active','paused','scheduled') and (q->>'ends')::timestamptz>p.ends and isfinite((q->>'ends')::timestamptz) then
 update qa360_award.poll set ends=(q->>'ends')::timestamptz where slug=key returning * into p;
 elsif (op='pause' and p.state='active') or (op='resume' and p.state='paused') or (op='close' and p.state in ('active','paused','closed')) then
 update qa360_award.poll set state=case op when 'pause' then 'paused' when 'resume' then 'active' else 'closed' end,ends=case when op='close' then least(ends,clock_timestamp()) else ends end where slug=key returning * into p;
 elsif op<>'get' then raise exception 'state'; end if;
 select * into r from qa360_award.roll where slug=key and player=me;
 outp:=jsonb_build_object('slug',key,'state',p.state,'title',p.title,'season',p.season,'starts',p.starts,'ends',p.ends,'me',me,'admin',adm,'logged',auth.uid() is not null,'voted',r.voted,'eligible',r.player is not null,'reason',p.reason);
 if adm or p.state='published' or (r.player is not null and p.state='active' and not r.voted) then
 outp:=outp||jsonb_build_object('snapshot',coalesce(p.snapshot,qa360_award.snapshot(p.season)),'candidates',coalesce(r.ordering,p.candidates));end if;
 if adm or p.state='published' then
 select count(*) into n from qa360_award.roll where slug=key and voted;
 outp:=outp||jsonb_build_object('count',n,'total',cardinality(p.voters),'results',case when p.state='published' then p.final when adm and (p.live or p.state='closed') then qa360_award.tally(key) end);
 end if;
 if adm then outp:=outp||jsonb_build_object('minimum',p.minimum,'notices',p.notices,'live',p.live,'voters',p.voters,
 'people',(select jsonb_agg(jsonb_build_object('name',z.name,'id',z.id,'linked',exists(select from noname_accounts.links l where l.player_id=z.id and l.status='active'),'voted',coalesce(v.voted,false)) order by z.name) from public.players z left join qa360_award.roll v on v.slug=key and v.player=z.id where z.is_active or z.id=any(p.voters) or z.id=any(p.candidates)));end if;
 return outp;
end $$;
revoke all on all functions in schema qa360_award from public,anon,authenticated;
revoke all on function qa360_award.team_vote(jsonb) from public;
grant execute on function qa360_award.team_vote(jsonb) to anon,authenticated;
with ids as (select array_agg(x->>'id') a from jsonb_array_elements(qa360_award.snapshot('autumn_2026')->'players') x)
insert into qa360_award.poll(slug,title,season,candidates,voters) select 'autumn-2026','Лучший игрок осени 2026/27 по версии команды','autumn_2026',a,a from ids;

create or replace function qa360_award.team_vote(q jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 op text:=coalesce(q->>'op','list'); key text:=q->>'slug'; me text; adm boolean:=coalesce(public.is_noname_admin(),false);
 p qa360_award.poll; r qa360_award.roll; snap jsonb; outp jsonb; choice text[]; pool text[]; total int; n int; deadline timestamptz;
begin
 me:=current_setting('test.player',true);
 if op='list' then
 return jsonb_build_object('admin',adm,'me',me,'logged',auth.uid() is not null,
 'polls',coalesce((select jsonb_agg(jsonb_build_object('slug',a.slug,'title',a.title,'season',a.season,'state',case when a.state in ('active','paused','scheduled') and a.ends<=now() then 'closed' else a.state end,'ends',a.ends,'starts',a.starts,'voted',v.voted,
 'count',case when a.state='published' or adm then (select count(*) from qa360_award.roll rr where rr.slug=a.slug and voted) end,
 'winners',case when a.state='published' then (select jsonb_agg(x) from jsonb_array_elements(a.snapshot->'players') x join qa360_award.medal m on m.player=x->>'id' and m.slug=a.slug and m.place=1) end) order by a.ends desc nulls last)
 from qa360_award.poll a left join qa360_award.roll v on v.slug=a.slug and v.player=me where adm or a.state<>'draft'),'[]'),
 'medals',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('title',a.title,'season',a.season,'name',(select z->>'name' from jsonb_array_elements(a.snapshot->'players') z where z->>'id'=m.player))) from qa360_award.medal m join qa360_award.poll a using(slug) where a.state='published'),'[]'),
 'seasons',case when adm then (select jsonb_agg(jsonb_build_object('id',id,'title',title)) from public.seasons where is_published) end);
 end if;
 if op='preview' and adm then return qa360_award.snapshot(q->>'season'); end if;
 if op not in ('get','vote') and not adm then raise insufficient_privilege;end if;
 if op='create' then
 insert into qa360_award.poll(slug,title,season,candidates,voters,owner_id) values(key,q->>'title',q->>'season','{}','{}',auth.uid());
 end if;
 if op='get' then select * into p from qa360_award.poll where slug=key;
 else select * into p from qa360_award.poll where slug=key for update; end if;
 if not found or (p.state='draft' and not adm) then return jsonb_build_object('state','unavailable');end if;
 if p.state in ('scheduled','active','paused') and p.ends<=clock_timestamp() then p.state:='closed';end if;
 if op in ('save','create','launch') and p.state='draft' then
 snap:=qa360_award.snapshot(p.season);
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
 insert into qa360_award.roll(slug,player,ordering) select key,u,array(select c from unnest(p.candidates) c order by random(),u) from unnest(p.voters) u;
 p.snapshot:=snap;
 end if;
 update qa360_award.poll set title=q->>'title',minimum=p.minimum,candidates=p.candidates,voters=p.voters,starts=p.starts,ends=p.ends,
 notices=p.notices,live=p.live,state=p.state,snapshot=p.snapshot,owner_id=auth.uid() where slug=key returning * into p;
 if p.state='active' then perform qa360_award.notify(p,'start'); end if;
 elsif op='vote' then
 if me is null or p.state<>'active' or p.starts>clock_timestamp() or p.ends<=clock_timestamp() then raise insufficient_privilege;end if;
 if jsonb_typeof(q->'choice') is distinct from 'array' or jsonb_array_length(q->'choice')<>3 then raise exception 'three required';end if;
 choice:=array(select jsonb_array_elements_text(q->'choice'));
 if (select count(distinct x) from unnest(choice) x)<>3 or me=any(choice) or not choice<@p.candidates then raise exception 'invalid';end if;
 update qa360_award.roll set voted=true where slug=key and player=me and not voted;
 if not found then raise insufficient_privilege;end if;
 insert into qa360_award.ballot(slug,a,b,c) values(key,choice[1],choice[2],choice[3]);
 return '{"accepted":true}';
 elsif op='publish' and p.state in ('closed','published') then
 if p.state='closed' then
 update qa360_award.poll set state='published',final=qa360_award.tally(key) where slug=key returning * into p;
 insert into qa360_award.medal select key,x->>'player',(x->>'place')::int,(x->>'points')::int from jsonb_array_elements(p.final) x where (x->>'place')::int<=3 on conflict do nothing;
 perform qa360_award.notify(p,'results'); end if;
 elsif op='cancel' and p.state not in ('cancelled','published') and length(trim(q->>'reason'))>0 then
 update qa360_award.poll set state='cancelled',reason=left(q->>'reason',400) where slug=key returning * into p;
 elsif op='extend' and p.state in ('active','paused','scheduled') and (q->>'ends')::timestamptz>p.ends and isfinite((q->>'ends')::timestamptz) then
 update qa360_award.poll set ends=(q->>'ends')::timestamptz where slug=key returning * into p;
 elsif (op='pause' and p.state='active') or (op='resume' and p.state='paused') or (op='close' and p.state in ('active','paused','closed')) then
 update qa360_award.poll set state=case op when 'pause' then 'paused' when 'resume' then 'active' else 'closed' end,ends=case when op='close' then least(ends,clock_timestamp()) else ends end where slug=key returning * into p;
 elsif op<>'get' then raise exception 'state'; end if;
 select * into r from qa360_award.roll where slug=key and player=me;
 outp:=jsonb_build_object('slug',key,'state',p.state,'title',p.title,'season',p.season,'starts',p.starts,'ends',p.ends,'me',me,'admin',adm,'logged',auth.uid() is not null,'voted',r.voted,'eligible',r.player is not null,'reason',p.reason);
 if p.state not in ('draft','cancelled') then
 outp:=outp||jsonb_build_object('team',(select jsonb_build_array(count(*),sum((g->'match'->>'home_score')::int),sum(case when (g->'match'->>'home_score')::int>(g->'match'->>'away_score')::int then 3 when g->'match'->>'home_score'=g->'match'->>'away_score' then 1 else 0 end)) from jsonb_array_elements(p.snapshot->'matches') g));
 end if;
 if adm or p.state='published' or (r.player is not null and p.state='active' and not r.voted) then
 outp:=outp||jsonb_build_object('snapshot',coalesce(p.snapshot,qa360_award.snapshot(p.season)),'candidates',coalesce(r.ordering,p.candidates));end if;
 if adm or p.state='published' then
 select count(*) into n from qa360_award.roll where slug=key and voted;
 outp:=outp||jsonb_build_object('count',n,'total',cardinality(p.voters),'results',case when p.state='published' then p.final when adm and (p.live or p.state='closed') then qa360_award.tally(key) end);
 end if;
 if adm then outp:=outp||jsonb_build_object('minimum',p.minimum,'notices',p.notices,'live',p.live,'voters',p.voters,
 'people',(select jsonb_agg(jsonb_build_object('name',z.name,'id',z.id,'linked',exists(select from noname_accounts.links l where l.player_id=z.id and l.status='active'),'voted',coalesce(v.voted,false)) order by z.name) from public.players z left join qa360_award.roll v on v.slug=key and v.player=z.id where z.is_active or z.id=any(p.voters) or z.id=any(p.candidates)));end if;
 return outp;
end $$;

do $test$
declare s jsonb; ids text[]; actor uuid; picked text[]; i int; x jsonb; votes int; rejected int:=0;
begin
 select user_id into actor from public.app_admins limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 select candidates into ids from qa360_award.poll where slug='autumn-2026';
 if cardinality(ids)<>16 then raise exception 'size';end if;
 s:=qa360_award.team_vote(jsonb_build_object('op','create','title','Internal test','slug','qa-test','season','autumn_2026','candidates',ids,'voters',ids));
 s:=qa360_award.team_vote(s||jsonb_build_object('op','launch','starts',now()-interval '1 minute','ends',now()+interval '2 hours'));
 if s->>'state'<>'active' then raise exception 'start';end if;
 perform set_config('request.jwt.claim.sub','',true);
 for i in 1..16 loop
 perform set_config('test.player',ids[i],true);
 picked:=array[ids[1+i%16],ids[1+(i+1)%16],ids[1+(i+2)%16]];
 for x in select value from jsonb_array_elements(jsonb_build_array(jsonb_build_array(ids[i],picked[1],picked[2]),jsonb_build_array(picked[1],picked[1],picked[3]),jsonb_build_array(picked[1],picked[2]),jsonb_build_array(picked[1],picked[2],'xxx'))) loop
 begin perform qa360_award.team_vote(jsonb_build_object('op','vote','slug','qa-test','choice',x));exception when others then rejected:=rejected+1;end;
 end loop;
 perform qa360_award.team_vote(jsonb_build_object('op','vote','slug','qa-test','choice',picked));
 begin perform qa360_award.team_vote(jsonb_build_object('op','vote','slug','qa-test','choice',picked));exception when insufficient_privilege then rejected:=rejected+1;end;
 if qa360_award.team_vote('{"op":"get","slug":"qa-test"}')?'results' then raise exception 'leak';end if;
 end loop;
 if rejected<>80 then raise exception 'invalid %',rejected;end if;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform qa360_award.team_vote('{"op":"close","slug":"qa-test"}');
 s:=qa360_award.team_vote('{"op":"publish","slug":"qa-test"}');
 perform qa360_award.team_vote('{"op":"publish","slug":"qa-test"}');
 if (select sum((t->>'points')::int) from jsonb_array_elements(s->'results') t)<>96 or (select count(*) from qa360_award.medal)<>16 then raise exception 'tally';end if;
end $test$;
select count(*) as ballots, count(distinct ordering) as orders from qa360_award.roll where voted;
do $extra$
declare i int; ids text[]; r jsonb; outp jsonb;
begin
 select candidates into ids from qa360_award.poll where slug='qa-test';
 insert into qa360_award.poll(slug,title,season,candidates,voters,starts,ends,state,snapshot) values('qa-empty','Test','autumn_2026',ids,ids,now()-interval '2 hours',now()-interval '1 minute','active',qa360_award.snapshot('autumn_2026'));
 if exists(select from jsonb_array_elements(qa360_award.tally('qa-empty')) z where z->>'place' is not null) then raise exception 'empty';end if;
 begin perform qa360_award.team_vote(jsonb_build_object('op','vote','slug','qa-empty','choice',ids[1:3]));raise exception 'deadline bypass'; exception when insufficient_privilege then null;end;
 for i in 1..13 loop
 insert into qa360_award.ballot(slug,a,b,c) values('qa-empty',case when i<=7 then ids[1] else ids[2] end,case when i<=7 then ids[2] when i<=11 then ids[1] else ids[3] end,case when i<=11 then ids[3] else ids[1] end);
 end loop;
 select x into r from jsonb_array_elements(qa360_award.tally('qa-empty')) x where x->>'player'=ids[1];
 if r->>'points'<>'31' or r->>'f'<>'7' or r->>'s'<>'4' or r->>'t'<>'2' then raise exception '31';end if;
 insert into qa360_award.poll(slug,title,season,candidates,voters) values ('qa-share','Test','autumn_2026',ids,ids);
 insert into qa360_award.ballot(slug,a,b,c) values('qa-share',ids[1],ids[2],ids[3]),('qa-share',ids[2],ids[1],ids[3]);
 outp:=qa360_award.tally('qa-share');
 if outp->0->>'place'<>'1' or outp->1->>'place'<>'1' or outp->2->>'place'<>'3' then raise exception 'shared place';end if;
end $extra$;
select count(*) valid,sum((v->>'points')::int) points from jsonb_array_elements(qa360_award.tally('qa-test')) v;
rollback;