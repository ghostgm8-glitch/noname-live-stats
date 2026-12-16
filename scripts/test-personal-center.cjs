const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(process.env.NONAME_PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname,'..');
const output = path.resolve(process.env.NONAME_PERSONAL_SCREENS || 'test-screens/personal-center');
const types = {html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',json:'application/json',
  png:'image/png',webmanifest:'application/manifest+json'};
const server = http.createServer(async (req,res)=>{
  const name = new URL(req.url,'http://127.0.0.1').pathname.replace(/^\/$/,'/index.html');
  try{res.writeHead(200,{'content-type':types[path.extname(name).slice(1)]}).end(await fs.readFile(path.join(root,name)));}
  catch{res.writeHead(404).end();}
});
const match = '7847dc3a-0557-4064-9da2-1c44603bbfcf';
const profile = { id:'test-player', name:'Александр Борщ', is_active:true };
const seasons = [
  { id:'winter_cup_2026',title:'Зимний кубок 2026',is_published:true },
  { id:'autumn_2026',title:'Осень 2026/27',is_published:true },
];
const phone = {viewport:{width:390,height:910},isMobile:true,hasTouch:true,deviceScaleFactor:1};
const asset = 'https://hb.bizmrg.com/st.sflspb.ru/player/4798/photo/6ac6ca42ce05f_200x200.jpg';
const navigation = page => page.getByRole('navigation',{name:'Основная навигация'});
const exact = (root,name) => root.getByRole('button',{name,exact:true});
const submit = 'Отправить обращение';
const email = 'player@example.invalid';

async function run(){
  const release = (await fs.readFile(path.join(root,'sw.js'),'utf8')).match(/^const RELEASE = '([^']+)';$/m)[1];
  await fs.mkdir(output,{recursive:true});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const home='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch(process.env.NONAME_CHROMIUM?{executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']}:{});
  const requests=[];
  let debt=1488, state='active', failFeedback=false, failProfile=false;
  const wire=async context=>{
    await context.route('https://functions.yandexcloud.net/**',route=>route.abort());
    await context.route(asset,route=>route.fulfill({path:process.env.NONAME_PERSONAL_PORTRAIT||path.join(root,'icons/icon-192.png'),contentType:process.env.NONAME_PERSONAL_PORTRAIT?'image/jpeg':'image/png'}));
    await context.route('https://*.supabase.co/**',route=>{
      const req=route.request(), uri=new URL(req.url());
      const headers={'access-control-allow-origin':home,'access-control-allow-headers':'apikey, content-type',
        'access-control-allow-methods':'GET, POST, OPTIONS'};
      if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(uri.pathname.endsWith('/club-web-account')){
        const input=req.postDataJSON();
        requests.push(input);
        if(input.action==='feedback'){
          if(failFeedback)return route.fulfill({status:503,json:{code:'unavailable'},headers});
          return route.fulfill({json:{accepted:true},headers});
        }
        if(input.action==='profile'&&failProfile)return route.fulfill({status:503,json:{code:'unavailable'},headers});
        const data = input.action==='signin'?{session:'sealed-fixture',expires_at:Math.floor(Date.now()/1000)+3600}
          :input.action==='profile'?{account:{status:state,player_id:profile.id,player_name:profile.name,photo:asset},
            email,debt:{rubles:debt}}
          :input.action==='notifications'?{result:input.operation==='count'?2:input.operation==='preferences'?{}:input.operation==='devices'?{devices:[]}:[]}
          :input.action==='player_preference'?{result:{revision:1,value:['last','season']}}
          :input.action==='push_config'?{public_key:null}:{ok:true};
        return route.fulfill({json:data,headers});
      }
      assert.equal(req.headers().authorization,undefined,'Public catalogue and profiles do not use a private session');
      const table=uri.pathname.split('/').at(-1);
      const data={seasons,matches:[{id:match,season_id:'winter_cup_2026',match_date:'2026-11-28',
        opponent:'Атланты Северной Пальмиры',status:'completed',is_published:true,home_score:7,away_score:3}],
        players:[profile],match_players:[{match_id:match,player_id:profile.id,position:'att'}],
        player_match_stats:[{match_id:match,player_id:profile.id}],mobile_signup_players:[profile],
      };
      return route.fulfill({json:data[table]??[],headers});
    });
  };
  try{
    const context=await browser.newContext(phone);await wire(context);
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const center=page.locator('#moreTab');
    const capture=async (name,target=page)=>target.screenshot({path:path.join(output,name+'.png'),animations:'disabled'});
    await page.goto(home+'/?tab=more&season=winter_cup_2026');
    await center.getByRole('heading',{name:'Гостевой режим'}).waitFor();
    await page.locator('#seasonStatus[data-state=ready]').waitFor({state:'attached'});
    assert.equal(await page.locator('.season-picker').isVisible(),false);
    assert.equal(await center.locator('.pc-tiles,.pc-balance,.pc-settings button').count(),0);
    await capture('guest');
    await center.getByRole('button',{name:/Сетевое подключение/}).click();
    const settings=page.getByRole('dialog',{name:'Сетевое подключение'});
    await settings.getByRole('button',{name:'Проверить подключение'}).click();
    await settings.getByText('Диагностика',{exact:true}).click();
    await settings.getByText(/Yandex Cloud · нет связи/).waitFor();
    for(const width of [320,360,390,412,430,1280]){
      await page.setViewportSize({width,height:844});
      assert.ok(await settings.evaluate(el=>el.scrollWidth<=el.clientWidth));
      if(width===390)await capture('network');
    }
    await page.setViewportSize(phone.viewport);
    await exact(settings,'Закрыть').click();
    await settings.waitFor({state:'hidden'});
    await exact(center,'Зарегистрироваться').click();
    await page.getByRole('dialog',{name:'Регистрация футболиста'}).waitFor();
    await exact(page,'Закрыть').click();
    await center.getByRole('button',{name:/Зал славы/}).click();
    await navigation(page).locator('[data-tab=team][aria-current=page]').waitFor();
    assert.equal(await page.locator('#analysisSection').inputValue(),'awards');
    assert.equal(await page.locator('#seasonSelect').inputValue(),'winter_cup_2026');
    await page.goBack();
    await center.getByRole('heading',{name:'Гостевой режим'}).waitFor();
    await center.getByRole('button',{name:/Состав команды/}).click();
    await navigation(page).locator('[data-tab=players][aria-current=page]').waitFor();
    await page.goBack();
    await center.getByRole('button',{name:/NoName Highlights/}).click();
    await page.getByRole('dialog',{name:'NoName Highlights'}).waitFor();
    await exact(page,'Закрыть').click();
    await center.getByRole('button',{name:/История обновлений/}).click();
    await page.getByRole('heading',{name:'PWA Personal Center'}).waitFor();
    await capture('history');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!history.state?.pcDialog);

    await center.getByRole('button',{name:/Обратная связь/}).click();
    const feedback=page.getByRole('dialog',{name:'Обратная связь'});
    await feedback.getByLabel('Категория обращения').selectOption('bug');
    await feedback.getByLabel('Тема').fill('Работа личного кабинета');
    await feedback.getByLabel('Описание').fill('Проверка формы на тестовом стенде.');
    await capture('feedback');
    failFeedback=true;
    await exact(feedback,submit).click();
    await feedback.getByRole('status').getByText(/Попробуй ещё раз|попробуй ещё раз/).waitFor();
    assert.equal(await feedback.getByLabel('Описание').inputValue(),'Проверка формы на тестовом стенде.');
    failFeedback=false;
    await exact(feedback,submit).click();
    await feedback.getByText('Спасибо! Ваше обращение отправлено').waitFor();
    const feedbackCalls=requests.filter(item=>item.action==='feedback');
    assert.equal(feedbackCalls.length,2);
    assert.equal(feedbackCalls[0].id,feedbackCalls[1].id);
    assert.equal(feedbackCalls[1].session,undefined);
    assert.equal(feedbackCalls[1].details.version,release);
    await exact(feedback,'Закрыть').click();
    await page.waitForFunction(()=>!history.state?.pcDialog);
    await center.getByRole('button',{name:/Проверить обновления/}).click();
    await center.getByText('Установлена актуальная версия.').waitFor();

    await exact(center,'Войти в аккаунт').click();
    await page.getByLabel('E-mail',{exact:true}).fill(email);
    await page.getByLabel('Пароль',{exact:true}).fill('fixture-password');
    await exact(page,'Войти').click();
    await page.getByRole('heading',{name:'Личный кабинет'}).waitFor();
    await exact(page,'Закрыть').click();
    await center.getByText('Аккаунт активен').waitFor();
    assert.match(await center.locator('.pc-personal-balance').textContent(),/1\s488\s₽/);
    assert.equal(await center.locator('.pc-unread').textContent(),'2');
    assert.equal(await center.getByText(email,{exact:false}).count(),0);
    await page.evaluate(()=>scrollTo(0,0));
    await capture('player');
    await page.setViewportSize({width:1280,height:940});
    await capture('desktop');
    for(const width of [320,360,390,430,768,1280]){
      await page.setViewportSize({width,height:900});
      const measured=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
      assert.equal(measured[0],measured[1],'No horizontal overflow at '+width);
    }
    const shortcuts = [
      ['Моя статистика','stats','Статистика игрока'],
      ['Мои матчи','matches','Матчи игрока'],
      ['Мои достижения','awards','Достижения'],
    ];
    const cabinet = page.getByRole('dialog',{name:'Личный кабинет'});
    const openCabinet = () => exact(page,'Профиль').click();
    async function checkProfileShortcut(source,name,tab,heading,width) {
      await navigation(page).locator('[data-tab=players][aria-current=page]').waitFor();
      const active = page.locator('[data-profile-tab='+tab+'][aria-pressed=true]');
      await active.waitFor();
      const tabs=await page.getByRole('navigation',{name:'Разделы профиля'}).boundingBox();
      const button=await active.boundingBox();
      const section=await page.getByRole('heading',{name:heading,exact:true}).boundingBox();
      const label=source+' · '+name+' · '+width+'px';
      assert.ok(tabs.y>=0&&tabs.y<32,label+' should land at the profile tabs, y='+tabs.y);
      assert.ok(button.x>=tabs.x-1&&button.x+button.width<=tabs.x+tabs.width+1,label+' should reveal the selected tab');
      assert.ok(section.y>=tabs.y+tabs.height&&section.y<200,label+' should show the selected section');
      assert.equal(await page.locator('#seasonSelect').inputValue(),'winter_cup_2026');
    }
    for (const width of [320,390,1280]) {
      await page.setViewportSize({width,height:910});
      for (const [name,tab,heading] of shortcuts) {
        await openCabinet();
        await exact(cabinet,name).click();
        await cabinet.waitFor({state:'hidden'});
        await checkProfileShortcut('Cabinet',name,tab,heading,width);
        await exact(navigation(page),'Ещё').click();
      }
      for (const [name,tab,heading] of shortcuts) {
        await center.getByRole('button',{name:new RegExp(name)}).click();
        await checkProfileShortcut('More',name,tab,heading,width);
        await page.goBack();
        await center.getByText('Аккаунт активен').waitFor();
      }
    }
    await page.setViewportSize({width:390,height:910});
    await openCabinet();
    await exact(cabinet,'Моя видеотека').click();
    await page.locator('[data-profile-tab=video][aria-pressed=true]').waitFor();
    await cabinet.waitFor({state:'hidden'});
    await exact(navigation(page),'Игроки').click();
    await page.locator('#seasonSelect').selectOption('autumn_2026');
    await page.locator('#seasonStatus[data-state=ready]').waitFor();
    await exact(navigation(page),'Ещё').click();
    await center.getByRole('button',{name:/Моя статистика/}).click();
    const emptySeason=page.getByText('В выбранном сезоне нет выступлений',{exact:true});
    await emptySeason.waitFor();
    assert.ok((await emptySeason.boundingBox()).y<200,'The empty state should be visible after a profile shortcut');
    assert.equal(await page.locator('#seasonSelect').inputValue(),'autumn_2026');
    await page.locator('#seasonSelect').selectOption('winter_cup_2026');
    await page.locator('#seasonStatus[data-state=ready]').waitFor();
    await exact(navigation(page),'Ещё').click();
    await center.getByRole('button',{name:/Моя видеотека/}).click();
    await page.getByRole('dialog',{name:'NoName Highlights'}).waitFor();
    await exact(page,'Закрыть').click();
    await center.getByRole('button',{name:/Настройки главной/}).click();
    await exact(page,'Восстановить стандартные настройки').waitFor();
    await exact(page,'Закрыть').click();
    await center.getByRole('button',{name:/Уведомления/}).click();
    await exact(page,'Настройки уведомлений').click();
    await page.getByRole('switch',{name:'Результаты матчей'}).waitFor();
    await exact(page,'Назад').click();
    await exact(page,'Закрыть').click();

    for(const value of [0,null]){
      debt=value;await page.evaluate(()=>dispatchEvent(new Event('focus')));
      await center.locator('.pc-personal-balance').getByText(value===0?'0 ₽':'Нет данных',{exact:true}).waitFor();
    }
    failProfile=true;await page.evaluate(()=>dispatchEvent(new Event('focus')));
    await center.getByText('Личные данные сейчас недоступны.').waitFor();
    assert.equal(await center.locator('.pc-balance').count(),0);
    assert.ok(await center.getByRole('button',{name:/Зал славы/}).isVisible());
    failProfile=false;
    for(const [value,label] of [['pending','Ожидает одобрения'],['email_pending','Ожидает подтверждения почты'],
      ['blocked','Заблокирован'],['unlinked','Привязка снята']]){
      state=value;await page.evaluate(()=>dispatchEvent(new Event('focus')));
      await center.getByText(label,{exact:true}).waitFor();
      assert.equal(await center.getByText(profile.name,{exact:true}).count(),0);
      assert.equal(await center.locator('.pc-balance,.pc-tiles').count(),0);
    }
    state='active';await page.evaluate(()=>dispatchEvent(new Event('focus')));
    await center.getByText('Аккаунт активен').waitFor();
    await center.getByRole('button',{name:/Обратная связь/}).click();
    await feedback.getByLabel('Категория обращения').selectOption('video');
    await feedback.getByLabel('Тема').fill('Видео');
    await feedback.getByLabel('Описание').fill('Подробности проверки роли футболиста.');
    await exact(feedback,submit).click();
    await feedback.getByText('Спасибо! Ваше обращение отправлено').waitFor();
    assert.equal(requests.filter(item=>item.action==='feedback').at(-1).session,'sealed-fixture');
    await exact(feedback,'Закрыть').click();
    await page.waitForFunction(()=>!history.state?.pcDialog);
    await center.getByRole('button',{name:/Настройки аккаунта/}).click();
    assert.ok(await page.locator('.club-settings-email').isVisible());
    await exact(page,'Выйти из аккаунта').click();
    await center.getByRole('heading',{name:'Гостевой режим'}).waitFor();
    assert.equal(await center.locator('.pc-balance,.pc-unread').count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('noname.club.session.v1')),null);
    assert.deepEqual(errors,[]);
    const standalone=await browser.newContext(phone);await wire(standalone);
    await standalone.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true}));
    const installed=await standalone.newPage();
    await installed.goto(home+'/?tab=more');
    await installed.getByRole('heading',{name:'Гостевой режим'}).waitFor();
    assert.equal(await installed.locator('#pwaInstallBtn').isVisible(),false);
    const safari=await browser.newContext({...phone,userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1'});
    await wire(safari);
    const ios=await safari.newPage();
    await ios.goto(home+'/?tab=more');
    await ios.locator('#pwaInstallBtn').click();
    await ios.getByText(/На экран Домой/).waitFor();
    await safari.close();
    const firefox=await browser.newContext({userAgent:'Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0'});
    await wire(firefox);
    const unsupported=await firefox.newPage();
    await unsupported.goto(home+'/?tab=more');
    assert.equal(await unsupported.locator('#pwaInstallBtn').isVisible(),false);
    await firefox.close();
    console.log('PASS personal center: guest and player, five statuses, debts, shortcuts, season/Back, install/update, feedback retry, logout, six widths');
  }finally{await browser.close();server.close();}
}
run().catch(error=>{console.error(error);process.exitCode=1;});
