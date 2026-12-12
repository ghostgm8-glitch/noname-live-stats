'use strict';
(()=>{
  const gateway='https://noname-gateway.ghostgm8.workers.dev';
  const direct='https://odswnpydcbkqveqyulbi.supabase.co';
  const path='/rest/v1/matches?select=id,home_score,away_score&is_published=eq.true&status=eq.completed&order=id';
  const button=document.querySelector('button'), status=document.getElementById('status');
  async function probe(id,url,api=false){
    const row=document.getElementById(id);
    row.className='';
    row.textContent='Проверяем…';
    const ctrl=new AbortController(), start=performance.now();
    const timer=setTimeout(()=>ctrl.abort(),15000);
    try{
      const response=await fetch(url,{headers:api?{apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme'}:{},credentials:'omit',cache:'no-store',redirect:'error',signal:ctrl.signal});
      if(!response.ok)throw Error('HTTP '+response.status);
      const text=await response.text();
      let message, data;
      if(id==='backup'){
        const copy=JSON.parse(text),age=Date.now()-Date.parse(copy.generatedAt);
        if(copy.schema!==1||!Array.isArray(copy.data?.matches)||!Number.isFinite(age)||age>86400000||age< -300000)throw Error('Ответ не подтверждён');
        data=copy.data.matches;
        message='Матчей '+data.length+' · '+new Date(copy.generatedAt).toLocaleString('ru-RU',{dateStyle:'short',timeStyle:'short'});
      }else if(api){
        data=JSON.parse(text);
        if(!Array.isArray(data)||!data.length||!data.every(m=>m.id!=null&&Number.isInteger(m.home_score)&&Number.isInteger(m.away_score)))throw Error('Нет подтверждённых данных');
        message='Матчей '+data.length;
      }else if(id==='health'){
        const h=JSON.parse(text);
        if(h.gateway!=='ONLINE'||h.supabase!=='REACHABLE')throw Error('Ответ не подтверждён');
        message='Шлюз ответил';
      }else{
        if(!text.includes('Проверка подключения'))throw Error('Ответ не подтверждён');
        message='Страница получена';
      }
      row.className='ok';
      row.textContent=message+' · '+Math.round(performance.now()-start)+' мс';
      return data;
    }catch(e){
      row.className='error';
      row.textContent=ctrl.signal.aborted?'Тайм-аут · 15 с':/^(HTTP \d{3}|Нет подтверждённых данных|Ответ не подтверждён)$/.test(e.message)?e.message:'Ошибка сети или браузера';
    }finally{clearTimeout(timer)}
  }
  async function run(){
    button.disabled=true;
    status.textContent='Проверяем оба маршрута, до 15 секунд…';
    const [a,b,backup]=await Promise.all([probe('direct',direct+path,true),probe('gateway',gateway+path,true),probe('backup','./public-v1.json'),probe('health',gateway+'/health'),probe('page',gateway+'/check')]);
    const scores=list=>JSON.stringify(list.map(m=>[m.id,m.home_score,m.away_score]));
    const result=a&&b?(scores(a)===scores(b)?'Матчи и счета совпадают.':'Результаты различаются.') : a?'Матчи получены только напрямую.':b?'Матчи получены только через шлюз.':backup?'API недоступен. Копия на сайте получена.':'Получить матчи не удалось.';
    status.textContent=new Date().toLocaleTimeString('ru-RU')+' · '+result;
    button.disabled=false;
  }
  button.addEventListener('click',run);
  run();
})();
