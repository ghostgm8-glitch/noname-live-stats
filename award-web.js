(function(){
 const route=/^\/vote(?:\/|$)/.test(location.pathname);
 const id=location.pathname.split('/')[2]||new URLSearchParams(location.search).get('id')||'';
 const slug=/^[a-z0-9-]{2,64}$/.test(id)?id:'';
 const root=document.createElement('main');
 const request=q=>clubAccount.award(q);
 if(route){
 document.querySelector('main.app').hidden=true;
 document.body.append(root);
 document.title='Выбор команды · NoName LIVE STATS';
 const ui=TeamAward.mount(root,request,slug,mode=>clubAccount.openLogin(mode),async url=>{
 if(navigator.share)await navigator.share({title:'NoName Players’ Player Award',url});
 else {await navigator.clipboard.writeText(url);alert('Ссылка скопирована')}
 });
 document.addEventListener('noname-club-identity',()=>ui.reload());
 addEventListener('pagehide',()=>root.replaceChildren());
 addEventListener('pageshow',e=>{if(e.persisted)ui.reload()});
 return
 }
function createHonours(){
 createHonours.serial=createHonours.serial||0;
 const colors=['#E6BD71','#C0C0CB','#CD9163'];
 const types={
 season_mvp_award:['SEASON MVP','Season MVP','Лучшие игроки полного сезона','Лучший игрок сезона'],
 players_player:['PLAYERS’ PLAYER AWARD','Выбор команды','Лучшие игроки по версии команды','Лучший игрок по версии команды','Серебряный призёр по версии команды','Бронзовый призёр по версии команды'],
 npr:['NPR AWARD','NPR Award','Лучшие игроки по NPR','Лучший игрок сезона по NPR','Серебряный призёр рейтинга NPR','Бронзовый призёр рейтинга NPR'],
 double_crown:['DOUBLE CROWN','Особые достижения','Особые достижения','Двойная корона']};
 const variants=Object.keys(types).flatMap(category=>types[category].slice(3).map((_,i)=>({category,place:i+1})));
 function badge({category:c,place:p},size=60){
 const color=colors[p-1],dark=['#8F642C','#777780','#855335'][p-1],id='honour'+(++createHonours.serial)+'_'+c+p,team=c==='players_player',crown=c==='double_crown',mvp=c==='season_mvp_award',compact=size<40;
 const path=(d,f=color)=>'<path d="'+d+'" fill="'+f+'"/>';
 const star='M50 20l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z';
 const label=team?'TEAM CHOICE':crown?'NPR + TEAM':mvp?'MVP':'NPR';
 const icon=team?
 '<g transform="translate(20 -4) scale(.6)">'+path(star)+'</g>'+path('M21 51v-5q1-9 13-9l5 2-6 12zM79 51v-5q-1-9-13-9l-5 2 6 12zM28 30a6 6 0 1 0 12 0 6 6 0 1 0-12 0M60 30a6 6 0 1 0 12 0 6 6 0 1 0-12 0',dark)+path('M42 30a8 8 0 1 0 16 0 8 8 0 1 0-16 0M36 55v-4q0-10 14-10t14 10v4z'):
 crown?path('M28 25l13 9 9-16 9 16 13-9-6 23H34zM35 51h30v4H35zM25 42q-10-6-8-15 8 3 8 15M28 52Q16 49 17 42q8 1 11 10M33 60Q21 60 20 53q8 0 13 7M75 42q10-6 8-15-8 3-8 15M72 52q12-3 11-10-8 1-11 10M67 60q12 0 13-7-8 0-13 7')+path('M50 31l4 7-4 6-4-6z','#19191D'):
 path('M31 16h38l-1 5h11Q78 40 61 41q-3 4-8 5v5h10v5H37v-5h10v-5q-5-1-8-5Q22 40 21 21h11z')+path('M27 25h6l3 11q-7-3-9-11M73 25h-6l-3 11q7-3 9-11'+(mvp?star:'M40 30h5v8h-5zM48 25h5v13h-5zM56 21h5v17h-5z'),'#111114');
 const txt=(t,y,n)=>'<text x="50" y="'+y+'" font-size="'+n+'" text-anchor="middle" font-family="sans-serif" font-weight="bold" fill="'+color+'">'+t+'</text>';
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+size+'" height="'+size+'" viewBox="0 0 100 100"><defs><linearGradient id="'+id+'" x2="0%" y2="100%"><stop stop-color="'+color+'"/><stop offset="1" stop-color="'+dark+'"/></linearGradient></defs>'+path('M50 1L96 13V52Q94 77 50 99Q6 77 4 52V13Z','url(#'+id+')')+path('M50 6L91 17V51Q89 74 50 93Q11 74 9 51V17Z','#111114')+path('M50 8L89 19V50Q87 72 50 90Z','#211E1C')+'<g transform="'+(compact?'translate(-9 2) scale(1.18)':'translate(0 1)')+'">'+icon+'</g>'+(!compact?txt(label,69,team||crown?9:15):'')+(mvp||crown?path('M40 76h20l-10 6z',dark):txt(p,84,compact?23:15))+'</svg>';
 }
 function describe(r){
 const t=types[r.category],special=r.category==='double_crown',mvp=r.category==='season_mvp_award';
 const detail=[!special&&!mvp?r.place+'-е место':'',r.source==='owner_confirmed'?'Историческая награда':'',r.rating!=null?Number(r.rating).toFixed(2).replace('.',',')+' NPR':'',r.games!=null?'Матчей '+r.games:'',r.points!=null?'Баллов '+r.points:'',r.firsts!=null?'Первых мест '+r.firsts:'',special?'Лучший по статистике. Лучший по мнению команды. NPR + TEAM':''].filter(Boolean).join(' · ');
 return {...r,label:t[0],title:t[2+r.place],group:t[2],color:colors[r.place-1],detail};
 }
 function counts(rows){return rows.reduce((a,r)=>{a[r.category==='double_crown'?3:r.place-1]++;return a},[0,0,0,0])}
 function caption(n){return n+' '+(n%100>=11&&n%100<=14?'сезонных наград':n%10===1?'сезонная награда':[2,3,4].includes(n%10)?'сезонные награды':'сезонных наград')}
 return {colors,types,variants,badge,describe,counts,caption}
}
function honoursAdmin(root,send,preview=[]){
 const h=createHonours(),e=s=>String(s??'').replace(/[<>&"']/g,k=>'&#'+k.charCodeAt(0)+';');
 const statuses={draft:'Черновик',confirmed:'Подтверждена',published:'Опубликована',revoked:'Отозвана'};
 const sources={owner_confirmed:'Историческая награда',official_npr:'Утверждённый NPR',official_mvp:'Утверждённый MVP',poll:'Голосование'};
 const kinds={autumn:'Осень',spring:'Весна',full:'Полный сезон',cup:'Турнир'};
 const options=(xs,v)=>xs.map(([id,t])=>'<option value="'+e(id)+'" '+(String(id)===String(v)?'selected':'')+'>'+e(t)+'</option>').join('');
 const select=(key,label,xs,v)=>'<label>'+label+'<select name="'+key+'">'+options(xs,v)+'</select></label>';
 const input=(key,label,type='text',v='')=>'<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+e(v)+'" step="any"></label>';
 const cats=Object.entries(h.types).slice(0,3).map(([id,t])=>[id,t[1]]);
 let state,editing={},busy=false;
 const person=id=>state.people.find(x=>x.id===id)?.name||id;
 const period=id=>state.periods.find(x=>x.id===id)?.title||id;
 root.innerHTML='<div class="ha"><h2>Сезонные награды</h2><div role="status">Загрузка…</div><div class="ha-main"></div></div>';
 const status=root.querySelector('[role=status]'),main=root.querySelector('.ha-main');
 async function request(q){
 if(busy)return;
 busy=true;status.textContent='Загрузка…';
 try{
 const result=await send({...q,op:'honours_admin'});
 if(!Array.isArray(result?.rows))throw Error();
 state=result;editing={};render();status.textContent=q.action==='list'?'':'Сохранено';
 }catch{status.innerHTML='Не удалось выполнить операцию. Проверьте права, данные и дубли. <button type="button">Обновить</button>';status.querySelector('button').onclick=()=>request({action:'list'})}
 finally{busy=false;status.scrollIntoView({block:'nearest'})}
 }
 function confirmChange(q){
 const box=document.createElement('form');box.className='ha-confirm';
 box.innerHTML='<strong>'+e(person(q.player))+' · '+e(period(q.period_id))+' · '+e(h.types[q.category][1])+' · '+q.place+' место</strong><p>'+e(({create:'Создать черновик',correct:'Исправить и вернуть в черновики',confirmed:'Подтвердить итог',published:'Опубликовать для всех',revoked:'Отозвать награду и пересмотреть Двойную корону'})[q.action])+'?</p><label>Основание<input required maxlength="600" name="reason"></label><button>Подтвердить действие</button> <button type="button">Отмена</button>';
 main.querySelector('.ha-confirm')?.remove();main.prepend(box);box.scrollIntoView({block:'start'});
 box.querySelector('[type=button]').onclick=()=>box.remove();
 box.onsubmit=ev=>{ev.preventDefault();const reason=new FormData(box).get('reason').trim();if(reason)request({...q,reason})};
 }
 function render(){
 const periods=state.periods.map(p=>[p.id,p.title]),people=state.people.map(p=>[p.id,p.name]),all=[['','Все']];
 main.innerHTML='<details><summary>Предпросмотр восьми эмблем</summary><div class="ha-grid">'+h.variants.map(v=>'<div>'+h.badge(v,88)+'<br>'+h.describe(v).label+'</div>').join('')+'</div></details>'+
 '<details class="ha-editor"><summary>Добавить награду</summary><form></form></details>'+
 '<h3>Реестр</h3><div class="ha-filters">'+input('find','Поиск по футболисту')+select('season','Футбольный сезон',all.concat([...new Set(state.periods.map(p=>p.football_year).filter(Boolean))].map(y=>[y,y])))+select('period','Период',all.concat(periods))+select('kind','Тип периода',all.concat(Object.entries(kinds)))+select('type','Категория',all.concat(cats))+'</div><div class="ha-rows"></div><details><summary>Журнал · последние 50 операций</summary>'+state.log.map(l=>'<p>'+e(l.at_time.slice(0,16).replace('T',' '))+' UTC · '+e(person(l.player))+' · '+e(statuses[l.action]||'Запись')+' · '+e(l.reason)+'</p>').join('')+'</details>';
 const editor=main.querySelector('.ha-editor'),form=editor.querySelector('form');
 function edit(r={}){
 editing=r;
 editor.firstChild.textContent=r.id?'Исправление':'Добавить награду';
 form.innerHTML=select('player','Футболист',people,r.player)+select('category','Категория',cats,r.category||'players_player')+'<div></div>'+input('awarded_at','Дата присвоения, если известна','date',r.awarded_at)+'<button>Проверить черновик</button>';
 const fields=form.querySelector('div');
 function configure(){
 const c=form.elements.category.value,mvp=c==='season_mvp_award',npr=c==='npr';
 const list=mvp?state.periods.filter(p=>p.kind==='full').map(p=>[p.id,p.title]):periods;
 fields.innerHTML=select('period_id','Период',list,r.period_id)+select('place','Место',[[1,'Золото'],[2,'Серебро'],[3,'Бронза']].slice(0,mvp?1:3),r.place)+select('source','Источник',Object.entries(sources).filter(([id])=>id==='owner_confirmed'||(mvp&&id==='official_mvp')||(npr&&id==='official_npr')),r.source)+
 (mvp?'':(npr?[['rating','Средний NPR'],['games','Матчи']]:[['points','Баллы'],['firsts','Первых мест'],['seconds','Вторых мест'],['thirds','Третьих мест']]).map(([k,t])=>input(k,t,'number',r[k])).join(''));
 if(npr&&preview.length){
 const b=document.createElement('button');b.type='button';b.textContent='Показать допущенных лидеров NPR · текущий период';fields.append(b);
 b.onclick=()=>{b.remove();for(const p of preview){const a=document.createElement('button');a.type='button';a.textContent=person(p.player)+' · '+p.place+' · '+p.rating+' NPR · '+period(p.period_id);a.onclick=()=>{for(const k of ['player','period_id','place','rating','games'])form.elements[k].value=p[k];form.elements.source.value='official_npr'};fields.append(a)}}
 }
 }
 form.elements.category.onchange=configure;configure();
 form.onsubmit=ev=>{ev.preventDefault();const q=Object.fromEntries([...new FormData(form)].filter(([k,v])=>v!==''));confirmChange({...q,id:editing.id,revision:editing.revision,action:editing.id?'correct':'create'})};
 }
 edit();
 const filters=main.querySelector('.ha-filters'),rows=main.querySelector('.ha-rows'),val=k=>filters.querySelector('[name="'+k+'"]').value;
 function display(){
 rows.innerHTML='';
 for(const r of state.rows){
 const p=state.periods.find(p=>p.id===r.period_id);
 if(!person(r.player).toLowerCase().includes(val('find').toLowerCase())||val('period')&&r.period_id!==val('period')||val('type')&&r.category!==val('type')||val('season')&&p.football_year!==val('season')||val('kind')&&p.kind!==val('kind'))continue;
 const row=document.createElement('article');
 row.innerHTML=h.badge(r,54)+'<strong>'+e(person(r.player))+'</strong><p>'+e(period(r.period_id))+' · '+e(h.types[r.category][1])+' · '+r.place+' место<br>'+e(sources[r.source])+' · '+statuses[r.status]+'<br>'+e(h.describe(r).detail)+'</p>';
 function btn(t,click){const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=click;row.append(b)}
 if(r.status!=='published'&&r.source!=='poll')btn('Исправить',()=>{edit(r);editor.open=true;editor.scrollIntoView()});
 for(const [action,label] of ({draft:[['confirmed','Подтвердить']],confirmed:[['published','Опубликовать']]}[r.status]||[]).concat(r.status==='revoked'?[]:[['revoked','Отозвать']]))btn(label,()=>confirmChange({...r,action}));
 rows.append(row);
 }
 if(!rows.childElementCount)rows.textContent='Нет записей';
 }
 filters.oninput=display;display()
 }
 request({action:'list'})
}

function installHonours(){
 // A guest can receive awards before the season and its portrait map.
 const hallSeason = new WeakMap();
 const h=createHonours();
 let data=null,failed=false,revision=0;
 const e=x=>String(x??'').replace(/[<>&"']/g,k=>'&#'+k.charCodeAt(0)+';');
 const small=a=>a.slice(0,3).map(r=>'<span title="'+e(h.describe(r).title+' · '+r.period_title)+'">'+h.badge(r,28)+'</span>').join('')+(a.length>3?' +'+(a.length-3):'');
 function card(row,hall){
 const d=h.describe(row),name=e(d.name),img=hall?sflPortrait(row.player):'';
 return '<details class="hc-card" style="--metal:'+d.color+'"><summary>'+h.badge(row,60)+'<span>'+
 (hall?'<span class="hc-who">'+(img||'')+'<b>'+name+'</b></span>':'')+'<small>'+d.label+'</small>'+(hall?'':'<strong>'+d.title+'</strong>')+
 '<span class="hc-period">'+e(d.period_title)+'</span>'+(d.detail?'<span class="hc-detail">'+e(d.detail)+'</span>':'')+
 '</span></summary><div class="hc-expanded">'+h.badge(row,92)+'<span>'+name+' · '+d.title+(d.awarded_at?' · '+e(d.awarded_at):'')+
 (d.slug?'<a href="'+e(TeamAward.link(d.slug))+'">Итоги голосования ›</a>':'')+'</span></div></details>'
 }
 function update(x){
 const mode=x.dataset.honour,id=x.dataset.person,hall=mode==='hall',header=mode==='header',mini=mode==='mini';
 const key=revision+':'+(mini?document.getElementById('seasonSelect').value:'');
 if(x.dataset.loaded===key && (!hall || hallSeason.get(x)===matches))return;
 if(hall)hallSeason.set(x,matches);
 x.dataset.loaded=key;x.replaceChildren();
 const a=(data||[]).filter(r=>(!id||id===r.player)&&(!mini||r.period_id===document.getElementById('seasonSelect').value));
 x.hidden=!a.length&&(mini||header||mode==='career'&&!!data);
 if(x.hidden)return;
 if(!data){x.textContent=failed?'Награды временно недоступны':'Загрузка наград…';return}
 if(!a.length){x.textContent='Сезонных наград пока нет';return}
 if(mini||header){
 x.innerHTML=small(a)+(header?'<b>'+h.caption(a.length)+' ›</b>':'');
 if(header)x.onclick=()=>{
 const arc=x.closest('.archive-view'),dest=arc||document.getElementById('nprTab');
 dest.querySelector(arc?'[data-ak=profile][data-av=awards]':'[data-profile-tab=awards]')?.click();
 requestAnimationFrame(()=>dest.querySelector('[data-honour=collection]')?.scrollIntoView({block:'center'}))};
 return;
 }
 const opt=([v,t])=>'<option value="'+e(v)+'">'+e(t)+'</option>';
 const counts=h.counts(a);
 x.innerHTML='<section class="hc"><h3>'+(mode==='career'?'Зал наград':'Сезонные награды')+'</h3>'+
 (!hall?'<div class="hc-counts">'+['Золото','Серебро','Бронза','Особые'].map((t,i)=>i===3&&!counts[i]?'':'<span style="color:'+(h.colors[i]||h.colors[0])+'">'+t+' <b>'+counts[i]+'</b></span>').join('')+'</div>':'')+
 '<div class="hc-controls"><select aria-label="Категория наград"><option value="">Все категории</option>'+Object.entries(h.types).map(([k,t])=>opt([k,t[1]])).join('')+'</select><select aria-label="Период награждения"><option value="">Вся история</option>'+Array.from(new Map(a.map(r=>[r.period_id,r.period_title]))).map(opt).join('')+'</select></div><div class="hc-body"></div></section>';
 const [cat,period]=x.querySelectorAll('select'),body=x.querySelector('.hc-body');
 const draw=()=>{
 const list=a.filter(r=>(!cat.value||cat.value===r.category)&&(!period.value||period.value===r.period_id));
 const grid=rows=>'<div class="hc-grid">'+rows.map(r=>card(r,hall)).join('')+'</div>';
 body.innerHTML=!list.length?'<p>Нет наград по фильтру</p>':hall?Object.keys(h.types).map(k=>{
 const rows=list.filter(r=>r.category===k);
 return rows.length?'<h4>'+h.types[k][2]+'</h4>'+grid(rows):''}).join(''):grid(list)
 };
 cat.onchange=period.onchange=draw;draw();
 }
 function fill(){document.querySelectorAll('[data-honour]').forEach(update)}
 new MutationObserver(fill).observe(document.querySelector('main.app'),{childList:true,subtree:true});
 fill();
 return (d,refresh)=>{
 failed=!Array.isArray(d.honours);data=failed?null:d.honours;revision++;fill();
 const more=document.getElementById('moreTab');
 more.querySelector('[data-ha]')?.remove();
 if(!d.admin)return;
 const b=document.createElement('button');b.dataset.ha='';b.className='award-link';b.textContent='Управление сезонными наградами';more.prepend(b);
 b.onclick=()=>{
 const dialog=document.createElement('dialog');dialog.className='ha-dialog';
 dialog.innerHTML='<button class="ha-close">‹ Вернуться</button><main></main>';document.body.append(dialog);dialog.showModal();
 dialog.querySelector('button').onclick=()=>dialog.close();dialog.onclose=()=>{dialog.remove();refresh()};
 const s=nprViewer?.getSeason(),period_id=document.getElementById('seasonSelect').value;
 const podium=s&&s.matches?.length&&s.matches.every(m=>m.season_id===period_id)?[...NoNameNPR.nprStandings(s,'all').values()].filter(r=>r.rank!=null&&r.rank<=3&&r.mean!=null).map(r=>({player:r.id,place:r.rank,rating:r.mean,games:r.played,period_id})):[];
 honoursAdmin(dialog.querySelector('main'),q=>clubAccount.award(q),podium)
 }
 }
}

 const showHonours=installHonours();
 const make=(key,t,color)=>{
 const a=document.createElement('a');a.href=TeamAward.link(key);a.textContent='🏆 '+t;a.className='award-link';if(color)a.style.color=color;return a
 };
 let last={polls:[],medals:[]},rev=0;
 function fill(){
 const more=document.getElementById('moreTab'),home=document.getElementById('homeTab'),hall=document.getElementById('awardHall');
 if(!more.querySelector('.award-link:not([data-ha])'))more.prepend(make('',last.admin?'Голосования':'Выбор команды · Архив наград'));
 for(const item of last.polls){
 if(!['active','published'].includes(item.state))continue;
 const winners=(item.winners||[]).map(u=>u.name).join(', ');
 const title=item.title+' · '+(item.state==='published'?(winners?winners+' · ':'')+'Смотреть результаты':(item.voted?'Твой голос принят':'Проголосовать')+' · до '+new Date(item.ends).toLocaleString('ru-RU'));
 if(!home.querySelector('[data-poll="'+item.slug+'"]')){
 const a=make(item.slug,title);a.dataset.poll=item.slug;home.prepend(a)}
 }
 hall.hidden=document.getElementById('analysisSection').value!=='awards';
 }
 const observer=new MutationObserver(fill);
 for(const id of ['homeTab','nprTab','moreTab'])observer.observe(document.getElementById(id),{childList:true,subtree:true});
 document.getElementById('analysisSection').addEventListener('change',fill);
 async function reload(){
 const current=++rev;let next;
 try{next=await request({op:'list'})}catch{next={polls:[],medals:[]}}
 if(current!==rev)return;
 if(!Array.isArray(next?.polls)||!Array.isArray(next?.medals))next={polls:[],medals:[]};
 last=next;document.querySelectorAll('#homeTab [data-poll],#moreTab .award-link').forEach(x=>x.remove());
 showHonours(next,reload);
 fill();
 window.NoNameDashboard?.set(next)
 }
 document.addEventListener('noname-club-identity',()=>{window.NoNameDashboard?.set({});document.querySelector('#moreTab [data-ha]')?.remove();reload()});
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)reload()});
 if(location.hostname==='noname-stats.ru')reload();else fill();
})();
