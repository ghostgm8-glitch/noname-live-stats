const { createServer }=require('node:http');
const { readFileSync,mkdirSync }=require('node:fs');
const { resolve, join }=require('node:path');
const assert=require('node:assert/strict');
const { chromium }=require(process.env.NONAME_PLAYWRIGHT || 'playwright');
const repo=resolve(__dirname,'..');
assert.ok(process.argv[2], 'Supply a verified, published autumn SeasonSource snapshot');
const data=JSON.parse(readFileSync(resolve(process.argv[2]),'utf8'));
const winterData=process.argv[3]?JSON.parse(readFileSync(resolve(process.argv[3]),'utf8')):null;
const photos=process.env.NONAME_TEST_PHOTOS ? JSON.parse(readFileSync(process.env.NONAME_TEST_PHOTOS,'utf8')) : {};
const screenshotDir=resolve(process.env.NONAME_TEST_SCREENS || 'test-screens');
const pub=data.matches.filter(row=>row.match.is_published);
const ladoga=pub.find(row=>row.match.opponent==='Ладога');
const first=ladoga.match;
const publicSeason={id:first.season_id,title:'Осень 2026/27',is_published:true,sort_order:0};
const emptySeason={id:'winter_2026',title:'Зимний кубок 2026',is_published:true,sort_order:1};
const profile=data.players.find(player=>player.name.endsWith('Бабаев'));
const opponent=data.players.find(player=>player.name.endsWith('Кривошеин'));
const provisional=data.players.find(player=>player.name.endsWith('Юрьев'));
const types={html:'text/html',js:'application/javascript',css:'text/css',webmanifest:'application/manifest+json',png:'image/png'};
const server=createServer((req,res)=>{
 const name=new URL(req.url,'http://localhost').pathname.replace(/^\/$/,'/index.html');
 try {const body=readFileSync(resolve(repo,'.'+name));res.writeHead(200,{'content-type':types[name.split('.').at(-1)]??'text/plain'}).end(body);}
 catch{res.writeHead(404).end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,r));const host='http://localhost:'+server.address().port;
 const browser=await chromium.launch(process.env.NONAME_CHROMIUM ? {executablePath:process.env.NONAME_CHROMIUM,args:['--no-sandbox']} : {});
 const errors=[];
 try{
  const context=await browser.newContext({viewport:{width:390,height:1350},deviceScaleFactor:1});
  let winterRequest;
  let winterGate;
  let failWinter=false;
  await context.route('https://functions.yandexcloud.net/**',route=>route.abort());
    await context.route('https://**.supabase.co/**',async route=>{
   const request=route.request();
   const url=new URL(request.url());
   if(url.pathname==='/rest/v1/rpc/match_event_order'){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,undefined);
    assert.ok(pub.some(row=>row.match.id===request.postDataJSON().p_match)||winterData?.matches.some(row=>row.match.id===request.postDataJSON().p_match));
    return route.fulfill({json:{}});
   }
   if(['/rest/v1/rpc/highlights_videos','/rest/v1/rpc/highlights_match_chances','/rest/v1/rpc/studio_media_list'].includes(url.pathname)){
    assert.equal(request.method(),'POST');
    assert.equal(request.headers().authorization,undefined);
    return route.fulfill({json:[]});
   }
   assert.equal(request.method(),'GET');
   assert.ok(!url.pathname.startsWith('/auth/'));
   const table=url.pathname.split('/').at(-1);
   const map={seasons:[publicSeason,emptySeason],matches:pub.map(row=>row.match),players:data.players,
    match_players:pub.flatMap(row=>row.lineup), player_match_stats:pub.flatMap(row=>row.stats),
    match_team_stats:pub.map(row=>row.teamStats).filter(Boolean),match_goals:pub.flatMap(row=>row.goals),
    match_cards:pub.flatMap(row=>row.cards),match_fives:pub.flatMap(row=>row.fives)};
   if(table==='matches'){
    assert.equal(url.searchParams.get('is_published'),'eq.true');
    if(url.searchParams.get('season_id')==='eq.'+emptySeason.id){
     winterRequest?.();
     await winterGate;
     return route.fulfill(failWinter ? {status:503,json:{message:'Offline in test'}} : {json:[]});
    }
   }
   assert.ok(map[table],table);
   await route.fulfill({json:map[table]});
  });
  await context.route('https://**.bizmrg.com/**',route=>{
   const path=photos[route.request().url()];
   if(path)return route.fulfill({path,contentType:/\.png(?:$|\?)/i.test(route.request().url())?'image/png':'image/jpeg'});
   const url=route.request().url();
   // Keep source URL and image layout assertions independent of the league CDN.
   if(new URL(url).pathname.endsWith('/player/8475/photo/698f79d571400_200x200.jpg') ||
      winterData && [...data.matches,...winterData.matches].some(row=>[
       ...Object.values(row.match.source_payload?.sfl_media?.portraits??{}),
       row.match.source_payload?.sfl_media?.crest,row.match.source_payload?.sfl?.crest,
      ].includes(url))) return route.fulfill({path:join(repo,'icons/noname-mark.png'),contentType:'image/png'});
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  const link=id=>host+'/?season='+first.season_id+'&match='+id+'#matchDetails';
  const tabs=(name)=>page.locator('nav [data-match-section="'+name+'"]');
  const profileTabs=()=>page.locator('nav[aria-label="Разделы профиля"]');
  await page.goto(link(first.id));await page.locator('.clean-score').waitFor({timeout:8000});
  const screenshot=(selector,name)=>page.locator(selector).screenshot({path:join(screenshotDir,name+'.png')});
  mkdirSync(screenshotDir,{recursive:true});
  await page.getByRole('button',{name:'К матчам'}).click();
  await page.locator('[data-tab=players]').click();
  await page.locator('[data-npr-field=player]').selectOption(opponent.id);
  const career=page.locator('[data-career]');
  await career.locator(':scope > summary').click();
  await career.locator('[data-ak=profile][data-av=awards]').click();
  await career.locator('.arc-record').first().waitFor();
  for(const width of [320,360,375,390,412,430,768,1024,1440]){
    await page.setViewportSize({width,height:1350});
    await career.screenshot({path:join(screenshotDir,'career-'+width+'.png')});
    const result=await career.evaluate(el=>{
      const rows=[...el.querySelectorAll('.arc-record summary')];
      const rect=e=>e.getBoundingClientRect();
      return {page:document.documentElement.scrollWidth-innerWidth,markers:rows.every(r=>getComputedStyle(r).display==='grid'),
      gap:Math.min(...rows.map(r=>rect(r.querySelector('b')).left-rect(r.querySelector('span')).right)),
      aligned:new Set(rows.map(r=>Math.round(rect(r.querySelector('b')).right))).size,
      overflow:[...el.querySelectorAll('.kpi, .polish-tabs, .polish-tabs button, summary')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)};
    });
    console.log(width,result);
    assert.ok(!result.page&&result.markers&&result.gap>=8&&result.aligned===1&&!result.overflow.length);
  }
  await career.locator('.arc-record summary').first().click();
  await career.locator('.arc-record button').first().waitFor();
  await career.locator(':scope > summary').click();
  assert.ok(await profileTabs().isVisible());
  await page.locator('[data-tab=home]').click();
  assert.equal(await page.locator('#seasonSelect optgroup[label="Исторический архив"] option').count(),2);
  for(const [season,opponent] of [['autumn_2025','Тайфун'],['spring_2026','Justice United']]){
   await page.locator('#seasonSelect').selectOption(season);
   await page.locator('#homeTab').getByText(opponent,{exact:true}).first().waitFor({timeout:8000});
   await page.locator('[data-tab=matches]').click();
   assert.equal(await page.locator('#matchList [data-match]').count(),10);
   await page.setViewportSize({width:390,height:844});
   await page.evaluate(()=>scrollTo(0,0));
   await page.screenshot({path:join(screenshotDir,'career-'+season+'.png')});
   await page.locator('[data-tab=home]').click();
  }
  await page.locator('#seasonSelect').selectOption(publicSeason.id);
  await page.locator('#homeTab').getByText('Ладога',{exact:true}).first().waitFor({timeout:8000});
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
