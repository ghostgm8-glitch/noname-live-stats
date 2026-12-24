'use strict';
// Browser tests against the protected Preview bundle, with synthetic auth and
// no outgoing network requests. Neither credentials nor fixture auth are deployed.
const assert=require('node:assert/strict'),http=require('node:http');
const {chromium}=require('playwright');
const {createServer}=require('./server.cjs');
const owner='11111111-2222-3333-4444-555555555555';
const host='preview.noname-stats.ru',origin='https://'+host;
const server=createServer({key:'sb_publishable_fixture',owner,request:async(url,init)=>{
 assert.equal(new URL(url).hostname,'svssdeyckznvmhkeynkc.supabase.co');
 return Response.json(url.includes('/auth/v1/')?{user:{id:owner,email_confirmed_at:'confirmed'},access_token:'fixture'}:true);
}});
function send(p,method='GET',cookie='',body=''){
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:p,method,headers:{
   host,origin,cookie,'X-Forwarded-Proto':'https','Content-Type':'application/x-www-form-urlencoded'
  }},res=>{const parts=[];res.on('data',p=>parts.push(p));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}))});
  req.on('error',reject);req.end(body);
 });
}
(async()=>{
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let browser;
 try{
  const auth=await send('/_login','POST','','email=owner%40example.invalid&password=fixture');
  assert.equal(auth.status,303);
  const cookie=auth.headers['set-cookie'][0].split(';')[0];
  browser=await chromium.launch({args:['--no-sandbox']});
  const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
  await context.addCookies([{name:'__Host-preview',value:cookie.split('=')[1],url:origin,secure:true,httpOnly:true,sameSite:'Strict'}]);
  const forbidden=[];
  await context.route('**/*',async route=>{
   const req=route.request(),u=new URL(req.url());
   if(u.origin===origin){
    const headers=await req.allHeaders();
    const res=await send(u.pathname+u.search,req.method(),headers.cookie||'',req.postData()||'');
    const forwarded={};
    for(const k of ['content-type','cache-control','content-security-policy','x-content-type-options','referrer-policy'])if(res.headers[k])forwarded[k]=res.headers[k];
    return route.fulfill({status:res.status,headers:forwarded,body:res.body});
   }
   if(/odswnpydcbkqveqyulbi|d4evqqehmqkulibcirir/.test(req.url())||u.hostname==='noname-stats.ru')forbidden.push(u.hostname);
   // All external requests are intercepted. Synthetic empty read responses
   // suffice for navigation; multi-season data is tested by test-hall.
   if(u.hostname==='svssdeyckznvmhkeynkc.supabase.co'){
    return route.fulfill({status:200,contentType:'application/json',headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'},body:'[]'});
   }
   return route.abort();
  });
  const page=await context.newPage();
  await page.goto(origin+'/?tab=more',{waitUntil:'domcontentloaded'});
  await page.locator('[data-tab="more"]').click();
  const home=page.locator('#moreTab[data-desk="home"]');
  await home.waitFor({timeout:20000});
  assert.equal(await home.locator('.desk-quick .desk-tile').count(),4);
  assert.equal(await home.locator('.desk-grid:not(.desk-quick) .desk-tile').count(),6);
  for(const width of [320,390,1280]){
   await page.setViewportSize({width,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'horizontal overflow '+width);
  }
  await page.setViewportSize({width:390,height:844});
  await page.screenshot({path:'preview-dashboard-home.png',fullPage:true});
  for(const [name,labels] of [
   ['Клуб',['Создать матч','Импорт матча','Справочник игроков','Управление сезонами']],
   ['Награды',['Сезонные награды','Голосования']],
   ['Медиацентр',['NoName Highlights','NoName Video Studio','NoName Media Studio','Управление видео']],
   ['Администрирование',['Пользователи','Административный центр','Веб-версия','Настройки и диагностика','История обновлений']]
  ]){
   await home.locator('.desk-grid:not(.desk-quick) .desk-tile').filter({hasText:name}).click();
   const group=page.locator('#moreTab[data-desk="group"]');
   await group.waitFor();
   for(const label of labels)assert.equal(await group.locator('.admin-desk .pc-entry:visible strong:visible').filter({hasText:label}).count(),1,name+' '+label);
   if(name==='Администрирование')await page.screenshot({path:'preview-dashboard-system.png',fullPage:true});
   await group.locator('.desk-back').click();
   await home.waitFor();
  }
  for(const name of ['Финансы','Коммуникации']){
   await home.locator('.desk-grid:not(.desk-quick) .desk-tile').filter({hasText:name}).click();
   const dialog=page.locator('dialog[open]');
   await dialog.waitFor();
   assert.match(await dialog.innerText(),/Инструмент доступен в приложении Android/);
   await page.keyboard.press('Escape');
   await dialog.waitFor({state:'hidden'});
  }
  await home.getByRole('switch',{name:'Режим зрителя'}).click();
  const viewer=page.locator('#moreTab[data-desk="viewer"]');
  await viewer.waitFor();
  assert.equal(await viewer.locator('.desk-tile').count(),0);
  await viewer.getByRole('switch',{name:'Режим зрителя'}).click();
  await home.waitFor();
  await page.evaluate(()=>window.NoNameDashboard.set({}));
  await page.locator('#moreTab:not([data-desk])').waitFor();
  assert.equal(await page.locator('#moreTab .desk-tile').count(),0);
  assert.deepEqual(forbidden,[]);
  console.log('PASS isolated Preview browser: six management groups, viewer, role loss, widths and no Production transport');
 }finally{await browser?.close();server.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
