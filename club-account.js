(function (global) {
  'use strict';
  const sessionKey = 'noname.club.session.v1';
  const accountStatus = {
    active:'Аккаунт активен',email_pending:'Ожидает подтверждения почты',pending:'Ожидает одобрения',
    rejected:'Отклонён',blocked:'Заблокирован',unlinked:'Привязка снята',detached:'Привязка снята',
  };
  const errors = {
    invalid_credentials:'Проверь e-mail и пароль.', email_not_confirmed:'Подтверди e-mail по ссылке из письма.',
    use_android:'Для входа администратора используй Android-приложение.',
    weak_password:'Выбери более надёжный пароль.',same_password:'Новый пароль должен отличаться от текущего.',
    invalid_current_password:'Проверь текущий пароль.',session:'Сессия истекла. Войди снова.',
    over_email_send_rate_limit:'Слишком много попыток. Попробуй позже.',over_request_rate_limit:'Слишком много попыток. Попробуй позже.',
    otp_expired:'Срок действия ссылки истёк. Запроси новое письмо.',
    flow_state_not_found:'Запроси новую ссылку и открой её в том же браузере.',
    forbidden:'Доступ для этого аккаунта ограничен.',
    feedback_limit:'Достигнут лимит обращений. Попробуй позже.',
    feedback_conflict:'Это обращение уже принято с другим текстом. Открой новую форму, если нужно отправить дополнение.',
  };
  const preferences = [
    ['team_results','Результаты команды'],['personal_results','Личная статистика'],['rating_changes','Изменения рейтинга'],
    ['achievements','Достижения'],['announcements','Сообщения команды'],['new_videos','Новые видео'],
    ['missed_video_push','Видео моих нереализованных моментов'],
  ];
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
  const base64 = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  const make = (name, value, css) => {
    const node = document.createElement(name);
    if (value) node.textContent = value;
    if (css) node.className = css;
    return node;
  };
  const button = (label, action) => {
    const node = make('button',label);
    node.type='button';
    node.addEventListener('click',action);
    return node;
  };
  function readSession(){
    try { return JSON.parse(localStorage.getItem(sessionKey)); }
    catch { return null; }
  }
  function saveSession(value){
    try {
      if(value) localStorage.setItem(sessionKey,JSON.stringify(value));
      else localStorage.removeItem(sessionKey);
    } catch {}
  }
  function money(rubles) {
    return rubles===null?'Не указано':new Intl.NumberFormat('ru-RU').format(rubles)+' ₽';
  }
  async function challenge(type) {
    const verifier=base64(crypto.getRandomValues(new Uint8Array(32)));
    localStorage.setItem('noname.club.code.'+type,JSON.stringify({verifier,at:Date.now()}));
    return base64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
  }
  function mount({base,key,openProfile,applyPreferences}){
    const profileButton=document.getElementById('clubAccountOpen');
    const bell=document.getElementById('clubBell');
    const badge=document.getElementById('clubUnread');
    const endpoint=base+'/functions/v1/club-web-account';
    let session=readSession(), own=null, revision=0, activeDialog, refreshJob, returnRoute;
    let lastPoll=0, polling=false, pollAgain=false, unread=0;
    let profileState=session?'loading':'guest', limitedStatus='';
    const identityChanged=()=>document.dispatchEvent(new CustomEvent('noname-club-identity'));
    let shared={};
    const saving=new Set();
    const preferenceStatus=document.getElementById('clubPreferenceStatus');
    try{localStorage.removeItem('noname_public_viewer_auth_v1');}catch{}

    async function fetchAction(action, values) {
      const res=await fetch(endpoint,{
        method:'POST',headers:{apikey:key,'content-type':'application/json'},cache:'no-store',credentials:'omit',
        body:JSON.stringify({action,...values}),signal:AbortSignal.timeout(14000),
      });
      const data=await res.json();
      if(!res.ok) throw Object.assign(new Error(errors[data.code]||'Действие недоступно. Проверь соединение и попробуй ещё раз.'),{code:data.code,status:res.status});
      return data;
    }
    function deactivatePrevious(value){
      if(session && (!value || value.logicalId!==session.logicalId)){
        void global.NoNameClubWebPush?.disconnect().catch(()=>{});
      }
    }
    const adopt = value => { deactivatePrevious(value); session=value; saveSession(value); };
    const readFresh = async () => {
      if(!session) throw new Error(errors.session);
      if(session.expires_at>Date.now()/1000+60)return session.session;
      if(!refreshJob){
        const generation=revision;
        const refresh=async()=>{
          const shared=readSession();
          if(shared&&shared.expires_at>Date.now()/1000+60){
            if(generation!==revision)throw new Error(errors.session);
            session=shared;
            return shared.session;
          }
          const next=await fetchAction('refresh',{session:session.session});
          if(generation!==revision)throw new Error(errors.session);
          adopt({...next,logicalId:session.logicalId});
          return next.session;
        };
        refreshJob=(navigator.locks?navigator.locks.request('noname-club-auth',refresh):refresh()).finally(()=>{refreshJob=null;});
      }
      return refreshJob;
    };
    async function privateRequest(action, values={}){
      const generation=revision;
      try{
        const token=await readFresh();
        const value=await fetchAction(action,{...values,session:token});
        if(generation!==revision)throw new Error(errors.session);
        return value;
      }catch(error){
        if(error.status===401&&generation===revision)reset();
        throw error;
      }
    }
    const dismissReadPush=id=>{void global.NoNameClubWebPush?.dismissRead(privateRequest,id).catch(()=>{});};
    function renderBadge(count){
      badge.textContent=count>0?String(count):'';
      bell.setAttribute('aria-label',count>0?'Уведомления '+count:'Уведомления');
      bell.classList.toggle('hidden',!own);
      const next=own&&Number.isInteger(count)&&count>0?count:0;
      if(next!==unread){unread=next;document.dispatchEvent(new Event('noname-club-count'));}
    }
    function reset(){
      revision++;
      own=null;
      profileState='guest';limitedStatus='';
      clearShared();
      returnRoute=undefined;
      lastPoll=0;
      adopt(null);
      renderBadge(0);
      document.querySelectorAll('[data-club-private]').forEach(node=>node.replaceChildren());
      activeDialog?.close();
      identityChanged();
    }
    function renderShared(){
      applyPreferences(shared.home?.revision>0?shared.home.value:null,own?(shared.favorite?.value??null):undefined,
        own?.account.player_id??null);
    }
    function clearShared(){shared={};saving.clear();preferenceStatus.hidden=true;preferenceStatus.textContent='';renderShared();}
    async function readShared(){
      const current=shared, player=own?.account.player_id;
      if(!player)return;
      const reads=await Promise.allSettled(['home','favorite'].map(async name=>{
        const previous=current[name];
        const {result}=await privateRequest('player_preference',{key:name});
        if(own?.account.player_id===player&&shared===current&&!saving.has(name)&&current[name]===previous)current[name]=result;
      }));
      if(reads.some(item=>item.status==='fulfilled')&&shared===current)renderShared();
    }
    async function writeShared(name,value){
      const current=shared, previous=current[name];
      if(!own||!previous||!Number.isInteger(previous.revision)||saving.has(name))throw new Error('Настройки ещё загружаются. Попробуй снова.');
      saving.add(name);
      try{
        const {result}=await privateRequest('player_preference',{key:name,revision:previous.revision,value});
        if(shared!==current)return;
        current[name]=result;
        renderShared();
        if(result.conflict)throw new Error('Настройка изменилась на другом устройстве. Проверь актуальное значение.');
      }finally{if(shared===current)saving.delete(name);}
    }
    function showHomeSettings(){
      const body=dialog('Настройки главной');
      const items=make('div');body.append(items);
      const note=make('p','','status');note.setAttribute('role','status');body.append(note);
      function render(){
        const blocks=shared.home?.value??global.NoNameHome.defaults;
        const order=[...global.NoNameHome.blocks].sort(([left],[right])=>{
          const pos=name=>blocks.includes(name)?blocks.indexOf(name):blocks.length;
          return pos(left)-pos(right);
        });
        items.replaceChildren(...order.map(([name,label])=>{
          const row=make('div','','club-links');
          const enabled=blocks.includes(name);
          const visible=order.map(([key])=>key).filter(key=>blocks.includes(key));
          const neighbor=visible[visible.indexOf(name)-1];
          const chooser=button((enabled?'✓ ':'')+label,()=>save(enabled?blocks.filter(key=>key!==name):[...blocks,name]));
          chooser.setAttribute('aria-pressed',String(enabled));
          row.append(chooser);
          if(enabled&&neighbor){
            const move=button('Поднять',()=>save(blocks.map(key=>key===name?neighbor:key===neighbor?name:key)));
            move.setAttribute('aria-label','Поднять блок «'+label+'»');
            row.append(move);
          }
          return row;
        }));
      }
      const restore=button('Восстановить стандартные настройки',()=>save([...global.NoNameHome.defaults]));
      body.append(restore);
      async function save(next){
        restore.disabled=true;
        items.querySelectorAll('button').forEach(button=>{button.disabled=true;});
        try{await writeShared('home',next);note.textContent='Сохранено.';}
        catch(error){note.textContent=error.message;}
        finally{restore.disabled=false;render();}
      }
      void readShared().then(render);
    }
    function dialog(title, variant='') {
      activeDialog?.close();
      const node=make('dialog','', 'club-dialog '+variant);
      const body=make('div','','club-dialog-content');
      const top=make('div','','club-dialog-top');
      const heading=make('h2',title);
      heading.id='club-dialog-title';
      node.setAttribute('aria-labelledby',heading.id);
      const close=button('',()=>node.close());
      close.className='club-dialog-close';
      close.setAttribute('aria-label','Закрыть');
      close.innerHTML=NoNamePresentation.icon('close');
      top.append(heading,close);
      body.append(top);
      node.append(body);
      document.body.append(node);
      activeDialog=node;
      node.addEventListener('close',()=>{if(activeDialog===node)activeDialog=null;node.remove();},{once:true});
      node.showModal();
      return body;
    }
    function field(name,label,type='text',autocomplete='off') {
      const wrap=make('label',label);
      const row=make('div','','club-field-row');
      const input=make('input');
      Object.assign(input,{name,type,autocomplete,required:true});
      input.setAttribute('aria-label',label);
      row.append(input);
      if(type==='password') {
        const toggle=button('Показать',()=>{
          const show=input.type==='password';
          input.type=show?'text':'password';
          toggle.textContent=show?'Скрыть':'Показать';
          toggle.setAttribute('aria-pressed',String(show));
        });
        toggle.setAttribute('aria-label','Показать или скрыть '+label.toLowerCase());
        row.append(toggle);
      }
      wrap.append(row);
      return {wrap,input};
    }
    function form(body,fields,label,send){
      const el=make('form','','club-form');
      const submit=make('button',label,'primary');
      submit.type='submit';
      const notice=make('p','','status');
      notice.setAttribute('role','status');
      el.append(...fields,submit,notice);
      body.append(el);
      el.addEventListener('input',()=>{el.dataset.dirty='true';});
      el.addEventListener('submit',async e=>{
        e.preventDefault();
        if(submit.disabled)return;
        submit.disabled=true;
        notice.textContent='Подключение…';
        try {
          notice.textContent=await send(Object.fromEntries(new FormData(el)))??'';
          el.dataset.dirty='false';
        }catch(error){notice.textContent=error.message||'Попробуй ещё раз.';}
        finally{submit.disabled=false;}
      });
    }
    function openLogin(mode='signin'){
      const titles={signin:'Вход',signup:'Регистрация футболиста',recover:'Восстановление пароля',resend:'Подтверждение e-mail'};
      const body=dialog(titles[mode]);
      const email=field('email','E-mail','email','email');
      const pass=field('password','Пароль','password',mode==='signin'?'current-password':'new-password');
      const repeat=field('repeat','Подтверждение пароля','password','new-password');
      if(mode==='signup') {
        const wrap=make('label','Выбери себя');
        const select=make('select');
        select.name='player';select.required=true;
        const placeholder=make('option','Загрузка футболистов…');
        placeholder.value='';select.append(placeholder);wrap.append(select);
        form(body,[wrap,email.wrap,pass.wrap,repeat.wrap],'Зарегистрироваться',async values=>{
          if(values.password!==values.repeat)throw new Error('Пароли должны совпадать.');
          await fetchAction('signup',{...values,challenge:await challenge('confirm')});
          return 'Если регистрация доступна, на этот e-mail придёт письмо с подтверждением.';
        });
        void fetch(base+'/rest/v1/rpc/mobile_signup_players',{method:'POST',headers:{apikey:key,'content-type':'application/json'},body:'{}',cache:'no-store'})
          .then(async r=>{if(!r.ok)throw new Error();return r.json();})
          .then(players=>{placeholder.textContent='Выбрать футболиста';for(const p of players){const opt=make('option',p.name);opt.value=p.id;select.append(opt);}})
          .catch(()=>{placeholder.textContent='Список недоступен. Открой форму заново.';});
      } else if(mode==='signin') {
        form(body,[email.wrap,pass.wrap],'Войти',async values=>{
          const signed=await fetchAction('signin',values);
          if(!body.isConnected)return;
          revision++;
          own=null;profileState='loading';renderBadge(0);identityChanged();
          adopt({...signed,logicalId:crypto.randomUUID()});
          await loadCabinet(true);
          if(returnRoute&&own){
            const target=returnRoute;
            returnRoute=undefined;
            await inbox(target);
          }
        });
      } else {
        form(body,[email.wrap],'Отправить письмо',async values=>{
          await fetchAction(mode,mode==='recover'?{email:values.email,challenge:await challenge('recovery')}:values);
          return 'Если для этого адреса доступно письмо, оно будет отправлено.';
        });
      }
      const links=make('div','','club-links');
      for(const [key,label] of [['signin','Вход'],['signup','Зарегистрироваться'],['recover','Восстановить пароль'],['resend','Отправить подтверждение ещё раз']]){
        if(key!==mode)links.append(button(label,()=>openLogin(key)));
      }
      body.append(links);
    }
    async function loadCabinet(open=false){
      if(!session){if(open)openLogin();return;}
      const generation=revision;
      const pending=open?dialog('Личный кабинет','club-cabinet'):null;
      if(pending)pending.insertAdjacentHTML('beforeend',NoNamePresentation.skeleton('Загрузка личного кабинета','cabinet'));
      try{
        const value=await privateRequest('profile');
        if(generation!==revision)return;
        own=value.account?.status==='active'&&value.account.player_id?value:null;
        profileState=own?'active':'limited';
        limitedStatus=accountStatus[value.account?.status==='active'&&!own?'unlinked':value.account?.status]||'Доступ ограничен';
        if(!own)renderBadge(0);
        if(pending?.closest('dialog')?.open)showCabinet(value,pending);
        if(own){
          void poll(true);
          void readShared();
          dismissReadPush();
          void global.NoNameClubWebPush?.reconcile(privateRequest).catch(()=>{});
        }else clearShared();
        identityChanged();
      }catch(error){
        if(generation!==revision)return;
        own=null;
        profileState=session?'unavailable':'guest';
        clearShared();
        renderBadge(0);
        identityChanged();
        if(!pending?.closest('dialog')?.open)return;
        if(!session)openLogin();
        else{
          pending.querySelector('.premium-loading')?.remove();
          pending.append(make('p',error.message),button('Повторить',()=>{void loadCabinet(true);}));
        }
      }
    }
    function showCabinet(value,body) {
      body.querySelector('.premium-loading')?.remove();
      const profile=value.account;
      const hero=make('section','','club-player-hero');
      const portrait=make('div','','club-avatar');
      if(own&&/^https:\/\//.test(profile?.photo||'')){
        const photo=make('img','','club-portrait');photo.alt='';photo.src=profile.photo;portrait.append(photo);
      }else portrait.innerHTML=NoNamePresentation.icon('person');
      const identity=make('div','','club-player-identity');
      identity.append(make('h3',own?.account.player_name||'Футболист NoName'));
      if(own?.account.player_name)identity.append(make('p','Футболист NoName','muted'));
      identity.append(make('p',(own?accountStatus.active:limitedStatus),'club-player-status'+(own?' is-active':'')));
      hero.append(portrait,identity);
      body.append(hero);
      const sectionLink=(label,key,action,style,chevron=false)=>{
        const control=button('',action);
        control.className=style;
        control.innerHTML=NoNamePresentation.icon(key);
        control.append(make('span',label));
        if(chevron)control.insertAdjacentHTML('beforeend',NoNamePresentation.icon('next'));
        return control;
      };
      if(own){
        hero.append(debtElement(own.debt?.rubles??null));
        const links=make('div','','club-cabinet-grid');
        for(const [tab,label,key] of [['stats','Моя статистика','chart'],['matches','Мои матчи','ball'],
          ['awards','Мои достижения','trophy'],['video','Моя видеотека','video']]){
          links.append(sectionLink(label,key,()=>{
            activeDialog?.close();openProfile(profile.player_id);
            document.querySelector('[data-profile-tab="'+tab+'"]')?.click();
          },'club-cabinet-tile'));
        }
        const settingsList=make('div','','club-cabinet-settings');
        for(const [label,key,action] of [
          ['Центр уведомлений','bell',()=>void inbox()],['Настройки уведомлений','settings',()=>void settings()],
          ['Настройки главной','home',showHomeSettings],['Настройки аккаунта','person',()=>accountSettings()],
        ])settingsList.append(sectionLink(label,key,action,'club-cabinet-setting',true));
        body.append(links,settingsList);
        const pushOffer=make('div');body.append(pushOffer);
        void Promise.resolve().then(()=>global.NoNameClubWebPush?.offer(pushOffer,privateRequest)).catch(()=>pushOffer.remove());
      }else if(profile?.status==='email_pending')body.append(button('Отправить подтверждение ещё раз',()=>openLogin('resend')));
      body.append(sectionLink('Выйти из аккаунта','leave',()=>void signOut(body),'club-cabinet-logout'));
    }
    async function signOut(body){
      let token;
      try{token=await readFresh();}catch{}
      if(token){
        try{
          await global.NoNameClubWebPush?.disconnect(privateRequest);
          await fetchAction('signout',{session:token});
        }catch(error){
          if(error.status!==401){body.append(make('p','Не удалось завершить сеанс. Попробуй ещё раз.'));return;}
        }
      }
      reset();
    }
    function debtElement(rubles) {
      const row=make('p','','club-debt');
      const label=make('span','Задолженность','club-debt-label');
      label.insertAdjacentHTML('afterbegin',NoNamePresentation.icon('wallet'));
      row.append(label,
        make('strong',money(rubles),rubles===null?'club-neutral':rubles===0?'club-positive':'club-negative'));
      return row;
    }
    function accountSettings(recover=false) {
      const body=dialog(recover?'Новый пароль':'Настройки аккаунта');
      if(!recover&&own)body.append(make('p',accountStatus.active,'club-player-status is-active'));
      if(!recover&&own?.email)body.append(make('p','E-mail · '+own.email,'club-settings-email'));
      const fields=[field('password','Новый пароль','password','new-password'),field('repeat','Подтверждение пароля','password','new-password')];
      if(!recover)fields.unshift(field('current','Текущий пароль','password','current-password'));
      form(body,fields.map(x=>x.wrap),'Сохранить пароль',async values=>{
        if(values.password!==values.repeat)throw new Error('Пароли должны совпадать.');
        await privateRequest('password',values);
        return 'Пароль сохранён.';
      });
      if(recover)return;
      form(body,[field('email','Новый e-mail','email','email').wrap],'Изменить e-mail',async values=>{
        await privateRequest('email',{...values,challenge:await challenge('email')});
        return 'Подтверди изменение по письму.';
      });
      body.append(button('Выйти из аккаунта',()=>void signOut(body)));
      body.append(button('Удалить аккаунт',()=>{
        const confirmation=dialog('Удалить аккаунт');
        confirmation.append(make('p','Доступ к личному кабинету будет закрыт. Футбольная статистика сохраняется.'));
        form(confirmation,[field('password','Текущий пароль','password','current-password').wrap],'Подтвердить удаление',async values=>{
          await privateRequest('delete',values);
          await global.NoNameClubWebPush?.disconnect(privateRequest);
          reset();
        });
      }));
    }
    async function poll(force=false){
      if(!own||document.hidden||(!force&&Date.now()-lastPoll<30000))return;
      if(polling){if(force)pollAgain=true;return;}
      lastPoll=Date.now();polling=true;
      try{const value=await privateRequest('notifications',{operation:'count'});renderBadge(value.result);}
      catch{if(session&&own)void loadCabinet();}
      finally{
        polling=false;
        if(pollAgain){pollAgain=false;void poll(true);}
      }
    }
    async function inbox(id){
      if(!session||!own){
        if(id&&uuid.test(id))returnRoute=id;
        openLogin();
        return;
      }
      const body=dialog('Уведомления');
      const panel=body.closest('dialog');
      const list=make('div','','club-notices');
      const opening=new Map();
      const cards=new Map();
      const timers=new Map();
      const visible=()=>panel.open&&activeDialog===panel&&!document.hidden;
      let generation=0;

      function markRead(notice,row){
        if(notice.read_at)return Promise.resolve(notice);
        if(!opening.has(notice.id)){
          const task=privateRequest('notifications',{operation:'open',id:notice.id}).then(({result})=>{
            const read=result?.[0];
            if(read?.read_at){
              notice.read_at=read.read_at;
              row.classList.remove('unread');
              observer.unobserve(row.firstElementChild);
              dismissReadPush(read.id);
              void poll(true);
            }
            return read;
          }).finally(()=>opening.delete(notice.id));
          opening.set(notice.id,task);
        }
        return opening.get(notice.id);
      }
      const observer=new IntersectionObserver(entries=>{
        for(const entry of entries){
          const heading=entry.target;
          const row=heading.parentElement;
          clearTimeout(timers.get(row));
          timers.delete(row);
          if(!visible()||entry.intersectionRatio<1)continue;
          const notice=cards.get(heading);
          if(!notice)continue;
          timers.set(row,setTimeout(async()=>{
            timers.delete(row);
            if(!visible()||!row.isConnected)return;
            try{
              const read=await markRead(notice,row);
              if(id===notice.id&&visible()){
                id=undefined;
                if(read)openNotice(read.route);
              }
            }catch{
              // A visible card can be retried after scrolling back or returning to the tab.
            }
          },450));
        }
      },{root:panel,rootMargin:'0px 0px -24px 0px',threshold:1});
      const observe=()=>{
        observer.disconnect();
        timers.forEach(clearTimeout);
        timers.clear();
        if(visible())for(const [heading,notice] of cards){
          if(heading.isConnected&&(!notice.read_at||id===notice.id))observer.observe(heading);
        }
      };
      document.addEventListener('visibilitychange',observe);
      panel.addEventListener('close',()=>{
        observe();
        document.removeEventListener('visibilitychange',observe);
      },{once:true});
      const load=async()=>{
        const request=++generation;
        cards.clear();
        observe();
        list.innerHTML=NoNamePresentation.skeleton('Загрузка уведомлений');
        try {
          const value=await privateRequest('notifications',{operation:id?'peek':'list',id});
          if(!panel.open||request!==generation)return;
          if(!value.result.length){list.innerHTML=NoNamePresentation.empty('bell',id?'Уведомление недоступно':'Уведомлений пока нет');return;}
          list.replaceChildren(...value.result.map(notice=>{
            const row=make('article','',notice.read_at?'club-notice':'club-notice unread');
            const heading=make('h3',notice.title);
            cards.set(heading,notice);
            row.append(heading,make('p',notice.body),make('small',new Date(notice.created_at).toLocaleString('ru-RU')));
            if(notice.route?.type!=='message')row.append(button('Открыть',async()=>{
              try{
                const read=await markRead(notice,row);
                if(visible()&&read)openNotice(read.route);
              }catch(error){row.append(make('p',error.message));}
            }));
            return row;
          }));
          observe();
        }catch(error){
          if(panel.open&&request===generation)list.replaceChildren(make('p',error.message),button('Повторить',()=>{void load();}));
        }
      };
      const readAll=button('Прочитать все',async()=>{
        id=undefined;
        try{
          await privateRequest('notifications',{operation:'read_all'});
          dismissReadPush();
          void load();
          void poll(true);
        }
        catch(error){list.prepend(make('p',error.message));}
      });
      if(id)body.append(button('Все уведомления',event=>{
        event.currentTarget.remove();
        id=undefined;
        readAll.hidden=false;
        void load();
      }));
      readAll.hidden=!!id;
      body.append(button('Настройки уведомлений',()=>void settings()),readAll,list);
      await load();
    }
    function openNotice(route){
      if(!route)return false;
      if(route.type==='account'){
        accountSettings();
        return true;
      }
      const url=new URL(location.pathname,location.origin);
      if(route.type==='video'&&uuid.test(route.target_id))url.searchParams.set('video',route.target_id);
      else if(['match','match_player','match_videos'].includes(route.type)&&uuid.test(route.match_id)){
        url.searchParams.set('match',route.match_id);
        if(route.type==='match_player')url.searchParams.set('view','players');
        if(route.type==='match_videos')url.searchParams.set('view','videos');
      }else if(['rating','achievements','player_videos'].includes(route.type)&&route.player_id===own?.account.player_id){
        url.searchParams.set('player',route.player_id);
        url.searchParams.set('view',{rating:'rating',achievements:'awards',player_videos:'video'}[route.type]);
      }else return false;
      if(typeof route.season_id==='string'&&/^[\w-]{1,100}$/.test(route.season_id))url.searchParams.set('season',route.season_id);
      location.assign(url.href);
      return true;
    }
    async function settings(){
      const body=dialog('Настройки уведомлений');
      try {
        const {result}=await privateRequest('notifications',{operation:'preferences'});
        for(const [key,title] of preferences){
          const label=make('label',title,'club-check');
          const control=make('input');control.type='checkbox';control.checked=!!result[key];label.prepend(control);
          control.addEventListener('change',async()=>{
            const chosen=control.checked;
            control.disabled=true;
            try{await privateRequest('notifications',{operation:'preferences',key,value:chosen});}
            catch(error){control.checked=!chosen;label.append(make('small',error.message));}
            finally{control.disabled=false;}
          });
          body.append(label);
        }
        await global.NoNameClubWebPush?.settings(body,privateRequest);
      }catch(error){body.append(make('p',error.message));}
    }
    function decorate(event){
      const {player,root}=event.detail||{};
      if(!root)return;
      root.replaceChildren();
      if(own?.account.player_id===player)root.append(debtElement(own.debt?.rubles??null));
    }
    document.addEventListener('noname-public-profile',decorate);
    document.addEventListener('noname-club-identity',()=>{
      const root=document.querySelector('[data-club-private]');
      if(root)decorate({detail:{player:root.dataset.clubPrivate,root}});
    });
    profileButton.addEventListener('click',()=>{void loadCabinet(true);});
    bell.addEventListener('click',()=>{void inbox();});
    window.addEventListener('focus',()=>{if(session){void loadCabinet();void poll();}});
    window.addEventListener('online',()=>{if(session)void loadCabinet();});
    window.addEventListener('offline',()=>{
      own=null;profileState=session?'unavailable':'guest';renderBadge(0);
      clearShared();
      document.dispatchEvent(new CustomEvent('noname-club-identity'));
      if(activeDialog?.querySelector('.club-debt,.club-notices'))activeDialog.close();
    });
    document.addEventListener('visibilitychange',()=>{if(!document.hidden){void loadCabinet();void poll();}});
    window.setInterval(()=>{if(own)void poll();},45000);
    window.addEventListener('storage',e=>{
      if(e.key!==sessionKey)return;
      if(!e.newValue){reset();document.dispatchEvent(new CustomEvent('noname-club-identity'));return;}
      const next=readSession();
      if(next?.logicalId && next.logicalId===session?.logicalId){session=next;return;}
      deactivatePrevious(next);
      session=next;own=null;profileState=session?'loading':'guest';revision++;clearShared();renderBadge(0);activeDialog?.close();identityChanged();void loadCabinet();
    });
    navigator.serviceWorker?.addEventListener('message',e=>{
      if(e.data?.type==='CLUB_NOTICE'){if(e.data.open&&uuid.test(e.data.id))void inbox(e.data.id);else void poll(true);}
    });
    const url=new URL(location.href);
    const noticeId=url.searchParams.get('notice');
    const type=url.searchParams.get('account'), code=url.searchParams.get('code');
    const authError=url.searchParams.has('error')||url.hash.includes('access_token=');
    for (const k of ['account','code','error','error_code','error_description']) url.searchParams.delete(k);
    if(url.hash.includes('access_token=')||url.hash.includes('error='))url.hash='';
    if(url.href!==location.href)history.replaceState(null,'',url.href);
    if(code&&['confirm','recovery','email'].includes(type)){
      void (async()=>{
        try{
          const storage='noname.club.code.'+type;
          const proof=JSON.parse(localStorage.getItem(storage));
          localStorage.removeItem(storage);
          if(!proof||Date.now()-proof.at>86400000)throw new Error(errors.flow_state_not_found);
          adopt({...await fetchAction('exchange',{type,code,verifier:proof.verifier}),logicalId:crypto.randomUUID()});
          if(type==='recovery')accountSettings(true);
          else await loadCabinet(true);
        }catch(error){dialog('Ссылка не принята').append(make('p',error.message),button('Вернуться ко входу',()=>openLogin()));}
      })();
    }else if(authError){
      dialog('Ссылка не принята').append(make('p','Запроси новую ссылку для входа или восстановления пароля.'),
        button('Вернуться ко входу',()=>openLogin()));
    }else if(noticeId&&uuid.test(noticeId)){
      void (async()=>{if(session)await loadCabinet();await inbox(noticeId);})();
    }else void loadCabinet();
    return {
      snapshot:()=>own?{state:'active',id:own.account.player_id,name:own.account.player_name,photo:own.account.photo,
        rubles:own.debt?.rubles??null,unread}:{state:profileState,status:limitedStatus},
      openProfile:()=>loadCabinet(true),
      openLogin,
      showHomeSettings,
      accountSettings:()=>{if(own)accountSettings();},
      inbox:()=>inbox(),
      feedback:payload=>session?privateRequest('feedback',payload):fetchAction('feedback',payload),
      updateFavorite(value){
      if(!own)return false;
      preferenceStatus.hidden=true;
      preferenceStatus.textContent='';
      void writeShared('favorite',value).catch(error=>{
        if(!own)return;
        renderShared();
        preferenceStatus.hidden=false;
        preferenceStatus.textContent=error.message;
      });
      return true;
    }};
  }
  global.NoNameClubAccount={mount};
})(globalThis);
