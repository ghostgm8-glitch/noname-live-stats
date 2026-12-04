(function () {
  'use strict';
  let installPrompt;
  let installHelp;
  let installButtons=[];
  let installing=false;
  let installed=false;
  const displayMode=window.matchMedia('(display-mode: standalone)');
  const standalone=()=>displayMode.matches||navigator.standalone===true;

  function syncInstallControls(){
    installButtons.forEach(button=>{
      button.classList.toggle('hidden',installed||standalone());
      button.disabled=installing;
    });
    if(installHelp){
      installHelp.action.classList.toggle('hidden',!installPrompt||installing);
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
    const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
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
    body.append(title,copy,action,close);
    dialog.append(body);
    document.body.append(dialog);
    installHelp={dialog,action};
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
    const update=document.getElementById('pwaUpdateBtn');
    installButtons.forEach(button=>button.addEventListener('click',install));
    syncInstallControls();
    if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(updateRequested){updateRequested=false;location.reload();}
    });
    void navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'}).then(registration=>{
      const show=()=>update.classList.toggle('hidden',!registration.waiting||!navigator.serviceWorker.controller);
      const track=()=>registration.installing?.addEventListener('statechange',show);
      registration.addEventListener('updatefound',track);track();show();
      update.addEventListener('click',()=>{
        const playing=[...document.querySelectorAll('video')].some(video=>!video.paused&&!video.ended);
        const editing=!!document.querySelector('dialog[open] form[data-dirty="true"]');
        if(playing||editing){
          const notice=document.getElementById('pwaUpdateNotice');
          notice.textContent='Сохрани форму или заверши просмотр, затем обнови приложение.';
          return;
        }
        if(registration.waiting){
          updateRequested=true;
          registration.waiting.postMessage({type:'SKIP_WAITING'});
        }
      });
    }).catch(()=>{});
  });
})();
