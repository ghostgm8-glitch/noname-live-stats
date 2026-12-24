// Identical in Metro and Web. Only the public client and approved editions enter this loader.
(function(root) {
'use strict';
async function pages(make) {
  const out=[];
  for(let offset=0;;offset+=200){
    const {data,error}=await make().range(offset,offset+199);
    if(error||!Array.isArray(data))throw Error('Не удалось получить историю');
    out.push(...data);
    if(data.length<200)return out;
  }
}
async function load(db,editions,selected,archive,npr){
  const calendar=await pages(()=>db.from('seasons').select('id,title,is_published').eq('is_published',true).order('id'));
  const published=new Map(calendar.filter(s=>s.is_published).map(s=>[s.id,s]));
  const games=[],records=[],names=new Map(),seen=new Set();
  for(const s of editions){
    if(published.has(s.id)||(selected&&s.id!==selected))continue;
    for(const g of await s.read()){
      if(g.m.season_id===s.id&&g.m.status==='completed'&&g.m.is_published)games.push(g);
    }
  }
  for(const id of published.keys()){
    if(selected&&id!==selected)continue;
    const matches=await pages(()=>db.from('matches').select('id,season_id,match_date,source_match_no,status,is_published,home_score,away_score,archive:source_payload->archive,owner_2526:source_payload->owner_2526,sfl_2526:source_payload->sfl_2526')
      .eq('season_id',id).eq('status','completed').eq('is_published',true).order('id'));
    const valid=matches.filter(m=>m.season_id===id&&m.status==='completed'&&m.is_published&&!seen.has(m.id)&&seen.add(m.id));
    for(let i=0;i<valid.length;i+=25){
      const batch=valid.slice(i,i+25),ids=batch.map(m=>m.id);
      const read=(table,cols,key)=>pages(()=>db.from(table).select(cols).in('match_id',ids).order('match_id').order(key));
      const [line,stats,cards]=await Promise.all([
        read('match_players','match_id,player_id,position,lineup_order','player_id'),
        read('player_match_stats','*','player_id'),
        read('match_cards','id,match_id,player_id,team,card_type','id')
      ]);
      for(const m of batch){
        const take=a=>a.filter(r=>r.match_id===m.id);
        const match=m.archive?{...m,source_payload:{archive:m.archive,owner_2526:m.owner_2526,sfl_2526:m.sfl_2526}}:m;
        records.push({match,lineup:take(line),stats:take(stats),cards:take(cards)});
      }
    }
  }
  const people=[...new Set(records.flatMap(r=>r.lineup.map(p=>p.player_id)))];
  for(let i=0;i<people.length;i+=75){
    const players=await pages(()=>db.from('players').select('id,name').in('id',people.slice(i,i+75)).order('id'));
    for(const p of players)names.set(p.id,p.name);
  }
  for(const r of records)games.push(archive.build(r.match,r.lineup,r.stats,null,r.cards,names));
  const live=records.filter(r=>!r.match.source_payload?.archive);
  const source={matches:live,players:[...names].map(([id,name])=>({id,name}))};
  const season=npr.buildNPRSeason(source,selected,'published');
  const unique=[...new Map(games.map(g=>[g.m.id,g])).values()];
  const {completed,chronological}=npr.orderedCompletedMatches(unique,g=>g.m);
  return calculate(completed,chronological,npr.nprRatingAwards(season),names,season.issues.length>0);
}
function calculate(games,chronological,ratings=[],names=new Map(),issues=false){
  const people=new Map(),partial=new Set();
  const metrics={goals:'Лучший бомбардир',assists:'Лучший ассистент',ga:'Самый результативный',tackles:'Мастер отбора',interceptions:'Мастер перехвата',blocked_actions:'Стена обороны',successful_dribbles:'Лучший дриблёр',saves:'Лидер по сейвам',games:'Самый стабильный участник',goalRun:'Лучшая голевая серия',gaRun:'Лучшая результативная серия',accuracy:'Мастер передач'};
  let incomplete=issues||!chronological;
  for(const [index,g] of games.entries()){
    if(!g.rows.length||g.rows.some(r=>r.pending)){incomplete=true;partial.add('lineup')}
    if(g.arc)partial.add('NPR');
    const seen=new Set();
    for(const {id,pos,v,name,bench,pending} of g.rows){
      if(bench||pending||seen.has(id))continue;
      seen.add(id);
      if(!people.has(id))people.set(id,{id,name:names.get(id)||name,periods:new Set(),games:0,passes:0,accurate:0,field:0});
      const p=people.get(id);
      p.games++;p.periods.add(g.m.season_id);
      for(const key of ['goals','assists','ga','tackles','interceptions','blocked_actions','successful_dribbles','saves']){
        if(key==='saves'&&pos!=='gk')continue;
        if(Number.isFinite(v[key]))p[key]=(p[key]??0)+v[key];else partial.add(key);
      }
      for(const [k,run] of [['goals','goalRun'],['ga','gaRun']]){
        if(!Number.isFinite(v[k])){p[run+'Unknown']=true;continue}
        const next=v[k]>0?(p.last===index-1?p[run+'Now']||0:0)+1:0;
        p[run+'Now']=next;p[run]=Math.max(p[run]||0,next);
      }
      p.last=index;
      if(pos!=='gk'){
        p.field++;
        if(Number.isFinite(v.passes)&&Number.isFinite(v.accurate_passes)){
          p.passes+=v.passes;p.accurate+=v.accurate_passes;
        }else {p.passUnknown=true;partial.add('accuracy')}
      }
    }
  }
  const players=[...people.values()],awards=[];
  for(const p of players){
    if(p.field>=5&&!p.passUnknown&&p.passes>0)p.accuracy=p.accurate/p.passes*100;
    for(const run of ['goalRun','gaRun'])if(!chronological||p[run+'Unknown']||partial.has('lineup'))delete p[run];
  }
  for(const [key,label] of Object.entries(metrics)){
    const value=Math.max(0,...players.map(p=>p[key]||0));
    if(!value)continue;
    let winners=players.filter(p=>p[key]===value);
    if(key==='accuracy'){
      const volume=Math.max(...winners.map(p=>p.passes));
      winners=winners.filter(p=>p.passes===volume);
    }
    awards.push({label,value,winners,format:key==='accuracy'?'percentage':'count'});
  }
  return {awards:awards.concat(ratings),players,count:games.length,partial:incomplete||partial.size>0};
}
const api={load,calculate,pages};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NoNameHall=api;
})(globalThis);
