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
    let videos=true,failPreference=true;
    const registrations=['Android','Android · PWA','Windows · Chrome'].map((label,i)=>({label,id:String(i),is_current:i===1}));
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
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**', async route=>{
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
          if(body.operation==='test_device'){
            await page.evaluate(id=>{
              window.presentedNotificationTags.add('noname-'+id);
              navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'CLUB_NOTICE',id}}));
            },noticeId);
            return route.fulfill({json:{result:{id:noticeId}},headers});
          }
          if(body.operation==='devices')return route.fulfill({json:{result:{devices:registrations}},headers});
          if(body.operation==='mute_device'){
            registrations.splice(registrations.findIndex(d=>d.id===body.id),1);
            return route.fulfill({json:{result:true},headers});
          }
          if(body.operation==='preferences'&&body.key==='new_videos'){
            if(failPreference){failPreference=false;return route.fulfill({status:503,json:{code:'unavailable'},headers});}
            videos=body.value;
          }
          if(body.operation==='preferences')return route.fulfill({json:{result:{new_videos:videos}},headers});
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
          player_match_stats:[{match_id:matchId,player_id:'one',goals:1,assists:0,passes:10,accurate_passes:9}],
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
    const capture=async name=>{if(process.env.CAPTURE){
        const panel=page.locator('dialog[open]').last();
        await panel.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
        await page.screenshot({path:process.env.CAPTURE+'/'+name+'.png'});
      }};
    await page.getByRole('button',{name:'Настройки уведомлений',exact:true}).click();
    await page.locator('.push-test').waitFor();
    assert.equal(await page.getByRole('switch').count(),9);
    assert.ok(await page.locator('.push-test').isDisabled());
    await page.setViewportSize({width:390,height:1300});await capture('off');
    await page.evaluate(()=>{
      localStorage.setItem('noname.club.webPush','on');
      PushManager.prototype.getSubscription=async()=>({expirationTime:null,toJSON:()=>({})});
    });
    await page.getByRole('button',{name:'Назад',exact:true}).click();
    await page.getByRole('button',{name:'Настройки уведомлений',exact:true}).click();
    await page.locator('.push-test').waitFor();
    assert.ok(await page.locator('.push-test').isEnabled());
    for(const width of [320,360,390,412,430,1280]){
      await page.setViewportSize({width,height:1300});
      assert.ok(await page.locator('.push-panel').evaluate(e=>e.scrollWidth<=e.clientWidth));
      if(width===390||width===1280)await capture('settings-'+width);
    }
    await page.setViewportSize({width:390,height:844});
    await page.locator('.push-test').click();
    await page.getByText('Диагностика',{exact:true}).click();
    await page.getByText('В списке браузера через 1 с',{exact:true}).waitFor({timeout:4000});
    await page.evaluate(()=>window.presentedNotificationTags.clear());
    await page.getByText('Нет в списке браузера через 5 с',{exact:true}).waitFor({timeout:6500});
    await page.getByText('Диагностика',{exact:true}).click();
    const videosToggle=page.getByRole('switch',{name:'Новые видео'});
    await videosToggle.focus();await page.keyboard.press('Space');
    await page.getByText('Не удалось сохранить изменение.',{exact:false}).waitFor();
    assert.ok(await videosToggle.isChecked());
    await videosToggle.click();
    await page.waitForFunction(()=>!document.querySelector('[data-pref=new_videos]').disabled);
    assert.equal(videos,false);
    await page.getByRole('button',{name:'Управление устройствами'}).click();
    await page.getByText('Регистрации аккаунта').waitFor();await capture('devices');
    page.once('dialog',popup=>popup.accept());
    await page.getByRole('button',{name:'Отключить',exact:true}).last().click();
    await page.waitForFunction(()=>document.querySelectorAll('.push-card .push-row').length===2);
    assert.equal(registrations.length,2);
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Уведомления 1'}).click();
    await page.locator('.club-notice').first().waitFor();await capture('inbox');
    await page.keyboard.press('Escape');
    notices[0]={...notices[0],read_at:null,kind:'announcement',category:'announcement',title:'Сообщение администратора',body:'Тестовая запись',route:{type:'message'}};
    // Exercise the real worker and IndexedDB, replacing only the push provider and OS surfaces.
    const worker=context.serviceWorkers()[0];
    await worker.evaluate(async id=>{
      const endpoint='https://fcm.googleapis.com/fcm/send/fixture';
      self.registration.pushManager.getSubscription=async()=>({endpoint});
      self.displayed=[];
      self.registration.showNotification=async(title,options)=>{self.displayed.push({title,options});};
      const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(endpoint));
      const binding=btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
      self.simulate=async(valid=true,preview)=>{
        const event=new PushEvent('push',{data:JSON.stringify({id,preview,binding:valid?binding:'x'.repeat(43)})});
        const work=[];
        event.waitUntil=promise=>work.push(promise);
        self.dispatchEvent(event);await Promise.all(work);
      };
      await pushState(true);
      await self.simulate(false);
    },noticeId);
    assert.equal(await worker.evaluate(()=>self.displayed.length),0);
    const tag='noname-'+noticeId;
    await page.evaluate(tag=>window.presentedNotificationTags.add(tag),tag);
    await worker.evaluate(()=>self.simulate());
    assert.equal(await worker.evaluate(()=>self.displayed.length),1);
    assert.equal(await worker.evaluate(()=>self.displayed[0].options.tag),tag);
    assert.equal(await worker.evaluate(()=>self.displayed[0].options.silent),true);
    await page.locator('.club-banner').waitFor({timeout:4000});if(process.env.CAPTURE)await page.locator('.club-banner').screenshot({path:process.env.CAPTURE+'/banner.png'});
    await page.getByRole('button',{name:'Закрыть уведомление'}).click();
    assert.ok(await page.evaluate(tag=>window.presentedNotificationTags.has(tag),tag),'dismissing the banner must leave the unread notification in the tray');
    assert.equal(notices[0].read_at,null);
    await page.locator('#clubBell').click();
    await page.waitForFunction(tag=>!window.presentedNotificationTags.has(tag),tag,{timeout:5000});
    assert.ok(notices[0].read_at,'tray cleanup follows confirmed read');
    await worker.evaluate(()=>self.simulate(true,{title:'Уведомления подключены'}));
    assert.equal(await worker.evaluate(()=>self.displayed.at(-1).options.silent),undefined);
    await page.close();
    await worker.evaluate(()=>self.simulate());
    assert.equal(await worker.evaluate(()=>self.displayed.length),3,'background worker calls OS API after tab closes');
    await worker.evaluate(async()=>{await pushState(false);await self.simulate();});
    assert.equal(await worker.evaluate(()=>self.displayed.length),3,'logout prevents delivery');
    assert.deepEqual(pageErrors,[]);
    console.log('PASS notification settings, 6 widths, device manager, foreground banner');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
