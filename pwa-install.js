(function () {
  'use strict';
  let installPrompt;
  let installHelp;
  let installButtons=[];
  let installing=false;
  let installed=false;
  const displayMode=window.matchMedia('(display-mode: standalone)');
  const standalone=()=>displayMode.matches||navigator.standalone===true;

  const onIOS=()=>/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const canInstall=()=>!!installPrompt||(onIOS()&&/Safari\//.test(navigator.userAgent))||
    /(?:Chrome|Chromium|Edg|SamsungBrowser)\//.test(navigator.userAgent)||
    /Android.*Firefox\//.test(navigator.userAgent);
  function syncInstallControls(){
    installButtons.forEach(button=>{
      button.classList.toggle('hidden',installed||standalone()||!canInstall());
      button.disabled=installing;
      const label=installPrompt?'Установить приложение':'Как установить приложение';
      button.setAttribute('aria-label',label);
      button.title=label;
      const caption=button.querySelector('.site-label');
      if(caption)caption.textContent=label;
    });
    if(installHelp){
      installHelp.action.classList.toggle('hidden',!installPrompt||installing);
      installHelp.status.textContent=installPrompt?'Системная установка доступна.':!window.isSecureContext?'Для установки необходимо защищённое HTTPS-соединение.':!('serviceWorker' in navigator)?'Браузер не поддерживает Service Worker.':!navigator.serviceWorker.controller?'Приложение ещё не готово к автономной работе. После загрузки обнови страницу.':'Браузер пока не предоставил системное окно установки. Используй меню браузера.';
      if(installed||standalone())installHelp.dialog.close();
    }
  }

  // The prompt can arrive before DOMContentLoaded.
  window.addEventListener('beforeinstallprompt',event=>{
    event.preventDefault();
    installPrompt=event;
    syncInstallControls();
  });
  window.addEventListener('appinstalled',()=>{
    installed=true;
    installPrompt=undefined;
    syncInstallControls();
  });

  function showInstallHelp(){
    if(installHelp?.dialog.open)return;
    const dialog=document.createElement('dialog');
    dialog.className='club-dialog';
    const body=document.createElement('div');
    body.className='club-dialog-content';
    const title=document.createElement('h2');
    title.textContent='Добавить NoName на главный экран';
    title.id='pwaInstallHelpTitle';
    dialog.setAttribute('aria-labelledby',title.id);
    const copy=document.createElement('p');
    const ios=onIOS();
    copy.textContent=ios?'В Safari нажми «Поделиться», затем «На экран Домой». Открой приложение со значка, чтобы включить уведомления.'
      :/SamsungBrowser\//.test(navigator.userAgent)
        ?'Если в адресной строке Samsung Internet есть значок установки, нажми его. Через меню можно выбрать «Добавить страницу в» → «Главный экран».'
        :'В меню браузера выбери «Установить приложение» или «Добавить на главный экран». На компьютере кнопка установки может быть в адресной строке.';
    const action=document.createElement('button');
    action.type='button';
    action.className='primary hidden';
    action.textContent='Установить приложение';
    action.addEventListener('click',install);
    const close=document.createElement('button');
    close.type='button';
    close.textContent='Закрыть';
    close.addEventListener('click',()=>dialog.close());
    const status=document.createElement('p');
    status.setAttribute('role','status');
    body.append(title,copy,status,action,close);
    dialog.append(body);
    document.body.append(dialog);
    installHelp={dialog,action,status};
    dialog.addEventListener('close',()=>{
      if(installHelp?.dialog===dialog)installHelp=undefined;
      dialog.remove();
    },{once:true});
    dialog.showModal();
    syncInstallControls();
  }

  async function install(){
    if(installed||standalone()||installing)return;
    if(!installPrompt){showInstallHelp();return;}
    const prompt=installPrompt;
    installPrompt=undefined;
    installing=true;
    syncInstallControls();
    try{
      await prompt.prompt();
      installed=(await prompt.userChoice).outcome==='accepted'||installed;
    }catch{
      if(!installed)showInstallHelp();
    }finally{
      installing=false;
      syncInstallControls();
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    let updateRequested=false;
    installButtons=document.querySelectorAll('[data-pwa-install]');
    installButtons.forEach(button=>button.addEventListener('click',install));
    displayMode.addEventListener?.('change',syncInstallControls);
    navigator.serviceWorker?.addEventListener('controllerchange',syncInstallControls);
    syncInstallControls();
    const update=document.getElementById('pwaUpdateBtn');
    const check=document.getElementById('pwaMoreCheck');
    const apply=document.getElementById('pwaMoreApply');
    const status=document.getElementById('pwaMoreStatus');
    const notice=document.getElementById('pwaUpdateNotice');
    const statusText=text=>{if(status)status.textContent=text;};
    if(!('serviceWorker' in navigator)||!window.isSecureContext){
      check?.addEventListener('click',()=>statusText('В этом браузере обновите страницу вручную.'));
      return;
    }
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(updateRequested){updateRequested=false;location.reload();}
    });
    const registration=navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).catch(()=>null);
    void registration.then(worker=>{
      if(!worker)return;
      const sync=()=>{
        const waiting=!!worker.waiting&&!!navigator.serviceWorker.controller;
        update.classList.toggle('hidden',!waiting);
        apply?.classList.toggle('hidden',!waiting);
      };
      const track=()=>worker.installing?.addEventListener('statechange',()=>{
        // The waiting reference is updated after the worker's state changes.
        setTimeout(sync,0);
      });
      worker.addEventListener('updatefound',track);track();sync();

      const activate=()=>{
        const playing=[...document.querySelectorAll('video')].some(video=>!video.paused&&!video.ended);
        const editing=!!document.querySelector('form[data-dirty="true"]');
        if(playing||editing){
          const message='Сохрани форму или заверши просмотр, затем обнови приложение.';
          if(notice)notice.textContent=message;
          statusText(message);
          return;
        }
        if(!worker.waiting || updateRequested)return;
        updateRequested=true;
        statusText('Применяю обновление…');
        worker.waiting.postMessage({type:'SKIP_WAITING'});
      };
      update.addEventListener('click',activate);
      apply?.addEventListener('click',activate);
    });

    check?.addEventListener('click',async()=>{
      if(check.disabled)return;
      check.disabled=true;
      statusText('Проверяю обновления…');
      try{
        const worker=await registration;
        if(!worker||!navigator.onLine)throw new Error();
        if(!worker.waiting)await worker.update();
        const incoming=worker.installing;
        if(incoming)await new Promise((resolve,reject)=>{
          const finish=()=>{
            if(!['installed','activating','activated','redundant'].includes(incoming.state))return;
            cleanup();
            if(incoming.state==='redundant')reject(new Error());else resolve();
          };
          const cleanup=()=>{clearTimeout(timer);incoming.removeEventListener('statechange',finish);};
          const timer=setTimeout(()=>{cleanup();reject(new Error());},12000);
          incoming.addEventListener('statechange',finish);
          finish();
        });
        if(worker.waiting&&navigator.serviceWorker.controller){
          apply?.classList.remove('hidden');
          statusText('Обновление подготовлено. Нажми «Обновить приложение».');
        }else statusText('Установлена актуальная версия.');
      }catch{statusText('Не удалось проверить обновления. Попробуй ещё раз.');}
      finally{check.disabled=false;}
    });
  });
})();
