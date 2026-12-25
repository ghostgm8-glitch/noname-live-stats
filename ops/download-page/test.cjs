const {chromium}=require('/tmp/download-pw/node_modules/playwright');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try {
  for(const width of [320,390,768,1440]){
   const page=await browser.newPage({viewport:{width,height:900}});
   const errors=[];
   page.on('pageerror',e=>errors.push(String(e)));
   page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
   await page.route('**/*',route=>{if(new URL(route.request().url()).origin==='http://127.0.0.1:8765')return route.continue();return route.abort()});
   const res=await page.goto('http://127.0.0.1:8765/download/',{waitUntil:'networkidle'});
   assert.equal(res.status(),200);
   assert.equal(await page.locator('#apk-download').getAttribute('href'),'https://s3.regru.cloud/noname-live-stats-releases/NoName-LIVE-STATS-3.9.0-27.apk');
   assert.equal(await page.getByRole('link',{name:'Открыть веб-версию'}).getAttribute('href'),'/');
   assert.equal(await page.locator('h1').count(),1);
   assert(await page.locator('.brand img').evaluate(i=>i.complete&&i.naturalWidth>0));
   assert(await page.locator('#apk-download').evaluate(e=>e.getBoundingClientRect().height>=44));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.getByText('Проверка подлинности APK',{exact:true}).click();
   assert(await page.locator('details code').isVisible());
   await page.getByText('Проверка подлинности APK',{exact:true}).click();
   assert.deepEqual(errors,[]);
   if([390,1440].includes(width))await page.screenshot({path:'download-evidence/'+width+'.png',fullPage:true});
   await page.close();
   console.log('PASS responsive download page',width);
  }
 } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
