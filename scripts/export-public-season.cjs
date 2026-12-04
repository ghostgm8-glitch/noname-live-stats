const assert=require('node:assert/strict');
const fs=require('node:fs');
const html=fs.readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const url=html.match(/const SUPABASE_URL='([^']+)'/)[1];
const key=html.match(/const SUPABASE_KEY='([^']+)'/)[1];
assert.ok(key.startsWith('sb_publishable_'));
async function get(table,filters={}){
 const rows=[];
 for(let offset=0;;offset+=500){
  const q=new URLSearchParams({select:'*',...filters,limit:'500',offset:String(offset)});
  const res=await fetch(url+'/rest/v1/'+table+'?'+q,{headers:{apikey:key}});
  assert.ok(res.ok,table+' HTTP '+res.status);
  const batch=await res.json(); rows.push(...batch);
  if(batch.length<500)return rows;
 }
}
(async()=>{
 const seasons=await get('seasons',{is_published:'eq.true',title:'eq.'+(process.argv[3]||'Осень 2026/27')});
 assert.equal(seasons.length,1);
 const matches=await get('matches',{season_id:'eq.'+seasons[0].id,is_published:'eq.true',status:'eq.completed',order:'source_match_no.asc,id.asc'});
 if(process.argv[3])assert.ok(matches.length>0,'Expected at least one published match for the selected season');
 else assert.equal(matches.length,11);
 const ids='in.('+matches.map(m=>m.id).join(',')+')';
 const tables=['match_players','player_match_stats','match_team_stats','match_goals','match_cards','match_fives'];
 const [players,...rows]=await Promise.all([get('players',{order:'id'}),...tables.map(t=>get(t,{match_id:ids,order:t==='match_goals'||t==='match_cards'?'match_id.asc,minute.asc':'match_id.asc'}))]);
 const data={players,matches:matches.map(match=>{
  const [lineup,stats,team,goals,cards,fives]=rows.map(list=>list.filter(r=>r.match_id===match.id));
  return {match,lineup,stats,teamStats:team[0]??null,goals,cards,fives};
 })};
 fs.writeFileSync(process.argv[2]||'public-season.json',JSON.stringify(data));
 console.log('Exported '+matches.length+' published matches');
})().catch(e=>{console.error(e);process.exitCode=1});
