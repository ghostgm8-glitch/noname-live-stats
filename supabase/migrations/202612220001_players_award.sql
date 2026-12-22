create schema team_award;
revoke all on schema team_award from public,anon,authenticated;
create table team_award.poll(
 slug text primary key check(slug ~ '^[a-z0-9][a-z0-9-]{1,63}$'),
 title text not null check(length(trim(title)) between 4 and 125),
 season text not null references public.seasons(id),
 state text not null default 'draft' check(state in ('draft','scheduled','active','paused','closed','published','cancelled')),
 starts timestamptz, ends timestamptz, minimum int not null default 1 check(minimum between 1 and 999),
 candidates text[] not null, voters text[] not null,
 live boolean not null default false, notices boolean not null default false,
 owner_id uuid, reason text, snapshot jsonb, final jsonb,
 check(starts is null or ends is null or ends>starts));
create table team_award.roll(slug text references team_award.poll,player text references public.players,ordering text[] not null, voted boolean not null default false,primary key(slug,player));
create table team_award.ballot(slug text not null references team_award.poll, id uuid primary key default gen_random_uuid(),a text not null,b text not null,c text not null,check(a<>b and a<>c and b<>c));
create table team_award.medal(slug text references team_award.poll,player text references public.players,place int check(place between 1 and 3),points int,primary key(slug,player));
create table team_award.sent(slug text references team_award.poll,kind text,primary key(slug,kind));
alter table team_award.poll enable row level security;
alter table team_award.roll enable row level security;
alter table team_award.ballot enable row level security;
alter table team_award.medal enable row level security;
alter table team_award.sent enable row level security;
revoke all on all tables in schema team_award from public,anon,authenticated;

create function team_award.snapshot(s text) returns jsonb language sql stable set search_path='' as $$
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

create function team_award.tally(key text) returns jsonb language sql stable set search_path='' as $$
with counts as (
 select x.player,count(*) filter(where b.a=x.player)::int f,count(*) filter(where b.b=x.player)::int s,count(*) filter(where b.c=x.player)::int t
 from team_award.poll p cross join lateral unnest(p.candidates) x(player) left join team_award.ballot b on b.slug=p.slug
 where p.slug=key group by x.player),
 standings as (select *,3*f+2*s+t points from counts),
 ranked as (select *,case when sum(points) over()>0 then rank() over(order by points desc,f desc,s desc) end place from standings)
 select jsonb_agg(to_jsonb(r) order by place,player) from ranked r $$;

create function team_award.notify(p team_award.poll,k text) returns void language plpgsql set search_path='' as $$
declare recipients uuid[]; cid uuid; msg text;
begin
 if not p.notices or not exists(select from public.app_admins where user_id=p.owner_id) then return;end if;
 insert into team_award.sent values(p.slug,k) on conflict do nothing;
 if not found then return;end if;
 select array_agg(distinct l.user_id) into recipients from team_award.roll r join noname_accounts.links l on l.player_id=r.player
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

create function team_award.tick() returns void language plpgsql set search_path='' as $$
declare p team_award.poll;
begin
 for p in select * from team_award.poll where state in ('active','paused','scheduled') for update skip locked loop
 if p.ends<=clock_timestamp() then update team_award.poll set state='closed' where slug=p.slug;
 elsif p.state='scheduled' and p.starts<=clock_timestamp() then
 update team_award.poll set state='active' where slug=p.slug returning * into p;
 perform team_award.notify(p,'start');
 elsif p.state='active' and p.ends-clock_timestamp()<=least(interval '24 hours',(p.ends-p.starts)/4) then perform team_award.notify(p,'reminder'); end if;
 end loop;
end $$;

create function public.team_vote(q jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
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
 'medals',coalesce((select jsonb_agg(to_jsonb(m)||jsonb_build_object('title',a.title,'season',a.season)) from team_award.medal m join team_award.poll a using(slug) where a.state='published'),'[]'),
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
revoke all on all functions in schema team_award from public,anon,authenticated;
revoke all on function public.team_vote(jsonb) from public;
grant execute on function public.team_vote(jsonb) to anon,authenticated;
with ids as (select array_agg(x->>'id') a from jsonb_array_elements(team_award.snapshot('autumn_2026')->'players') x)
insert into team_award.poll(slug,title,season,candidates,voters) select 'autumn-2026','Лучший игрок осени 2026/27 по версии команды','autumn_2026',a,a from ids;
select cron.schedule('team-award-lifecycle','* * * * *','select team_award.tick()');
