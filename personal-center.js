(function (global) {
  'use strict';
  const version = new URL(document.currentScript.src).searchParams.get('v');
  const publicURL = 'https://noname-stats.ru/';
  const {icon, empty, skeleton} = global.NoNamePresentation;
  const categories = [
    ['bug','Сообщить об ошибке'],['idea','Предложить улучшение'],['stats','Ошибка в статистике'],
    ['video','Проблема с видео'],['account','Проблема с аккаунтом'],['other','Другое'],
  ];
  const quickActions = [
    ['stats','chart','Моя статистика','Личные показатели'],['matches','calendar','Мои матчи','История выступлений'],
    ['awards','trophy','Мои достижения','Награды и рекорды'],['video','film','Моя видеотека','Игровые моменты'],
  ];
  function make(tag, label, css) {
    const node=document.createElement(tag);
    if(label)node.textContent=label;
    if(css)node.className=css;
    return node;
  }
  function glyph(name, css) {
    const mark=make('span','',css);
    mark.innerHTML=icon(name);
    return mark;
  }
  function button(label, run, css) {
    const node=make('button',label,css);
    node.type='button';
    if(run)node.addEventListener('click',run);
    return node;
  }
  function entry(name,title,description,run,detail) {
    const row=button('',run,'pc-entry');
    const text=make('span','','pc-entry-text');
    text.append(make('strong',title));
    if(description)text.append(make('span',description,'pc-secondary'));
    row.append(glyph(name,'pc-icon'),text);
    if(detail)row.append(detail);
    row.append(glyph('next','pc-next'));
    return row;
  }
  function section(title, rows) {
    const block=make('section','','pc-section');
    block.append(make('h2',title),...rows);
    return block;
  }
  function balance(rubles) {
    const number=Number.isFinite(rubles);
    return make('strong',number?new Intl.NumberFormat('ru-RU').format(rubles)+' ₽':'Нет данных',
      'pc-balance '+(!number?'club-neutral':rubles>0?'club-negative':'club-positive'));
  }
  function mount(root, {account, publicHighlights, personalHighlights, openSection, openPlayer, portrait}) {
    let releases;
    let overlay;
    let overlayId;
    let supportDraft;
    let lastOwner;
    const userBlocks=make('div','','pc-user');
    const club=make('div','','pc-club');
    const settings=make('div','','pc-settings');
    const title=make('h1','Ещё');
    title.tabIndex=-1;
    root.append(title,userBlocks);

    function dialog(name) {
      if(!overlay?.open){
        overlay=make('dialog','','club-dialog pc-dialog');
        overlayId=crypto.randomUUID();
        const active=overlay, id=overlayId;
        active.setAttribute('aria-labelledby','pc-dialog-title');
        active.addEventListener('close',()=>{
          active.remove();
          if(overlay===active)overlay=undefined;
          if(history.state?.pcDialog===id)history.back();
        },{once:true});
        history.pushState({...history.state, pcDialog:id},'',location.href);
        document.body.append(active);
        active.showModal();
      }
      const body=make('div','','club-dialog-content');
      const heading=make('h2',name);
      heading.id='pc-dialog-title';
      const top=make('div','','club-dialog-top');
      const close=button('',()=>overlay.close(),'club-dialog-close');
      close.setAttribute('aria-label','Закрыть');
      close.append(glyph('close'));
      top.append(heading,close);
      body.append(top);
      overlay.replaceChildren(body);
      return body;
    }
    global.addEventListener('popstate',()=>{
      if(overlay?.open&&history.state?.pcDialog!==overlayId)overlay.close();
    });

    function render() {
      const session=account.snapshot();
      const active=session.state==='active';
      if(lastOwner && (['guest','limited','loading'].includes(session.state) || active&&session.id!==lastOwner)){
        supportDraft=undefined;
        if(overlay?.querySelector('.pc-feedback'))overlay.close();
      }
      if(active || session.state==='guest')lastOwner=session.id;
      const header=make('section','','pc-identity');
      if(active){
        header.dataset.pcPrivate='';
        const avatar=glyph('person','pc-avatar');
        if(session.photo&&/^https:\/\/hb\.bizmrg\.com\//i.test(session.photo)){
          const image=make('img');image.src=session.photo;image.alt='';image.addEventListener('error',()=>{avatar.innerHTML=icon('person');});
          avatar.replaceChildren(image);
        }else if(session.id&&portrait){
          const image=portrait(session.id);
          if(image)avatar.innerHTML=image;
        }
        const identity=make('span','','pc-entry-text');
        identity.append(make('strong',session.name||'Футболист NoName'),make('span','Аккаунт активен','pc-active'));
        const head=button('',()=>void account.openProfile(),'pc-profile');
        const finance=make('span','','pc-personal-balance');
        finance.append(make('span','Задолженность','pc-secondary'),balance(session.rubles));
        head.setAttribute('aria-label','Открыть личный кабинет');
        head.append(avatar,identity,glyph('next','pc-next'),finance);
        header.append(head);
      }else if(session.state==='loading'){
        header.innerHTML=skeleton('Загрузка личного кабинета','cabinet');
      }else if(session.state==='guest'){
        header.append(make('h2','Гостевой режим'),
          make('p','Войдите в аккаунт, чтобы получить доступ к личной статистике, видеотеке и уведомлениям.','pc-secondary'));
        const links=make('div','','pc-guest-actions');
        links.append(button('Войти в аккаунт',()=>account.openLogin('signin'),'primary'),
          button('Зарегистрироваться',()=>account.openLogin('signup')));
        header.append(links);
      }else{
        header.append(make('h2','Личный кабинет'),
          make('p',session.state==='limited'?session.status:'Личные данные сейчас недоступны.','pc-secondary'),
          button(session.state==='limited'?'Проверить аккаунт':'Повторить подключение',()=>void account.openProfile()));
      }

      const tiles=make('div','','pc-tiles');
      if(active)for(const [tab,name,label,description] of quickActions){
        const open=()=>tab==='video'?personalHighlights(session.id):openPlayer(session.id,tab);
        const tile=button('',open,'pc-tile'+(tab==='awards'?' pc-gold':''));
        tile.append(glyph(name,'pc-icon'),make('strong',label),make('span',description,'pc-secondary'));
        tiles.append(tile);
      }
      userBlocks.replaceChildren(header,...(active?[section('Быстрые действия',[tiles])]:[]));

      const clubRows=[
        entry('video','NoName Highlights','Все игровые моменты',publicHighlights),
        entry('trophy','Зал славы','Достижения команды',()=>openSection('team','awards')),
        entry('team','Состав команды','Футболисты NoName',()=>openSection('players')),
      ];
      if(active)clubRows.unshift(entry('wallet','Мои финансы','Личная задолженность',()=>void account.openProfile(),balance(session.rubles)));
      club.replaceChildren(section('Клуб',clubRows));

      settings.hidden=!active;
      settings.replaceChildren(...(active?[section('Настройки',[
        entry('bell','Уведомления','Сообщения и настройки Web Push',()=>void account.inbox(),
          session.unread?make('span',String(session.unread),'pc-unread'):null),
        entry('home','Настройки главной','Блоки и их порядок',account.showHomeSettings),
        entry('settings','Настройки аккаунта','Пароль, почта и доступ',account.accountSettings),
      ])]:[]));

    }

    function showNetwork(){
      const net=global.NoNameNetwork;
      const body=dialog('Сетевое подключение');
      const info=make('p'),select=make('select'),details=make('details'),report=make('p','','pc-secondary');
      info.setAttribute('role','status');
      select.setAttribute('aria-label','Режим подключения');
      for(const id of ['auto','yc','direct'])select.add(new Option(net.names[id],id));
      const refresh=async(mode)=>{
        if(mode)net.reset(mode);
        info.textContent='Проверяем подключение…';
        select.disabled=check.disabled=reset.disabled=true;
        try{render(await net.check())}finally{select.disabled=check.disabled=reset.disabled=false}
      };
      const check=button('Проверить подключение',()=>refresh(),'push-test');
      const reset=button('Восстановить автоматический режим',()=>refresh('auto'));
      const copy=button('Копировать отчёт',async()=>{
        try{await navigator.clipboard.writeText(info.textContent+'\n'+report.textContent);copy.textContent='Скопировано'}
        catch{copy.textContent='Выдели текст отчёта вручную'}
      });
      const render=state=>{
        info.textContent=state.summary;select.value=state.mode;report.textContent=state.report;
        reset.hidden=state.mode==='auto';copy.textContent='Копировать отчёт';
      };
      select.onchange=()=>refresh(select.value);
      details.append(make('summary','Диагностика'),report,copy);
      body.classList.add('pc-network');body.append(info,select,check,reset,details);
      render(net.status());
    }

    async function share() {
      if(navigator.share){
        try{await navigator.share({title:'NoName LIVE STATS',url:publicURL});return;}
        catch(error){if(error.name==='AbortError')return;}
      }
      try{await navigator.clipboard.writeText(publicURL);shareStatus.textContent='Ссылка скопирована.';}
      catch{
        const body=dialog('Поделиться приложением');
        const field=make('input');field.value=publicURL;field.readOnly=true;
        field.setAttribute('aria-label','Официальная ссылка NoName LIVE STATS');
        body.append(field,button('Выделить ссылку',()=>{field.focus();field.select();}));
        field.focus();field.select();
      }
    }
    async function showHistory() {
      const body=dialog('История обновлений');
      body.insertAdjacentHTML('beforeend',skeleton('Загрузка истории обновлений'));
      try{
        releases??=fetch('./releases.json?v='+encodeURIComponent(version)).then(response=>{
          if(!response.ok)throw new Error();
          return response.json();
        }).catch(error=>{releases=undefined;throw error;});
        const list=make('div','','pc-history');
        for(const record of await releases){
          const item=make('article','','pc-release');
          const date=make('time',!record.published?'На проверке':new Date(record.published+'T12:00:00Z').toLocaleDateString('ru-RU',{year:'numeric',month:'long',day:'numeric',timeZone:'Europe/Moscow'}));
          if(record.published)date.dateTime=record.published;
          item.append(make('span','Версия '+record.version,'pc-release-version'),make('h3',record.title),date,make('p',record.summary));
          const changes=make('ul');
          for(const change of record.changes)changes.append(make('li',change));
          item.append(changes);list.append(item);
        }
        if(body.isConnected){body.querySelector('.premium-loading')?.remove();body.append(list);}
      }catch{
        if(body.isConnected){
          body.querySelector('.premium-loading')?.remove();
          body.append(make('p','Не удалось загрузить историю обновлений.'),button('Повторить',()=>void showHistory()));
        }
      }
    }
    function showAbout() {
      const body=dialog('О приложении');
      const brand=make('div','','pc-about-brand'), mark=make('img');
      mark.src='./icons/noname-mark.png';mark.alt='';
      brand.append(mark,make('strong','NoName LIVE STATS'),make('span','Red & Black Edition','pc-secondary'),
        make('span','Версия Web/PWA '+version,'pc-secondary'));
      const link=make('a','noname-stats.ru');
      link.href=publicURL;
      body.append(brand,make('p','NoName LIVE STATS — персональный статистический и аналитический центр футбольной команды NoName. Результаты матчей, индивидуальная статистика, рейтинги, достижения и видеоматериалы команды в одном приложении.'),
        link,entry('clock','История обновлений','',()=>void showHistory()),
        entry('message','Обратная связь','',showFeedback));
    }
    function detection() {
      const ua=navigator.userAgent;
      const browser=/SamsungBrowser\//.test(ua)?'Samsung Internet':/Edg(?:A|iOS)?\//.test(ua)?'Edge':
        /(?:Chrome|CriOS)\//.test(ua)?'Chrome':/(?:Firefox|FxiOS)\//.test(ua)?'Firefox':/Safari\//.test(ua)?'Safari':'Другой';
      const installed=matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
      const device=installed?'standalone':/Android|iPhone|iPad|iPod|Mobile/.test(ua)?'mobile':'desktop';
      return {version,browser,device,section:'more'};
    }
    function showFeedback() {
      const body=dialog('Обратная связь');
      const form=make('form','','club-form pc-feedback');
      const meta=detection();
      const fields={};
      const field=(tag,key,label,{required,maxLength,minLength,type}={})=>{
        const wrapper=make('label',label);
        const control=make(tag);
        control.name=key;
        if(required)control.required=true;
        if(maxLength)control.maxLength=maxLength;
        if(minLength)control.minLength=minLength;
        if(type)control.type=type;
        fields[key]=control;
        wrapper.append(control);form.append(wrapper);return control;
      };
      const category=field('select','category','Категория обращения',{required:true});
      const pick=make('option','Выберите категорию');pick.value='';category.append(pick);
      for(const [id,label] of categories){const option=make('option',label);option.value=id;category.append(option);}
      field('input','subject','Тема',{required:true,minLength:3,maxLength:120});
      const message=field('textarea','message','Описание',{required:true,minLength:10,maxLength:1500});
      message.rows=4;
      field('input','contact','Контакт для ответа (необязательно)',{maxLength:160});
      const trap=make('input');trap.name='website';trap.tabIndex=-1;trap.autocomplete='off';trap.hidden=true;form.append(trap);
      const note=make('p','Администратор получит текст и, если указан, контакт для ответа. Не указывайте пароли.','pc-secondary');
      const status=make('p','','status');status.setAttribute('role','status');
      const diagnostics=make('details');
      const deviceLabels={standalone:'Установленная PWA',mobile:'Мобильный браузер',desktop:'Компьютер'};
      diagnostics.append(make('summary','Что будет отправлено вместе с обращением'),
        make('p',`Web/PWA ${version} · ${deviceLabels[meta.device]} · ${meta.browser} · раздел «Ещё». Сервер укажет дату и время отправки.`,'pc-secondary'));
      const send=make('button','Отправить обращение','primary');
      send.type='submit';
      form.append(note,diagnostics,send,status);body.append(form);
      if(supportDraft)for(const [key,value] of Object.entries(supportDraft.fields))if(fields[key])fields[key].value=value;
      if(supportDraft)form.dataset.dirty='true';
      form.addEventListener('input',()=>{
        const values=Object.fromEntries(new FormData(form));
        if(!supportDraft||JSON.stringify(supportDraft.fields)!==JSON.stringify(values))
          supportDraft={id:crypto.randomUUID(),fields:values};
        form.dataset.dirty='true';
      });
      form.addEventListener('submit',async event=>{
        event.preventDefault();
        if(send.disabled)return;
        if(!navigator.onLine){status.textContent='Нет подключения. Текст сохранён в форме.';return;}
        const values=Object.fromEntries(new FormData(form));
        if(values.subject.trim().length<3||values.message.trim().length<10){status.textContent='Укажите тему и опишите обращение подробнее.';return;}
        if(!supportDraft||JSON.stringify(supportDraft.fields)!==JSON.stringify(values))
          supportDraft={id:crypto.randomUUID(),fields:values};
        const submitted=supportDraft;
        send.disabled=true;status.textContent='Отправляю…';
        try{
          const answer=await account.feedback({id:submitted.id,...values,details:meta});
          if(!answer?.accepted)throw new Error('Сервер не подтвердил отправку.');
          if(supportDraft===submitted){supportDraft=undefined;form.reset();form.dataset.dirty='false';}
          status.textContent='Спасибо! Ваше обращение отправлено';
        }catch(error){status.textContent=error.message||'Не удалось отправить обращение. Попробуйте ещё раз.';}
        finally{send.disabled=false;}
      });
    }

    const install=entry('download','Установить приложение','Добавить на главный экран');
    install.id='pwaInstallBtn';install.dataset.pwaInstall='';install.classList.add('hidden');
    const check=entry('refresh','Проверить обновления','Проверка версии Web/PWA');
    check.id='pwaMoreCheck';
    const apply=button('Обновить приложение',null,'primary hidden');apply.id='pwaMoreApply';
    const updateStatus=make('p','','pc-secondary pc-inline-status');updateStatus.id='pwaMoreStatus';updateStatus.setAttribute('role','status');
    const shareStatus=make('p','','pc-secondary pc-inline-status');shareStatus.setAttribute('role','status');
    const connectionRow=entry('settings','Сетевое подключение','Режим и диагностика сети',showNetwork);
    const historyRow=entry('clock','История обновлений','Новые возможности и исправления',()=>void showHistory());
    const app=section('Приложение',[
      connectionRow,
      install,entry('share','Поделиться приложением','Ссылка на NoName LIVE STATS',()=>void share()),shareStatus,
      check,apply,updateStatus,historyRow,
      entry('message','Обратная связь','Сообщить об ошибке или предложить улучшение',showFeedback),
      entry('info','О приложении','NoName LIVE STATS',showAbout),
    ]);
    const columns=make('div','','pc-columns');columns.append(club,settings,app);
    const footer=make('footer','','pc-footer');
    footer.append(make('strong','NoName LIVE STATS'),make('span','Версия Web/PWA · '+version),make('span','Red & Black Edition'));
    root.append(columns,footer);
    // Authorization is supplied by the existing team_vote list response.
    const desk=make('div','','admin-desk');
    root.insertBefore(desk,footer);
    const tools={
      newMatch:['ball','Создать матч','Новая игра'], importMatch:['download','Импорт матча','Загрузка по ссылке СФЛ'],
      roster:['team','Справочник игроков','Управление составом'], seasons:['calendar','Управление сезонами','Турниры и соревнования'],
      honours:['trophy','Сезонные награды','Награды и титулы',()=>root.querySelector('[data-ha]')?.click()],
      votes:['award','Голосования','Выбор команды и архив',()=>root.querySelector('.award-link:not([data-ha])')?.click()],
      highlights:['video','NoName Highlights','Просмотр игровых моментов',publicHighlights],
      studio:['film','Video Studio','Нарезка моментов'],mediaStudio:['film','Media Studio','Видеообзоры и медиакарточки'],
      videoAdmin:['monitor','Управление видео','Публикация и хранилище'],
      finance:['wallet','Финансы','Задолженности'],broadcast:['send','Рассылка','Уведомления'],
      users:['team','Пользователи','Аккаунты и права доступа'],adminCenter:['settings','Административный центр','Системные инструменты'],
      site:['monitor','Веб-версия','Web/PWA · '+version,showAbout],
      network:['settings','Настройки и диагностика','Сетевое подключение',showNetwork],
      history:['clock','История обновлений','Версии и изменения',showHistory]
    };
    const groups=[
      ['shield-check','Клуб','Состав и сезоны','#72AFFF',['newMatch','importMatch','roster','seasons']],
      ['trophy','Награды','Голосования и титулы','#E6BD71',['honours','votes']],
      ['clap','Медиацентр','Видео и студии','#FF858D',['highlights','studio','mediaStudio','videoAdmin']],
      ['wallet','Финансы','Взносы и задолженности','#59D99B',['finance']],
      ['send','Коммуникации','Рассылка сообщений','#A5A5B0',['broadcast']],
      ['gear','Администрирование','Система и релизы','#A5A5B0',['users','adminCenter','site','network','history']]
    ];
    let authorized=false,viewer=false,notice='',slots,ownerKey;
    function openTool(id){
      if(!authorized||viewer||!Object.hasOwn(tools,id))return;
      const [,name,,run]=tools[id];
      if(run)return run();
      const section=groups.find(row=>row[4].includes(id))[1];
      const native='nonameadmin://manage/'+id;
      if(/Android/i.test(navigator.userAgent)&&location.hostname==='noname-stats.ru'){
        location.href=native;
      }else{
        const body=dialog(name);
        body.append(make('p','Инструмент доступен в приложении Android. Войдите как администратор и откройте «Ещё» → «'+section+'»'+(['finance','broadcast'].includes(id)?'.':' → «'+name+'».')));
      }
    }
    function editSlots(){
      const body=dialog('Быстрые действия'),draft=slots.slice();
      const controls=draft.map((id,i)=>{
        const select=make('select');select.setAttribute('aria-label','Действие '+(i+1));
        for(const [key,item] of Object.entries(tools))select.add(new Option(item[1],key));
        select.value=id;
        select.onchange=()=>{
          const j=draft.indexOf(select.value);
          if(j!==-1)controls[j].value=draft[j]=draft[i];
          draft[i]=select.value;
        };
        body.append(select);return select;
      });
      const note=make('p');
      body.append(note,button('Сохранить',()=>{
        if(!authorized||viewer)return;
        try{localStorage.setItem(ownerKey,JSON.stringify(draft))}catch{note.textContent='Не удалось сохранить настройки';return}
        slots=draft;overlay.close();paintDesk();
      },'primary'));
    }
    function paintDesk(){
      desk.replaceChildren();
      delete root.dataset.desk;
      if(app.parentNode!==columns)columns.append(app);
      connectionRow.style.display=historyRow.style.display='';
      if(!authorized)return;
      const n=history.state?.clubGroup,group=Number.isInteger(n)&&groups[n];
      root.dataset.desk=viewer?'viewer':group?'group':'home';
      const toggle=entry('eye','Режим зрителя','',()=>{viewer=!viewer;paintDesk()});
      toggle.setAttribute('role','switch');toggle.setAttribute('aria-checked',String(viewer));
      toggle.lastChild.replaceWith(make('span','','desk-switch'));
      if(viewer){desk.append(toggle);return}
      if(group){
        desk.append(button('‹  '+group[1],()=>history.back(),'desk-back'));
        for(const id of group[4]){
          const [mark,name,caption,run]=tools[id];
          desk.append(entry(mark,['studio','mediaStudio'].includes(id)?'NoName '+name:name,caption,()=>openTool(id),run?null:make('small','Android')));
        }
        if(n===5){
          connectionRow.style.display=historyRow.style.display='none';
          desk.append(app);
        }
        else if(columns.parentNode!==root)root.insertBefore(columns,desk);
        return;
      }
      root.insertBefore(columns,desk);
      const heading=make('div','','desk-head');
      heading.append(make('h2','Быстрые действия'),button('Настроить',editSlots));
      desk.append(entry('person','Администратор','Аккаунт активен',()=>account.openProfile()),heading);
      function tile([mark,name,detail],color,go,badge){
        const b=button('',go,'desk-tile');
        b.style.setProperty('--tone',color);
        b.append(glyph(mark),glyph('next'),make('strong',name),make('span',detail));
        if(name==='Администрирование'){
          const title=b.querySelector('strong');
          title.replaceChildren('Администри',make('wbr'),'рование');
        }
        if(badge)b.append(make('small',badge));
        return b;
      }
      const quick=make('div','','desk-grid desk-quick'),grid=make('div','','desk-grid');
      slots.forEach((key,i)=>quick.append(tile(tools[key],['#FF858D','#72AFFF','#59D99B','#E6BD71'][i],()=>openTool(key))));
      groups.forEach((g,i)=>grid.append(tile(g,g[3],()=>{
        if(g[4].length===1)return openTool(g[4][0]);
        history.pushState({...history.state,clubGroup:i},'',location.href);paintDesk();desk.scrollIntoView();
      },i===1?notice:'')));
      desk.append(quick,make('h2','Управление'),grid,toggle);
    }
    global.addEventListener('popstate',paintDesk);
    global.NoNameDashboard={set(data){
      const was=authorized;
      authorized=data.admin===true;
      if(!authorized){
        if(was)overlay?.close();
        viewer=false;ownerKey=null;
        if(columns.parentNode!==root)root.insertBefore(columns,desk);
      }else{
        const key='noname.admin.quick.v1.'+(account.snapshot().id||'local');
        if(key!==ownerKey){
          ownerKey=key;slots=['newMatch','studio','finance','broadcast'];
          try{
            const saved=JSON.parse(localStorage.getItem(key));
            if(Array.isArray(saved)&&saved.length===4&&new Set(saved).size===4&&saved.every(id=>Object.hasOwn(tools,id)))slots=saved;
          }catch{}
        }
        notice=data.polls.some(p=>p.state==='active'&&Date.parse(p.ends)>Date.now())?'Идёт голосование':'';
      }
      paintDesk();
    }};
    document.addEventListener('noname-club-identity',render);
    document.addEventListener('noname-club-count',()=>{
      const count=account.snapshot().unread;
      const row=settings.querySelector('button');
      if(!row)return;
      row.querySelector('.pc-unread')?.remove();
      if(count)row.insertBefore(make('span',String(count),'pc-unread'),row.lastElementChild);
    });
    render();
  }

  global.NoNamePersonalCenter={mount};
})(globalThis);
