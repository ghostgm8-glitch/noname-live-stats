const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root=path.resolve(__dirname,'..');
const mime={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
const server=createServer(async (req,res)=>{
  const request=new URL(req.url,'http://127.0.0.1');
  const name=request.pathname==='/'?'/index.html':request.pathname;
  try{
    const data=await readFile(path.join(root,name));
    res.writeHead(200,{'content-type':mime[path.extname(name).slice(1)]||'application/octet-stream'}).end(data);
  }catch{res.writeHead(404).end();}
});

async function gatewayAuth(browser,home){
  const context=await browser.newContext({viewport:{width:393,height:852},serviceWorkers:'block'});
  try{
    const actions=[];
    const expiry=()=>Math.floor(Date.now()/1000)+3600;
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**',r=>r.abort('failed'));
    await context.route('https://functions.yandexcloud.net/**',route=>{
      const headers={'access-control-allow-origin':home,'access-control-expose-headers':'x-noname-gateway','x-noname-gateway':'3.3.26'};
      const req=route.request();
      if(req.method()==='GET')return route.fulfill({json:{target:true,status:200,version:'3.3.26'},headers});
      const packet=req.postDataJSON();
      if(packet.path!=='/functions/v1/club-web-account')return route.fulfill({json:[],headers});
      const body=JSON.parse(packet.body);actions.push(body);
      if(body.action==='signin')return route.fulfill({json:{session:'fixture-gateway-old',expires_at:expiry()},headers});
      if(body.action==='refresh'){
        assert.equal(body.session,'fixture-gateway-old');
        return route.fulfill({json:{session:'fixture-gateway-new',expires_at:expiry()},headers});
      }
      if(body.action==='profile')return route.fulfill({json:{account:{status:'active',player_id:'one',player_name:'Игрок NoName'},email:'fixture@example.invalid',debt:{player_id:'one',rubles:0}},headers});
      if(body.action==='signout')return route.fulfill({json:{ok:true},headers});
      if(body.action==='player_preference')return route.fulfill({json:{result:{value:null,revision:0}},headers});
      if(body.action==='notifications')return route.fulfill({json:{result:body.operation==='count'?0:[]},headers});
      return route.fulfill({json:{result:[]},headers});
    });
    const page=await context.newPage();
    await page.goto(home+'/');
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.invalid');
    await page.getByLabel('Пароль',{exact:true}).fill('fixture-password');
    await page.getByRole('button',{name:'Войти',exact:true}).click();
    await page.getByRole('dialog',{name:'Личный кабинет'}).getByText('Аккаунт активен',{exact:true}).waitFor();
    assert.equal(actions.filter(r=>r.action==='signin').length,1);
    assert.equal(await page.evaluate(()=>window.NoNameNetwork.status().id),'yc');
    await page.evaluate(()=>{
      const k='noname.club.session.v1',s=JSON.parse(localStorage.getItem(k));
      s.expires_at=1;localStorage.setItem(k,JSON.stringify(s));
    });
    await page.reload();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('noname.club.session.v1'))?.session==='fixture-gateway-new');
    assert.equal(actions.filter(r=>r.action==='refresh').length,1);
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByRole('dialog',{name:'Личный кабинет'}).getByText('Аккаунт активен',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
    await page.waitForFunction(()=>localStorage.getItem('noname.club.session.v1')===null);
    assert.deepEqual(actions.filter(r=>r.action==='signout').map(r=>r.session),['fixture-gateway-new']);
    console.log('PASS real Web account UI signin, single refresh and signout with direct route blocked and simulated Yandex gateway');
  }finally{await context.close()}
}


async function candidateDiagnostic(browser){
  const site='https://noname-stats.ru';
  const context=await browser.newContext({serviceWorkers:'block'});
  try{
    await context.addInitScript(()=>localStorage.setItem('noname.club.session.v1','existing-pwa-fixture'));
    await context.route(site+'/**',async route=>{
      const file=new URL(route.request().url()).pathname.slice(1);
      if(!['yc-session.html','yc-session.js','connection.css'].includes(file))return route.abort();
      return route.fulfill({body:await readFile(path.join(root,file)),contentType:mime[path.extname(file).slice(1)]});
    });
    let version='3.3.26',refreshFailure=false;
    const calls=[];
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**',r=>r.abort('failed'));
    await context.route('https://functions.yandexcloud.net/**',route=>{
      const headers={'access-control-allow-origin':site,'access-control-expose-headers':'x-noname-gateway','x-noname-gateway':version};
      const req=route.request();
      assert.equal(new URL(req.url()).searchParams.get('tag'),'candidate');
      if(req.method()==='GET')return route.fulfill({json:{target:true,status:200,version},headers});
      const packet=req.postDataJSON();
      assert.equal(packet.path,'/functions/v1/club-web-account');
      const body=JSON.parse(packet.body);calls.push(body);
      const expires_at=Math.floor(Date.now()/1000)+3600;
      if(body.action==='signin')return route.fulfill({json:{session:'test-sealed-old',expires_at},headers});
      if(body.action==='profile')return route.fulfill({json:{account:{status:'active',player_id:'fixture'}},headers});
      if(body.action==='refresh')return refreshFailure?route.abort('failed'):route.fulfill({json:{session:'test-sealed-new',expires_at},headers});
      if(body.action==='player_preference')return route.fulfill({json:{result:{revision:1}},headers});
      if(body.action==='signout')return route.fulfill({json:{ok:true},headers});
      throw Error('Unexpected candidate diagnostic action');
    });
    const page=await context.newPage();
    await page.goto(site+'/yc-session.html');
    const start=async()=>{
      await page.getByLabel('E-mail тестового аккаунта',{exact:true}).fill('fixture@example.invalid');
      await page.getByLabel('Пароль тестового аккаунта',{exact:true}).fill('fixture-password');
      await page.getByRole('button',{name:'Проверить вход и выход'}).click();
      await page.locator('#yc-auth-status').getByText(/Все этапы пройдены|Проверка не завершена/).waitFor();
      assert.equal(await page.locator('#yc-auth-password').inputValue(),'');
      assert.equal(await page.evaluate(()=>localStorage.getItem('noname.club.session.v1')),'existing-pwa-fixture');
    };
    await start();
    assert.match(await page.locator('#yc-auth-status').innerText(),/Все этапы пройдены/);
    assert.deepEqual(calls.map(x=>x.action),['signin','profile','refresh','player_preference','signout']);
    assert.equal(calls.at(-1).session,'test-sealed-new');
    assert.equal(await page.getByText('test-sealed-new',{exact:false}).count(),0);
    calls.length=0;version='3.3.25';
    await start();
    assert.match(await page.locator('#yc-auth-health').innerText(),/Версия шлюза не подтверждена/);
    assert.equal(calls.length,0);
    calls.length=0;version='3.3.26';refreshFailure=true;
    await start();
    assert.match(await page.locator('#yc-auth-status').innerText(),/Проверка не завершена. Тестовая сессия закрыта/);
    assert.deepEqual(calls.map(x=>x.action),['signin','profile','refresh','signout']);
    assert.equal(calls.at(-1).session,'test-sealed-old');
    console.log('PASS candidate diagnostic isolated session, version gate, refresh no replay and cleanup');
  }finally{await context.close()}
}

async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const home='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.HIGHLIGHTS_CHROMIUM||undefined,args:['--no-sandbox']});
  try{
    const context=await browser.newContext({viewport:{width:393,height:852}});
    await context.addInitScript(()=>{
      const nativeSetTimeout=window.setTimeout.bind(window);
      window.setTimeout=(callback,delay,...args)=>nativeSetTimeout(callback,delay===15000?250:delay,...args);
      Object.defineProperty(Notification,'permission',{get:()=> 'granted'});
      PushManager.prototype.subscribe=()=>new Promise(()=>{});
      window.presentedNotificationTags=new Set();
      ServiceWorkerRegistration.prototype.getNotifications=async ({tag}={})=>
        [...window.presentedNotificationTags].filter(candidate=>!tag||tag===candidate).map(tag=>({
          tag,close:()=>window.presentedNotificationTags.delete(tag),
        }));
    });
    const requests=[];
    const noticeId='c94cca58-2e6f-4f48-a7f9-e379bc118f23';
    const matchId='4c13b70f-7198-5ad6-9d0a-a2c97ee81ff5';
    const sentAt='2026-10-10T18:00:00Z';
    let notices=[{id:noticeId,title:'Статистика матча',body:'Итоги уже доступны.',created_at:sentAt,read_at:null,
      route:{type:'match_player',match_id:matchId,season_id:'autumn_2026'}}];
    let homePreference={value:['last','myProfile','season','form'],revision:2};
    let showSeason=false;
    let accountStatus='active';
    let accountDebt=2000;
    let failExchange=false;
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**', route=>{
      const request=route.request(), uri=new URL(request.url());
      const headers={'access-control-allow-origin':home,'access-control-allow-headers':'apikey, content-type',
        'access-control-allow-methods':'GET, POST, OPTIONS'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(uri.pathname.endsWith('/club-web-account')){
        const body=request.postDataJSON();
        requests.push(body);
        if(body.action==='exchange'){
          return route.fulfill(failExchange?{status:503,json:{code:'unavailable'},headers}:
            {json:{session:'sealed-fixture',expires_at:Math.floor(Date.now()/1000)+3600},headers});
        }
        if(body.action==='player_preference'){
          if(body.key!=='home')return route.fulfill({json:{result:{value:null,revision:0}},headers});
          if(body.revision!==undefined){
            assert.equal(body.revision,homePreference.revision);
            homePreference={value:body.value,revision:homePreference.revision+1};
          }
          return route.fulfill({json:{result:homePreference},headers});
        }
        if(body.action==='notifications'){
          const item=notices.find(row=>row.id===body.id);
          if(body.operation==='open'&&item)item.read_at??=sentAt;
          if(body.operation==='read_all')notices.forEach(row=>{row.read_at??=sentAt;});
          const result=body.operation==='count'?notices.filter(row=>!row.read_at).length
            :body.operation==='list'?notices
            :body.operation==='read_all'?true:item?[item]:[];
          return route.fulfill({json:{result},headers});
        }
        const response=body.action==='signin'?{session:'sealed-fixture',expires_at:Math.floor(Date.now()/1000)+3600}
          :body.action==='push_config'?{public_key:'B'+'A'.repeat(86)}
          :body.action==='signout'?{ok:true}:body.action==='profile'?{
            account:{status:accountStatus,player_id:'one',player_name:body.session==='sealed-other'?'Другой игрок':'Игрок NoName'},
            email:'fixture@example.invalid',debt:{player_id:'one',rubles:body.session==='sealed-other'?null:accountDebt},
          }:{result:[]};
        return route.fulfill({json:response,headers});
      }
      assert.equal(request.headers().authorization,undefined,'public statistics never have an authenticated header');
      if(showSeason){
        const table=uri.pathname.split('/').at(-1);
        const sample={
          seasons:[{id:'autumn_2026',title:'Осень 2026/27',is_published:true}],
          matches:[{id:matchId,season_id:'autumn_2026',source_match_no:1,match_date:'2026-10-10',
            opponent:'Соперник',status:'completed',is_published:true,home_score:2,away_score:1}],
          players:[{id:'one',name:'Игрок NoName',is_active:true}],
          match_players:[{match_id:matchId,player_id:'one',position:'att'}],
          player_match_stats:[{match_id:matchId,player_id:'one'}],
        };
        return route.fulfill({json:sample[table]??[],headers});
      }
      return route.fulfill({json:[],headers});
    });
    const page=await context.newPage();
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    await page.goto(home+'/?admin=1');
    assert.deepEqual(await page.getByRole('navigation',{name:'Основная навигация'}).getByRole('button').allTextContents(),
      ['Главная','Матчи','Игроки','Аналитика','Ещё']);
    await page.getByText('Пока нет опубликованных сезонов.',{exact:true}).waitFor();
    await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    assert.equal(await page.getByText('Управление публикацией',{exact:true}).count(),0);
    showSeason=true;
    await page.reload();
    await page.getByRole('heading',{name:'Итоги сезона'}).waitFor();
    assert.equal(await page.locator('[data-home-block=myProfile]').count(),0);
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.invalid');
    await page.getByLabel('Пароль',{exact:true}).fill('fixture-password');
    await page.getByRole('button',{name:'Войти',exact:true}).click();
    await page.getByRole('heading',{name:'Личный кабинет'}).waitFor();
    await page.getByRole('dialog',{name:'Личный кабинет'}).getByText('Аккаунт активен',{exact:true}).waitFor();
    assert.match(await page.locator('.club-debt').textContent(),/2\s000\s₽/);
    assert.equal(await page.locator('.club-cabinet-tile').count(),4);
    assert.equal(await page.locator('.club-cabinet').getByText('fixture@example.invalid',{exact:false}).count(),0);
    await page.getByRole('button',{name:'Настройки аккаунта',exact:true}).click();
    await page.locator('.club-settings-email').waitFor();
    assert.match(await page.locator('.club-settings-email').innerText(),/fixture@example\.invalid/);
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByRole('button',{name:'Уведомления 1'}).waitFor();
    const enablePush=page.getByRole('button',{name:'Включить уведомления',exact:true});
    await enablePush.click();
    await page.getByText('Браузер не завершил подключение уведомлений. Проверь интернет и повтори попытку.',{exact:true}).waitFor();
    assert.ok(await enablePush.isEnabled());
    assert.ok(!requests.some(r=>r.action==='push_register'));
    const activeBlocks=()=>page.locator('#homeTab [data-home-block]').evaluateAll(nodes=>nodes.map(node=>node.dataset.homeBlock));
    assert.deepEqual(await activeBlocks(),['last','myProfile','season','form']);
    await page.getByRole('button',{name:'Настройки главной',exact:true}).click();
    await page.getByRole('checkbox',{name:'Итоги сезона',exact:true}).click();
    await page.getByText('Сохранено.',{exact:true}).waitFor();
    assert.deepEqual(homePreference,{value:['last','myProfile','form'],revision:3});
    assert.deepEqual(await activeBlocks(),['last','myProfile','form']);
    assert.ok(!(await page.locator('#seasonKpis').isVisible()));
    await page.goto(home+'/?notice='+noticeId);
    await page.waitForURL(url=>url.searchParams.get('match')===matchId&&url.searchParams.get('view')==='players');
    assert.deepEqual(requests.filter(r=>r.id===noticeId).map(r=>r.operation),['peek','open']);
    notices=Array.from({length:18},(_,index)=>({
      id:'c94cca58-2e6f-4f48-a7f9-'+String(index+1).padStart(12,'0'),
      title:'Сообщение '+(index+1), body:'Текст клубного уведомления.', created_at:sentAt,
      read_at:null,route:{type:'message'},
    }));
    await page.reload();
    const bell=page.getByRole('button',{name:'Уведомления 18',exact:true});
    await bell.waitFor();
    const firstTag='noname-'+notices[0].id;
    const lastTag='noname-'+notices.at(-1).id;
    const middleTag='noname-'+notices[8].id;
    const foreignTag='noname-'+matchId;
    const unrelatedTag='other-application-notice';
    await page.evaluate(tags=>{
      tags.forEach(tag=>window.presentedNotificationTags.add(tag));
    },[firstTag,lastTag,middleTag,foreignTag,unrelatedTag]);
    const displayed=()=>page.evaluate(async()=>{
      const registration=await navigator.serviceWorker.ready;
      return (await registration.getNotifications()).map(notice=>notice.tag);
    });
    const waitForDismissal=tag=>page.waitForFunction(async tag=>{
      const registration=await navigator.serviceWorker.ready;
      return (await registration.getNotifications({tag})).length===0;
    },tag);
    assert.ok((await displayed()).includes(firstTag));
    await page.evaluate(()=>Object.defineProperty(document,'hidden',{configurable:true,value:true}));
    await bell.click();
    const cards=page.locator('.club-notice');
    await cards.first().waitFor();
    await page.waitForTimeout(600);
    assert.ok(notices.every(row=>!row.read_at),'A hidden tab does not acknowledge the inbox');
    await page.evaluate(()=>{
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(()=>!document.querySelector('.club-notice')?.classList.contains('unread'));
    assert.ok(notices[0].read_at);
    await page.waitForFunction(()=>Number(document.querySelector('#clubUnread').textContent)<18);
    await waitForDismissal(firstTag);
    assert.equal(notices.at(-1).read_at,null,'The card below the visible area stays unread');
    assert.ok((await displayed()).includes(lastTag),'Unread entries remain in the system tray');
    assert.equal(await page.getByRole('button',{name:/Отметить прочитанным/}).count(),0);
    await cards.last().scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll('.club-notice')).at(-1)?.classList.contains('unread'));
    assert.ok(notices.at(-1).read_at);
    await waitForDismissal(lastTag);
    assert.equal(requests.filter(r=>r.operation==='open'&&r.id===notices[0].id).length,1);
    assert.ok(notices.some(row=>!row.read_at),'Scrolling past a card briefly does not mark the entire inbox');
    await page.getByRole('button',{name:'Прочитать все',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('#clubUnread').textContent==='');
    await waitForDismissal(middleTag);
    assert.deepEqual((await displayed()).sort(),[foreignTag,unrelatedTag].sort());
    assert.ok(notices.every(row=>row.read_at));
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByRole('heading',{name:'Личный кабинет'}).waitFor();
    const secondTab=await context.newPage();
    await secondTab.goto(home+'/');
    await secondTab.evaluate(()=>{
      localStorage.setItem('noname.club.webPush','on');
      localStorage.setItem('noname.club.session.v1',JSON.stringify({
        session:'sealed-other',logicalId:'other-session',expires_at:Math.floor(Date.now()/1000)+3600,
      }));
    });
    await page.getByRole('dialog').waitFor({state:'detached'});
    await page.waitForFunction(()=>localStorage.getItem('noname.club.webPush')===null);
    await secondTab.close();
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByRole('heading',{name:'Другой игрок'}).waitFor();
    assert.match(await page.locator('.club-debt').textContent(),/Не указано/);
    await page.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.evaluate(()=>{
      localStorage.setItem('noname.club.session.v1',JSON.stringify({
        session:'sealed-fixture',logicalId:'primary-session',expires_at:Math.floor(Date.now()/1000)+3600,
      }));
    });
    accountDebt=0;
    await page.reload();
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.locator('.club-debt .club-positive').waitFor();
    assert.match(await page.locator('.club-debt .club-positive').innerText(),/0\s*₽/);
    for (const [status,label] of [['email_pending','Ожидает подтверждения почты'],['blocked','Заблокирован']]) {
      await page.getByRole('button',{name:'Закрыть',exact:true}).click();
      accountStatus=status;
      await page.getByRole('button',{name:'Профиль',exact:true}).click();
      await page.getByRole('dialog',{name:'Личный кабинет'}).getByText(label,{exact:true}).waitFor();
      assert.equal(await page.locator('.club-cabinet .club-debt, .club-cabinet-tile, .club-player-status.is-active').count(),0);
    }
    await page.getByRole('button',{name:'Выйти из аккаунта',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>localStorage.getItem('noname.club.session.v1')),null);
    assert.equal(await page.locator('[data-home-block=myProfile]').count(),0);
    assert.ok(requests.some(r=>r.action==='signout'));
    const cachedPaths=await page.evaluate(async()=>{
      const keys=await caches.keys();
      const requests=await Promise.all(keys.map(async key=>(await caches.open(key)).keys()));
      return requests.flat().map(request=>request.url);
    });
    assert.ok(cachedPaths.some(url=>new URL(url).pathname==='/index.html'));
    assert.ok(cachedPaths.every(url=>url.startsWith(home+'/')&&!url.includes('/functions/')&&!url.includes('notice=')));
    const proofKey='noname.club.code.recovery';
    const callback=home+'/?account=recovery&code=test-callback';
    await page.goto(callback);
    await page.getByText('Запроси новую ссылку и открой её в том же браузере.').waitFor();
    assert.equal(new URL(page.url()).search,'');
    await page.getByRole('button',{name:'Запросить новую ссылку'}).click();
    await page.getByRole('heading',{name:'Восстановление пароля'}).waitFor();
    await page.evaluate(key=>localStorage.setItem(key,JSON.stringify({verifier:'test-proof',at:Date.now()})),proofKey);
    failExchange=true;
    await page.goto(callback);
    await page.getByText(/Сервис временно недоступен/).waitFor();
    assert.ok(await page.evaluate(key=>localStorage.getItem(key),proofKey));
    failExchange=false;
    await page.goto(callback);
    await page.waitForFunction(key=>localStorage.getItem(key)===null,proofKey);
    assert.ok(await page.evaluate(()=>localStorage.getItem('noname.club.session.v1')));
    await page.goto(home+'/?account=confirm#error=access_denied&error_code=otp_expired');
    await page.getByText(/Ссылка истекла или уже использована/).waitFor();
    assert.equal(new URL(page.url()).hash,'');
    await page.getByRole('button',{name:'Запросить новую ссылку'}).click();
    await page.getByRole('heading',{name:'Подтверждение e-mail'}).waitFor();
    await page.evaluate(()=>localStorage.removeItem('noname.club.session.v1'));
    await context.setOffline(true);
    await page.goto(home+'/');
    await page.getByRole('navigation',{name:'Основная навигация'}).waitFor();
    assert.equal(await page.locator('.club-debt').count(),0);
    assert.deepEqual(pageErrors,[]);
    console.log('PASS Web Club: private cabinet, visible-only notification reads, push routing, account switching, logout and static-only cache');
    await gatewayAuth(browser,home);
    await candidateDiagnostic(browser);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
