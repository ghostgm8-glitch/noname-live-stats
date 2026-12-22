const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({args:['--no-sandbox']});
try {
const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,ignoreHTTPSErrors:false});
p.setDefaultTimeout(35000);
p.on('requestfailed',r=>console.log('FAIL',new URL(r.url()).pathname.slice(0,55),r.failure()?.errorText));p.on('console',m=>{if(m.type()==='error')console.log(m.text().split('?')[0].slice(0,135))});
p.on('pageerror',e=>console.log('error',e.message.slice(0,100)));
p.on('response',r=>{if(r.url().includes('club-web-account')||r.status()>399)console.log(r.status(),new URL(r.url()).pathname.slice(0,60))});
await p.goto('https://noname-stats.ru/',{waitUntil:'domcontentloaded'});
const ready=()=>p.locator('#seasonStatus[data-state=ready]').waitFor({state:'attached'});
await ready();
await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));console.log('PASS service worker');
const tab=t=>p.locator('[data-tab='+t+']').first().click();
await tab('players');
await p.locator('[data-npr-field=player]').first().selectOption('p1795099712600');
await p.locator('[data-honour=header]:visible').first().click();
const col=p.locator('[data-honour=collection]:visible').first();await col.waitFor();
assert.equal(await col.locator('details').count(),2);await p.screenshot({path:'shots/live-pavel.png'});
console.log('PASS profile · 2');
await tab('team');await p.locator('#analysisSection').selectOption('awards');
const hall=p.locator('#awardHall');await hall.waitFor();assert.equal(await hall.locator('details').count(),3)
await hall.scrollIntoViewIfNeeded();await p.waitForTimeout(3000);console.log('portraits',await hall.locator('img').evaluateAll(a=>a.map(x=>[x.naturalWidth,x.clientWidth])));
assert.equal(await hall.locator('img').count(),3);assert.ok(await hall.locator('img').evaluateAll(a=>a.every(x=>x.naturalWidth>0)));
await hall.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await p.waitForTimeout(500);
await hall.screenshot({path:'shots/live-hall.png'});console.log('PASS hall · 3');
await tab('home');await p.locator('#seasonSelect').selectOption('spring_2026');await ready();await tab('players');
await p.locator('#playersTab [data-ak=player][data-av=p8]:visible').first().click();
await p.locator('[data-honour=header]:visible').first().click();
await col.waitFor();assert.equal(await col.locator('.hc-card').count(),1);
await col.screenshot({path:'shots/live-georgy.png'});console.log('PASS spring 1');
}finally{await browser.close()}
})()
