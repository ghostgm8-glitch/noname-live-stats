'use strict';
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const root=path.resolve(process.argv[2]),out=path.resolve(process.argv[3]);
const secret=crypto.randomBytes(32).toString('hex');
const auth='Basic '+Buffer.from('owner:'+secret).toString('base64');
const types={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',json:'application/json',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webmanifest:'application/manifest+json'};
const server=http.createServer((req,res)=>{
 res.setHeader('Cache-Control','private, no-store');res.setHeader('X-Robots-Tag','noindex');
 if(req.headers.authorization!==auth){res.writeHead(401,{'WWW-Authenticate':'Basic realm="Ephemeral acceptance"'});return res.end();}
 if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);return res.end();}
 try{
  let u=decodeURIComponent(new URL(req.url,'http://localhost').pathname);if(u.endsWith('/'))u+='index.html';
  const file=path.resolve(root,'.'+u),type=types[path.extname(file).slice(1)];
  if(!file.startsWith(root+path.sep)||!type||!fs.statSync(file).isFile())throw Error();
  res.writeHead(200,{'Content-Type':type});res.end(req.method==='HEAD'?undefined:fs.readFileSync(file));
 }catch{res.writeHead(404);res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const base='http://127.0.0.1:'+server.address().port;
 for(const p of ['/','/sw.js','/hall.js','/manifest.webmanifest','/public-v1.json'])assert.equal((await fetch(base+p)).status,401,p);
 assert.equal((await fetch(base+'/',{headers:{authorization:auth}})).status,200);
 assert.equal((await fetch(base+'/',{headers:{authorization:auth},method:'POST'})).status,405);
 const browser=await chromium.launch({args:['--no-sandbox']});
 try{
  const c=await browser.newContext({viewport:{width:390,height:844},httpCredentials:{username:'owner',password:secret,origin:base},serviceWorkers:'block'});
  // No external network or real writes; use only the immutable public snapshot.
  await c.route('**/*',async r=>{
   const request=r.request(),url=new URL(request.url());
   if(url.origin!==base)return r.abort();
   // This is an authorized CI client, not a deployed browser proxy.
   // Supply the runner's Basic credential separately from the app's fetch policy.
   const response=await fetch(url,{method:request.method(),headers:{authorization:auth},redirect:'error'});
   const headers=Object.fromEntries(response.headers);
   return r.fulfill({status:response.status,headers,body:Buffer.from(await response.arrayBuffer())});
  });
  const page=await c.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(25000);
  await page.clock.install({time:new Date(JSON.parse(fs.readFileSync(path.join(root,'public-v1.json'),'utf8')).generatedAt)});
  await page.goto(base+'/?tab=matches&season=autumn_2026',{waitUntil:'domcontentloaded'});
  try{await page.locator('#backupNotice').waitFor();}catch(e){console.error('UI state',await page.locator('#seasonStatus').innerText(),errors);await page.screenshot({path:path.join(out,'00-failure.png')});throw e;}
  const matches=JSON.parse(fs.readFileSync(path.join(root,'public-v1.json'),'utf8')).data.matches;
  const autumn=matches.filter(m=>m.season_id==='autumn_2026').length;
  assert.equal(autumn,11);
  await page.waitForFunction(n=>document.querySelectorAll('#matchList .match').length===n,autumn);
  await page.screenshot({path:path.join(out,'01-matches.png'),fullPage:true});
  await page.locator('#matchList .match').first().click();
  await page.locator('.clean-score').waitFor();
  await page.screenshot({path:path.join(out,'02-match.png'),fullPage:true});
  await page.locator('[data-tab=home]').click();
  await page.locator('#seasonKpis .kpi').first().waitFor();
  await page.screenshot({path:path.join(out,'03-home.png'),fullPage:true});
  await page.locator('[data-tab=team]').click();
  await page.locator('#analysisSection').selectOption('awards');
  const current=page.locator('#teamSummary [role=status]');
  await page.waitForFunction(n=>document.querySelector('#teamSummary [role=status]')?.textContent.includes('Матчей · '+n),autumn);
  await page.screenshot({path:path.join(out,'04-hall-season.png'),fullPage:true});
  await page.locator('#teamSummary [data-scope=all]').click();
  await page.waitForFunction(()=>/Матчей · \d+/.test(document.querySelector('#teamSummary [role=status]')?.textContent||''));
  const all=Number((await current.innerText()).match(/Матчей · (\d+)/)[1]);
  assert.ok(all>=matches.length&&all>autumn,'all history '+all);
  await page.screenshot({path:path.join(out,'05-hall-all.png'),fullPage:true});
  await page.locator('[data-tab=more]').click();
  await page.locator('#moreTab').getByRole('heading',{name:'Гостевой режим'}).waitFor();
  assert.equal(await page.locator('#moreTab .desk-tile:visible').count(),0);
  await page.screenshot({path:path.join(out,'06-guest.png'),fullPage:true});
  for(const w of [320,390,768,1280]){
   await page.setViewportSize({width:w,height:844});
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),'overflow '+w);
  }
  assert.deepEqual(errors,[]);
  fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify({closed:true,source:'frozen archive',externalNetwork:false,autumn,all,publicMatches:matches.length,guestAdminTiles:0,checkedWidths:[320,390,768,1280]},null,2));
  console.log('PASS exact archived candidate: private loopback, public snapshot, matches, Hall, guest isolation, widths');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
