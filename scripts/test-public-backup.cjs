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
    const media=path.startsWith('/public-sfl/');
    const body=fs.readFileSync(join(media?require('node:path').dirname(process.argv[2]):root,path));
    response.writeHead(200,{'Content-Type':media?'image/jpeg':mime[path.split('.').at(-1)]||'application/octet-stream'});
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
    await page.clock.install();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    let offline=false;
    let state='blocked', reads=0;
    await context.route('https://functions.yandexcloud.net/**',route=>route.abort());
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
    await page.setViewportSize({width:320,height:740});
    assert.ok((await notice.boundingBox()).height<=48);
    assert.ok((await page.locator('#backupRetry').boundingBox()).width>=44);
    const snapshot=()=>page.evaluate(()=>JSON.stringify([analysisData,nprViewer.getSeason()]));
    const before=await snapshot();
    await page.selectOption('#seasonSelect','autumn_2026');
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length===11);
    const crest=page.locator('#matchList img.sfl-crest[src*="/team/723/"]').first();
    await crest.scrollIntoViewIfNeeded();
    assert.match(await crest.getAttribute('src'),/^\.\/public-sfl\//);
    await page.waitForFunction(()=>document.querySelector('#matchList img.sfl-crest[src*="/team/723/"]')?.naturalWidth>0);
    await page.locator('.club-main-nav [data-tab=home]').click();
    await page.waitForFunction(()=>document.querySelector('#homeTab img.sfl-portrait[src*="public-sfl/"]')?.naturalWidth>0);
    if(process.env.BACKUP_SCREEN)await page.screenshot({path:process.env.BACKUP_SCREEN});
    await page.locator('.club-main-nav [data-tab=matches]').click();
    await page.selectOption('#seasonSelect','winter_cup_2026');
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length>=3);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    await page.click('#backupRetry');
    await page.waitForFunction(()=>!document.querySelector('#backupRetry').disabled);
    assert.equal(await page.locator('#matchList .match').count(),winter.length);
    state='online';
    await page.clock.fastForward(31000);
    await notice.waitFor({state:'hidden'});
    assert.deepEqual(JSON.parse(await snapshot()),JSON.parse(before));
    console.log('PASS first visit, both seasons, reconnect and identical analytics / NPR');
    offline=true;
    await context.setOffline(true);
    state='blocked';
    await page.reload();
    await notice.waitFor();
    assert.equal(await page.locator('#matchList .match').count(),winter.length);
    state='online';
    offline=false;
    await context.setOffline(false);
    await notice.waitFor({state:'hidden'});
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
