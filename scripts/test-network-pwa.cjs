const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {join,resolve} = require('node:path');
const {chromium} = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const root = resolve(__dirname,'..');
const fixture = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const data=fixture.matches.filter(r=>r.match.is_published&&r.match.status==='completed');
assert.ok(data.length);
const season=data[0].match.season_id;
const mime = {html:'text/html',js:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
const server = http.createServer((request,response)=>{
  const path = new URL(request.url,'http://localhost').pathname.replace(/^\/$/,'/index.html');
  try {
    response.writeHead(200,{'Content-Type':mime[path.split('.').at(-1)]||'application/octet-stream'});
    response.end(fs.readFileSync(join(root,path)));
  } catch { response.writeHead(404).end(); }
});

(async()=>{
  await new Promise(resolve=>server.listen(0,'localhost',resolve));
  const options = process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {};
  const browser = await chromium.launch(options);
  try {
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});

    let mode='hang';
    await context.route(/^https:\/\/(odswnpydcbkqveqyulbi.supabase.co|noname-gateway.ghostgm8.workers.dev)\//,route=>{
      if(mode==='hang'||(mode==='slow-direct'&&route.request().url().includes('supabase.co')))return;
      if(mode==='offline'||(mode==='backup'&&route.request().url().includes('supabase.co')))return route.abort();
      const url = new URL(route.request().url());
      const table = url.pathname.split('/').at(-1);
      const matches=data.map(({match})=>({...match,source_payload:{test:'forbidden'}}));
      if(table==='matches')assert.equal(url.searchParams.get('is_published'),'eq.true');
      const payload = {
        seasons:[{id:season,title:'Изолированный сезон',sort_order:0,is_published:true}],
        matches, players:fixture.players, match_players:data.flatMap(row=>row.lineup),
        player_match_stats:data.flatMap(row=>row.stats), match_team_stats:data.flatMap(row=>row.teamStats?[row.teamStats]:[]),
        match_goals:data.flatMap(row=>row.goals), match_cards:data.flatMap(row=>row.cards),match_fives:data.flatMap(row=>row.fives),
      };
      return route.fulfill({json:payload[table]??[]});
    });
    const page = await context.newPage();
    const home='http://localhost:'+server.address().port+'/';
    await page.goto(home,{waitUntil:'domcontentloaded'});
    await page.getByText('Сервер отвечает дольше обычного…',{exact:true}).waitFor({timeout:6000});
    await page.getByText('Статистика временно недоступна',{exact:true}).first().waitFor({timeout:14500});
    assert.equal(await page.evaluate(()=>localStorage.getItem('noname.published.seasons.v1')),null);
    assert.equal(await page.locator('#seasonStatus a').getAttribute('href'),'./connection.html');
    mode='slow-direct';
    await page.getByRole('button',{name:'Повторить загрузку'}).click();
    await page.waitForFunction(()=>document.querySelector('#seasonStatus').dataset.state==='ready',null,{timeout:10000});
    assert.equal(await page.evaluate(()=>NoNameNetwork.state.route),'NoName Gateway');
    console.log('PASS cold launch with both routes stalled, retry via backup');
    mode='backup';
    await page.goto(home+'?tab=matches&season='+season);
    await page.locator('#matchList .match').first().waitFor();
    assert.equal(await page.locator('#matchList .match').count(),data.length);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);

    assert.equal(await page.evaluate(()=>NoNameNetwork.state.route),'NoName Gateway');
    const stored=await page.evaluate(()=>localStorage.getItem('noname.published.seasons.v1'));
    assert.ok(stored&&!stored.includes('forbidden')&&!stored.includes('source_payload'));
    mode='offline';
    await context.setOffline(true);
    await page.reload();
    await page.getByText('Нет подключения.',{exact:false}).first().waitFor({timeout:7000});
    assert.equal(await page.locator('#matchList .match').count(),data.length);
    mode='direct';
    await context.setOffline(false);
    await page.waitForFunction(()=>document.querySelector('#networkNotice').classList.contains('hidden'));
    assert.equal(await page.evaluate(()=>NoNameNetwork.state.route),'Supabase');
    assert.ok((await page.evaluate(async()=>Promise.all((await caches.keys()).map(async k=>(await (await caches.open(k)).keys()).map(r=>r.url))))).flat().every(u=>!u.includes('supabase.co')&&!u.includes('workers.dev')));
    console.log('PASS fallback, offline restart, recovery, no raw payload or API responses in SW');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
