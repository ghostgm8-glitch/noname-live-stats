const { createServer }=require('node:http');
const { readFileSync,mkdirSync }=require('node:fs');
const { resolve, join }=require('node:path');
const assert=require('node:assert/strict');
const { chromium }=require(process.env.NONAME_PLAYWRIGHT || 'playwright');
const repo=resolve(__dirname,'..');
assert.ok(process.argv[2], 'Supply a verified, published autumn SeasonSource snapshot');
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
  const context=await browser.newContext({viewport:{width:390,height:850},deviceScaleFactor:1});
 const d=JSON.parse(readFileSync(resolve(process.argv[2])));
 const source=JSON.parse(readFileSync(resolve(process.argv[3])));
 const id=source.matches[0].match.season_id;
 d.seasons.push({id,title:'Осень 2026/27',is_published:true,sort_order:0});
 d.players.push(...source.players.filter(p=>!d.players.some(x=>x.id===p.id)));
 for(const m of source.matches){
 d.matches.push(m.match);d.match_players.push(...m.lineup);d.player_match_stats.push(...m.stats);d.match_team_stats.push(m.teamStats);d.match_cards.push(...m.cards)
 }
 await context.route('https://**/*',async route=>{
 const u=new URL(route.request().url());const t=u.pathname.split('/').at(-1);let rows=d[t];
 if(!rows)return route.abort();
 for(const [k,v] of u.searchParams){
 if(v.startsWith('eq.'))rows=rows.filter(r=>String(r[k])===v.slice(3));
 if(v.startsWith('in.'))rows=rows.filter(r=>v.slice(4,-1).split(',').includes(r[k]));
 }
 await route.fulfill({json:rows})});
 const p=await context.newPage();p.setDefaultTimeout(4500);p.on('pageerror',e=>{errors.push(e.message);console.log('ERROR',e.message)});
 await p.goto(host);
 const ready=()=>p.locator('#seasonStatus[data-state=ready]').waitFor({state:'attached'});
 const tab=t=>p.locator('[data-tab='+t+']').click();
 await ready();assert.equal(await p.locator('#seasonSelect').inputValue(),id);
 mkdirSync('shots',{recursive:true});
 const widths=[320,360,390,412,430,768,1024,1280,1440,1920];
 const check=async name=>{
  await p.evaluate(()=>scrollTo(0,0));
  for(const width of widths){
   await p.setViewportSize({width,height:width>=1024?960:844});
   await p.waitForTimeout(140);
   const excess=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);
   assert.equal(excess,0,'overflow '+name+' '+width);
   if(width===390||width===1440){
    await p.evaluate(()=>scrollTo(0,0));
    await p.screenshot({path:'shots/'+name+'-'+width+'.png'});
   }
  }
  await p.setViewportSize({width:390,height:844});
  console.log(name,await p.evaluate(()=>document.documentElement.scrollHeight));
 };
 await tab('home');await p.locator('#seasonSelect').selectOption('spring_2026');await ready();
 await p.locator('#homeTab .arc-row').first().waitFor();
 await check('home');
 await p.locator('#homeTab .arc-leaders-slot').last().locator('summary').click();
 await p.locator('#homeTab .arc-leaders-slot').last().scrollIntoViewIfNeeded();await p.waitForTimeout(300);await p.screenshot({path:'shots/hall-390.png'});
 await tab('matches');await check('matches');
 await p.locator('[data-match]').filter({hasText:'Justice United'}).first().click();
 await p.locator('#matchDetails .goal-chart').waitFor();await check('overview');
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(280);await p.screenshot({path:'shots/chart-390.png'});
 for(const t of ['players','stats','events']){
  await p.locator('[data-match-section='+t+']').click();await check('match-'+t);
  if(t==='players'){
   for(const i of [0,1])await p.locator('#matchDetails .arc-player>summary').nth(i).click();
   assert.equal(await p.locator('#matchDetails .arc-player[open]').count(),2);
   assert.match(await p.locator('#matchDetails').innerText(),/не выходил/);
  }
 }
 assert.match(await p.locator('#matchDetails .arc-event').last().innerText(),/1:3/);
 await tab('players');const root=p.locator('#playersTab .archive-view');
 await check('players');
 await root.locator('input').fill('Кирилл');await root.locator('[data-ak=player]').first().waitFor();assert.equal(await root.locator('[data-ak=player]').count(),1);await root.locator('input').fill('');
 await root.locator('[data-av=table]').click();await check('table');
 await root.locator('tbody button').first().click();
 await root.getByText('Карьера в NoName',{exact:true}).waitFor();await check('profile');
 await root.locator('[data-av=awards]').click();await check('awards');
 await root.locator('[data-av=compare]').click();await check('compare-player');
 await tab('team');await check('compare-team');
 await p.locator('#teamTab [data-av=avg]').click();
 await p.locator('#teamTab [data-av="Передачи"]').click();
 assert.match(await p.locator('#teamTab .arc-compare-slot').first().innerText(),/205,2/);
 await p.setViewportSize({width:390,height:844});
 await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));await p.waitForTimeout(300);
 await p.screenshot({path:'shots/bars-390.png'});
 
 await p.locator('#teamTab [data-av=pct]').click();await check('percent');
 await p.locator('#teamTab [data-av=lines]').click();await check('lines');
 await tab('home');await p.locator('#seasonSelect').selectOption('autumn_2025');await ready();
 await p.locator('#homeTab .arc-row').first().waitFor();
 await tab('matches');await p.locator('[data-match]').last().click();
 await p.locator('[data-match-section=events]').click();
 assert.match(await p.locator('#matchDetails').innerText(),/Автогол/);
 await tab('home');await p.locator('#seasonSelect').selectOption(id);await ready();
 await tab('players');await p.locator('[data-npr-field=player]').selectOption('p2');await p.locator('[data-career] summary').click();await p.locator('[data-career] .arc-grid').first().waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS archive views, profile navigation, search, event timeline, averages, autumn, spring, current and 10 widths');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
