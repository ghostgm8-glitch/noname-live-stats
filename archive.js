// Shared by the browser and Metro. Inputs are the same published season tables.
(function(root){
'use strict';
const historical=id=>/^(?:autumn_2025|spring_2026|archive_[a-z0-9_]+)$/.test(id);
const groups={'25':['autumn_2025','spring_2026'],'26':['autumn_2026','spring_2027']};
const positions={gk:'Вратарь',def:'Оборона',mid:'Полузащита',att:'Атака'};
const colors={gk:'#E0E0E7',def:'#72AFFF',mid:'#59D99B',att:'#FF858D'};
const result={wins:'Победы',draws:'Ничьи',loss:'Поражения',scored:'Забито',against:'Пропущено',difference:'Разница голов',points:'Очки'};
const actions={goals:'Голы',assists:'Голевые передачи',ga:'Гол + пас',passes:'Передачи',accurate_passes:'Точные передачи',shots:'Удары',shots_on_target:'В створ',shots_off_target:'Мимо ворот',shots_blocked:'Удары заблокированы',missed_chances:'Нереализовано',successful_dribbles:'Успешные обводки',interceptions:'Перехваты',tackles:'Отборы',blocked_actions:'Блоки',losses:'Потери',beaten:'Обыгран соперником',fouls_committed:'Фолы',fouls_won:'Заработанные фолы',yellow:'Жёлтые карточки',red:'Красные карточки',errors:'Голевые ошибки',saves:'Сейвы',keeperErrors:'Ошибки вратарей'};
const rates={passRate:['Точность передач','accurate_passes','passes'],shotRate:['Точность ударов','shots_on_target','shots'],conversion:['Реализация','goals','shots'],saveRate:['Доля сейвов','saves','faced']};
const bad=new Set(['loss','against','losses','missed_chances','beaten','fouls_committed','yellow','red','errors','keeperErrors']);
const sum=a=>a.reduce((x,y)=>x+y,0);
const fmt=x=>x==null?'—':String(+x.toFixed(2)).replace('.',',');
const signed=x=>(x>0?'+':'')+fmt(x);
function build(m,roster,stats,team,cards,names){
 const arc=m.source_payload?.archive;
 if(historical(m.season_id)&&(!arc||!arc.players))throw Error('Нет метаданных архива');
 const source=arc?.protocol??m.source_payload?.sfl_2526;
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
  if(protocol&&!protocol.review?.includes(id)&&participation!=='bench'){
   const list=protocol.cards?.[id]||[];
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
 let query=db.from('matches').select('id,season_id,source_match_no,match_date,opponent,status,home_score,away_score,is_published'+(historical(id)?',source_payload':',sfl_media:source_payload->sfl_media,sfl_crest:source_payload->sfl->crest')).eq('season_id',id);
 if(!admin)query=query.eq('is_published',true).eq('status','completed');
 else if(!historical(id))query=query.eq('status','completed');
 const ms=(await data(query.order('source_match_no'))).filter(m=>m.season_id===id&&(m.status==='completed'||admin&&historical(id)&&m.source_payload?.archive?.players)&&(admin||m.is_published));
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
const categories={
 'Результаты':Object.keys(result),
 'Передачи':['passes','accurate_passes','passRate'],
 'Атака':['goals','assists','ga','shots','shots_on_target','shots_off_target','shots_blocked','missed_chances','shotRate','conversion'],
 'Оборона':['interceptions','tackles','blocked_actions','beaten','errors'],
 'Дриблинг':['successful_dribbles','losses'],
 'Дисциплина':['fouls_committed','fouls_won','yellow','red'],
 'Вратари':['saves','keeperErrors','saveRate']
};
const label=k=>actions[k]||result[k]||rates[k]?.[0]||k;
const gold='#E6BD71',green='#59D99B',red='#FF858D',muted='#A5A5B0';
const date=g=>g.m.match_date?.slice(0,10).split('-').reverse().join('.')||'—';
const tint=g=>g.v.wins?green:g.v.loss?red:muted;
const num=(a,k,mode)=>metric(a,k,mode).value;
const display=(a,k,mode)=>{
 const {n,value}=metric(a,k,mode);
 return value==null?'—':fmt(value)+(rates[k]?'%':'')+(n<a.length?' ('+n+'/'+a.length+')':'');
};
const fields=[...Object.keys(actions),...Object.keys(rates)];
const metrics=(a,keys)=>keys.map(k=>[label(k),display(a,k)]);
const details=a=>Object.entries(categories).slice(1).map(([t,keys])=>[t,metrics(a,keys)]);
function timeline(g){
 const count=[0,0],goals=[],events=[];
 for(const [minute,side,type,name,own] of [...(g.protocol?.events||[])].sort((a,b)=>a[0]-b[0])){
  if(type==='goal'){
   count[side]++;
   goals.push({minute,team:side?'opponent':'noname',id:g.m.id+'-'+goals.length,match_id:g.m.id,scorer_id:name,assist_id:null});
  }
  events.push({minute,type,team:side?g.m.opponent:'NoName',name:name||'—',score:type==='goal'?count.join(':'):'',
   text:own?'Автогол':({goal:'Гол',ycard:'ЖК',rcard:'КК',missed_penalty:'Нереализованный пенальти'})[type]||type,
   tone:type==='goal'?side?red:green:type==='rcard'?red:type==='ycard'?gold:muted});
 }
 const valid=!g.conflict&&g.protocol?.goalsComplete&&count[0]===g.m.home_score&&count[1]===g.m.away_score&&goals.every(x=>Number.isInteger(x.minute)&&x.minute>=0);
 if(!valid)events.forEach(x=>x.score='');
 return {events,goals:valid?goals:null};
}
function screen(all,seasons,current,page,state={},blocks){
 const out=[],add=(type,label,value,options,color)=>out.push({type,label,value,options,color});
 const heading=(t,c)=>add('heading',t,null,null,c),note=t=>add('note',t),row=(t,v,c)=>add('row',t,v,null,c);
 const select=(k,t,items,value)=>add('select',t,value,{k,items});
 const tabs=(k,t,items,v)=>add('tabs',t,v||items[0][0],{k,items});
 const button=(k,t,v,c)=>add('button',t,v,k,c);
 const visible=seasons.filter(s=>all.some(g=>g.m.season_id===s.id)).sort((a,b)=>a.sort_order-b.sort_order);
 const opts=visible.map(s=>[s.id,s.title]);
 const years=Object.entries(groups).filter(([,ids])=>ids.some(id=>visible.some(s=>s.id===id))).map(([k])=>[k,'Сезон 20'+k+'/'+(+k+1)]);
 const periods=[...opts,...years,['all','Вся история NoName'],['custom','Выбор этапов и турниров']];
 function choose(k,t,initial){
  const key=state[k]??initial;select(k,t,periods,key);
  const chosen=opts.filter(([id])=>state[k+id]==='1').map(([id])=>id);
  if(key==='custom')for(const [id,name] of opts)button(k+id,(chosen.includes(id)?'✓ ':'+ ')+name,chosen.includes(id)?'0':'1');
  if(groups[key])note(opts.filter(([id])=>groups[key].includes(id)).map(x=>x[1]).join(' · '));
  return period(all,key,chosen);
 }
 const games=period(all,current),people=sorted(all).map(r=>[r.id,r.name]);
 const positionOptions=[['','Все позиции'],...Object.entries(positions)];
 const tiles=(cells,n=2)=>add('tiles','',cells,n);
 const fold=(t,a)=>add('fold',t,details(a));
 const span=()=>tabs('span','Рекорды',[['current','Выбранный сезон'],['all','Вся история']],state.span);
 const scope=state.span==='all'?all:games;
 const match=(g,detail=false)=>add('match',title(g),g.m,{detail,score:scoreText(g),date:date(g),crest:g.crest},tint(g));
 const card=(r,a,kind='directory',extra='')=>{
  const keeper=r.pos==='gk',keys=keeper?['saves','errors','passes','accurate_passes','passRate']:['goals','assists','errors','passes','accurate_passes'];
  const labels=keeper?['Сейвы','ГО','Передачи','Точные','Точность']:['Голы','ГП','ГО','Передачи','Точные'];
  add('person',r.name,r.id,{photo:r.photo,pos:positions[r.pos],kind,extra,sub:r.bench?'В заявке · не выходил':r.pending?'На проверке':'',
   cells:keys.map((k,i)=>[labels[i],display(a,k)]),groups:kind==='match'?details(a):null},colors[r.pos]);
 };
 function records(a){
  const list=[];
  for(const k of ['goals','assists','ga','passes','accurate_passes','shots_on_target','successful_dribbles','interceptions','tackles','saves']){
   const best=Math.max(0,...a.map(r=>r.v[k]??0));
   if(best)list.push([label(k),best,a.filter(r=>r.v[k]===best).map(({g})=>[g.m.id,title(g)+' · '+date(g)])]);
  }
  if(list.length)add('records','Рекорды за матч',list);else note('Нет подтверждённых рекордов за период.');
 }
 function leaders(gs,award=false){
  heading(award?'Зал славы':gs.length===1?'Лидеры матча':'Лидеры сезона');
  for(const k of award?['interceptions','tackles','successful_dribbles','blocked_actions']:['goals','assists','ga','passes','saves']){
   const ranked=sorted(gs).map(r=>[r,num(series(gs,r.id),k)]).filter(a=>a[1]>0).sort((a,b)=>b[1]-a[1]);
   for(const [r,v] of ranked.filter(x=>x[1]===ranked[0][1]))card(r,[],'leader',[label(k),v]);
  }
 }
 function efficiency(a){
  add('rates','Эффективность команды',Object.keys(rates).map(k=>{
   const n=num(a,k),target={passRate:80,shotRate:50}[k];
   return [label(k),display(a,k),n,target&&n!=null?n>=target?green:red:muted];
  }));
 }
 function lines(gs,id){
  for(const [pos,t] of Object.entries(positions)){
   const rows=gs.flatMap(g=>g.rows.filter(r=>!r.pending&&!r.bench&&r.pos===pos&&(!id||r.id===id)));
   if(rows.length)add('fold',t+' · '+rows.length,details(rows),null,colors[pos]);
  }
 }
 function summary(gs){
  const a=series(gs),v=k=>display(a,k);
  heading('Итоги сезона');
  tiles([['Матчи',gs.length],['Победы',v('wins'),green],['Ничьи',v('draws')],['Поражения',v('loss'),red],['Голы',v('scored')+':'+v('against')],['Разница',signed(num(a,'difference'))]],3);
  row('Очки',v('points'),gold);efficiency(a);fold('Подробная статистика',a);
 }
 const main=['wins','scored','against','points','passRate','shotRate'];
 const per=k=>({wins:'Доля побед',scored:'Голы за матч',against:'Пропущено за матч',points:'Очки за матч'})[k]||label(k);
 function compareRows(a,b,id){
  const mode=state.mode||'sum';
  tabs('mode','Показатели',[['sum','Суммарно'],['avg','За матч'],['pct','Проценты']],mode);
  row(id?'Выступления':'Матчи',a.length+' → '+b.length);
  const pair=(k,summary=false)=>{
   const m=summary?'avg':mode,{x,y,delta,change,good}=compare(a,b,k,m),win=summary&&k==='wins';
   const val=(r,n)=>win?r.value==null?'—':fmt(r.value*100)+'%':display(n,k,m);
   const diff=delta==null?'—':signed(delta*(win?100:1))+(rates[k]||win?' п. п.':change==null?'':' · '+signed(change)+'%');
   return [summary?per(k):label(k),val(x,a)+' → '+val(y,b),good==null?muted:good?green:red,diff,x.value,y.value];
  };
  add('changes','', (id?['goals','assists','passRate','shotRate']:main).map(k=>pair(k,true)));
  const cats=Object.entries(categories).slice(id?1:0).map(([t,keys])=>[t,keys.filter(k=>!!rates[k]===(mode==='pct'))]).filter(x=>x[1].length);
  const [cat,keys]=cats.find(x=>x[0]===state.cat)||cats[0];
  tabs('cat','Категории',cats.map(([t])=>[t,t]),cat);
  for(const k of keys){
   const [t,v,c,diff,x,y]=pair(k);add('compare',t,v,{diff,a:x,b:y},c);
  }
 }
 function comparePeriods(id){
  const a=choose('a','Первый период',current),b=choose('b','Второй период',opts.find(x=>x[0]!==current)?.[0]||current);
  if(id)select('other','Сравнить с',[['','Тот же игрок'],...people.filter(p=>p[0]!==id)],state.other||'');
  compareRows(series(a,id,state.pos),series(b,id?(state.other||id):'',state.pos),id);
  if(!id)add('fold','Динамика команды',visible.map(s=>{
   const r=series(period(all,s.id));
   return [s.title,[...main,'conversion'].map(k=>[per(k),k==='wins'?fmt(num(r,k,'avg')*100)+'%':display(r,k,'avg')])];
  }));
 }
 const g=all.find(g=>g.m.id===state.game);
 const id=state.player;
 if(g){
  button('game','‹ Назад','');match(g,true);
  const tab=state.tab||'overview',doc=g.protocol;
  if(doc?.code)note('Протокол СФЛ №'+doc.code);
  tabs('tab','Разделы матча',[['overview','Обзор'],['players','Игроки'],['stats','Статистика'],['events','События']],tab);
  const {events,goals}=timeline(g);
  if(tab==='events'){
   tabs('filter','События',[['all','Все'],['goal','Голы'],['cards','Карточки'],['other','Другие']],state.filter);
   const shown=events.filter(e=>!state.filter||state.filter==='all'||state.filter===(e.type.endsWith('card')?'cards':e.type==='goal'?'goal':'other'));
   if(!shown.length)note('Нет подтверждённых событий для показа.');
   for(const e of shown)add('event',e.name,e);
  }else if(tab==='players'){
   for(const [pos,t] of Object.entries(positions)){
    const rows=g.rows.filter(r=>r.pos===pos&&!r.bench);
    if(rows.length)heading(pos==='gk'?'Вратари':t,colors[pos]);
    for(const r of rows)card(r,[r],'match');
   }
   for(const r of g.rows.filter(r=>r.bench))card(r,[],'match');
   if(doc?.unmatched?.length)note('Вне заявки СФЛ · '+doc.unmatched.join(', '));
  }else if(tab==='stats'){
   efficiency(series([g]));fold('Командные показатели',series([g]));leaders([g]);heading('Игровые линии');lines([g]);
  }else{
   if(doc?.mvp)row('★ Лучший игрок СФЛ',doc.mvp.join(' · '),gold);
   tiles([...metrics(series([g]),['passRate','shotRate']),['Удары / в створ',fmt(g.v.shots)+' / '+fmt(g.v.shots_on_target)],...metrics(series([g]),['saves','errors']),['ЖК / КК',fmt(g.v.yellow)+' / '+fmt(g.v.red)]]);
   if(goals)add('chart','Динамика счёта',goals,g.m);else note('Недостаточно подтверждённых минут голов.');
   note('NPR — неполные исходные данные');
  }
 }else if(id&&page!=='analyticsCompare'){
  if(!state.inline)button('player','‹ Назад','');
  const r=sorted(games).find(r=>r.id===id)||sorted(all).find(r=>r.id===id);
  if(!r)return [{type:'note',label:'Нет подтверждённых выступлений.'}];
  const p=state.profile||'overview';
  const gs=choose('period','Период',current),a=series(gs,id,state.pos);
  card(a.at(-1)||r,a,'profile',a.length+' '+(a.length%10===1&&a.length%100!==11?'игра':a.length%10>=2&&a.length%10<=4&&!(a.length%100>=12&&a.length%100<=14)?'игры':'игр'));
  tabs('profile','Профиль',[['overview','Обзор'],['stats','Статистика'],['matches','Матчи'],['awards','Достижения'],['video','Видео'],['compare','Сравнить']],p);
  if(p==='compare'){select('pos','Позиция',positionOptions,state.pos||'');comparePeriods(id)}
  else if(p==='matches')for(const row of a.slice().reverse()){match(row.g);rowPosition(row)}
  else if(p==='stats'){fold('Вся статистика',a);lines(gs,id)}
  else if(p==='awards'){span();records(series(state.span==='all'?all:gs,id))}
  else if(p==='video')note('Нет опубликованных видео за период.');
  else{
   const career=series(all,id);
   heading('Карьера в NoName');
   tiles([['Сезоны',new Set(career.map(x=>x.g.m.season_id)).size],['Матчи',career.length],...metrics(career,['ga','goals','assists','saves'])],3);
   lines(all,id);
   add('fold','По сезонам',visible.map(s=>[s.title,series(period(all,s.id),id)]).filter(x=>x[1].length).map(([t,a])=>[t,[['Матчи',a.length],...metrics(a,fields)]]));
   fold('Подробная статистика карьеры',career);records(career);
  }
 }else if(page==='home'){
  const active=blocks||['last','form','season','ratings','leaders','awards','records'];
  let explained=false;
  for(const block of active){
   if(block==='last'&&games.length){heading('Последний матч');match(games.at(-1))}
   if(block==='form'){heading('Форма команды');add('form','',games.map(g=>[g.m.id,g.conflict?'?':g.v.wins?'В':g.v.draws?'Н':'П',tint(g)]))}
   if(block==='season')summary(games);
   if(['ratings','ratingLeader'].includes(block)&&!explained){note('NPR — недостаточно данных для общего рейтинга');explained=true}
   if(block==='leaders')leaders(games);
   if(block==='awards'){span();leaders(scope,true)}
   if(block==='records'){if(!active.includes('awards'))span();records(series(scope))}
  }
 }else if(page==='matches'){
  for(const x of [...games].reverse())match(x);
 }else if(page==='players'){
  add('search','Поиск по имени',state.search||'');
  select('pos','Позиция',positionOptions,state.pos||'');
  tabs('layout','Вид',[['cards','Карточки'],['table','Таблица']],state.layout);
  const keys=['games',...fields],names=['Матчи',...fields.map(label)];
  const sort=state.sort||'position';
  select('sort','Сортировка',[['position','По позиции'],['name','По имени'],...keys.map((k,i)=>[k,names[i]])],sort);
  const list=sorted(games,state.pos).filter(r=>r.name.toLowerCase().includes((state.search||'').trim().toLowerCase())).map(r=>{
   const a=series(games,r.id,state.pos);return {r,a,n:sort==='games'?a.length:num(a,sort)};
  });
  if(sort==='name')list.sort((x,y)=>x.r.name.localeCompare(y.r.name,'ru'));
  else if(sort!=='position')list.sort((x,y)=>x.n==null?y.n==null?0:1:y.n==null?-1:(state.asc?1:-1)*(x.n-y.n));
  if(state.layout==='table')add('table','Игрок',list.map(({r,a})=>[r.id,r.name,a.length,...fields.map(k=>display(a,k))]),{keys,names});
  else for(const {r,a} of list)card(r,a,'directory',a.length+' '+(a.length%10===1&&a.length%100!==11?'игра':a.length%10>=2&&a.length%10<=4&&!(a.length%100>=12&&a.length%100<=14)?'игры':'игр'));
  if(!list.length)note('Игроки не найдены');
 }else{
  const view=state.view||'seasons';
  tabs('view','Аналитика',[['team','Команда'],['lines','Игровые линии'],['players','Игроки'],['matches','Матчи'],['seasons','Сезоны']],view);
  if(view==='lines')lines(games);
  else if(view==='team'){summary(games);span();records(series(scope))}
  else if(view==='players'){
   const a=state.first||people[0]?.[0],b=state.second||people.find(x=>x[0]!==a)?.[0];
   select('first','Первый игрок',people,a);select('second','Второй игрок',people,b);
   compareRows(series(games,a),series(games,b),true);
  }else if(view==='matches'){
   const list=games.map(g=>[g.m.id,title(g)]),a=state.left||list[0]?.[0],b=state.right||list.at(-1)?.[0];
   select('left','Первый матч',list,a);select('right','Второй матч',list,b);
   compareRows(series(games.filter(g=>g.m.id===a)),series(games.filter(g=>g.m.id===b)));
  }else comparePeriods('');
 }
 function rowPosition(r){row(positions[r.pos],'Г '+fmt(r.v.goals)+' · ГП '+fmt(r.v.assists),colors[r.pos])}
 if((g?[g]:games).some(x=>x.rows.some(r=>r.pending))&&(!g||state.tab==='stats'))note('На проверке · выступления исключены из итогов');
 return out;
}
function update(s,k,v){
 if(k==='sort')return {...s,sort:v,asc:s.sort===v&&!s.asc?'1':''};
 if(k==='player'||k==='game'){
  if(!v&&s.back)return JSON.parse(s.back);
  return {...s,back:JSON.stringify(s),game:'',player:'',profile:'overview',other:'',pos:'',tab:'overview',filter:'all',[k]:v};
 }
 return {...s,[k]:v};
}
const api={timeline,update,historical,build,read,screen,period,metric,series,compare};
if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.NoNameArchive=api;
})(globalThis);
