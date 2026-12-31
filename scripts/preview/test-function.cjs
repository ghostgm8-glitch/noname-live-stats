const assert=require('node:assert/strict'),path=require('node:path');
const owner='11111111-2222-3333-4444-555555555555',host='preview.noname-stats.ru';
const sessions=new Set();
const mock=async(url,o)=>{
 assert.equal(new URL(url).hostname,'svssdeyckznvmhkeynkc.supabase.co');
 if(url.includes('/auth/v1/'))return Response.json({user:{id:owner,email_confirmed_at:'confirmed'},access_token:'fixture'});
 if(url.endsWith('/is_noname_admin'))return Response.json(true);
 if(url.includes('/seasons?'))return Response.json([{id:'test'}]);
 assert(url.endsWith('/preview_web_session'));
 const {action,sid,expected}=JSON.parse(o.body);
 assert.equal(expected,owner);
 if(action==='open'){assert.equal(o.headers.Authorization,'Bearer fixture');sessions.add(sid)}
 if(action==='close'){sessions.delete(sid);return Response.json(true)}
 return Response.json(sessions.has(sid));
};
const root=path.resolve(process.argv[2]);
require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'test-closed.cjs'),path.join(root,'bundle')],{stdio:'inherit'});
const cold=()=>require(root+'/function.cjs').make({key:'sb_publishable_fixture',owner,bundle:root+'/bundle',request:mock});
let cookie='';
async function send(route,method='GET',extra={}){
 return cold()({version:'1.0',resource:route==='/'?'/':'/{path+}',httpMethod:method,path:route,requestContext:{requestId:'fixture',requestTimeEpoch:123,httpMethod:method},headers:{Host:host,Origin:'https://'+host,Cookie:cookie,'X-Forwarded-Proto':'https','Content-Type':'application/x-www-form-urlencoded'},body:method==='POST'?'email=owner%40example.invalid&password=test':'',...extra});
}
const content=r=>Buffer.from(r.body,'base64').toString();
(async()=>{
 for(const route of ['/','/_role','/_data/rest/v1/seasons','/sw.js','/manifest.webmanifest','/icons/icon-192.png'])assert.equal((await send(route)).statusCode,401);
 assert.equal((await send('/','GET',{requestContext:{}})).statusCode,403);
 const proxy={version:'1.0',requestContext:{requestId:'fixture',requestTimeEpoch:123,httpMethod:'GET'},headers:{Host:host}};
 assert.equal((await send('/','GET',proxy)).statusCode,401);
 for(const x of [{headers:{Host:'other.invalid'}},{headers:{Host:host,'X-Forwarded-Proto':'http'}},{version:'0.1'},{resource:'/{path+}'},{requestContext:{...proxy.requestContext,httpMethod:'POST'}},{requestContext:{...proxy.requestContext,requestId:''}},{requestContext:{...proxy.requestContext,requestTimeEpoch:null}},{requestContext:{}},{requestContext:{apiGateway:{}}}])
  assert.equal((await send('/','GET',{...proxy,...x})).statusCode,403);
 for(const path of ['/install/index.html','/install/sw.js','/install/favicon.png','/install/other.png','/install/manifest.webmanifest.bak','/install/_role'])
  assert.equal((await send(path)).statusCode,401);
 const manifest=await send('/install/manifest.webmanifest');
 assert.equal(manifest.statusCode,200);
 assert.equal(manifest.headers['Content-Type'],'application/manifest+json');
 assert(!manifest.headers['Set-Cookie']);
 const meta=JSON.parse(content(manifest));
 assert.equal(meta.id,'/preview');assert.equal(meta.start_url,'/?preview=1');
 assert.equal(new Set(meta.icons.map(i=>i.src)).size,3);
 for(const icon of meta.icons){
  const res=await send(icon.src);assert.equal(res.statusCode,200);
  assert.equal(res.headers['Content-Type'],'image/png');
  const png=Buffer.from(res.body,'base64');
  assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes);
  assert.equal((await send(icon.src,'POST')).statusCode,403);
 }
 const login=await send('/_login','POST');assert.equal(login.statusCode,303);
 cookie=login.headers['Set-Cookie'].split(';')[0];
 const page=await send('/');assert.equal(page.statusCode,200);assert.match(content(page),/PREVIEW · 4.0.0/);
 assert.equal((await send('/_data/rest/v1/seasons','GET',{queryStringParameters:{select:'id'}})).statusCode,200);
 assert.equal((await send('/_data/rest/v1/app_admins','GET',{queryStringParameters:{select:'*'}})).statusCode,403);
 assert.equal((await send('/server.cjs')).statusCode,404);
 assert.equal(JSON.parse(content(await send('/manifest.webmanifest'))).id,'/preview');
 assert.match(content(page),/rel="manifest" href="\/install\/manifest.webmanifest"/);
 assert.equal((await send('/_logout','POST')).statusCode,204);
 assert.equal((await send('/sw.js')).statusCode,401);
 console.log('Gateway v1 fixtures: access, cold start, allowlist, logout OK');
})();
