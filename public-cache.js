'use strict';
window.publicSeasons=(()=>{
 const key='noname.published.seasons.v1';
 const fields='match_id player_id passes accurate_passes assists successful_dribbles blocked_actions interceptions tackles losses beaten fouls_committed fouls_won shots shots_on_target shots_blocked goals missed_chances errors saves shots_off_target';
 const pick=(row,names)=>Object.fromEntries(names.split(' ').filter(k=>Object.hasOwn(row,k)).map(k=>[k,row[k]]));
 function all(){
  try{return JSON.parse(localStorage.getItem(key)||'[]').filter(s=>s.time>0&&s.season.is_published===true&&s.matches.length&&s.matches.every(m=>m.season_id===s.season.id&&m.is_published===true&&m.status==='completed'))}catch{return []}
 }
 function write(data){try{localStorage.setItem(key,JSON.stringify(data))}catch{}}
 function prune(seasons){write(all().filter(s=>seasons.some(t=>t.id===s.season.id&&t.is_published===true)))}
 function invalidate(id,matches){
  write(all().filter(s=>s.season.id!==id||s.matches.every(m=>matches.some(t=>t.id===m.id&&t.is_published===true&&t.status==='completed'))));
 }
 function save(season,matches,lineup,stats,team,goals,cards,fives,players){
  if(season?.is_published!==true||!matches.length||matches.some(m=>m.is_published!==true||m.status!=='completed'||m.season_id!==season.id))return;
  const ids=new Set(matches.map(m=>m.id));
  const rows=(items,names)=>items.filter(r=>ids.has(r.match_id)).map(r=>pick(r,names));
  const snapshot={season:pick(season,'id title sort_order is_published'),time:Date.now(),
   matches:matches.map(m=>pick(m,'id season_id source_match_no opponent match_date home_score away_score status is_published')),
   lineup:rows(lineup,'match_id player_id position lineup_order'),stats:rows(stats,fields),team:rows(team,fields),
   goals:rows(goals,'id match_id minute team scorer_id assist_id'),cards:rows(cards,'id match_id team player_id player_name_snapshot card_type minute player_name'),
   fives:rows(fives,'match_id five_name player_id'),players:players.map(p=>pick(p,'id name is_active'))};
  write([snapshot,...all().filter(s=>s.season.id!==season.id)].slice(0,6));
 }
 return {all,prune,save,invalidate};
})();
