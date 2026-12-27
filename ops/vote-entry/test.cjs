const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {readFileSync}=require('node:fs');
// The old worker matches exact URLs. New vote assets must miss its old cache keys.
const oldWorker=require('node:child_process').execFileSync('git',['show','0584d4214168bc14b51ab2d82b269a76ddc20198:sw.js'],{encoding:'utf8'});
const keys=x=>JSON.parse(x.match(/^const INTEGRITY = (.*);$/m)[1]);
for(const name of ['award.js','award-web.js','award.css']){
 const previous='./'+name+'?v=3.9.0',next=previous+'&r=vote-entry-1';
 assert(keys(oldWorker)[previous]);assert(!keys(oldWorker)[next]);assert(keys(readFileSync('sw.js','utf8'))[next]);
 assert(readFileSync('index.html','utf8').includes(next));
}
(async()=>{
 const browser=await chromium.launch();
 try{
  for(const width of [320,390,1280]){
   const page=await browser.newPage({viewport:{width,height:900}});
   await page.route('**/*',r=>r.abort());
   const errors=[];page.on('pageerror',e=>errors.push(String(e)));
   await page.setContent('<main id="root"></main>');
   await page.addStyleTag({content:readFileSync('award.css','utf8')});
   await page.addScriptTag({content:readFileSync('award.js','utf8')});
   await page.evaluate(()=>{
    window.calls=[];window.requests=[];window.voteFixture={logged:false,eligible:false,admin:false,voted:false,state:'active',title:'Тестовое голосование',starts:new Date(Date.now()-60000).toISOString(),ends:new Date(Date.now()+3600000).toISOString()};
    window.ui=TeamAward.mount(document.querySelector('#root'),async q=>{requests.push(q.op);if(q.op==='list')return {logged:voteFixture.logged,admin:false,polls:[]};if(q.op==='get')return {...voteFixture};throw Error('Unexpected request '+q.op)},'test',mode=>calls.push(mode||'signin'),()=>{});
   });
   await page.getByRole('heading',{name:'Для участия нужен аккаунт'}).waitFor();
   await page.getByRole('button',{name:'Войти',exact:true}).click();
   await page.getByRole('button',{name:'Зарегистрироваться',exact:true}).click();
   assert.deepEqual(await page.evaluate(()=>calls),['signin','signup']);
   assert.equal(await page.locator('[data-pick]').count(),0);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
   assert(await page.getByRole('button',{name:'Зарегистрироваться'}).evaluate(el=>el.getBoundingClientRect().height>=44));
   await page.evaluate(()=>{voteFixture.logged=true;ui.reload()});
   await page.getByText('Этот аккаунт не допущен.',{exact:false}).waitFor();
   assert.equal(await page.locator('.vote-auth').count(),0);
   await page.evaluate(()=>{voteFixture.voted=true;ui.reload()});
   await page.getByText('Ты уже проголосовал',{exact:false}).waitFor();
   assert.equal(await page.locator('.vote-auth').count(),0);
   assert.equal(await page.evaluate(()=>requests.every(x=>['list','get'].includes(x))),true);
   assert.deepEqual(errors,[]);
   await page.evaluate(()=>{voteFixture.logged=false;voteFixture.voted=false;voteFixture.state='published';ui.reload()});
   await page.getByText('Итоги опубликованы',{exact:true}).waitFor();
   assert.equal(await page.locator('.vote-auth').count(),0);
   assert.equal(await page.locator('[data-pick]').count(),0);
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('PASS guest / sign-in / sign-up / ineligible / voted',width);
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
