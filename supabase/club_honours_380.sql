-- Additive registry. Full years reference two existing statistical periods.
create table if not exists team_award.periods(
 id text primary key, kind text not null check(kind in ('full','autumn','spring','cup')),
 title text not null, football_year text, ordinal int not null,
 season text references public.seasons(id), fall_id text references public.seasons(id),spring_id text references public.seasons(id),
 check(case when kind='full' then season is null and fall_id is not null and spring_id is not null and fall_id<>spring_id else season is not null and season=id end)
);
create or replace function team_award.sync_periods() returns void language plpgsql set search_path='' as $$
begin
 insert into team_award.periods(id,kind,title,football_year,ordinal,season)
 select id,case when id like 'autumn%' then 'autumn' when id like 'spring%' then 'spring' else 'cup' end,title,
 substring(title from '[0-9]{4}/[0-9]{2}'),sort_order*2,id from public.seasons on conflict do nothing;
 insert into team_award.periods(id,kind,title,football_year,ordinal,fall_id,spring_id)
 select 'full_'||a.football_year,'full','Полный сезон '||a.football_year,a.football_year,s.ordinal+1,a.id,s.id
 from team_award.periods a join team_award.periods s using(football_year) where a.kind='autumn' and s.kind='spring' on conflict do nothing;
end $$;
select team_award.sync_periods();
create table if not exists team_award.honours(
 id uuid primary key default gen_random_uuid(),player text not null references public.players(id),
 period_id text not null references team_award.periods(id),
 category text not null check(category in ('season_mvp_award','players_player','npr')),
 place smallint not null check(place between 1 and 3),
 source text not null check(source in ('owner_confirmed','poll','official_npr','official_mvp')),
 source_id text,rating numeric check(rating between 1 and 10),games integer check(games>0),
 points integer check(points>=0),firsts integer check(firsts>=0),seconds integer check(seconds>=0),thirds integer check(thirds>=0),
 awarded_at date,created_at timestamptz not null default now(),published_at timestamptz,
 status text not null default 'draft' check(status in ('draft','confirmed','published','revoked')),
 metadata jsonb not null default '{}', revision int not null default 1,
 unique(player,period_id,category),
 check(category<>'season_mvp_award' or (period_id like 'full_%' and place=1)),
 check(category='players_player' or coalesce(points,firsts,seconds,thirds) is null),
 check(category='npr' or (rating is null and games is null))
);
create table if not exists team_award.honour_log(
 seq bigint generated always as identity primary key,at_time timestamptz default clock_timestamp(),actor uuid,
 action text not null,reason text not null,prior jsonb,after_row jsonb not null);
alter table team_award.periods enable row level security;
alter table team_award.honours enable row level security;
alter table team_award.honour_log enable row level security;
revoke all on team_award.periods,team_award.honours,team_award.honour_log from public,anon,authenticated;
create or replace function team_award.log_honour() returns trigger language plpgsql set search_path='' as $$
begin
 insert into team_award.honour_log(actor,action,reason,prior,after_row) values(auth.uid(),
 case when tg_op='INSERT' then 'create' when new.status='draft' then 'correct' else new.status end,
 coalesce(nullif(current_setting('club.reason',true),''),new.source),to_jsonb(old),to_jsonb(new));
 return new;
end $$;
create or replace trigger honour_audit after insert or update on team_award.honours for each row execute function team_award.log_honour();
create or replace function team_award.on_medal() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform team_award.sync_periods();
 insert into team_award.honours(player,period_id,category,place,source,source_id,points,firsts,seconds,thirds,status,published_at)
 select new.player,p.season,'players_player',new.place,'poll',p.slug,new.points,(x->>'f')::int,(x->>'s')::int,(x->>'t')::int,'published',now()
 from team_award.poll p cross join lateral jsonb_array_elements(p.final) x where p.slug=new.slug and p.state='published' and x->>'player'=new.player
 on conflict do nothing;
 return new;
end $$;
create or replace trigger published_medal after insert on team_award.medal for each row execute function team_award.on_medal();
-- The special distinction is derived only from published gold sources in the same period.
create or replace function team_award.collection() returns jsonb language sql stable set search_path='' as $$
 with base as (
 select h.id::text,h.player,p.name,h.period_id,d.title period_title,d.kind period_kind,d.football_year,d.ordinal,
 h.category,h.place,h.source,case when h.source='poll' then h.source_id end slug,h.rating,h.games,h.points,h.firsts,h.seconds,h.thirds,h.awarded_at
 from team_award.honours h join team_award.periods d on h.period_id=d.id join public.players p on h.player=p.id where h.status='published'),
 all_rows as (
 select * from base union all
 select 'crown-'||a.id,a.player,a.name,a.period_id,a.period_title,a.period_kind,a.football_year,a.ordinal,
 'double_crown',1,'combined',null,null,null,null,null,null,null,null
 from base a join base b using(player,period_id) where a.category='npr' and b.category='players_player' and a.place=1 and b.place=1)
 select coalesce(jsonb_agg(jsonb_strip_nulls(to_jsonb(r)) order by ordinal desc,(category='season_mvp_award') desc,place,name,category),'[]') from all_rows r
$$;
create or replace function team_award.manage(q jsonb) returns jsonb language plpgsql set search_path='' as $$
declare
 a text:=q->>'action'; h team_award.honours; reason text:=trim(q->>'reason'); cat text:=q->>'category'; src text:=q->>'source';
begin
 if auth.uid() is null or public.is_noname_admin() is not true then raise insufficient_privilege; end if;
 perform team_award.sync_periods();
 if a<>'list' then
 if coalesce(length(reason),0) not between 1 and 600 then raise exception 'reason required';end if;
 perform set_config('club.reason',reason,true);
 if a<>'create' then
 select * into strict h from team_award.honours where id=(q->>'id')::uuid for update;
 if h.revision is distinct from (q->>'revision')::int then raise exception 'refresh required';end if;
 end if;
 if a in ('create','correct') then
 if a='correct' and (h.source='poll' or h.status='published') then raise exception 'revoke first';end if;
 if src='poll' or (src='official_mvp' and cat<>'season_mvp_award') or (src='official_npr' and (cat<>'npr' or q->>'rating' is null or q->>'games' is null)) then raise exception 'invalid source';end if;
 if cat='season_mvp_award' and not exists(select from team_award.periods where id=q->>'period_id' and kind='full') then raise exception 'full season required';end if;
 if a='create' then
 insert into team_award.honours(player,period_id,category,place,source,rating,games,points,firsts,seconds,thirds,awarded_at)
 values(q->>'player',q->>'period_id',cat,(q->>'place')::smallint,src,(q->>'rating')::numeric,(q->>'games')::int,(q->>'points')::int,(q->>'firsts')::int,(q->>'seconds')::int,(q->>'thirds')::int,(q->>'awarded_at')::date);
 else
 update team_award.honours set player=q->>'player',period_id=q->>'period_id',category=cat,place=(q->>'place')::smallint,source=src,rating=(q->>'rating')::numeric,games=(q->>'games')::int,points=(q->>'points')::int,firsts=(q->>'firsts')::int,seconds=(q->>'seconds')::int,thirds=(q->>'thirds')::int,awarded_at=(q->>'awarded_at')::date,status='draft',revision=revision+1 where id=h.id;
 end if;
 elsif (a='confirmed' and h.status='draft') or (a='published' and h.status='confirmed') or (a='revoked' and h.status in ('published','confirmed','draft')) then
 update team_award.honours set status=a,revision=revision+1,published_at=case when a='published' then now() else published_at end where id=h.id;
 else raise exception 'invalid transition';end if;
 end if;
 return jsonb_build_object('periods',(select jsonb_agg(d order by ordinal desc) from team_award.periods d),
 'people',(select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.players),
 'rows',(select coalesce(jsonb_agg(entry order by created_at desc),'[]') from team_award.honours entry),
 'log',(select coalesce(jsonb_agg(t),'[]') from (select at_time,action,honour_log.reason,after_row->>'player' player from team_award.honour_log order by seq desc limit 50)t));
end $$;
revoke all on function team_award.manage(jsonb),team_award.collection(),team_award.sync_periods(),team_award.log_honour(),team_award.on_medal() from public,anon,authenticated;
-- Preserve existing auth, gateway contract and function grants. Refuse an unexpected upstream revision.
do $$
declare f text; digest text;
begin
 select pg_get_functiondef(oid),md5(prosrc) into f,digest from pg_proc where oid='public.team_vote(jsonb)'::regprocedure;
 if strpos(f,'team_award.manage(q)')>0 then return;end if;
 if digest<>'de37c7397850a79f32eec8cf70af6421' then raise exception 'review upstream first';end if;
 f:=replace(f,'begin'||chr(10)||' select l.player_id into me','begin'||chr(10)||' if op=''honours_admin'' then return team_award.manage(q);end if;'||chr(10)||' select l.player_id into me');
 f:=replace(f,'jsonb_build_object(''admin'',adm,''me'',me','jsonb_build_object(''honours'',team_award.collection(),''admin'',adm,''me'',me');
 if strpos(f,'team_award.manage(q)')=0 or strpos(f,'team_award.collection()')=0 then raise exception 'dispatch mismatch';end if;
 execute f;
end $$;
