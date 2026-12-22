-- SFL SPb, https://sflspb.ru/team/410/calendar, 2026 autumn Division B
do $dates$
declare n int;
begin
with expected(num,team,gf,ga,kick) as (values
(1,'Блуждающий форвард',3,1,'09-05 22:30'),
(2,'Финансист',2,4,'09-12 21:00'),
(3,'НЕО',3,3,'09-19 16:00'),
(4,'ГУГА',1,2,'09-19 18:00'),
(5,'Dopsa Enjoyers',10,4,'10-03 22:00'),
(6,'Аврора',5,7,'10-10 18:30'),
(7,'North Side',6,3,'10-17 19:30'),
(8,'Панацея',2,3,'10-24 18:30'),
(9,'Гром',4,3,'10-31 20:00'),
(10,'Чисто пятая',7,6,'11-07 22:00'),
(11,'Ладога',4,3,'11-08 20:00')),
rows as (select m.id,m.match_date,('2026-'||e.kick||':00+03')::timestamptz as dt from public.matches m join expected e on (m.source_match_no,m.opponent,m.home_score,m.away_score)=(e.num,e.team,e.gf,e.ga)
where m.season_id='autumn_2026' and m.status='completed' and m.is_published for update of m),
changed as (update public.matches m set match_date=r.dt from rows r where r.id=m.id and m.match_date is null returning m.id)
select (select count(*) from changed)+(select count(*) from rows where match_date=dt) into n;
if n<>11 then raise exception 'Unexpected autumn 2026 fixture list or date conflict';end if;
end $dates$;