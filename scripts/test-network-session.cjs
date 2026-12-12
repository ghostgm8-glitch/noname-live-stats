const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { readFile } = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const root=path.resolve(__dirname,'..');
const mime={html:'text/html; charset=utf-8',js:'application/javascript',css:'text/css',png:'image/png',webmanifest:'application/manifest+json'};
const server=createServer(async (req,res)=>{
  const request=new URL(req.url,'http://127.0.0.1');
  const name=request.pathname==='/'?'/index.html':request.pathname;
  try{
    const data=await readFile(path.join(root,name));
    res.writeHead(200,{'content-type':mime[path.extname(name).slice(1)]||'application/octet-stream'}).end(data);
  }catch{res.writeHead(404).end();}
});
async function main(){
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const home='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({executablePath:process.env.HIGHLIGHTS_CHROMIUM||undefined,args:['--no-sandbox']});
  try{
    // Synthetic credentials and intercepted requests only. No account is contacted.
    for(const mode of ['backup','lost','offline','denied']){
      const ctx=await browser.newContext({serviceWorkers:'block'});
      let refreshes=0, profiles=0;
      const key='noname.club.session.v1';
      await ctx.addInitScript(k=>{
        if(!localStorage.getItem(k))localStorage.setItem(k,JSON.stringify({session:'fixture-expired',logicalId:'fixture',expires_at:1}));
      },key);
      await ctx.route('https://**/*',route=>{
        const req=route.request(),u=new URL(req.url());
        if(!['odswnpydcbkqveqyulbi.supabase.co','noname-gateway.ghostgm8.workers.dev'].includes(u.hostname))return route.abort();
        if(mode==='offline'||(mode==='backup'&&u.hostname.endsWith('supabase.co')))return route.abort();
        if(req.method()==='GET')return route.fulfill({json:[]});
        const body=req.postDataJSON();
        if(body.action==='refresh'){
          refreshes++;
          if(mode==='lost')return route.abort();
          if(mode==='denied')return route.fulfill({status:401,json:{code:'session'}});
          assert.ok(u.hostname.endsWith('workers.dev'));
          return route.fulfill({json:{session:'fixture-fresh',expires_at:Math.floor(Date.now()/1000)+3600}});
        }
        if(body.action==='profile'){
          profiles++;assert.equal(body.session,'fixture-fresh');
          return route.fulfill({json:{account:{status:'pending'}}});
        }
        return route.fulfill({json:{}});
      });
      const page=await ctx.newPage();
      await page.goto(home);
      await page.waitForFunction(()=>['limited','guest','unavailable'].includes(clubAccount.snapshot().state),null,{timeout:7000});
      const saved=()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))?.session??null,key);
      assert.equal(refreshes,mode==='offline'?0:1);
      if(mode==='backup'){
        assert.equal(await saved(),'fixture-fresh');
        await page.reload();
        await page.waitForFunction(()=>clubAccount.snapshot().state==='limited');
        assert.equal(profiles,2);assert.equal(refreshes,1);
      }else{
        assert.equal(profiles,0);
        assert.equal(await saved(),mode==='denied'?null:'fixture-expired');
      }
      console.log('PASS session scenario',mode);
      await ctx.close();
    }
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close());
