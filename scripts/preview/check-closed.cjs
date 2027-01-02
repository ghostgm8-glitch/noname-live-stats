'use strict';
// Anonymous checks only. No account data, no APK downloads or redirects to another origin.
const assert=require('node:assert/strict');
const origin='https://preview.noname-stats.ru';
const icons=['icon-192.png','icon-512.png','icon-512-maskable.png'].map((file,i)=>({
 src:'/install/'+file,type:'image/png',sizes:i?'512x512':'192x192',purpose:i===2?'maskable':'any'
}));
async function installer(request){
 async function read(path,mime){
  const r=await request(origin+path,{redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(15000)});
  assert.equal(r.status,200,path);
  assert.equal(r.headers.get('content-type')?.split(';')[0],mime,path);
  assert(!r.headers.has('set-cookie'));
  return r;
 }
 const m=await (await read('/install/manifest.webmanifest','application/manifest+json')).json();
 assert.deepEqual(m,{id:'/preview',name:'NoName PREVIEW',short_name:'PREVIEW',start_url:'/?preview=1',
  scope:'/',display:'standalone',lang:'ru',theme_color:'#E6BD71',background_color:'#0C0C0E',icons});
 for(const icon of icons){
  const b=Buffer.from(await (await read(icon.src,icon.type)).arrayBuffer());
  assert.equal(b.subarray(0,16).toString('hex'),'89504e470d0a1a0a0000000d49484452',icon.src);
  assert.equal(b.subarray(-12).toString('hex'),'0000000049454e44ae426082',icon.src);
  assert.equal(b.readUInt32BE(16)+'x'+b.readUInt32BE(20),icon.sizes,icon.src);
 }
 console.log('Preview manifest and three installation PNGs available without cookies');
}
async function check(request=fetch){
 for(const path of ['/','/index.html','/install/sw.js','/install/index.html','/install/other.png','/sw.js','/manifest.webmanifest','/network.js','/icons/icon-192.png','/_role','/_data/rest/v1/players?select=id']){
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
 await installer(request);
}
module.exports={check,installer};
if(require.main===module)check().catch(e=>{console.error(e.message);process.exitCode=1});
