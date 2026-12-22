create or replace function team_award.notify(p team_award.poll,k text) returns void language plpgsql set search_path='' as $$
declare recipients uuid[]; cid uuid; msg text;
begin
 if not p.notices or not exists(select from public.app_admins where user_id=p.owner_id) then return;end if;
 insert into team_award.sent values(p.slug,k) on conflict do nothing;
 if not found then return;end if;
 select array_agg(distinct l.user_id) into recipients from team_award.roll r join noname_accounts.links l on l.player_id=r.player
 where r.slug=p.slug and (k='results' or not r.voted) and l.status='active' and noname_notify.may_receive(l.user_id,'announcement');
 if recipients is null then return;end if;
 msg:=case k when 'start' then case when p.slug='autumn-2026' then 'Кто был лучшим этой осенью? Выбери свою тройку лучших игроков NoName' else 'Выбери свою тройку лучших игроков NoName' end
 when 'reminder' then case when p.slug='autumn-2026' then 'Голосование за лучшего игрока осени скоро завершится. Успей сделать свой выбор' else 'Голосование скоро завершится. Успей сделать свой выбор' end
 when p.slug='autumn-2026' then 'Команда сделала свой выбор! Узнай лучших игроков осени 2026/27' else 'Команда сделала свой выбор! Узнай лучших игроков NoName' end;
 insert into noname_notify.campaigns(initiator,request_id,audience,title,body,selected_count,eligible_count,inbox_count,only_this_device,push_recipient_count)
 values(p.owner_id,gen_random_uuid(),'selected','Выбор команды',msg,cardinality(recipients),cardinality(recipients),cardinality(recipients),false,cardinality(recipients)) returning id into cid;
 insert into noname_notify.inbox(campaign_id,user_id,category,kind,title,body,route,push_slot)
 select cid,u,'announcement','announcement','Выбор команды',msg,jsonb_build_object('type','award','award',p.slug),'message' from unnest(recipients) u;
 perform noname_notify.enqueue_deliveries(null,cid);
end $$;

