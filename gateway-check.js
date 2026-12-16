'use strict';
(()=>{
  const yc='https://functions.yandexcloud.net/d4evqqehmqkulibcirir?tag=candidate';
  const base='https://odswnpydcbkqveqyulbi.supabase.co';
  const headers={apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme'};
  const path='/rest/v1/matches?select=id,home_score,away_score&is_published=eq.true&status=eq.completed&order=id';
  const button=document.querySelector('button'),summary=document.querySelector('#summary');
  async function probe(id){
    const row=document.getElementById(id);
    row.className='';row.textContent='Проверяем…';
    const ctrl=new AbortController(),start=performance.now();
    const timer=setTimeout(()=>ctrl.abort(),12000);
    try{
      const opt={cache:'no-store',credentials:'omit',signal:ctrl.signal,redirect:'error'};
      if(id==='direct')opt.headers=headers;
      else if(id!=='health'){
        opt.method='POST';
        opt.body=JSON.stringify({method:'GET',path:id==='account'?'/auth/v1/user':path,headers});
      }
      const res=await fetch(id==='direct'?base+path:yc,opt);
      const data=await res.json();
      const elapsed=Math.round(performance.now()-start);
      let label;
      if(id==='account'&&res.status===401&&res.headers.get('x-noname-gateway'))label='Доступ закрыт · HTTP 401';
      else if(id==='health'&&res.ok&&data.target===true)label='Доступен · v'+data.version;
      else if(id!=='account'&&res.ok&&Array.isArray(data)&&data.length&&data.every(m=>m.id&&Number.isInteger(m.home_score)&&Number.isInteger(m.away_score)))label='Матчей '+data.length;
      else throw Error('HTTP '+res.status);
      row.className='ok';row.textContent=label+' · '+elapsed+' мс';
      return data;
    }catch(e){row.className='error';row.textContent=ctrl.signal.aborted?'Тайм-аут 12 с':/^HTTP \d+$/.test(e.message)?e.message:'Сеть или браузер не дали ответ'}
    finally{clearTimeout(timer)}
  }
  async function run(){
    button.disabled=true;summary.textContent='Сравниваем маршруты…';
    const [a,h,b,c]=await Promise.all(['direct','health','yc','account'].map(probe));
    const normalize=rows=>JSON.stringify(rows.map(r=>[r.id,r.home_score,r.away_score]));
    summary.textContent=new Date().toLocaleTimeString('ru-RU')+' · '+(!b?'Шлюз не вернул матчи':!h||!c?'Не все проверки пройдены':!a?'Матчи доступны через шлюз':normalize(a)===normalize(b)?'Результаты матчей совпадают':'Ответы различаются');
    button.disabled=false;
  }
  button.onclick=run;void run();
})();
