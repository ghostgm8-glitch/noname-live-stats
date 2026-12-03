(function () {
  'use strict';
  document.addEventListener('DOMContentLoaded', () => {
    let installPrompt, updateRequested=false;
    const install=document.getElementById('pwaInstallBtn');
    const update=document.getElementById('pwaUpdateBtn');
    const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
    const updateInstallButton=()=>install.classList.toggle('hidden',standalone());
    window.addEventListener('beforeinstallprompt',event=>{
      event.preventDefault();
      installPrompt=event;
      updateInstallButton();
    });
    install.addEventListener('click',async()=>{
      if(standalone())return;
      if(installPrompt){
        const prompt=installPrompt;
        installPrompt=undefined;
        await prompt.prompt();
        await prompt.userChoice;
        updateInstallButton();
        return;
      }
      const dialog=document.createElement('dialog');
      dialog.className='club-dialog';
      const body=document.createElement('div');body.className='club-dialog-content';
      const title=document.createElement('h2');title.textContent='Установить приложение';
      const copy=document.createElement('p');
      const ios=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
      copy.textContent=ios?'В Safari нажми «Поделиться», затем «На экран Домой». Открой приложение со значка, чтобы включить уведомления.'
        :'В меню браузера выбери «Установить приложение» или «Добавить на главный экран». На компьютере кнопка установки может быть в адресной строке.';
      const close=document.createElement('button');close.type='button';close.textContent='Закрыть';close.onclick=()=>dialog.close();
      body.append(title,copy,close);dialog.append(body);document.body.append(dialog);
      dialog.addEventListener('close',()=>dialog.remove(),{once:true});
      dialog.showModal();
    });
    updateInstallButton();
    window.addEventListener('appinstalled',()=>install.classList.add('hidden'));
    if(!('serviceWorker' in navigator)||!(location.protocol==='https:'||location.hostname==='localhost'))return;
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
