'use strict';
(()=>{
  const button=document.querySelector('button'),status=document.getElementById('status');
  if(window.top!==window.self||location.origin!=='https://noname-stats.ru')return;
  const routes={direct:'https://odswnpydcbkqveqyulbi.supabase.co',gateway:'https://functions.yandexcloud.net/d4evqqehmqkulibcirir?tag=candidate'};
  function show(id,label,style=''){
    const out=document.getElementById(id);
    out.textContent=label;
    out.className=style;
  }
  async function check(id,session){
    show(id,'Проверяем…');
    const start=performance.now(),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),8000);
    try{
      const path='/functions/v1/club-web-account';
      const headers={apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme','content-type':'application/json'};
      const body=JSON.stringify({action:'player_preference',key:'favorite',session});
      const via=id==='gateway';
      const response=await fetch(via?routes.gateway:routes.direct+path,{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
        headers:via?{'content-type':'text/plain;charset=UTF-8'}:headers,
        body:via?JSON.stringify({method:'POST',path,headers,body}):body,signal:ctrl.signal
      });
      if(via&&!response.headers.get('x-noname-gateway')){
        show(id,'Нет подтверждения от шлюза · HTTP '+response.status,'error');return false;
      }
      if(!response.ok){
        show(id,({401:'Сессия не подтверждена',403:'Доступ не подтверждён',429:'Слишком много запросов'})[response.status]||'Ошибка сервера · '+response.status,'error');
        return false;
      }
      const {result}=await response.json();
      if(!Number.isInteger(result?.revision)||result.revision<0){show(id,'Неожиданный ответ','error');return false}
      show(id,'Доступ подтверждён · '+Math.round(performance.now()-start)+' мс','ok');
      return result.revision;
    }catch{
      show(id,ctrl.signal.aborted?'Тайм-аут · 8 с':'Ошибка сети или браузера','error');
      return false;
    }finally{clearTimeout(timer)}
  }
  button.disabled=false;
  button.addEventListener('click',async event=>{
    if(!event.isTrusted||button.disabled)return;
    button.disabled=true;
    try{
      show('direct','Ожидание');show('gateway','Ожидание');
      let current;
      try{current=JSON.parse(localStorage.getItem('noname.club.session.v1'))}catch{}
      if(typeof current?.session!=='string'||!current.session){
        status.textContent='В этом браузере нет сессии. Открой страницу в браузере, из которого установлена PWA. Выходить из аккаунта не нужно.';
        return;
      }
      if(!Number.isFinite(current.expires_at)||current.expires_at<=Date.now()/1000+60){
        status.textContent='Сначала открой личный кабинет в PWA, затем вернись к проверке.';
        return;
      }
      status.textContent='Проверяем доступ, до 8 секунд…';
      const [a,b]=await Promise.all([check('direct',current.session),check('gateway',current.session)]);
      status.textContent=a!==false&&b!==false?a!==b?'Оба запроса успешны, версии настройки различаются. Повтори проверку.':'Сессия действует по обоим маршрутам.':a!==false?'Доступ подтверждён только напрямую.':b!==false?'Доступ подтверждён только через шлюз.':'Подтвердить доступ не удалось. Сессия не удалена.';
    }finally{button.disabled=false}
  });

  // A fresh test-account session, entirely independent of the existing PWA session.
  const form=document.getElementById('yc-auth-form');
  if(form){
    const submit=document.getElementById('yc-auth-submit'),email=document.getElementById('yc-auth-email'),password=document.getElementById('yc-auth-password');
    const report=document.getElementById('yc-auth-status');
    const expected='3.3.26';
    const stages=['yc-auth-health','yc-auth-signin','yc-auth-read','yc-auth-refresh','yc-auth-reread','yc-auth-signout'];
    function statusError(res){return 'HTTP '+res.status}
    async function call(action,values){
      const packet={method:'POST',path:'/functions/v1/club-web-account',headers:{
        apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme','content-type':'application/json'
      },body:JSON.stringify({action,...values})};
      const response=await fetch(routes.gateway,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
        referrerPolicy:'no-referrer',headers:{'content-type':'text/plain;charset=UTF-8'},
        body:JSON.stringify(packet),signal:AbortSignal.timeout(14000)});
      if(response.headers.get('x-noname-gateway')!==expected)throw new Error('Версия шлюза не подтверждена');
      if(!response.ok)throw new Error(statusError(response));
      return response.json();
    }
    function validSession(data){return typeof data?.session==='string'&&data.session.length>0&&Number.isFinite(data.expires_at)&&data.expires_at>Date.now()/1000}
    async function runStage(id,work){
      show(id,'Проверяем…');
      const start=performance.now();
      try{
        const result=await work();
        show(id,'Пройдено · '+Math.round(performance.now()-start)+' мс','ok');
        return result;
      }catch(error){
        // Never surface remote payloads, URLs, credentials or session material.
        const message=/^(HTTP \d{3}|Версия шлюза не подтверждена|Неожиданный ответ|Требуется активный аккаунт футболиста)$/.test(error?.message)?error.message:'Ошибка или тайм-аут сети';
        show(id,message,'error');throw new Error('stage failed');
      }
    }
    submit.disabled=false;
    form.addEventListener('submit',async event=>{
      event.preventDefault();
      if(!event.isTrusted||submit.disabled||!form.reportValidity())return;
      submit.disabled=true;
      for(const id of stages)show(id,'Не выполнено');
      report.textContent='Создаём отдельную сессию тестового аккаунта…';
      let session=null,credentials={email:email.value.trim(),password:password.value};
      password.value='';
      let ok=false,closed=false;
      try{
        await runStage(stages[0],async()=>{
          const res=await fetch(routes.gateway,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
          if(!res.ok)throw new Error(statusError(res));
          const data=await res.json();
          if(res.headers.get('x-noname-gateway')!==expected||data.version!==expected||data.target!==true||data.status!==200)throw new Error('Версия шлюза не подтверждена');
        });
        await runStage(stages[1],async()=>{
          const data=await call('signin',credentials);
          if(typeof data?.session==='string'&&data.session)session=data.session;
          if(!validSession(data))throw new Error('Неожиданный ответ');
        });
        credentials=null;
        await runStage(stages[2],async()=>{
          const data=await call('profile',{session});
          if(data?.account?.status!=='active'||!data.account.player_id)throw new Error('Требуется активный аккаунт футболиста');
        });
        await runStage(stages[3],async()=>{
          const data=await call('refresh',{session});
          if(typeof data?.session==='string'&&data.session)session=data.session;
          if(!validSession(data))throw new Error('Неожиданный ответ');
        });
        await runStage(stages[4],async()=>{
          const data=await call('player_preference',{session,key:'favorite'});
          if(!Number.isInteger(data?.result?.revision)||data.result.revision<0)throw new Error('Неожиданный ответ');
        });
        ok=true;
      }catch{}finally{
        credentials=null;
        if(session){
          try{
            await runStage(stages[5],async()=>{
              const data=await call('signout',{session});
              if(data?.ok!==true)throw new Error('Неожиданный ответ');
            });closed=true;
          }catch{}
        }
        session=null;
        report.textContent=ok&&closed?'Все этапы пройдены. Тестовая сессия закрыта.':closed?'Проверка не завершена. Тестовая сессия закрыта.':'Проверка не завершена. Закрытие тестовой сессии не подтверждено.';
        submit.disabled=false;
      }
    });
  }
})();
