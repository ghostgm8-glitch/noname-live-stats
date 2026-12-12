import test from 'node:test';
import assert from 'node:assert/strict';
import {handle} from './worker.mjs';
const host='https://noname-gateway.ghostgm8.workers.dev';
const limit={limit:async()=>({success:true})};
const env={API_LIMIT:limit,HEALTH_LIMIT:limit};
const req=(path,init)=>new Request(host+path,init);
test('preserves query, viewer credentials, JSON, status and pagination',async()=>{
  let calls=0;
  const r=await handle(req('/rest/v1/rpc/mobile_signup_players?select=id',{method:'POST',headers:{origin:'https://noname-stats.ru',authorization:'Bearer fixture',apikey:'fixture','content-type':'application/json'},body:'{"example":1}'}),env,async(url,init)=>{
    calls++;assert.equal(url,'https://odswnpydcbkqveqyulbi.supabase.co/rest/v1/rpc/mobile_signup_players?select=id');
    assert.equal(init.headers.get('authorization'),'Bearer fixture');assert.equal(await init.body.text(),'{"example":1}');
    assert.equal(init.redirect,'manual');return new Response('[]',{status:206,headers:{'content-range':'0-1/2','set-cookie':'fixture=1'}});
  });
  assert.equal(calls,1);assert.equal(r.status,206);assert.equal(r.headers.get('content-range'),'0-1/2');assert.equal(r.headers.get('set-cookie'),null);assert.match(r.headers.get('cache-control'),/no-store/);
});
test('CORS, closed routes, forbidden methods and body limits',async()=>{
  const send=()=>assert.fail('unexpected upstream request');
  for(const [request,status] of [
    [req('/rest/v1/seasons',{method:'OPTIONS',headers:{origin:'https://noname-stats.ru','access-control-request-method':'GET','access-control-request-headers':'apikey,authorization'}}),204],
    [req('/rest/v1/seasons',{headers:{origin:'https://example.org'}}),403],[req('/other'),404],
    [req('/auth/v1/user',{method:'DELETE'}),405],[req('/functions/v1/unknown'),404],
    [req('/rest/v1/rpc/mobile_signup_players',{method:'POST',body:new Uint8Array(4194305)}),413]
  ])assert.equal((await handle(request,env,send)).status,status);
});
test('propagates normal upstream errors; never retries a write',async()=>{
  for(const status of [401,403,429,500,503]){
    const r=await handle(req('/auth/v1/token',{method:'POST'}),env,async()=>new Response('{}',{status,headers:{'retry-after':'10'}}));
    assert.equal(r.status,status);assert.equal(r.headers.get('retry-after'),'10');
  }
  let calls=0;
  const r=await handle(req('/functions/v1/highlights-media',{method:'POST'}),env,async()=>{calls++;throw Error();});
  assert.equal(calls,1);assert.equal(r.status,502);
});
test('health reports transport only and uses no caller credentials',async()=>{
  const r=await handle(req('/health',{headers:{authorization:'Bearer fixture'}}),env,async(url,init)=>{
    assert.equal(init.headers,undefined);return new Response(null,{status:401});
  });
  assert.equal((await r.json()).http_status,401);
  assert.equal((await handle(req('/health'),{HEALTH_LIMIT:{limit:async()=>({success:false})}})).status,429);
});
test('accepts only the official web verification landing page',async()=>{
  for(const [location,status] of [['https://noname-stats.ru/?account=confirm',302],['https://example.org/',502]]){
    const r=await handle(req('/auth/v1/verify'),env,async()=>new Response(null,{status:302,headers:{location}}));assert.equal(r.status,status);
  }
});
test('phone check is isolated and rate limited',async()=>{
  const r=await handle(req('/check'),env,()=>assert.fail());
  assert.equal(r.status,200);
  assert.match(r.headers.get('content-security-policy'),/connect-src 'self'/);
  const html=await r.text();
  assert.ok(html.includes('is_published=eq.true')&&!html.includes('localStorage'));
  const limited=await handle(req('/check'),{HEALTH_LIMIT:{limit:async()=>({success:false})}});
  assert.equal(limited.status,429);
});
test('official diagnostics can read check HTML, unrelated origins cannot',async()=>{
  for(const origin of ['https://noname-stats.ru','https://example.org']){
    const r=await handle(req('/check',{headers:{origin}}),env,()=>assert.fail());
    const allowed=origin==='https://noname-stats.ru';
    assert.equal(r.status,allowed?200:403);
    assert.equal(r.headers.get('access-control-allow-origin'),allowed?origin:null);
  }
});
