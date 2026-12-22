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
 const ui=TeamAward.mount(root,request,slug,()=>clubAccount.openLogin(),async url=>{
 if(navigator.share)await navigator.share({title:'NoName Players’ Player Award',url});
 else {await navigator.clipboard.writeText(url);alert('Ссылка скопирована')}
 });
 document.addEventListener('noname-club-identity',()=>ui.reload());
 addEventListener('pagehide',()=>root.replaceChildren());
 addEventListener('pageshow',e=>{if(e.persisted)ui.reload()});
 return
 }
 const make=(key,t,color)=>{
 const a=document.createElement('a');a.href=TeamAward.link(key);a.textContent='🏆 '+t;a.className='award-link';if(color)a.style.color=color;return a
 };
 let last={polls:[],medals:[]},rev=0;
 function fill(){
 const more=document.getElementById('moreTab'),home=document.getElementById('homeTab'),hall=document.getElementById('awardHall');
 if(!more.querySelector('.award-link'))more.prepend(make('',last.admin?'Голосования':'Выбор команды · Архив наград'));
 for(const item of last.polls){
 if(!['active','published'].includes(item.state))continue;
 const winners=(item.winners||[]).map(u=>u.name).join(', ');
 const title=item.title+' · '+(item.state==='published'?(winners?winners+' · ':'')+'Смотреть результаты':(item.voted?'Твой голос принят':'Проголосовать')+' · до '+new Date(item.ends).toLocaleString('ru-RU'));
 if(!home.querySelector('[data-poll="'+item.slug+'"]')){
 const a=make(item.slug,title);a.dataset.poll=item.slug;home.prepend(a)}
 }
 hall.hidden=document.getElementById('analysisSection').value!=='awards';
 const player=document.querySelector('[data-team-medals]');
 for(const x of [hall,player].filter(Boolean)){
 if(x.dataset.filled)continue;
 x.dataset.filled='1';
 const rows=last.medals.filter(m=>x===hall||m.player===x.dataset.teamMedals);
 if(rows.length){
 const h=document.createElement('h3');h.textContent='Выбор команды';x.append(h);
 for(const m of rows)x.append(make(m.slug,(x===hall?(m.name||'')+' · ':'')+m.title+' · '+m.place+' место · '+m.points+' б.',['#E6BD71','#C0C0CB','#CD9163'][m.place-1]));
 }
 }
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
 for(const e of document.querySelectorAll('#awardHall,[data-team-medals]')){delete e.dataset.filled;e.replaceChildren()}
 fill()
 }
 document.addEventListener('noname-club-identity',reload);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)reload()});
 if(location.hostname==='noname-stats.ru')reload();else fill();
})();
