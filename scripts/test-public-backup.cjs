const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {join,resolve} = require('node:path');
const {chromium} = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const root = resolve(__dirname,'..');
const mime = {html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
const server = http.createServer((request,response)=>{
  const path = new URL(request.url,'http://localhost').pathname.replace(/^\/$/,'/index.html');
  try {
    const body=fs.readFileSync(join(root,path));
    response.writeHead(200,{'Content-Type':mime[path.split('.').at(-1)]||'application/octet-stream'});
    response.end(body);
  } catch { response.writeHead(404).end(); }
});

(async()=>{
  await new Promise(resolve=>server.listen(0,'localhost',resolve));
  const options = process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {};
  const browser = await chromium.launch(options);
  try {
    const backup=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
    const winter=backup.data.matches.filter(m=>m.season_id==='winter_cup_2026');
    assert.ok(winter.length>=3);
    const context=await browser.newContext({viewport:{width:360,height:800},isMobile:true});
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let offline=false;
    let state='blocked', reads=0;
    await context.route('https://**.supabase.co/**',route=>{
      const url=new URL(route.request().url()),table=url.pathname.split('/').pop();
      if(state==='blocked'||state==='partial'&&table==='match_goals')return route.abort();
      if(state==='denied')return route.fulfill({status:403,json:{}});
      let rows=backup.data[table]||[];
      if(table==='matches')rows=winter;
      if(rows[0]?.match_id)rows=rows.filter(r=>winter.some(m=>m.id===r.match_id));
      return route.fulfill({json:rows});
    });
    if(!process.argv[3])await context.route('**/public-v1.json',async route=>{
      if(offline)return route.abort();
      reads++;
      if(reads===1)await new Promise(resolve=>setTimeout(resolve,7500));
      assert.ok(!route.request().headers().authorization&&!route.request().headers().apikey);
      return route.fulfill({json:backup});
    });
    const base=process.argv[3]||'http://localhost:'+server.address().port;
    await page.goto(base+'/?tab=matches&season=winter_cup_2026');
    const notice=page.locator('#backupNotice');
    await notice.waitFor({timeout:22000});
    assert.equal(await page.locator('#matchList .match').count(),winter.length);
    assert.ok((await page.locator('#matchList').innerText()).includes('Факел'));
    const snapshot=()=>page.evaluate(()=>JSON.stringify([analysisData,nprViewer.getSeason()]));
    const before=await snapshot();
    await page.selectOption('#seasonSelect','autumn_2026');
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length===11);
    await page.selectOption('#seasonSelect','winter_cup_2026');
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length>=3);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    state='online';
    await page.click('#backupRetry');
    await notice.waitFor({state:'hidden'});
    assert.deepEqual(JSON.parse(await snapshot()),JSON.parse(before));
    console.log('PASS first visit, both seasons, reconnect and identical analytics / NPR');
    offline=true;
    await context.setOffline(true);
    state='blocked';
    await page.reload();
    await notice.waitFor();
    assert.equal(await page.locator('#matchList .match').count(),winter.length);
    offline=false;
    await context.setOffline(false);
    state='partial';
    await page.reload();
    await notice.waitFor();
    assert.equal(await page.locator('#matchList .match').count(),winter.length);
    state='denied';
    const count=reads;
    await page.reload();
    await page.waitForSelector('#seasonStatus[data-state=error]',{state:'attached'});
    assert.equal(reads,count);
    assert.equal(await page.locator('#matchList .match').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS offline reload, partial failure, no fallback on 403');
  } finally {await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,800));process.exitCode=1;}).finally(()=>server.close());
