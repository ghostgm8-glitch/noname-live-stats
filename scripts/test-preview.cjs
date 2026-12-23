const assert=require('node:assert/strict'),cp=require('node:child_process'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os');
const secret=crypto.randomBytes(32).toString('hex'),dir=fs.mkdtempSync(os.tmpdir()+'/nn-');
const db=dir+'/testers.json',base='http://127.0.0.1:8270/';
fs.writeFileSync(db,JSON.stringify({owner:crypto.createHash('sha256').update(secret).digest('hex')}));
const proc=cp.spawn(process.execPath,['ops/preview-server.cjs','preview-dist',db],{stdio:'inherit'});
(async()=>{
 try{
 await new Promise(r=>setTimeout(r,500));
 const auth={headers:{Authorization:'Basic '+Buffer.from('owner:'+secret).toString('base64')}};
 for(const file of ['','index.html','sw.js','manifest.webmanifest','icons/icon-192.png','vote/','preview.json','network.js']){
  assert.equal((await fetch(base+file)).status,401);
  assert.equal((await fetch(base+file,auth)).status,200);
 }
 assert.equal((await fetch(base+'public-v1.json',auth)).status,404);
 assert.equal((await fetch(base,{...auth,method:'POST'})).status,405);
 const meta=await (await fetch(base+'manifest.webmanifest',auth)).json();
 assert.equal(meta.name,'NoName PREVIEW');
 console.log('PASS isolated manifest, owner access, unauthenticated denial, no backup or write access');
 if(process.env.BROWSER_CHECK){
 const {chromium}=require('playwright');
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,args:['--no-sandbox']});
 try{
 const page=await b.newPage({httpCredentials:{username:'owner',password:secret},viewport:{width:390,height:844}});
 const calls=[];
 await page.route('**/*',r=>{if(r.request().url().startsWith(base))return r.continue();calls.push(new URL(r.request().url()).hostname);return r.abort()});
 await page.goto(base,{waitUntil:'domcontentloaded'});
 await page.waitForTimeout(1400);
 assert(!(await page.title()).includes('LIVE STATS'));
 assert.equal(await page.evaluate(()=>navigator.serviceWorker.getRegistrations().then(rs=>rs.length)),1);
 await page.screenshot({path:'preview-check.png'});
 assert(!calls.some(c=>/odswnpyd|^noname-stats.ru$|yandexcloud/.test(c)));
 console.log('PASS Chromium, worker registered, no production requests');
 }finally{await b.close()}
 }
 }finally{proc.kill();fs.rmSync(db);fs.rmdirSync(dir)}
})().catch(e=>{console.error(e.message);process.exitCode=1});
