const assert=require('node:assert/strict');
const create=require('../network.js');
async function run(){
 const base='https://odswnpydcbkqveqyulbi.supabase.co', path='/rest/v1/matches?order=id&limit=1';
 let calls=[],clock=1000,down='direct',status=200,failWrite=false;
 const storage={getItem(){return this.value},setItem(k,v){this.value=v}};
 async function mock(url,opt){
   const yc=url.startsWith('https://functions.yandexcloud.net/');
   const packet=yc&&opt.body?JSON.parse(opt.body):opt;
   calls.push({yc,method:packet.method||'GET',packet});
   if(down==='both'||down===(yc?'yc':'direct'))throw new TypeError('network');
   if(failWrite&&packet.method==='POST')throw new Error('lost acknowledgement');
   return new Response(JSON.stringify(yc&&!opt.body?{target:true,status:200,version:'3.3.26'}:[]),
     {status,headers:yc?{'x-noname-gateway':'3.3.26'}:{}});
 }
 const make=()=>create(mock,storage,()=>clock);
 let net=make();
 assert.equal((await net.request(base+path)).status,200);
 assert.equal(net.status().id,'yc');
 assert.equal(calls[1].packet.path,path);
 net=make();
 assert.equal(net.status().id,'yc');
 const opts={method:'POST',headers:{Authorization:'Bearer fixture',apikey:'fixture'},body:'{"name":"Игра"}'};
 await net.request(base+'/rest/v1/rpc/set_match_event_order',opts);
 assert.equal(calls.at(-1).packet.headers.authorization,'Bearer fixture');
 assert.equal(calls.at(-1).packet.body,opts.body);
 down='yc';
 await net.request(base+path);
 assert.equal(net.status().id,'direct');
 down='';
 for(status of [400,401,403,404,429]){
   calls=[];
   assert.equal((await net.request(base+path)).status,status);
   assert.equal(calls.length,1);
 }
 for(status of [500,502,503,504]){
   net.reset();calls=[];
   assert.equal((await net.request(base+path)).status,status);
   assert.equal(calls.length,2);
 }
 status=200;
 net.reset();calls=[];failWrite=true;
 await assert.rejects(net.request(base+'/rest/v1/matches',opts));
 assert.equal(calls.filter(c=>c.method==='POST').length,1);
 failWrite=false;down='both';net.reset();calls=[];
 await assert.rejects(net.request(base+'/auth/v1/token',opts));
 assert.equal(calls.filter(c=>c.method==='POST').length,0);
 net.reset('direct');calls=[];await assert.rejects(net.request(base+path));
 assert.equal(calls.length,1);
 down='direct';net.reset('auto');calls=[];
 await Promise.all(Array.from({length:6},()=>net.request(base+'/functions/v1/club-web-account',opts)));
 assert.equal(calls.filter(c=>c.method==='GET').length,2);
 assert.equal(net.status().id,'yc');
 clock+=301000;assert.equal(net.status().id,'direct');
 const controller=new AbortController();controller.abort();calls=[];
 await assert.rejects(net.request(base+path,{signal:controller.signal}));assert.equal(calls.length,0);
 assert.ok(!JSON.stringify(storage).includes('fixture'));

 // Auth calls must use the selected route once, including refresh and logout.
 down='direct';net.reset('auto');calls=[];
 for(const [suffix,body] of [['token?grant_type=password','{"email":"fixture@example.invalid","password":"fixture"}'],['token?grant_type=refresh_token','{"refresh_token":"fixture"}'],['logout','{}']]){
   const before=calls.length;
   await net.request(base+'/auth/v1/'+suffix,{...opts,body});
   const writes=calls.slice(before).filter(c=>c.method==='POST');
   assert.equal(writes.length,1);assert.equal(writes[0].yc,true);
   assert.equal(writes[0].packet.path,'/auth/v1/'+suffix);
   assert.equal(writes[0].packet.body,body);
 }
 for(const suffix of ['token?grant_type=password','token?grant_type=refresh_token','logout']){
   calls=[];failWrite=true;
   await assert.rejects(net.request(base+'/auth/v1/'+suffix,opts));
   assert.equal(calls.filter(c=>c.method==='POST').length,1);
 }
 failWrite=false;
 // A forbidden authenticated read is not a network failure.
 status=403;calls=[];
 assert.equal((await net.request(base+path,{headers:opts.headers})).status,403);
 assert.equal(calls.length,1);
 status=200;
 console.log('PASS fallback, forced direct, cooldown, expiry, auth, cancellation, no replay, single-flight and status codes');
}
run().catch(e=>{console.error(e);process.exitCode=1});
