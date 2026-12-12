'use strict';
(()=>{
  const button=document.querySelector('button'),status=document.getElementById('status');
  if(window.top!==window.self||location.origin!=='https://noname-stats.ru')return;
  const routes={direct:'https://odswnpydcbkqveqyulbi.supabase.co',gateway:'https://noname-gateway.ghostgm8.workers.dev'};
  function show(id,label,style=''){
    const out=document.getElementById(id);
    out.textContent=label;
    out.className=style;
  }
  async function check(id,session){
    show(id,'Проверяем…');
    const start=performance.now(),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
    try{
      const response=await fetch(routes[id]+'/functions/v1/club-web-account',{
        method:'POST',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
        headers:{apikey:'sb_publishable_-eNnjcWWTKXthDAdEm52WQ_XiT3Ipme','content-type':'application/json'},
        body:JSON.stringify({action:'player_preference',key:'favorite',session}),signal:ctrl.signal
      });
      if(!response.ok){
        show(id,({401:'Сессия не подтверждена',403:'Доступ не подтверждён',429:'Слишком много запросов'})[response.status]||'Ошибка сервера · '+response.status,'error');
        return false;
      }
      const {result}=await response.json();
      if(!Number.isInteger(result?.revision)||result.revision<0){show(id,'Неожиданный ответ','error');return false}
      show(id,'Доступ подтверждён · '+Math.round(performance.now()-start)+' мс','ok');
      return true;
    }catch{
      show(id,ctrl.signal.aborted?'Тайм-аут · 15 с':'Ошибка сети или браузера','error');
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
      status.textContent='Проверяем доступ, до 15 секунд…';
      const [a,b]=await Promise.all([check('direct',current.session),check('gateway',current.session)]);
      status.textContent=a&&b?'Сессия действует по обоим маршрутам.':a?'Доступ подтверждён только напрямую.':b?'Доступ подтверждён только через шлюз.':'Подтвердить доступ не удалось. Сессия не удалена.';
    }finally{button.disabled=false}
  });
})();
