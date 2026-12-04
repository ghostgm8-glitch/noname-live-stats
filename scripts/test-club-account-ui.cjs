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
    });
    const requests=[];
    const noticeId='c94cca58-2e6f-4f48-a7f9-e379bc118f23';
    const matchId='4c13b70f-7198-5ad6-9d0a-a2c97ee81ff5';
    let homePreference={value:['last','myProfile','season','form'],revision:2};
    let showSeason=false;
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**', route=>{
      const request=route.request(), uri=new URL(request.url());
      const headers={'access-control-allow-origin':home,'access-control-allow-headers':'apikey, content-type',
        'access-control-allow-methods':'GET, POST, OPTIONS'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(uri.pathname.endsWith('/club-web-account')){
        const body=request.postDataJSON();
        requests.push(body);
        if(body.action==='player_preference'){
          if(body.key!=='home')return route.fulfill({json:{result:{value:null,revision:0}},headers});
          if(body.revision!==undefined){
            assert.equal(body.revision,homePreference.revision);
            homePreference={value:body.value,revision:homePreference.revision+1};
          }
          return route.fulfill({json:{result:homePreference},headers});
        }
        const response=body.action==='signin'?{session:'sealed-fixture',expires_at:Math.floor(Date.now()/1000)+3600}
          :body.action==='push_config'?{public_key:'B'+'A'.repeat(86)}
          :body.action==='signout'?{ok:true}:body.action==='profile'?{
            account:{status:'active',player_id:'one',player_name:body.session==='sealed-other'?'Другой игрок':'Игрок NoName'},
            email:'fixture@example.invalid',debt:{player_id:'one',rubles:body.session==='sealed-other'?null:2000},
          }:body.operation==='count'?{result:1}:body.operation==='open'?{result:[{
            id:noticeId,route:{type:'match_player',match_id:matchId,season_id:'autumn_2026'},
          }]}:{result:[]};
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
    assert.match(await page.locator('.club-debt').textContent(),/2\s000\s₽/);
    await page.getByRole('button',{name:'Уведомления 1'}).waitFor();
    const enablePush=page.getByRole('button',{name:'Включить уведомления',exact:true});
    await enablePush.click();
    await page.getByText('Браузер не завершил подключение уведомлений. Проверь интернет и повтори попытку.',{exact:true}).waitFor();
    assert.ok(await enablePush.isEnabled());
    assert.ok(!requests.some(r=>r.action==='push_register'));
    const activeBlocks=()=>page.locator('#homeTab [data-home-block]').evaluateAll(nodes=>nodes.map(node=>node.dataset.homeBlock));
    assert.deepEqual(await activeBlocks(),['last','myProfile','season','form']);
    await page.getByRole('button',{name:'Настройки главной',exact:true}).click();
    await page.getByRole('button',{name:'✓ Итоги сезона',exact:true}).click();
    await page.getByText('Сохранено.',{exact:true}).waitFor();
    assert.deepEqual(homePreference,{value:['last','myProfile','form'],revision:3});
    assert.deepEqual(await activeBlocks(),['last','myProfile','form']);
    assert.ok(!(await page.locator('#seasonKpis').isVisible()));
    await page.goto(home+'/?notice='+noticeId);
    await page.waitForURL(url=>url.searchParams.get('match')===matchId&&url.searchParams.get('view')==='players');
    assert.ok(requests.some(r=>r.operation==='open'&&r.id===noticeId));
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
    await page.getByRole('button',{name:'Выйти',exact:true}).click();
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
    await context.setOffline(true);
    await page.goto(home+'/');
    await page.getByRole('navigation',{name:'Основная навигация'}).waitFor();
    assert.equal(await page.locator('.club-debt').count(),0);
    assert.deepEqual(pageErrors,[]);
    console.log('PASS Web Club: public tabs, private cabinet, notification routing, account switching, logout, offline shell and static-only cache');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
