const assert=require('node:assert/strict');
const {chromium}=require(process.env.NONAME_PLAYWRIGHT||'playwright');
const fs=require('node:fs');
const path=require('node:path');
const origin='https://noname-stats.ru';
const base='https://odswnpydcbkqveqyulbi.supabase.co';
const yc='https://functions.yandexcloud.net/d4evqqehmqkulibcirir?tag=candidate';
async function run(){
 const browser=await chromium.launch();
 try{
  const context=await browser.newContext({serviceWorkers:'block',viewport:{width:360,height:800}});
  const page=await context.newPage();
  let gatewayCalls=0,blocked=0;
  let directOffline=true;
  const errors=[];
  page.on('pageerror',e=>{errors.push('page');console.log('page error',e.name,e.stack?.match(/:\d+:\d+/)?.[0])});
  const kind=req=>new URL(req.url()).hostname.split('.')[0];
  page.on('requestfailed',r=>console.log('failed',kind(r),r.failure()?.errorText?.split(' ')[0]));
  page.on('response',r=>{if(kind(r.request())==='functions')console.log('yc',r.status(),!!r.headers()['x-noname-gateway'])});
  page.on('console',m=>{if(m.type()==='error')console.log('console',/integrity|CORS|Content Security Policy|Failed to load|blocked/i.exec(m.text())?.[0])});
  const ready=async()=>{
    try{await page.locator('#seasonStatus[data-state=ready]').waitFor({state:'attached',timeout:45000})}
    catch(e){console.log('diagnosis',blocked,gatewayCalls,await page.evaluate(()=>[document.querySelector('#seasonStatus')?.dataset.state,window.NoNameNetwork?.status().id]));throw e}
  };
  // Serve the packaged candidate locally to an empty browser context. Never use live credentials.
  await context.route('**/*',route=>{
    const req=route.request(),url=new URL(req.url());
    if(url.origin===origin){
      const name=url.pathname==='/'?'index.html':url.pathname.slice(1);
      const file=path.resolve('public',name);
      if(!file.startsWith(path.resolve('public')+path.sep)||name==='public-v1.json'||!fs.existsSync(file))return route.abort();
      return route.fulfill({path:file});
    }
    if(url.origin===base){
      if(directOffline){blocked++;return route.abort()}
      if(req.method()==='GET'&&url.pathname.startsWith('/rest/v1/'))return route.continue();
      return route.abort();
    }
    if(url.origin==='https://functions.yandexcloud.net'&&url.pathname==='/d4evqqehmqkulibcirir'){
      if(req.method()==='POST'){
        const data=JSON.parse(req.postData());
        if(data.headers.authorization||data.method!=='GET'||!data.path.startsWith('/rest/v1/'))return route.abort();
      }else if(req.method()!=='GET')return route.abort();
      gatewayCalls++;
      assert.equal(req.url(),yc,'Published client must use candidate without test URL rewriting');
      return route.continue();
    }
    return route.abort();
  });
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  await ready();
  const getRoute=()=>page.evaluate(()=>window.NoNameNetwork.status().id);
  assert.equal(await getRoute(),'yc');
  assert.ok(blocked>0&&gatewayCalls>=9);
  console.log('No direct connection or backup: season ready, gateway calls',gatewayCalls);
  const old=blocked;
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  assert.equal(blocked,old);
  directOffline=false;
  await page.evaluate(()=>window.NoNameNetwork.check());
  assert.equal(await getRoute(),'direct');
  assert.deepEqual(errors,[]);
  console.log('Restored route after reload and recovered direct access');
 }finally{await browser.close()}
}
run().catch(e=>{console.error(e.name,e.message.slice(0,200));process.exitCode=1});
