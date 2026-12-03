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
    const context=await browser.newContext({viewport:{width:393,height:852}});
    const requests=[];
    await context.route('https://odswnpydcbkqveqyulbi.supabase.co/**', route=>{
      const request=route.request(), uri=new URL(request.url());
      const headers={'access-control-allow-origin':home,'access-control-allow-headers':'apikey, content-type',
        'access-control-allow-methods':'GET, POST, OPTIONS'};
      if(request.method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(uri.pathname.endsWith('/club-web-account')){
        const body=request.postDataJSON();
        requests.push(body);
        const response=body.action==='signin'?{session:'sealed-fixture',expires_at:Math.floor(Date.now()/1000)+3600}
          :body.action==='signout'?{ok:true}:body.action==='profile'?{
            account:{status:'active',player_id:'one',player_name:'Игрок NoName'},email:'fixture@example.invalid',debt:{player_id:'one',rubles:2000},
          }:body.operation==='count'?{result:1}:{result:[]};
        return route.fulfill({json:response,headers});
      }
      assert.equal(request.headers().authorization,undefined,'public statistics never have an authenticated header');
      return route.fulfill({json:[],headers});
    });
    const page=await context.newPage();
    const pageErrors=[];
    page.on('pageerror',error=>pageErrors.push(error.message));
    await page.goto(home+'/?admin=1');
    assert.deepEqual(await page.getByRole('navigation',{name:'Основная навигация'}).getByRole('button').allTextContents(),
      ['Главная','Матчи','Игроки','Аналитика','Ещё']);
    assert.equal(await page.getByText('Управление публикацией',{exact:true}).count(),0);
    await page.getByRole('button',{name:'Профиль',exact:true}).click();
    await page.getByLabel('E-mail',{exact:true}).fill('fixture@example.invalid');
    await page.getByLabel('Пароль',{exact:true}).fill('fixture-password');
    await page.getByRole('button',{name:'Войти',exact:true}).click();
    await page.getByRole('heading',{name:'Личный кабинет'}).waitFor();
    assert.match(await page.locator('.club-debt').textContent(),/2\s000\s₽/);
    await page.getByRole('button',{name:'Уведомления 1'}).waitFor();
    await page.getByRole('button',{name:'Выйти',exact:true}).click();
    await page.getByRole('dialog').waitFor({state:'detached'});
    assert.equal(await page.evaluate(()=>localStorage.getItem('noname.club.session.v1')),null);
    assert.ok(requests.some(r=>r.action==='signout'));
    assert.deepEqual(pageErrors,[]);
    console.log('PASS Web Club: actual PWA shell, public tabs, no legacy admin, role cabinet, debt, inbox badge and logout');
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
}
main().catch(error=>{console.error(error);server.close();process.exitCode=1;});
