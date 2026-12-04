(function () {
  'use strict';
  document.addEventListener('DOMContentLoaded', () => {
    let installPrompt, installing=false, installed=false, updateRequested=false;
    const installButtons=document.querySelectorAll('[data-pwa-install]');
    const update=document.getElementById('pwaUpdateBtn');
    const displayMode=window.matchMedia('(display-mode: standalone)');
    const standalone=()=>displayMode.matches||navigator.standalone===true;
    const syncInstallButtons=()=>installButtons.forEach(button=>{
      button.classList.toggle('hidden',installed||standalone());
      button.disabled=installing;
    });
    window.addEventListener('beforeinstallprompt',event=>{
      event.preventDefault();
      installPrompt=event;
      syncInstallButtons();
    });
    function showInstallHelp(){
      const dialog=document.createElement('dialog');
      dialog.className='club-dialog';
      const body=document.createElement('div');body.className='club-dialog-content';
      const title=document.createElement('h2');title.textContent='Установить приложение';
      title.id='pwaInstallHelpTitle';
      dialog.setAttribute('aria-labelledby',title.id);
      const copy=document.createElement('p');
      const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
      copy.textContent=ios?'В Safari нажми «Поделиться», затем «На экран Домой». Открой приложение со значка, чтобы включить уведомления.'
        :/SamsungBrowser\//.test(navigator.userAgent)
          ?'В меню Samsung Internet выбери «Добавить страницу в» → «Главный экран». Если браузер показывает «Установить приложение», выбери этот пункт.'
          :'В меню браузера выбери «Установить приложение» или «Добавить на главный экран». На компьютере кнопка установки может быть в адресной строке.';
      const close=document.createElement('button');close.type='button';close.textContent='Закрыть';close.onclick=()=>dialog.close();
      body.append(title,copy,close);dialog.append(body);document.body.append(dialog);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.showModal();
    }
    async function install(){
      if(installed||standalone()||installing)return;
      if(!installPrompt){showInstallHelp();return;}
      const prompt=installPrompt;
      installPrompt=undefined;
      installing=true;
      syncInstallButtons();
      try{
        await prompt.prompt();
        installed=(await prompt.userChoice).outcome==='accepted'||installed;
      }catch{
        if(!installed)showInstallHelp();
      }finally{
        installing=false;
        syncInstallButtons();
      }
    }
    installButtons.forEach(button=>button.addEventListener('click',install));
    syncInstallButtons();
    window.addEventListener('appinstalled',()=>{installed=true;installPrompt=undefined;syncInstallButtons();});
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
