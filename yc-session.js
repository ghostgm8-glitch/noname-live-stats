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
})();
