'use strict';
const assert=require('node:assert/strict'),http=require('node:http');
const {createServer}=require('./server.cjs');
const owner='11111111-2222-3333-4444-555555555555',host='preview.noname-stats.ru';
let allowed=false,subject=owner;
const server=createServer({key:'sb_publishable_fixture',owner,request:async(url,init)=>{
 assert.equal(new URL(url).hostname,'svssdeyckznvmhkeynkc.supabase.co');
 if(url.includes('/auth/v1/'))return Response.json({user:{id:subject,email_confirmed_at:'confirmed'},access_token:'fixture'});
 assert.equal(init.headers.Authorization,'Bearer fixture');
 return Response.json(allowed);
}});
function send(url,method='GET',cookie='',origin='https://'+host){
 return new Promise((resolve,reject)=>{
  const req=http.request({hostname:'127.0.0.1',port:server.address().port,path:url,method,headers:{
   host,origin,cookie,'X-Forwarded-Proto':'https','Content-Type':'application/x-www-form-urlencoded'
  }},res=>{const parts=[];res.on('data',p=>parts.push(p));res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}))});
  req.on('error',reject);req.end(method==='POST'?'email=owner%40example.invalid&password=fixture':undefined);
 });
}
async function test(){
 for(const route of ['/','/index.html','/sw.js','/manifest.webmanifest','/icons/icon-192.png','/hall.js?v=3.9.0','/_role'])assert.equal((await send(route)).status,401);
 assert.equal((await send('/')).headers['referrer-policy'],'same-origin');
 assert.equal((await send('/_login','POST','','null')).status,403);
 const login=()=>send('/_login','POST');
 assert.equal((await send('/_login','POST','','https://example.invalid')).status,403);
 assert.equal((await login()).status,403);
 allowed=true;subject='someone-else';assert.equal((await login()).status,403);subject=owner;
 const access=await login();assert.equal(access.status,303);
 const header=access.headers['set-cookie'][0];assert.match(header,/Secure; HttpOnly; SameSite=Strict/);
 const cookie=header.split(';')[0];
 assert.equal((await send('/../server.cjs','GET',cookie)).status,404);
 assert.equal((await send('/_role','GET',cookie)).status,200);
 assert.equal((await send('/sw.js','GET',cookie)).status,200);
 assert.equal((await send('/_logout','POST',cookie)).status,204);
 assert.equal((await send('/','GET',cookie)).status,401);
 const next=(await login()).headers['set-cookie'][0].split(';')[0];
 allowed=false;assert.equal((await send('/_role','GET',next)).status,401);
 assert.equal((await send('/hall.js','GET',next)).status,401);
 console.log('Private Preview access checks OK');
}
if(require.main===module)server.listen(0,'127.0.0.1',()=>test().finally(()=>server.close()));
module.exports={server,send,allow:()=>{allowed=true}};
