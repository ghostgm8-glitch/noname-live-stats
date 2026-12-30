'use strict';
// Anonymous checks only. No account data, no downloads or redirects to another origin.
const assert=require('node:assert/strict');
const origin='https://preview.noname-stats.ru';
async function check(request=fetch){
 for(const path of ['/','/index.html','/sw.js','/manifest.webmanifest','/network.js','/icons/icon-192.png','/_role','/_data/rest/v1/players?select=id']){
  const page=path==='/'||path==='/index.html';
  const r=await request(origin+path,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,401,path+' must require a session: '+r.status);
  assert.match(r.headers.get('cache-control')||'',/no-store/i);
  assert(!r.headers.has('set-cookie'));
  const body=await r.text();
  if(page){
   assert.match(r.headers.get('content-type'),/^text\/html/);
   assert.match(body,/Вход владельца/);
   assert.match(body,/method="post" action="\/_login"/);
   assert.doesNotMatch(body,/<script|sb_publishable_|supabase\.co|service_role|<iframe/i);
  }else assert.equal(body.length,0,path+' returned data');
  console.log('Protected',path);
 }
}
module.exports={check};
if(require.main===module)check().catch(e=>{console.error(e.message);process.exitCode=1});
