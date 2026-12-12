'use strict';
// Anonymous reads only. Never copy full database rows, URLs or imported payloads.
const fs=require('node:fs');
const assert=require('node:assert/strict');
const html=fs.readFileSync(__dirname+'/../index.html','utf8');
const base=html.match(/const SUPABASE_URL='([^']+)'/)[1];
const apikey=html.match(/const SUPABASE_KEY='(sb_publishable_[^']+)'/)[1];
const stats='passes accurate_passes assists successful_dribbles blocked_actions interceptions tackles losses beaten fouls_committed fouls_won shots shots_on_target shots_blocked goals missed_chances errors saves';
const schema={
 seasons:['id title sort_order is_published','sort_order,id'],
 matches:['id season_id source_match_no opponent match_date home_score away_score status is_published','source_match_no,id'],
 players:['id name is_active','id'],
 match_players:['match_id player_id position lineup_order','lineup_order,match_id,player_id'],
 player_match_stats:['match_id player_id '+stats,'match_id,player_id'],
 match_team_stats:['match_id '+stats+' shots_off_target','match_id'],
 match_goals:['id match_id minute team scorer_id assist_id','minute,match_id,id'],
 match_cards:['id match_id team player_id player_name_snapshot card_type minute player_name','minute,match_id,id'],
 match_fives:['match_id five_name player_id','match_id,five_name,player_id']
};
async function read(table,filters,media=false){
 const [fields,order]=schema[table],keys=fields.split(' '),rows=[];
 for(;;){
  const q=new URLSearchParams({select:media?'id,source_payload':keys.join(','),order,...filters,limit:500,offset:rows.length});
  const response=await fetch(base+'/rest/v1/'+table+'?'+q,{headers:{apikey},signal:AbortSignal.timeout(25000),redirect:'error'});
  assert.ok(response.ok,table+' HTTP '+response.status);
  const batch=await response.json();
  assert.ok(Array.isArray(batch));
  if(media)rows.push(...batch);
  else for(const row of batch)rows.push(Object.fromEntries(keys.map(k=>{
   const value=row[k];
   assert.ok(value===null||['number','string','boolean'].includes(typeof value),table+'.'+k);
   return [k,value];
  })));
  if(batch.length<500)return rows;
 }
}
async function published(){
 const seasons=await read('seasons',{is_published:'eq.true'});
 assert.ok(seasons.every(s=>s.is_published===true));
 const ids=new Set(seasons.map(s=>s.id));
 const matches=(await read('matches',{is_published:'eq.true',status:'eq.completed'})).filter(m=>ids.has(m.season_id));
 assert.ok(matches.every(m=>m.is_published===true&&m.status==='completed'&&Number.isInteger(m.home_score)&&Number.isInteger(m.away_score)));
 return {seasons,matches};
}
async function exportBackup(){
 const data=await published();
 const ids=data.matches.map(m=>m.id);
 const tables=Object.keys(schema).slice(3);
 for(const t of tables)data[t]=[];
 for(let i=0;i<ids.length;i+=40){
  const part=ids.slice(i,i+40);
  await Promise.all(tables.map(async t=>{
   const rows=await read(t,{match_id:'in.('+part.join(',')+')'});
   assert.ok(rows.every(r=>part.includes(r.match_id)));
   data[t].push(...rows);
  }));
 }
 const participants=new Set(data.match_players.map(r=>r.player_id));
 data.players=(await read('players',{})).filter(p=>participants.has(p.id));
 const {collectImages,mirror}=require('./backup-images.cjs');
 const images=await collectImages(data,()=>read('matches',{is_published:'eq.true',status:'eq.completed'},true));
 await mirror(images,require('node:path').dirname(process.argv[2]));
 assert.deepEqual(await published(),{seasons:data.seasons,matches:data.matches});
 const output=JSON.stringify({schema:1,generatedAt:new Date().toISOString(),data,images});
 fs.writeFileSync(process.argv[2],output);
 console.log('Published backup:',data.seasons.length,'seasons,',ids.length,'matches,',Buffer.byteLength(output),'bytes');
}
exportBackup().catch(e=>{console.error('Export aborted',e.name,e.code||'');process.exitCode=1});
