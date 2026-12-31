'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),crypto=require('node:crypto'),os=require('node:os');

const host='preview.noname-stats.ru',origin='https://'+host;
const db='https://svssdeyckznvmhkeynkc.supabase.co';
const login=`<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>NoName PREVIEW</title><style>body{background:#0c0c0e;color:white;font:16px system-ui;margin:1rem}form{max-width:22rem;margin:10vh auto;background:#19191d;padding:20px;border-radius:16px}input,button{box-sizing:border-box;display:block;width:100%;margin:8px 0 16px;padding:14px;background:#111114;color:white;border:1px solid #303037;border-radius:12px;font:inherit}button{background:#c91e33}strong{color:#e6bd71}</style>
<form method="post" action="/_login"><strong>NONAME / PREVIEW</strong><h2>Вход владельца</h2><p>Используйте отдельный тестовый аккаунт.</p>
<label>Почта<input type="email" name="email" autocomplete="username" required></label>
<label>Пароль<input type="password" name="password" autocomplete="current-password" required></label><button>Войти</button></form></html>`;
function createServer({key,owner,request=fetch,bundle,shared=false}){
 if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(owner||''))throw Error('Missing PREVIEW_OWNER_ID');
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'noname-preview-')),out=path.join(tmp,'bundle');
 const assets=new Map(),types={js:'text/javascript',html:'text/html',css:'text/css',webmanifest:'application/manifest+json',json:'application/json',png:'image/png'};
 try{
  if(bundle)fs.cpSync(bundle,out,{recursive:true});
  else require('./build.cjs').build(out,key);
  for(const name of fs.readdirSync(out,{recursive:true})){
   const mime=types[name.split('.').pop()];
   if(mime)assets.set('/'+name,{mime,bytes:fs.readFileSync(path.join(out,name))});
  }
 }finally{fs.rmSync(tmp,{recursive:true,force:true})}
 // Only installation metadata and three branded PNGs may be fetched without a session.
 const installFiles=new Map();
 for(const file of ['icon-192.png','icon-512.png','icon-512-maskable.png']){
  const icon=assets.get('/icons/'+file);
  if(!icon||icon.mime!=='image/png')throw Error('Missing Preview icon');
  installFiles.set('/install/'+file,icon);
 }
 const meta=JSON.parse(assets.get('/manifest.webmanifest').bytes);
 if(meta.id!=='/preview'||meta.name!=='NoName PREVIEW'||meta.start_url!=='/?preview=1'||
    meta.icons.length!==3||!meta.icons.every(i=>installFiles.has(i.src)))throw Error('Unexpected Preview manifest');
 const safe={id:meta.id,name:meta.name,short_name:'PREVIEW',start_url:meta.start_url,scope:'/',display:'standalone',
  lang:'ru',theme_color:'#E6BD71',background_color:'#0C0C0E',
  icons:meta.icons.map(({src})=>({src,type:'image/png',sizes:src.includes('192')?'192x192':'512x512',purpose:src.includes('maskable')?'maskable':'any'}))};
 installFiles.set('/install/manifest.webmanifest',{mime:'application/manifest+json',bytes:Buffer.from(JSON.stringify(safe))});
 const sessions=new Map(),attempts=[];
 const cookie=(id,age)=>'__Host-preview='+id+'; Secure; HttpOnly; SameSite=Strict; Path=/; Max-Age='+age;
 async function api(endpoint,body,token){
  const res=await request(db+endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),
   headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
  return res.ok?res.json():null;
 }
 const check=(id,action,token)=>api('/rest/v1/rpc/preview_web_session',{
  sid:crypto.createHash('sha256').update(id).digest('hex'),expected:owner,action
 },token).then(v=>v===true);
 const admin=async token=>await api('/rest/v1/rpc/is_noname_admin',{},token)===true;
 return http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'");
  res.setHeader('X-Robots-Tag','noindex');
  const end=(status,body='',type='text/plain')=>{res.writeHead(status,{'Content-Type':type});res.end(body)};
  try{
   if(req.headers.host!==host||req.headers['x-forwarded-proto']!=='https')return end(403);
   const name=req.url.split('?')[0],now=Date.now();
   for(const [id,s] of sessions)if(s.until<=now)sessions.delete(id);
   const sid=req.headers.cookie?.match(/(?:^|; *)__Host-preview=([a-f0-9]{64})(?:;|$)/)?.[1];
   if(req.method==='POST'){
    if(req.headers.origin!==origin&&!(name==='/_gateway'&&req.headers['sec-fetch-site']==='same-origin'))return end(403);
    if(name==='/_logout'){
     if(shared&&sid&&!(await check(sid,'close')))return end(503);
     sessions.delete(sid);res.setHeader('Set-Cookie',cookie('',0));res.setHeader('Clear-Site-Data','"storage", "cache"');return end(204);
    }
    if(name==='/_gateway'){
     if(!sid||!(shared?await check(sid,'read'):sessions.has(sid)))return end(401);
     let raw='';for await(const chunk of req){if(raw.length+chunk.length>12000)return end(413);raw+=chunk}
     const data=JSON.parse(raw);
     if(data.method!=='GET'||data.body!=null)return end(403);
     return await serveData(data.path,true);
    }
    if(name!=='/_login'||req.headers['content-type']?.split(';')[0]!=='application/x-www-form-urlencoded')return end(403);
    while(attempts.length&&attempts[0]<now-60000)attempts.shift();
    if(attempts.length>=8)return end(429,'Повторите через минуту.','text/plain; charset=utf-8');
    attempts.push(now);
    let form='';
    for await(const part of req){if(form.length+part.length>4096)return end(413);form+=part}
    const params=new URLSearchParams(form),email=params.get('email')?.trim(),password=params.get('password');
    const auth=email&&password&&await api('/auth/v1/token?grant_type=password',{email,password});
    if(!auth?.access_token||auth.user?.id!==owner||!auth.user.email_confirmed_at||!(await admin(auth.access_token)))
     return end(403,login.replace('<h2>','<p>Вход не выполнен. Проверьте доступ.</p><h2>'),'text/html');
    sessions.delete(sid);
    const id=crypto.randomBytes(32).toString('hex');
    if(shared){
     if(sid&&!(await check(sid,'close')))return end(503);
     if(!(await check(id,'open',auth.access_token)))return end(403);
    }else sessions.set(id,{token:auth.access_token,until:now+900000,checked:now});
    res.setHeader('Set-Cookie',cookie(id,900));res.setHeader('Location','/');return end(303);
   }
   if(!['GET','HEAD'].includes(req.method))return end(405);
   const install=installFiles.get(name);
   if(install)return end(200,install.bytes,install.mime);
   const page=name==='/'||name==='/index.html';
   const session=sessions.get(sid);
   if(session&&(page||name==='/_role'||now-session.checked>10000)){
    if(await admin(session.token))session.checked=now;else sessions.delete(sid);
   }
   if(!sid||!(shared?await check(sid,'read'):sessions.has(sid)))return page?end(401,login,'text/html'):end(401);
   async function serveData(route,viaGateway){
    if(typeof route!=='string'||route.length>8192||!/^\/rest\/v1\/(seasons|players|matches|match_players|player_match_stats|match_goals|match_fives|match_cards|match_team_stats)\?[^#\s]*$/.test(route))return end(403);
    const headers={apikey:key,Accept:'application/json'};
    const gw='https://functions.yandexcloud.net/d4e7bmuubpepvdbtr4gi';
    const result=await request(viaGateway?gw:db+route,{redirect:'error',signal:AbortSignal.timeout(9000),
     ...viaGateway?{method:'POST',headers:{'Content-Type':'text/plain;charset=UTF-8'},body:JSON.stringify({path:route,method:'GET',headers,body:null})}:{headers}});
    if(viaGateway){
     if(!result.headers.has('x-noname-gateway'))return end(502);
     res.setHeader('X-Noname-Gateway','preview');
    }
    if(!result.ok)return end(result.status);
    const rows=await result.json();
    if(!Array.isArray(rows))return end(502);
    return end(200,JSON.stringify(rows),'application/json');
   }
   if(name.startsWith('/_data/'))return await serveData(req.url.slice(6),false);
   if(name==='/_gateway'){
    const probe=await request('https://functions.yandexcloud.net/d4e7bmuubpepvdbtr4gi',{redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!probe.ok)return end(502);
    const {target,status,version}=await probe.json();
    return end(200,JSON.stringify({target,status,version}),'application/json');
   }
   if(name==='/_role')return end(200,JSON.stringify({admin:true,subject:owner,polls:[]}),'application/json');
   const file=assets.get(page?'/index.html':name);
   return file?end(200,file.bytes,file.mime):end(404);
  }catch{return end(503)}
 });
}
module.exports={createServer};
if(require.main===module)createServer({key:process.env.PREVIEW_PUBLISHABLE_KEY,owner:process.env.PREVIEW_OWNER_ID}).listen(3900,'127.0.0.1');
