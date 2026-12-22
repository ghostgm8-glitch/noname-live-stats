-- Keep the entire cup cohort for the normal NPR engine. Only the autumn roster determines eligibility.
create function team_award.period_snapshot(s text) returns jsonb language sql stable set search_path='' as $$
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
revoke all on function team_award.period_snapshot(text) from public, anon, authenticated;

create or replace function team_award.snapshot(s text) returns jsonb language sql stable set search_path='' as $$
 select team_award.period_snapshot(s) ||
 case when s='autumn_2026' then jsonb_build_object('winterCup',team_award.period_snapshot('winter_cup_2026'))
 else '{}'::jsonb end
$$;
