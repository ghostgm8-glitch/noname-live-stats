// Shared by the browser and Metro. Inputs are the same published season tables.
(function(root){
'use strict';
const historical=id=>['autumn_2025','spring_2026'].includes(id);
const groups={'25':['autumn_2025','spring_2026'],'26':['autumn_2026','spring_2027']};
const positions={gk:'Вратарь',def:'Оборона',mid:'Полузащита',att:'Атака'};
const colors={gk:'#E0E0E7',def:'#72AFFF',mid:'#59D99B',att:'#FF858D'};
const result={wins:'Победы',draws:'Ничьи',loss:'Поражения',scored:'Забито',against:'Пропущено',difference:'Разница голов',points:'Очки'};
const actions={goals:'Голы',assists:'Голевые передачи',ga:'Гол + пас',passes:'Передачи',accurate_passes:'Точные передачи',shots:'Удары',shots_on_target:'В створ',shots_blocked:'Удары заблокированы',missed_chances:'Нереализовано',successful_dribbles:'Успешные обводки',interceptions:'Перехваты',tackles:'Отборы',blocked_actions:'Блоки',losses:'Потери',beaten:'Обыгран соперником',fouls_committed:'Фолы',fouls_won:'Заработанные фолы',yellow:'Жёлтые карточки',red:'Красные карточки',errors:'Голевые ошибки',saves:'Сейвы',keeperErrors:'Ошибки вратарей'};
const rates={passRate:['Точность передач','accurate_passes','passes'],shotRate:['Точность ударов','shots_on_target','shots'],conversion:['Реализация','goals','shots'],saveRate:['Доля сейвов','saves','faced']};
const bad=new Set(['loss','against','losses','missed_chances','beaten','fouls_committed','yellow','red','errors','keeperErrors']);
const sum=a=>a.reduce((x,y)=>x+y,0);
const fmt=x=>x==null?'—':String(+x.toFixed(2)).replace('.',',');
const signed=x=>(x>0?'+':'')+fmt(x);
function build(m,roster,stats,team,cards,names){
 const arc=m.source_payload?.archive;
 if(historical(m.season_id)&&(!arc||arc.batch!=='nn-2526-v1'))throw Error('Нет метаданных архива');
 const source=m.source_payload?.sfl_2526;
 const owner=m.source_payload?.owner_2526;
 const decision=arc&&source&&owner?.protocolId===source.code?owner:null;
 const protocol=decision?.protocol?{...source,...decision.protocol}:source;
 const verified=protocol?.score?.[0]===m.home_score&&protocol?.score?.[1]===m.away_score;
 const conflict=!verified&&arc?.score_status?.startsWith('conflict');
 const score=conflict?{}:{scored:m.home_score,against:m.away_score,difference:m.home_score-m.away_score,
   wins:+(m.home_score>m.away_score),draws:+(m.home_score===m.away_score),loss:+(m.home_score<m.away_score),points:m.home_score>m.away_score?3:m.home_score===m.away_score?1:0};
 const rows=roster.map(r=>{
  const id=r.player_id, meta=arc?.players[id], pos=r.position;
  if(arc&&!meta)throw Error('Неизвестный участник архива');
  const st=stats.find(x=>x.player_id===id);
  const v={};
  for(const k in actions){
   if(meta)v[k]=meta.availability[k]==='recorded'?meta.raw[k]:null;
   else if(k==='yellow'||k==='red')v[k]=cards.filter(c=>c.team==='noname'&&c.player_id===id&&c.card_type===k).length;
   else v[k]=st?.[k]??null;
  }
  const correction=decision?.players?.[id];
  if(Number.isInteger(correction?.assists))v.assists=correction.assists;
  const participation=correction?.participation??meta?.participation;
  if(protocol&&!protocol.review.includes(id)&&participation!=='bench'){
   const list=protocol.cards[id]||[];
   for(const [key,kind] of [['yellow','ycard'],['red','rcard']]){
    const n=list.filter(x=>x===kind).length;
    v[key]=protocol.duplicateCards&&n>1?null:n;
   }
  }
  if(pos!=='gk')v.saves=null;
  if(pos==='gk')v.keeperErrors=v.errors;
  if(v.goals!=null&&v.assists!=null)v.ga=v.goals+v.assists;
  return {id,pos,name:names.get(id)||id,v,bench:participation==='bench',pending:participation==='review'};
 });
 const valid=rows.filter(r=>!r.bench&&!r.pending),v={...score};
 for(const k of Object.keys(actions)){
  if(!arc&&team?.[k]!=null){v[k]=team[k];continue;}
  const applicable=valid.filter(r=>['keeperErrors','saves'].includes(k)?r.pos==='gk':!arc||r.pos!=='gk'||['passes','accurate_passes','assists','errors','successful_dribbles'].includes(k));
  if(k==='successful_dribbles'&&arc){const known=valid.filter(r=>r.v[k]!=null);v[k]=known.length?sum(known.map(r=>r.v[k])):null;continue;}
  if(applicable.length&&applicable.every(r=>r.v[k]!=null))v[k]=sum(applicable.map(r=>r.v[k]));
 }
 if(arc&&protocol){
  for(const [k,kind] of [['yellow','ycard'],['red','rcard']]){
   v[k]=protocol.duplicateCards?null:protocol.events.filter(e=>e[1]===0&&e[2]===kind).length;
  }
 }
 if(!conflict)v.goals=m.home_score;else v.goals=null;
 if(v.goals!=null&&v.assists!=null)v.ga=v.goals+v.assists;
 const keepers=valid.filter(r=>r.pos==='gk');
 if(!conflict&&v.saves!=null)v.faced=v.saves+m.away_score;
 if(!conflict&&keepers.length===1&&keepers[0].v.saves!=null)keepers[0].v.faced=keepers[0].v.saves+m.away_score;
 return {m,rows,v,conflict,arc,protocol};
}
async function read(db,season,admin=false){
 const id=season.id;
 if(!admin&&!season.is_published)throw Error('Сезон недоступен');
 async function data(query){const r=await query;if(r.error)throw r.error;return r.data||[]}
 let query=db.from('matches').select('id,season_id,source_match_no,match_date,opponent,status,home_score,away_score,is_published'+(historical(id)?',source_payload':'')).eq('season_id',id);
 if(!admin)query=query.eq('is_published',true).eq('status','completed');
 else if(!historical(id))query=query.eq('status','completed');
 const ms=(await data(query.order('source_match_no'))).filter(m=>m.season_id===id&&(m.status==='completed'||admin&&historical(id)&&m.source_payload?.archive?.batch==='nn-2526-v1')&&(admin||m.is_published));
 if(!ms.length)return [];
 const ids=ms.map(m=>m.id);
 const [line,stats,team,cards]=await Promise.all(['match_players','player_match_stats','match_team_stats','match_cards'].map(t=>data(db.from(t).select('*').in('match_id',ids))));
 const people=[...new Set(line.map(r=>r.player_id))];
 const names=new Map(people.length?(await data(db.from('players').select('id,name').in('id',people))).map(p=>[p.id,p.name]):[]);
 return ms.map(m=>{const take=a=>a.filter(r=>r.match_id===m.id);return build(m,take(line),take(stats),take(team)[0],take(cards),names)});
}
function series(games,id,pos){
 return games.flatMap(g=>id?g.rows.filter(r=>!r.bench&&!r.pending&&r.id===id&&(!pos||pos===r.pos)).map(r=>({...r,g})):[{v:g.v,g}]);
}
function metric(rows,k,mode){
 const pair=rates[k];
 const use=rows.filter(({v})=>pair?Number.isFinite(v[pair[1]])&&Number.isFinite(v[pair[2]]):Number.isFinite(v[k]));
 const total=f=>sum(use.map(r=>r.v[f]));
 const n=use.length,den=pair?total(pair[2]):mode==='avg'?n:1;
 return {n,value:n&&den?total(pair?pair[1]:k)*(pair?100:1)/den:null};
}
function compare(a,b,k,mode){
 const x=metric(a,k,mode),y=metric(b,k,mode);
 const delta=x.value==null||y.value==null||x.n!==a.length||y.n!==b.length?null:y.value-x.value;
 const change=delta==null||!x.value?null:100*delta/Math.abs(x.value);
 return {x,y,delta,change,good:delta==null||!delta?null:bad.has(k)?delta<0:delta>0};
}
function period(all,key,custom=[]){
 if(key==='all')return all;
 const ids=key==='custom'?custom:groups[key]||[key];
 return all.filter(g=>ids.includes(g.m.season_id));
}
const scoreText=g=>g.conflict?'Счёт на проверке':g.m.home_score+':'+g.m.away_score;
const title=g=>'№'+g.m.source_match_no+' · '+g.m.opponent;
const sorted=(games,pos)=>[...new Map(games.flatMap(g=>g.rows.filter(r=>!r.bench&&!r.pending&&(!pos||pos===r.pos)).map(r=>[r.id,r]))).values()].sort((a,b)=>Object.keys(positions).indexOf(a.pos)-Object.keys(positions).indexOf(b.pos)||a.name.localeCompare(b.name,'ru'));
function screen(all,seasons,current,page,state={},blocks){
 const out=[],add=(type,label,value,options,color)=>out.push({type,label,value,options,color});
 const heading=t=>add('heading',t),note=t=>add('note',t),row=(t,v,c)=>add('row',t,v,null,c);
 const select=(k,t,items,value)=>add('select',t,value,{k,items});
 const button=(k,t,v,c)=>add('button',t,v,k,c);
 const visible=seasons.filter(s=>all.some(g=>g.m.season_id===s.id));
 const opts=visible.map(s=>[s.id,s.title]);
 const years=Object.entries(groups).filter(([,ids])=>ids.some(id=>visible.some(s=>s.id===id))).map(([k])=>[k,'Сезон 20'+k+'/'+(+k+1)]);
 const periods=[...opts,...years,['all','Вся история NoName'],['custom','Выбор этапов и турниров']];
 function choose(k,label,initial){
  const key=state[k]??initial;select(k,label,periods,key);
  const chosen=opts.filter(([id])=>state[k+id]==='1').map(([id])=>id);
  if(key==='custom')for(const [id,name] of opts)button(k+id,(chosen.includes(id)?'✓ ':'+ ')+name,chosen.includes(id)?'0':'1');
  if(groups[key])note(opts.filter(([id])=>groups[key].includes(id)).map(x=>x[1]).join(' · '));
  return period(all,key,chosen);
 }
 const games=period(all,current);
 const positionOptions=[['','Все позиции'],...Object.entries(positions)];
 const value=(r,k,len)=>r.value==null?'—':fmt(r.value)+(rates[k]?'%':'')+(r.n<len?' ('+r.n+'/'+len+')':'');
 function stats(rows,personal=false){
  row(personal?'Выступления':'Матчи',String(rows.length));
  for(const [k,t] of Object.entries({...personal?{}:result,...actions,...Object.fromEntries(Object.entries(rates).map(([k,[t]])=>[k,t]))})){
   const rec=metric(rows,k,'sum');row(t,value(rec,k,rows.length));
  }
 }
 function records(rows){
  heading('Рекорды за матч');
  for(const k of ['goals','assists','ga','passes','accurate_passes','shots_on_target','successful_dribbles','interceptions','tackles','saves']){
   const best=rows.filter(r=>r.v[k]>0).sort((a,b)=>b.v[k]-a.v[k])[0];
   if(best)row(actions[k]+' · '+title(best.g),String(best.v[k]),'#E6BD71');
  }
 }
 if(page==='home'){
  for(const block of blocks||['last','form','season','ratings','leaders','awards']){
   if(block==='last'&&games.length){heading('Последний матч');const g=games.at(-1);row(title(g),scoreText(g))}
   if(block==='form'){heading('Форма команды');note(games.map(g=>g.conflict?'?':g.v.wins?'В':g.v.draws?'Н':'П').join('  '))}
   if(block==='season'){heading('Итоги сезона');stats(series(games))}
   if(block==='ratings'||block==='ratingLeader')note('NPR недоступен. В архиве нет полных данных об ошибках и карточках.');
   if(block==='leaders'||block==='awards'){
    heading(block==='leaders'?'Лидеры сезона':'Зал славы');
    for(const k of block==='leaders'?['goals','assists','ga','passes','saves']:['interceptions','tackles','successful_dribbles','blocked_actions']){
     const ranked=sorted(games).map(r=>[r.name,metric(series(games,r.id),k).value]).filter(a=>a[1]>0).sort((a,b)=>b[1]-a[1]);
     if(ranked.length)row(actions[k]+' · '+ranked.filter(a=>a[1]===ranked[0][1]).map(a=>a[0]).join(', '),String(ranked[0][1]),'#E6BD71');
    }
   }
   if(block==='records')records(series(games));
  }
 }else if(page==='matches'){
  const g=games.find(g=>g.m.id===state.game);
  if(!g){heading('Матчи');for(const x of [...games].reverse())button('game',title(x)+'   '+scoreText(x),x.m.id)}
  else{
   button('game','‹ Все матчи','');heading(title(g)+' · '+scoreText(g));
   select('tab','Раздел',[['overview','Обзор'],['players','Игроки'],['stats','Статистика'],['events','События']],state.tab||'overview');
   const doc=g.protocol;
   if(doc){
    note(doc.date.slice(0,10).split('-').reverse().join('.')+' · Протокол СФЛ №'+doc.code);
    if(doc.mvp)row('Лучший игрок СФЛ',doc.mvp.join(' · '),'#E6BD71');
    if(!doc.goalsComplete)note('Число голов в ленте СФЛ расходится с итогом. Для статистики использован итог матча.');
    if(doc.duplicateCards)note('В ленте есть повторяющиеся события. Требуется сверка.');
    if(doc.unmatched.length)note('По данным клуба в матче участвовал '+doc.unmatched.join(', ')+'. В заявке СФЛ отсутствует.');
   }else if(g.arc?.unassigned_goals)note('Один гол без подтверждённого автора.');
   if(state.tab==='events'){
    if(!doc?.events?.length)note('Официальные события не подтверждены.');
    for(const [min,side,type,name,own] of doc?.events||[]){
     row(min+'′ · '+(side?g.m.opponent:'NoName')+' · '+(own?'Автогол':({goal:'Гол',missed_penalty:'Нереализованный пенальти',ycard:'ЖК',rcard:'КК'})[type]),name||'—');
    }
   }
   else if(state.tab==='players')for(const r of g.rows){
    if(r.bench){row(r.name,'В заявке · не выходил','#A5A5B0');continue;}
    button('detail',r.name+' · '+positions[r.pos]+(r.pending?' · участие на проверке':' ›'),state.detail===r.id?'':r.id,colors[r.pos]);
    if(state.detail===r.id&&!r.pending)stats([r],true);
   }
   else if(state.tab==='stats')stats(series([g]));
   else for(const k of ['passes','accurate_passes','shots','shots_on_target','saves'])row(actions[k],fmt(g.v[k]));
  }
 }else if(page==='players'&&!state.player){
  const list=sorted(games,state.pos);
  select('pos','Позиция',positionOptions,state.pos||'');
  select('layout','Вид',[['cards','Карточки'],['table','Таблица']],state.layout||'cards');
  if(state.layout==='table')note('Игрок · матчи / голы / передачи');
  if(state.layout==='table')add('table','Игрок',list.map(r=>{const a=series(games,r.id,state.pos);return [r.id,r.name,a.length,fmt(metric(a,'goals').value),fmt(metric(a,'assists').value),colors[r.pos]]}));
  else for(const r of list){
   const a=series(games,r.id,state.pos);
   const numbers=[a.length,metric(a,'goals').value,metric(a,'assists').value].map(fmt);
   button('player',r.name+'  ·  '+(state.layout==='table'?numbers.join(' / '):positions[r.pos]+' · '+a.length+' игр'),r.id,colors[r.pos]);
  }
 }else{
  if(page==='players')button('player','‹ Все игроки','');
  const people=sorted(all).map(r=>[r.id,r.name]);
  const id=state.player||'';
  if(page==='players')heading(people.find(p=>p[0]===id)?.[1]||'Профиль');
  else select('player','Сезоны',[['','Вся команда'],...people],id);
  if(id)select('pos','Позиция',positionOptions,state.pos||'');
  const a=choose('a','Первый период',current);
  const b=choose('b','Второй период',opts.find(([k])=>k!==current)?.[0]||current);
  if(id)select('other','Сравнить с',[['','Тот же игрок'],...people.filter(p=>p[0]!==id)],state.other||'');
  const left=series(a,id,state.pos),right=series(b,id?(state.other||id):'',state.pos);
  select('mode','Показатели',[['sum','Суммарно'],['avg','В среднем за матч'],['pct','Проценты']],state.mode||'sum');
  row(id?'Выступления':'Матчи',left.length+' → '+right.length);
  note('Изменение от первого периода ко второму. В скобках — охват данных. Прочерк означает отсутствие данных.');
  const keys=state.mode==='pct'?Object.keys(rates):[...id?[]:Object.keys(result),...Object.keys(actions)];
  for(const k of keys){
   const {x,y,delta,change,good}=compare(left,right,k,state.mode);
   const diff=delta==null?'—':signed(delta)+(rates[k]?' п. п.':change==null?'':' · '+signed(change)+'%');
   add('compare',actions[k]||result[k]||rates[k][0],value(x,k,left.length)+' → '+value(y,k,right.length),{diff,a:x.value,b:y.value},good==null?'#A5A5B0':good?'#59D99B':'#FF858D');
  }
  if(!id)row('Очки за матч',value(metric(left,'points','avg'),'points',left.length)+' → '+value(metric(right,'points','avg'),'points',right.length));
  select('span','Рекорды',[['current','Выбранный сезон'],['all','Вся история']],state.span||'current');
  records(series(state.span==='all'?all:games,id,state.pos));
  if(id){
   heading('Выступления за первый период');
   for(const r of left)row(title(r.g)+' · '+positions[r.pos],'Г '+fmt(r.v.goals)+' · ГП '+fmt(r.v.assists),colors[r.pos]);
   heading('Карьера в NoName');
   for(const [pos,t] of Object.entries(positions)){const p=series(all,id,pos);if(p.length)row(t,p.length+' игр · '+fmt(metric(p,'ga').value)+' Г+П',colors[pos])}
   stats(series(all,id),true);
  }
 }
 if(all.some(g=>g.conflict))note('Счёт с «Журавлями» на проверке. Результат исключён из итогов.');
 if(all.some(g=>g.rows.some(r=>r.pending)))note('Выступления на проверке не входят в показатели игроков.');
 return out;
}
function update(state,key,value){
 if(key==='player')return {...state,player:value,other:'',pos:''};
 if(key==='game')return {...state,game:value,tab:'overview',detail:''};
 return {...state,[key]:value};
}
const api={update,historical,build,read,screen,period,metric,series,compare};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NoNameArchive=api;
})(globalThis);
