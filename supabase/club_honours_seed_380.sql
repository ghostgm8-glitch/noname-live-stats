do $$
begin
 if (select count(*) from public.players where (id,name) in (('p1795099712600','Павел Кривошеин'),('p8','Георгий Грициенко')))<>2 or not exists(select from team_award.periods where id='full_2025/26' and fall_id='autumn_2025' and spring_id='spring_2026') then raise exception 'Identity mismatch';end if;
 perform set_config('club.reason','Подтверждение владельца · сезон 2025/26',true);
 insert into team_award.honours(player,category,period_id,place,source,status,published_at) values
 ('p1795099712600','players_player','autumn_2025',1,'owner_confirmed','published',now()),
 ('p8','players_player','spring_2026',1,'owner_confirmed','published',now()),
 ('p1795099712600','season_mvp_award','full_2025/26',1,'owner_confirmed','published',now())
 on conflict do nothing;
end $$;
