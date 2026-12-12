const test=require('node:test');
const assert=require('node:assert/strict');
const create=require('../network.js');
const base='https://odswnpydcbkqveqyulbi.supabase.co';
const backup='https://noname-gateway.ghostgm8.workers.dev';
const read='/rest/v1/matches?is_published=eq.true';
const fail=()=>{throw new TypeError('network')};
test('failover, recovery, original headers, sticky confirmed route',async()=>{
 const calls=[];
 const net=create(async(url,init)=>{
   calls.push(url);assert.equal(init.headers.apikey,'fixture');
   if(calls.length===1)return fail();
   return new Response('[]');
 });
 const opt={headers:{apikey:'fixture'}};
 await net.request(base+read,opt);
 await net.request(base+read,opt);
 net.reset();await net.request(base+read,opt);
 assert.deepEqual(calls,[base+read,backup+read,backup+read,base+read]);
});
test('read-only account status POST can fail over',async()=>{
 let n=0;
 const net=create(async()=>++n===1?fail():new Response('{}'));
 await net.request(base+'/rest/v1/rpc/mobile_account_status',{method:'POST',body:'{}'});
 assert.equal(n,2);
});
test('no repeat after ambiguous write or refresh, RPC GET or third-party failure',async()=>{
 for(const [url,method] of [[base+read,'PATCH'],[base+read,'DELETE'],[base+read,'PUT'],[base+'/rest/v1/rpc/club_set_debt','POST'],[base+'/auth/v1/token','POST'],[base+'/functions/v1/club-web-account','POST'],[base+'/rest/v1/rpc/custom','GET'],['https://s3.regru.cloud/file','GET']]){
  let n=0;
  await assert.rejects(create(async()=>{n++;return fail()}).request(url,{method}));
  assert.equal(n,1);
 }
});
test('status codes, retry-after and limits',async()=>{
 for(const status of [400,401,403,404,409,422,429,500,502,503,504]){
  let n=0;
  const r=await create(async()=>{n++;return new Response('',{status,headers:{'retry-after':status===503?'30':'0'}})}).request(base+read);
  assert.equal(n,[500,502,504].includes(status)?2:1);
  assert.equal(r.status,status);
 }
});
test('caller cancellation and disabled gateway',async()=>{
 const ctrl=new AbortController();let n=0;
 const net=create(async()=>{n++;ctrl.abort();return fail()});
 await assert.rejects(net.request(base+read,{signal:ctrl.signal}));assert.equal(n,1);
 await assert.rejects(create(async()=>{n++;return fail()},false).request(base+read));assert.equal(n,2);
});
test('both routes down ends with networkFailure, no loop',async()=>{
 let n=0;await assert.rejects(create(async()=>{n++;return fail()}).request(base+read),{networkFailure:true});assert.equal(n,2);
});
test('cold login chooses a route without sending credentials to a failing route',async()=>{
 const calls=[];
 const net=create(async(url,init)=>{
   calls.push({url,init});
   if(calls.length===1)return fail();
   return new Response('[]');
 });
 await net.request(base+'/auth/v1/token',{method:'POST',headers:{apikey:'sb_publishable_fixture',authorization:'example'},body:'fixture'});
 assert.equal(calls.length,3);
 assert.ok(calls.slice(0,2).every(c=>!c.init.body&&!c.init.headers.authorization));
 assert.equal(calls[2].url,backup+'/auth/v1/token');
});
