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
 await tab('team');await p.locator('#analysisSection').selectOption('history');await p.locator('.arc-row').first().waitFor();
 for(const season of ['spring_2026','autumn_2025']){
 await tab('home');await p.locator('#seasonSelect').selectOption(season);await ready();
 await p.locator('#homeTab .arc-row').first().waitFor();
 await tab('matches');await p.locator('[data-match]').last().click();await p.locator('[data-match-section=events]').click();
 if(season==='autumn_2025')assert.match(await p.locator('#matchDetails').innerText(),/Автогол/);
 await tab('players');const root=p.locator('#playersTab .archive-view');
 await root.locator('select').nth(1).selectOption('table');await root.locator('table button').first().click();
 await root.getByText('Карьера в NoName').waitFor();
 await tab('team');
 for(const w of [320,360,375,390,412,430,768,1024,1440]){
 await p.setViewportSize({width:w,height:780});
 assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'overflow '+w);
 }
 }
 await p.locator('#seasonSelect').selectOption(id);await ready();
 await tab('players');await p.locator('[data-npr-field=player]').selectOption('p2');await p.locator('[data-career] summary').click();await p.locator('[data-career] .arc-row').first().waitFor();
 assert.deepEqual(errors,[]);
 console.log('PASS current, history, team, matches, events, table, career, 9 widths, return');
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;}).finally(()=>server.close());
