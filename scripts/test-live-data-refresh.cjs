const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const {join,resolve} = require('node:path');
const {chromium} = require(process.env.NONAME_PLAYWRIGHT || 'playwright');

const root = resolve(__dirname,'..');
const fixture = JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
const [first,second] = fixture.matches;
assert.ok(first && second);
const season = first.match.season_id;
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
    const context = await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const seasonReads = [];
    let revision = 0;
    await context.route('https://**.supabase.co/**',route=>{
      const url = new URL(route.request().url());
      const table = url.pathname.split('/').at(-1);
      const updated = {...first.match, home_score:first.match.home_score+(revision===1?1:0)};
      const matches = revision===2 ? [] : revision===1 ? [updated, second.match] : [updated];
      const data = revision===1 ? [first,second] : [first];
      if (table==='matches') {
        assert.equal(url.searchParams.get('is_published'),'eq.true');
        seasonReads.push(revision);
      }
      const payload = {
        seasons:[{id:season,title:'Изолированный сезон',sort_order:0,is_published:true}],
        matches, players:fixture.players, match_players:data.flatMap(row=>row.lineup),
        player_match_stats:data.flatMap(row=>row.stats), match_team_stats:data.flatMap(row=>row.teamStats?[row.teamStats]:[]),
        match_goals:data.flatMap(row=>row.goals), match_cards:data.flatMap(row=>row.cards),match_fives:data.flatMap(row=>row.fives),
      };
      return route.fulfill({json:payload[table]??[]});
    });
    const page = await context.newPage();
    await page.goto('http://localhost:'+server.address().port+'/?tab=matches&season='+season);
    await page.locator('#matchList .match').first().waitFor();
    assert.equal(await page.locator('#matchList .match').count(),1);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.waitForFunction(()=>navigator.serviceWorker.controller);
    assert.ok(!seasonReads.includes(1));
    revision = 1;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length===2);
    assert.ok(seasonReads.includes(1));
    assert.match(await page.locator('#matchTitle').textContent(),new RegExp((first.match.home_score+1)+':'+first.match.away_score));
    revision = 2;
    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
    await page.waitForFunction(()=>document.querySelectorAll('#matchList .match').length===0);
    assert.ok(seasonReads.includes(2));
    await page.reload();
    await page.getByText('В сезоне пока нет матчей',{exact:true}).waitFor({state:'attached'});
    assert.equal(await page.locator('#matchList .match').count(),0);
    const cached = await page.evaluate(async()=> {
      const storage = await Promise.all((await caches.keys()).map(key=>caches.open(key)));
      return (await Promise.all(storage.map(cache=>cache.keys()))).flat().map(request=>request.url);
    });
    assert.ok(cached.length>0&&cached.every(url=>!url.includes('supabase.co')));
    console.log('PASS published matches, edits, unpublishing, online and restart with an active Service Worker.');
  } finally { await browser.close(); }
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(()=>server.close());
